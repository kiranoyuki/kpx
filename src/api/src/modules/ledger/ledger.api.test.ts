/* eslint-disable @typescript-eslint/no-explicit-any -- a JSON answer; the assertions are its type */
/** "Sổ ghi nhận": who is written on what, and "Sửa người". */

import { describe, expect, it } from 'vitest'

import { useManagerApi } from '../../../test/helpers/manager.js'
import { FixedClock } from '../../shared/clock.js'
import { ENTRY_KINDS } from './ledger.repository.js'

const api = useManagerApi()

describe('GET /ledger', () => {
  it('filters by role, person, patient and plan, newest first', async () => {
    const t = api()
    const [, all] = await t.get('/ledger?limit=200')
    expect(all.entries.length).toBeGreaterThan(20)
    const times = all.entries.map((e: any) => e.at)
    expect(times).toEqual([...times].sort().reverse())
    const [, doctors] = await t.get('/ledger?role=Doctor&limit=200')
    expect(doctors.entries.every((e: any) => e.people.some((p: any) => p.role === 'Doctor'))).toBe(true)
    const [, one] = await t.get('/ledger?byUserId=u-rec01&limit=200')
    expect(one.entries.length > 0 && one.entries.every((e: any) => e.people.some((p: any) => p.userId === 'u-rec01'))).toBe(true)
    const [, plan] = await t.get('/ledger?planId=tp-03&limit=200')
    expect(plan.total).toBeGreaterThan(0)
    expect(plan.total).toBeLessThan(all.total)
  })

  it('decisions of one second are listed by when each was made', async () => {
    const clock = FixedClock('2026-09-04T10:00:00.000Z')
    const t = api({ clock })
    const [, { id: personId }] = await t.post('/patients', { fullName: 'One Second', phone: '0590000001' })
    const [, { id: planId }] = await t.post('/plans', { personId, doctorId: 'st-doc01', title: 'Ten', paymentMode: 'PerSession' })
    const reasons = Array.from({ length: 10 }, (_, i) => `Mistake ${String(i)}`)
    for (const reason of reasons) {
      const [, item] = await t.post(`/plans/${planId}/procedures`, { serviceCategoryId: 'sc-01' })
      const [status] = await t.post(`/procedures/${item.id}/decisions`, { fromStatus: item.status ?? 'Proposed', toStatus: 'Declined', decidedBy: 'st-doc01', reason })
      expect(status).toBe(201)
      clock.advance(5)
    }
    const [, { entries }] = await t.get(`/ledger?planId=${planId}`)
    expect(entries.map((e: any) => e.reason).filter((r: string | null) => r?.startsWith('Mistake'))).toEqual([...reasons].reverse())
  })

  it('entries of every kind made in one second are listed by when each was made', async () => {
    const clock = FixedClock('2026-09-04T10:00:00.000Z')
    const t = api({ clock })
    const send = async (path: string, payload: object = {}, key?: string) => {
      const [status, body] = await t.post(path, payload, key)
      expect([path, status < 300 ? 'done' : body]).toEqual([path, 'done'])
      return body
    }
    const read = async (): Promise<any[]> => (await t.get('/ledger?limit=200'))[1].entries
    const step = new Map((await read()).map((e) => [`${e.kind} ${e.entryId}`, 0]))
    let n = 0
    /** One press, five milliseconds after the one before, and which entries it wrote. */
    const press = async (...sent: Parameters<typeof send>) => {
      clock.advance(5)
      n += 1
      const body = await send(...sent)
      for (const e of await read()) if (!step.has(`${e.kind} ${e.entryId}`)) step.set(`${e.kind} ${e.entryId}`, n)
      return body
    }

    const order = await press('/lab-orders', { planId: 'tp-03', procedureIds: ['pr-08'], labName: 'Labo A', sentOn: '2026-09-01', dueOn: '2026-09-04' })
    const visit = await press('/visits', { personId: 'u-pat01', reason: 'Check' })
    const deposit = await press('/patients/u-pat03/deposits', { amountVnd: 1_000_000, method: 'Cash', planId: 'tp-03' }, 'd-1')
    await press(`/lab-orders/${order.id}/receive`, { returnedOn: '2026-09-04' })
    await press(`/visits/${visit.id}/seat`, { chairId: 'ch-02', doctorUserId: 'u-doc01' })
    await press(`/deposits/${deposit.id}/allocations`, { invoiceLineId: 'il-08', amountVnd: 100_000 }, 'u-1')
    const booked = await press('/appointments', { personId: 'u-pat01', doctorId: 'st-doc01', chairId: 'ch-02', durationMinutes: 30, date: '2026-09-10', time: '09:00' })
    await press(`/lab-orders/${order.id}/fit`, { fittedOn: '2026-09-04' })
    await press('/invoices/inv-05/payments', { amountVnd: 100_000, method: 'Cash', timing: 'PostChair' }, 'p-1')
    await press(`/visits/${visit.id}/leave-chair`, { note: 'Done.' })
    await press('/inventory-items/it-comp-a2/batches', { lotNumber: 'L-1', expiryDate: '2028-01-31', quantity: 1, unitCostVnd: 95_000 })
    await press('/procedures/pr-07/session-records', { performedBy: 'st-doc01' })
    await press(`/appointments/${booked.id}/cancel`, { expectedScheduledAt: booked.scheduledAt, expectedChairId: 'ch-02', reason: 'Travelling' })
    await press('/plans', { personId: 'u-pat01', doctorId: 'st-doc01', title: 'Next', paymentMode: 'PerSession' })
    await press('/follow-up-tasks/ft-02/attempts', { channel: 'Phone', outcome: 'NoAnswer', nextDate: '2026-09-05', nextTime: '10:00' })
    await press(`/visits/${visit.id}/close`)

    const made = (await read()).filter((e) => step.get(`${e.kind} ${e.entryId}`) !== 0)
    expect(new Set(made.map((e) => e.at)).size).toBe(1)
    const steps = made.map((e) => step.get(`${e.kind} ${e.entryId}`) ?? 0)
    expect(steps).toEqual([...steps].sort((a, b) => b - a))
    // A kind added to the ledger later has to be given its full time, and a press here.
    expect([...new Set(made.map((e) => e.kind))].sort()).toEqual(ENTRY_KINDS.filter((k) => k !== 'SessionAssistant').sort())
  })
})

