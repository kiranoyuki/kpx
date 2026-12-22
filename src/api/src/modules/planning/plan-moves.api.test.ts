/** The plan's life as the manager runs it: start, hold, return, items, bookings, discount, complete, cancel. */

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()

async function draft(t: ManagerApi, special = false): Promise<{ id: string; item: string }> {
  const [, plan] = await t.post('/plans', { personId: 'u-pat04', doctorId: 'st-doc01', title: 'Test plan', paymentMode: 'PerSession' })
  const [status, item] = await t.post(`/plans/${plan.id}/procedures`, special
    ? { serviceCategoryId: 'sc-08', materialOptionId: 'mo-orth-cer', plannedSessions: 1 }
    : { serviceCategoryId: 'sc-01', plannedSessions: 1 })
  expect(status).toBe(201)
  return { id: plan.id, item: item.id }
}
const planStatus = (t: ManagerApi, id: string) => t.row('SELECT status FROM treatment_plan WHERE id = ?', id).status
const itemStatus = (t: ManagerApi, id: string) => t.row('SELECT status FROM treatment_procedure WHERE id = ?', id).status
const history = (t: ManagerApi, id: string) =>
  t.rows('SELECT from_status, to_status, decided_by FROM plan_decision WHERE treatment_plan_id = ? ORDER BY decided_at, rowid', id)

describe('starting a plan', () => {
  it('the manager starts a draft directly; the step is written for the doctor named', async () => {
    const t = api()
    const { id } = await draft(t)
    const [status, body] = await t.post(`/plans/${id}/start`, { doneBy: 'u-doc01' })
    expect([status, body.status]).toEqual([200, 'Active'])
    expect(history(t, id).at(-1)).toEqual({ from_status: 'Draft', to_status: 'Active', decided_by: 'u-doc01' })
  })

  it('a special item needs the doctor\'s justification on record once, then it carries over', async () => {
    const t = api()
    const { id } = await draft(t, true)
    const [refused, error] = await t.post(`/plans/${id}/start`)
    expect([refused, error.error]).toEqual([422, expect.objectContaining({ code: 'PLAN_SPECIAL_JUSTIFICATION_REQUIRED', field: 'clinicalJustification' })])
    expect((await t.post(`/plans/${id}/hold`, { clinicalJustification: 'Class II malocclusion.' }))[0]).toBe(200)
    expect(planStatus(t, id)).toBe('PendingApproval')
    expect((await t.post(`/plans/${id}/start`))[1].status).toBe('Active')
    expect(t.rows('SELECT status, clinical_justification FROM special_procedure_proposal WHERE treatment_plan_id = ? AND status = \'Approved\'', id))
      .toEqual([{ status: 'Approved', clinical_justification: 'Class II malocclusion.' }])
  })

  it('an empty plan does not start; an active one does not start twice', async () => {
    const t = api()
    const [, plan] = await t.post('/plans', { personId: 'u-pat04', doctorId: 'st-doc01', title: 'Empty', paymentMode: 'PerSession' })
    expect((await t.post(`/plans/${plan.id}/start`))[1].error.code).toBe('PLAN_EMPTY')
    expect((await t.post('/plans/tp-01/start'))[1].error.code).toBe('PLAN_ILLEGAL_TRANSITION')
  })

  it('returning a pending plan needs a reason and lands it back in Draft', async () => {
    const t = api()
    expect((await t.post('/plans/tp-02/return', { reason: ' ' }))[1].error).toMatchObject({ code: 'PLAN_REASON_REQUIRED', field: 'reason' })
    expect((await t.post('/plans/tp-02/return', { reason: 'Needs a CBCT.' }))[1].status).toBe('Draft')
  })

  it('rolls back: a failed history row leaves the plan and its approvals as they were', async () => {
    const t = api()
    t.breakWritesTo('plan_decision')
    expect((await t.post('/plans/tp-02/start'))[0]).toBe(500)
    expect(planStatus(t, 'tp-02')).toBe('PendingApproval')
    expect(t.row("SELECT status FROM special_procedure_proposal WHERE id = 'sp-02'")).toEqual({ status: 'Pending' })
  })
})

