/** The plan's life as the manager records it: items, the patient's answer, bookings, discount, complete, cancel. */

import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { useManagerApi, type ManagerApi } from '../../../test/helpers/manager.js'

const api = useManagerApi()

async function draft(t: ManagerApi, special = false): Promise<{ id: string; item: string }> {
  const [, plan] = await t.post('/plans', { personId: 'u-pat04', doctorId: 'st-doc01', title: 'Test plan', paymentMode: 'PerSession' })
  const [status, item] = await t.post(`/plans/${plan.id}/procedures`, special
    ? { serviceCategoryId: 'sc-08', materialOptionId: 'mo-orth-cer', plannedSessions: 1, clinicalJustification: 'Class II malocclusion.' }
    : { serviceCategoryId: 'sc-01', plannedSessions: 1 })
  expect(status).toBe(201)
  return { id: plan.id, item: item.id }
}
const planStatus = (t: ManagerApi, id: string) => t.row('SELECT status FROM treatment_plan WHERE id = ?', id).status
const itemStatus = (t: ManagerApi, id: string) => t.row('SELECT status FROM treatment_procedure WHERE id = ?', id).status
const history = (t: ManagerApi, id: string) =>
  t.rows('SELECT from_status, to_status, decided_by FROM plan_decision WHERE treatment_plan_id = ? ORDER BY decided_at, rowid', id)

const agree = (t: ManagerApi, id: string, items: string[], more: object = {}) =>
  t.post(`/plans/${id}/acceptances`, { procedureIds: items, doneBy: 'u-pat04', ...more })
const proposals = (t: ManagerApi, id: string) =>
  t.rows('SELECT status, clinical_justification, reviewed_by FROM special_procedure_proposal WHERE treatment_plan_id = ?', id)
/** A plan as the dropped approval step could leave it: parked, its special service not justified. */
async function parked(t: ManagerApi): Promise<{ id: string; item: string }> {
  const made = await draft(t, true)
  t.db.sqlite.prepare('DELETE FROM special_procedure_proposal WHERE treatment_plan_id = ?').run(made.id)
  t.db.sqlite.prepare("UPDATE treatment_plan SET status = 'PendingApproval' WHERE id = ?").run(made.id)
  return made
}

describe('starting a plan', () => {
  it('the patient\'s first yes starts it, as the patient\'s decision; the next one does not start it again', async () => {
    const t = api()
    const { id, item } = await draft(t)
    const [, second] = await t.post(`/plans/${id}/procedures`, { serviceCategoryId: 'sc-02', plannedSessions: 1 })
    expect((await t.get(`/plans/${id}`))[1].next).toMatchObject({ kind: 'AskPatient', itemId: item })
    const [status] = await t.post(`/procedures/${item}/decisions`, { fromStatus: 'Proposed', toStatus: 'Accepted', doneBy: 'u-pat04' })
    expect([status, planStatus(t, id)]).toEqual([201, 'Active'])
    await agree(t, id, [second.id])
    expect(history(t, id).slice(1)).toEqual([{ from_status: 'Draft', to_status: 'Active', decided_by: 'u-pat04' }])
  })

  it('a no does not start it', async () => {
    const t = api()
    const { id, item } = await draft(t)
    await t.post(`/procedures/${item}/decisions`, { fromStatus: 'Proposed', toStatus: 'Declined', reason: 'Later', doneBy: 'u-pat04' })
    expect(planStatus(t, id)).toBe('Draft')
    expect((await t.get(`/plans/${id}`))[1].next).toMatchObject({ kind: 'AddItems' })
  })

  it.each(['start', 'hold', 'return'])('there is no approval step: /%s is gone', async (move) => {
    expect((await api().post(`/plans/tp-02/${move}`, { reason: 'x' }))[0]).toBe(404)
  })

  it('a special item needs the doctor\'s justification to be added, once per plan', async () => {
    const t = api()
    const [, plan] = await t.post('/plans', { personId: 'u-pat04', doctorId: 'st-doc01', title: 'Braces', paymentMode: 'PerSession' })
    const braces = { serviceCategoryId: 'sc-08', materialOptionId: 'mo-orth-cer', plannedSessions: 1 }
    const [refused, error] = await t.post(`/plans/${plan.id}/procedures`, braces)
    expect([refused, error.error]).toEqual([422, expect.objectContaining({ code: 'PLAN_SPECIAL_JUSTIFICATION_REQUIRED', field: 'clinicalJustification' })])
    expect(t.rows('SELECT id FROM treatment_procedure WHERE treatment_plan_id = ?', plan.id)).toEqual([])
    expect((await t.post(`/plans/${plan.id}/procedures`, { ...braces, clinicalJustification: 'Class II malocclusion.' }))[0]).toBe(201)
    expect((await t.post(`/plans/${plan.id}/procedures`, braces))[0]).toBe(201)
    const filed = { status: 'Approved', clinical_justification: 'Class II malocclusion.', reviewed_by: 'u-mgr01' }
    expect(proposals(t, plan.id)).toEqual([filed, filed])
  })

  it('one added before that rule is justified when the patient agrees to it', async () => {
    const t = api()
    const { id, item } = await parked(t)
    expect((await agree(t, id, [item]))[1].error).toMatchObject({ code: 'PLAN_SPECIAL_JUSTIFICATION_REQUIRED', field: 'clinicalJustification' })
    expect([planStatus(t, id), itemStatus(t, item)]).toEqual(['PendingApproval', 'Proposed'])
    expect((await agree(t, id, [item], { clinicalJustification: 'Crowding.' }))[0]).toBe(201)
    expect(planStatus(t, id)).toBe('Active')
    expect(proposals(t, id)).toEqual([{ status: 'Approved', clinical_justification: 'Crowding.', reviewed_by: 'u-mgr01' }])
  })

  it('rolls back: a failed history row leaves the plan and the item unanswered', async () => {
    const t = api()
    const { id, item } = await draft(t)
    t.breakWritesTo('plan_decision')
    expect((await agree(t, id, [item]))[0]).toBe(500)
    expect([planStatus(t, id), itemStatus(t, item)]).toEqual(['Draft', 'Proposed'])
  })
})