describe('POST /ledger/corrections', () => {
  const latest = async (t: ReturnType<typeof api>) => (await t.get('/ledger?planId=tp-01&limit=200'))[1].entries.find((e: any) => e.kind === 'Procedure')

  it('shows the right person and keeps the old one on record; the entry itself is not rewritten', async () => {
    const t = api()
    const entry = await latest(t)
    const stored = t.row('SELECT decided_by FROM procedure_decision WHERE id = ?', entry.entryId)
    const nowBy = entry.people[0].userId === 'u-doc04' ? 'u-doc01' : 'u-doc04'
    const [status, body] = await t.post('/ledger/corrections', { entryKind: 'Procedure', entryId: entry.entryId, nowBy, reason: 'Wrong doctor' })
    expect([status, body]).toEqual([201, expect.objectContaining({ wasBy: entry.people[0].userId, nowBy, commissionKept: false })])
    const after = (await t.get('/ledger?planId=tp-01&limit=200'))[1].entries.find((e: any) => e.entryId === entry.entryId)
    expect(after.people[0].userId).toBe(nowBy)
    expect(t.row('SELECT decided_by FROM procedure_decision WHERE id = ?', entry.entryId)).toEqual(stored)
  })

  it('refuses the same person, an unknown person and an unknown entry', async () => {
    const t = api()
    const entry = await latest(t)
    const send = (over: object) => t.post('/ledger/corrections', { entryKind: 'Procedure', entryId: entry.entryId, nowBy: entry.people[0].userId, ...over })
    expect((await send({}))[1].error.code).toBe('ATTRIBUTION_UNCHANGED')
    expect((await send({ nowBy: 'u-nobody' }))[1].error).toMatchObject({ code: 'REFERENCED_ROW_MISSING', field: 'nowBy' })
    expect((await send({ entryId: 'nope' }))[0]).toBe(404)
  })

  it('a session moves with its commission still to be earned; commission already earned stays', async () => {
    const t = api()
    await t.post('/procedures/pr-13/session-records', { performedBy: 'st-doc01' })
    const fresh = t.row("SELECT id FROM procedure_session WHERE procedure_id = 'pr-13'").id
    const [status, moved] = await t.post('/ledger/corrections', { entryKind: 'Session', entryId: fresh, nowBy: 'u-doc04' })
    expect([status, moved.commissionKept]).toEqual([201, false])
    expect(t.row('SELECT performed_by FROM procedure_session WHERE id = ?', fresh)).toEqual({ performed_by: 'st-doc04' })
    expect(t.rows("SELECT action FROM clinical_entry_log WHERE entity_id = ? AND action = 'Corrected'", fresh)).toHaveLength(1)
    const paid = t.row("SELECT session_id AS id FROM commission_entry WHERE session_id IS NOT NULL LIMIT 1").id
    const by = t.row('SELECT s.performed_by, p.user_id FROM procedure_session s JOIN staff_profile p ON p.id = s.performed_by WHERE s.id = ?', paid)
    const [, kept] = await t.post('/ledger/corrections', { entryKind: 'Session', entryId: paid, nowBy: by.user_id === 'u-doc04' ? 'u-doc01' : 'u-doc04' })
    expect(kept.commissionKept).toBe(true)
    expect(t.row('SELECT performed_by FROM procedure_session WHERE id = ?', paid)).toEqual({ performed_by: by.performed_by })
  })

  it('rolls back: a failed correction row leaves the session\'s doctor alone', async () => {
    const t = api()
    await t.post('/procedures/pr-13/session-records', { performedBy: 'st-doc01' })
    const id = t.row("SELECT id FROM procedure_session WHERE procedure_id = 'pr-13'").id
    t.breakWritesTo('attribution_correction')
    expect((await t.post('/ledger/corrections', { entryKind: 'Session', entryId: id, nowBy: 'u-doc04' }))[0]).toBe(500)
    expect(t.row('SELECT performed_by FROM procedure_session WHERE id = ?', id)).toEqual({ performed_by: 'st-doc01' })
  })
})