describe('items', () => {
  it('the patient agrees to several at once, written down as the patient\'s decision', async () => {
    const t = api()
    const { id, item } = await draft(t)
    const [, second] = await t.post(`/plans/${id}/procedures`, { serviceCategoryId: 'sc-02', plannedSessions: 1 })
    expect((await t.post(`/plans/${id}/acceptances`, { procedureIds: [item, second.id], doneBy: 'u-pat04' }))[0]).toBe(201)
    expect([itemStatus(t, item), itemStatus(t, second.id)]).toEqual(['Accepted', 'Accepted'])
    expect(t.row("SELECT decided_by FROM procedure_decision WHERE procedure_id = ? AND to_status = 'Accepted'", item)).toEqual({ decided_by: 'u-pat04' })
  })

  it('rolls back: one item that cannot be accepted leaves the others alone', async () => {
    const t = api()
    const { id, item } = await draft(t)
    const [status] = await t.post(`/plans/${id}/acceptances`, { procedureIds: [item, 'pr-01'] })
    expect([status, itemStatus(t, item)]).toEqual([422, 'Proposed'])
  })

  const slot = { doctorId: 'st-doc01', chairId: 'ch-02', date: '2026-09-09', time: '14:00', durationMinutes: 30 }

  it('booking an agreed item schedules it and ties the appointment to it; cancelling gives it back', async () => {
    const t = api()
    const { id, item } = await draft(t)
    await t.post(`/plans/${id}/start`)
    expect((await t.post(`/procedures/${item}/appointments`, slot))[1].error.code).toBe('BOOKING_NEEDS_ACCEPTED')
    await t.post(`/plans/${id}/acceptances`, { procedureIds: [item] })
    const [status, booked] = await t.post(`/procedures/${item}/appointments`, slot)
    expect([status, itemStatus(t, item)]).toEqual([201, 'Scheduled'])
    expect(t.row('SELECT procedure_id FROM appointment_procedure WHERE appointment_id = ?', booked.id)).toEqual({ procedure_id: item })
    const [, page] = await t.get(`/plans/${id}`)
    expect(page.next).toMatchObject({ kind: 'Visit', itemId: item })
    const cancelled = await t.post(`/appointments/${booked.id}/cancel`, { expectedScheduledAt: booked.scheduledAt, expectedChairId: 'ch-02', reason: 'Travelling' })
    expect([cancelled[0], itemStatus(t, item)]).toEqual([200, 'Accepted'])
  })

  it('rolls back: a booking that cannot be tied to its item is not made', async () => {
    const t = api()
    const { id, item } = await draft(t)
    await t.post(`/plans/${id}/acceptances`, { procedureIds: [item] })
    const before = t.row('SELECT count(*) AS n FROM appointment').n
    t.breakWritesTo('appointment_procedure')
    expect((await t.post(`/procedures/${item}/appointments`, slot))[0]).toBe(500)
    expect([t.row('SELECT count(*) AS n FROM appointment').n, itemStatus(t, item)]).toEqual([before, 'Accepted'])
  })

  it('a closed plan takes no new item', async () => {
    const [status, body] = await api().post('/plans/tp-04/procedures', { serviceCategoryId: 'sc-01', plannedSessions: 1 })
    expect([status, body.error.code]).toEqual([409, 'PLAN_CLOSED'])
  })
})