describe('the one-time fix for plans from before (db/upgrades)', () => {
  const fix = readFileSync(new URL('../../../../../db/upgrades/2026-12-23-patient-decides.sql', import.meta.url), 'utf8')

  it('starts what the patient had agreed to, unparks the rest, adds history, and does nothing the second time', async () => {
    const t = api()
    const waiting = await parked(t)
    const agreed = await draft(t)
    await agree(t, agreed.id, [agreed.item])
    t.db.sqlite.prepare("DELETE FROM plan_decision WHERE treatment_plan_id = ? AND to_status = 'Active'").run(agreed.id)
    t.db.sqlite.prepare("UPDATE treatment_plan SET status = 'Draft' WHERE id = ?").run(agreed.id)
    const untouched = await draft(t)
    const count = () => t.row('SELECT count(*) AS n FROM plan_decision').n
    const before = count()

    t.db.sqlite.exec(fix)
    expect([waiting, agreed, untouched].map((p) => planStatus(t, p.id))).toEqual(['Draft', 'Active', 'Draft'])
    expect(history(t, agreed.id).at(-1)).toEqual({ from_status: 'Draft', to_status: 'Active', decided_by: 'u-mgr01' })
    expect(count()).toBe(before + 2)
    t.db.sqlite.exec(fix)
    expect(count()).toBe(before + 2)
  })
})

