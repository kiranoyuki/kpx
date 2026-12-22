/* eslint-disable @typescript-eslint/no-explicit-any -- a JSON answer; the assertions are its type */
/** One step each: seat the patient, send them to the desk, finish the visit. */

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()
const visit = (t: ManagerApi, id: string) => t.row('SELECT status, chair_id FROM visit WHERE id = ?', id)
const arrive = async (t: ManagerApi) => (await t.post('/visits', { personId: 'u-pat01', reason: 'Loose filling', doneBy: 'u-rec01' }))[1].id as string

describe('seat → desk → out', () => {
  it('runs the whole visit, writing each step for the person named', async () => {
    const t = api()
    const id = await arrive(t)
    expect((await t.post(`/visits/${id}/seat`, { chairId: 'ch-02', doctorUserId: 'u-doc01', assistantUserId: 'u-ast01' }))[0]).toBe(200)
    expect(visit(t, id)).toEqual({ status: 'InChair', chair_id: 'ch-02' })
    expect((await t.get('/desk/today'))[1].visits.find((v: any) => v.id === id)).toMatchObject({
      lane: 'InChair', doctor: { userId: 'u-doc01' }, assistant: { userId: 'u-ast01' },
    })
    expect((await t.post(`/visits/${id}/leave-chair`, { note: 'Refilled #26.' }))[0]).toBe(200)
    expect((await t.get('/desk/today'))[1].visits.find((v: any) => v.id === id)).toMatchObject({ lane: 'Checkout', deskNote: 'Refilled #26.' })
    const [status, done] = await t.post(`/visits/${id}/finish`)
    expect([status, done.followUpId, visit(t, id).status]).toEqual([200, null, 'Closed'])
  })

  it('nobody has to be named, but a chair does, and it must be free', async () => {
    const t = api()
    const id = await arrive(t)
    expect((await t.post(`/visits/${id}/seat`))[1].error).toMatchObject({ code: 'REQUIRED_FIELD_MISSING', field: 'chairId' })
    expect((await t.post(`/visits/${id}/seat`, { chairId: 'ch-01' }))[1].error).toMatchObject({ code: 'CHAIR_OCCUPIED', field: 'chairId' })
    expect((await t.post(`/visits/${id}/seat`, { chairId: 'ch-02' }))[0]).toBe(200)
    expect((await t.post(`/visits/${id}/seat`, { chairId: 'ch-02' }))[1].error.code).toBe('VISIT_NOT_WAITING')
  })

  it('leaving with money owed opens a payment follow-up', async () => {
    const t = api()
    const [status, done] = await t.post('/visits/v-06/finish')
    expect(status).toBe(200)
    expect(done.owedVnd).toBeGreaterThan(0)
    expect(t.row('SELECT task_type, status FROM follow_up_task WHERE id = ?', done.followUpId)).toEqual({ task_type: 'PaymentFollowUp', status: 'Open' })
  })

  it('rolls back: seating, leaving and finishing change nothing when a write fails', async () => {
    const t = api()
    const id = await arrive(t)
    t.breakWritesTo('visit_handover')
    expect((await t.post(`/visits/${id}/seat`, { chairId: 'ch-02' }))[0]).toBe(500)
    expect(visit(t, id)).toEqual({ status: 'Waiting', chair_id: null })
    expect((await t.post('/visits/v-05/leave-chair'))[0]).toBe(500)
    expect(visit(t, 'v-05').status).toBe('InChair')
    t.breakWritesTo('visit', 'UPDATE')
    const tasks = t.row('SELECT count(*) AS n FROM follow_up_task').n
    expect((await t.post('/visits/v-06/finish'))[0]).toBe(500)
    expect(t.row('SELECT count(*) AS n FROM follow_up_task').n).toBe(tasks)
  })
})