describe('recording a session', () => {
  it('opens and completes in one step, for the doctor named, and finishes a one-session item', async () => {
    const t = api()
    const { id, item } = await draft(t)
    await t.post(`/plans/${id}/acceptances`, { procedureIds: [item] })
    const [status] = await t.post(`/procedures/${item}/session-records`, { performedBy: 'st-doc04', assistantId: 'st-ast01', progressNote: 'Done.' })
    expect([status, itemStatus(t, item)]).toEqual([201, 'Completed'])
    expect(t.row('SELECT status, performed_by, assistant_id FROM procedure_session WHERE procedure_id = ?', item))
      .toEqual({ status: 'Completed', performed_by: 'st-doc04', assistant_id: 'st-ast01' })
  })

  it('nobody named: the plan\'s doctor, never a refusal', async () => {
    const t = api()
    const { id, item } = await draft(t)
    await t.post(`/plans/${id}/acceptances`, { procedureIds: [item] })
    expect((await t.post(`/procedures/${item}/session-records`))[0]).toBe(201)
    expect(t.row('SELECT performed_by FROM procedure_session WHERE procedure_id = ?', item)).toEqual({ performed_by: 'st-doc01' })
  })

  it('special work waits for the plan to start', async () => {
    const t = api()
    const { id, item } = await draft(t, true)
    await t.post(`/plans/${id}/acceptances`, { procedureIds: [item] })
    expect((await t.post(`/procedures/${item}/session-records`))[1].error.code).toBe('PLAN_NOT_STARTED')
  })

  it('rolls back: a failed trail row leaves no session', async () => {
    const t = api()
    const { id, item } = await draft(t)
    await t.post(`/plans/${id}/acceptances`, { procedureIds: [item] })
    t.breakWritesTo('clinical_entry_log')
    expect((await t.post(`/procedures/${item}/session-records`))[0]).toBe(500)
    expect([t.rows('SELECT id FROM procedure_session WHERE procedure_id = ?', item), itemStatus(t, item)]).toEqual([[], 'Accepted'])
  })
})

describe('closing a plan', () => {
  it('completes only once every item is done, declined or skipped', async () => {
    const t = api()
    const { id, item } = await draft(t)
    await t.post(`/plans/${id}/start`)
    expect((await t.post(`/plans/${id}/complete`))[1].error.code).toBe('PLAN_HAS_OPEN_WORK')
    await t.post(`/plans/${id}/acceptances`, { procedureIds: [item] })
    await t.post(`/procedures/${item}/session-records`)
    expect((await t.post(`/plans/${id}/complete`))[1].status).toBe('Completed')
  })

  it('cancelling needs a reason, closes the open items and frees their bookings', async () => {
    const t = api()
    const { id, item } = await draft(t)
    const [, asked] = await t.post(`/plans/${id}/procedures`, { serviceCategoryId: 'sc-02', plannedSessions: 1 })
    await t.post(`/plans/${id}/acceptances`, { procedureIds: [item] })
    const [, booked] = await t.post(`/procedures/${item}/appointments`, { doctorId: 'st-doc01', chairId: 'ch-02', date: '2026-09-09', time: '14:00', durationMinutes: 30 })
    expect((await t.post(`/plans/${id}/cancel`))[1].error).toMatchObject({ code: 'PLAN_REASON_REQUIRED', field: 'reason' })
    expect((await t.post(`/plans/${id}/cancel`, { reason: 'Moving away', doneBy: 'u-pat04' }))[1].status).toBe('Cancelled')
    expect([itemStatus(t, item), itemStatus(t, asked.id)]).toEqual(['Skipped', 'Declined'])
    expect(t.row('SELECT status FROM appointment WHERE id = ?', booked.id)).toEqual({ status: 'Cancelled' })
    expect(history(t, id).at(-1)).toMatchObject({ to_status: 'Cancelled', decided_by: 'u-pat04' })
  })

  it('rolls back: a failed history row leaves the items open', async () => {
    const t = api()
    const { id, item } = await draft(t)
    t.breakWritesTo('plan_decision')
    expect((await t.post(`/plans/${id}/cancel`, { reason: 'x' }))[0]).toBe(500)
    expect([planStatus(t, id), itemStatus(t, item)]).toEqual(['Draft', 'Proposed'])
  })
})

describe('a discount', () => {
  it('is one step, and a new one replaces the last', async () => {
    const t = api()
    const { id } = await draft(t)
    expect((await t.post(`/plans/${id}/discount`, { percent: 5, expiresOn: '2026-12-31', reason: 'Family' }))[0]).toBe(201)
    expect((await t.post(`/plans/${id}/discount`, { percent: 7.5, expiresOn: '2026-12-31', reason: 'Returning' }))[0]).toBe(201)
    expect((await t.get(`/plans/${id}`))[1].discount).toMatchObject({ percent: 7.5 })
    expect((await t.post(`/plans/${id}/discount`, { percent: 5, expiresOn: '2026-09-01', reason: 'Late' }))[1].error)
      .toMatchObject({ code: 'DISCOUNT_ALREADY_EXPIRED', field: 'expiresOn' })
  })
})