describe('items', () => {
  it('several teeth become one item each, added together or not at all', async () => {
    const t = api()
    const { id } = await draft(t)
    const filling = (toothCode: string, surfaces: string) => ({ serviceCategoryId: 'sc-03', materialOptionId: 'mo-fill-std', teeth: [{ toothCode, surfaces }] })
    const teeth = () => t.rows(`SELECT pt.tooth_code, pt.surfaces FROM procedure_tooth pt JOIN treatment_procedure pr ON pr.id = pt.procedure_id
      WHERE pr.treatment_plan_id = ? ORDER BY pr.sequence`, id)
    const count = () => t.row('SELECT count(*) AS n FROM treatment_procedure WHERE treatment_plan_id = ?', id).n
    const before = count()

    // 47 has no incisal edge: the good one before it goes too.
    const [refused, error] = await t.post(`/plans/${id}/procedure-batches`, { procedures: [filling('46', 'MO'), filling('47', 'I')] })
    expect([refused, error.error.code, count()]).toEqual([422, 'PROC_TOOTH_SURFACES_INVALID', before])

    const [status, made] = await t.post(`/plans/${id}/procedure-batches`, { procedures: [filling('46', 'MO'), filling('47', 'O')] })
    expect([status, made.procedures.length]).toEqual([201, 2])
    expect(teeth()).toEqual([{ tooth_code: '46', surfaces: 'MO' }, { tooth_code: '47', surfaces: 'O' }])

    t.breakWritesTo('procedure_decision')
    expect((await t.post(`/plans/${id}/procedure-batches`, { procedures: [filling('36', 'O')] }))[0]).toBe(500)
    expect(count()).toBe(before + 2)
  })

  it('several special items share the one justification', async () => {
    const t = api()
    const [, plan] = await t.post('/plans', { personId: 'u-pat04', doctorId: 'st-doc01', title: 'Two implants', paymentMode: 'PerSession' })
    const implant = (toothCode: string) => ({ serviceCategoryId: 'sc-07', materialOptionId: 'mo-impl-oss', teeth: [{ toothCode }], clinicalJustification: 'Both missing.' })
    expect((await t.post(`/plans/${plan.id}/procedure-batches`, { procedures: [implant('36'), implant('46')] }))[0]).toBe(201)
    expect(proposals(t, plan.id).map((p) => p.clinical_justification)).toEqual(['Both missing.', 'Both missing.'])
  })

  it('the patient agrees to several at once, written down as the patient\'s decision', async () => {
    const t = api()
    const { id, item } = await draft(t)
    const [, second] = await t.post(`/plans/${id}/procedures`, { serviceCategoryId: 'sc-02', plannedSessions: 1 })
    expect((await t.post(`/plans/${id}/acceptances`, { procedureIds: [item, second.id], doneBy: 'u-pat04' }))[0]).toBe(201)
    expect([itemStatus(t, item), itemStatus(t, second.id)]).toEqual(['Accepted', 'Accepted'])
    expect(t.row("SELECT decided_by FROM procedure_decision WHERE procedure_id = ? AND to_status = 'Accepted'", item)).toEqual({ decided_by: 'u-pat04' })
    expect(history(t, id).slice(1)).toEqual([{ from_status: 'Draft', to_status: 'Active', decided_by: 'u-pat04' }])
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

  it.each([
    ['booking it', 'appointments', slot], ['starting it', 'sessions', {}], ['recording it', 'session-records', { progressNote: 'Brackets on.' }],
  ])('a special item agreed to before it had to be justified is asked for it when %s', async (_, path, body) => {
    const t = api()
    const { id, item } = await draft(t, true)
    await agree(t, id, [item])
    t.db.sqlite.prepare('DELETE FROM special_procedure_proposal WHERE treatment_plan_id = ?').run(id)
    const [refused, error] = await t.post(`/procedures/${item}/${path}`, body)
    expect([refused, error.error]).toEqual([422, expect.objectContaining({ code: 'PLAN_SPECIAL_JUSTIFICATION_REQUIRED', field: 'clinicalJustification' })])
    expect([itemStatus(t, item), proposals(t, id)]).toEqual(['Accepted', []])
    expect((await t.post(`/procedures/${item}/${path}`, { ...body, clinicalJustification: 'Crowding.' }))[0]).toBe(201)
    expect(proposals(t, id)).toEqual([{ status: 'Approved', clinical_justification: 'Crowding.', reviewed_by: 'u-mgr01' }])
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

  it('nobody helped, also when the session was opened with a name; left out, the name stays', async () => {
    const t = api()
    const saved = async (body: object) => {
      const [status] = await t.post('/procedures/pr-08/sessions', { performedBy: 'st-doc01', assistantId: 'st-ast01' })
      expect(status).toBe(201)
      const [, session] = await t.post('/procedures/pr-08/session-records', { progressNote: 'Done.', ...body })
      return t.row('SELECT status, performed_by, assistant_id FROM procedure_session WHERE id = ?', session.id)
    }
    expect(await saved({ assistantId: null })).toEqual({ status: 'Completed', performed_by: 'st-doc01', assistant_id: null })
    expect(await saved({})).toEqual({ status: 'Completed', performed_by: 'st-doc01', assistant_id: 'st-ast01' })
  })

  it('SESSION_ALREADY_RECORDED: the session a screen still shows as next is not written down twice', async () => {
    const t = api()
    const save = async () => { const [status, body] = await t.post('/procedures/pr-08/session-records', { progressNote: 'Done.', sessionsDone: 0 }); return [status, body.error?.code, body.error?.field] }
    const sessions = () => t.row("SELECT count(*) AS n FROM procedure_session WHERE procedure_id = 'pr-08' AND status = 'Completed'").n
    expect(await save()).toEqual([201, undefined, undefined])
    expect(await save()).toEqual([409, 'SESSION_ALREADY_RECORDED', 'sessionsDone'])
    expect(sessions()).toBe(1)
  })

  it('nobody named: the plan\'s doctor, never a refusal', async () => {
    const t = api()
    const { id, item } = await draft(t)
    await t.post(`/plans/${id}/acceptances`, { procedureIds: [item] })
    expect((await t.post(`/procedures/${item}/session-records`))[0]).toBe(201)
    expect(t.row('SELECT performed_by FROM procedure_session WHERE procedure_id = ?', item)).toEqual({ performed_by: 'st-doc01' })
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
    expect((await t.post(`/plans/${id}/complete`))[1].error.code).toBe('PLAN_ILLEGAL_TRANSITION')
    await agree(t, id, [item])
    expect((await t.post(`/plans/${id}/complete`))[1].error.code).toBe('PLAN_HAS_OPEN_WORK')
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
