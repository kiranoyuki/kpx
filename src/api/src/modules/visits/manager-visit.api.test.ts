/* eslint-disable @typescript-eslint/no-explicit-any -- a JSON answer; the assertions are its type */
/** One step each: seat the patient, send them to the desk, finish the visit. */

import { describe, expect, it } from 'vitest'

import { TEST_NOW } from '../../../test/helpers/api.js'
import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'
import { FixedClock } from '../../shared/clock.js'

const api = useManagerApi()
const HOUR = 3_600_000
const visit = (t: ManagerApi, id: string) => t.row('SELECT status, chair_id FROM visit WHERE id = ?', id)
const card = async (t: ManagerApi, id: string) => (await t.get('/desk/today'))[1].visits.find((v: any) => v.id === id)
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

  it('work done on the visit with no invoice: finishing asks why, and the answer becomes a follow-up', async () => {
    const t = api()
    // v-06 still owes 660,000 on an issued invoice; the crown session is new and on none.
    await t.post('/procedures/pr-08/session-records')
    expect(await card(t, 'v-06')).toMatchObject({ workNotInvoiced: true, nothingRecorded: false, unbilled: [{ planId: 'tp-03' }] })

    const [refused, answer] = await t.post('/visits/v-06/finish', { notInvoicedReason: '  ' })
    expect([refused, answer.error.code, answer.error.field]).toEqual([409, 'VISIT_WORK_NOT_INVOICED', 'notInvoicedReason'])
    expect(visit(t, 'v-06').status).toBe('Checkout')
    expect(t.row("SELECT status FROM visit_handover WHERE id = 'h-08'").status).toBe('Pending')

    const tasks = t.row('SELECT count(*) AS n FROM follow_up_task').n
    const [status, done] = await t.post('/visits/v-06/finish', { notInvoicedReason: 'Pays when the crown is fitted', doneBy: 'u-rec01' })
    expect([status, visit(t, 'v-06').status]).toEqual([200, 'Closed'])
    // One follow-up for both: the money owed and the invoice to make.
    expect(t.row('SELECT count(*) AS n FROM follow_up_task').n).toBe(tasks + 1)
    expect(t.row('SELECT task_type, owner_id, instructions FROM follow_up_task WHERE id = ?', done.followUpId))
      .toEqual({ task_type: 'PaymentFollowUp', owner_id: 'u-rec01', instructions: 'Pays when the crown is fitted' })
  })

  it('once invoiced, nothing is asked; and the next visit does not answer for the last one', async () => {
    const clock = FixedClock(TEST_NOW)
    const t = api({ clock })
    await t.post('/procedures/pr-08/session-records')
    await t.post('/visits/v-06/finish', { notInvoicedReason: 'Pays next time' })
    clock.advance(HOUR)

    const [, { id }] = await t.post('/visits', { personId: 'u-pat03', reason: 'Crown fitting' })
    await t.post(`/visits/${id}/seat`, { chairId: 'ch-02' })
    await t.post(`/visits/${id}/leave-chair`)
    // The old session can still be invoiced from the card, but it is not this visit's.
    expect(await card(t, id)).toMatchObject({ workNotInvoiced: false, nothingRecorded: true, unbilled: [{ planId: 'tp-03' }] })

    await t.post('/procedures/pr-07/session-records')
    expect(await card(t, id)).toMatchObject({ workNotInvoiced: true, nothingRecorded: false })
    await t.post('/plans/tp-03/bill', {}, 'bill-1')
    expect(await card(t, id)).toMatchObject({ workNotInvoiced: false, nothingRecorded: false })
    expect((await t.post(`/visits/${id}/finish`))[0]).toBe(200)
  })

  it('a plan paid up front: agreeing asks for nothing, the work being done does', async () => {
    const t = api()
    const id = await arrive(t)
    const [, plan] = await t.post('/plans', { personId: 'u-pat01', doctorId: 'st-doc04', title: 'Up front', paymentMode: 'Upfront' })
    const [, item] = await t.post(`/plans/${plan.id}/procedures`, { serviceCategoryId: 'sc-01' })
    await t.post(`/plans/${plan.id}/acceptances`, { procedureIds: [item.id] })
    expect(await card(t, id)).toMatchObject({ workNotInvoiced: false, nothingRecorded: true })
    await t.post(`/procedures/${item.id}/session-records`)
    const now = await card(t, id)
    expect([now.workNotInvoiced, now.unbilled[0].planId]).toEqual([true, plan.id])
  })

  it('a session started on an earlier visit and finished on this one is this visit\'s to answer for', async () => {
    const clock = FixedClock(TEST_NOW)
    const t = api({ clock })
    await t.post('/procedures/pr-08/sessions', {})
    await t.post('/visits/v-06/finish')
    clock.advance(HOUR)
    const [, { id }] = await t.post('/visits', { personId: 'u-pat03', reason: 'Crown fitting' })
    await t.post(`/visits/${id}/seat`, { chairId: 'ch-02' })
    await t.post(`/visits/${id}/leave-chair`)
    expect(await card(t, id)).toMatchObject({ workNotInvoiced: false, nothingRecorded: true })

    await t.post('/procedures/pr-08/session-records')
    expect(t.row("SELECT visit_id, status FROM procedure_session WHERE procedure_id = 'pr-08'")).toEqual({ visit_id: 'v-06', status: 'Completed' })
    expect(await card(t, id)).toMatchObject({ workNotInvoiced: true, nothingRecorded: false })
    expect((await t.post(`/visits/${id}/finish`))[1].error.code).toBe('VISIT_WORK_NOT_INVOICED')
  })

  it('a payment follow-up already open on the visit is enough: no question, and no second one', async () => {
    const t = api()
    await t.post('/procedures/pr-08/session-records')
    await t.post('/visits/v-06/follow-up-tasks', { taskType: 'PaymentFollowUp', title: 'Collect the rest', ownerId: 'u-rec01', dueDate: '2026-09-07', dueTime: '09:00' })
    expect((await card(t, 'v-06')).workNotInvoiced).toBe(false)
    const tasks = t.row('SELECT count(*) AS n FROM follow_up_task').n
    const [status, done] = await t.post('/visits/v-06/finish', { notInvoicedReason: 'Pays later' })
    expect([status, done.followUpId, t.row('SELECT count(*) AS n FROM follow_up_task').n]).toEqual([200, null, tasks])
  })

  it('work with no price cannot be invoiced, and does not trap the patient: a reason is enough', async () => {
    const t = api()
    await t.post('/procedures/pr-07/session-records')
    t.db.sqlite.exec("DELETE FROM price_list WHERE service_category_id = 'sc-05'")
    expect((await card(t, 'v-06')).unbilled[0].items).toEqual([expect.objectContaining({ amountVnd: null, problem: 'LINE_PRICE_NOT_SET' })])
    expect((await t.post('/visits/v-06/finish'))[1].error.code).toBe('VISIT_WORK_NOT_INVOICED')
    expect((await t.post('/visits/v-06/finish', { notInvoicedReason: 'No price yet' }))[0]).toBe(200)
  })

  it('the detailed checkout page follows the same rule, and a payment follow-up answers it there too', async () => {
    const t = api()
    const id = await arrive(t)
    const [, plan] = await t.post('/plans', { personId: 'u-pat01', doctorId: 'st-doc04', title: 'Check-up', paymentMode: 'PerSession' })
    const [, item] = await t.post(`/plans/${plan.id}/procedures`, { serviceCategoryId: 'sc-01' })
    await t.post(`/plans/${plan.id}/acceptances`, { procedureIds: [item.id] })
    await t.post(`/visits/${id}/seat`, { chairId: 'ch-02' })
    await t.post(`/procedures/${item.id}/session-records`)
    await t.post(`/visits/${id}/leave-chair`)

    expect((await t.get(`/visits/${id}/checkout`))[1].blockers).toEqual(['VISIT_WORK_NOT_INVOICED'])
    expect((await t.post(`/visits/${id}/close`))[1].error.code).toBe('VISIT_WORK_NOT_INVOICED')
    await t.post(`/visits/${id}/follow-up-tasks`, { taskType: 'PaymentFollowUp', title: 'Invoice the check-up', ownerId: 'u-rec01', dueDate: '2026-09-07', dueTime: '09:00' })
    expect((await t.post(`/visits/${id}/close`))[0]).toBe(200)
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
