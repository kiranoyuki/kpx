/**
 * Receptionist bounties and the KPI (slice S20.3). Codes only (§8).
 *
 * Seed facts: Phạm Thị Ngọc (`u-pat03`, pp-03) was registered by the desk
 * (`u-rec01` = `st-rec01`) in July and has never closed a visit. Her walk-in
 * `v-06` is at Checkout, with the chair's ticket h-08 pending and 660,000
 * still owed. cr-05 pays 100,000 per new patient's first visit, and cr-06
 * pays 50,000 per completed follow-up booking. September already holds one
 * follow-up bounty: rpl-03 (ce-15, 50,000). The test clock is 2026-09-04.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds } from '../../shared/ids.js'
import { toInstant, toLocalDate, toLocalTime } from '../../shared/time.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { creditReception, logReceptionistPerformance, type Bounty } from '../commission/reception-bounty.js'
import { bookAppointment } from '../scheduling/book-appointment.js'
import { acceptHandover } from '../visits/accept-handover.js'
import { closeVisit } from '../visits/close-visit.js'
import { openFollowUpTask } from '../visits/open-follow-up-task.js'
import { getReceptionistKpi } from './get-receptionist-kpi.js'
import { openPayrollRun } from './open-payroll-run.js'

const clock = FixedClock(TEST_NOW)
const open: TestDatabase[] = []
afterEach(() => {
  for (const db of open.splice(0)) db.close()
})
function database(): TestDatabase {
  const db = createTestDatabase()
  open.push(db)
  return db
}

/** Make v-06 the visit a follow-up booking brought her back for, booked by `bookedBy`. */
function asFollowUp(db: TestDatabase, bookedBy: string): void {
  db.sqlite.prepare(`INSERT INTO appointment (id, person_id, doctor_id, chair_id, scheduled_at, duration_minutes, type, status, booking_channel, followed_up_by, created_by, created_at)
    VALUES ('ap-fu', 'u-pat03', 'st-doc01', 'ch-01', '2026-09-03 09:00:00', 30, 'Followup', 'Scheduled', 'FrontDesk', ?, 'u-rec01', '2026-08-28 02:00:00')`).run(bookedBy)
  db.sqlite.prepare("UPDATE visit SET source = 'Booked', appointment_id = 'ap-fu' WHERE id = 'v-06'").run()
}

/** The desk takes the chair's ticket, puts the 660,000 on a payment follow-up, and closes v-06. */
function closeV06(db: TestDatabase, ids = SeqIds('rpl-new')) {
  acceptHandover({ handoverId: 'h-08', tx: db.tx, clock, staffId: 'u-rec01' })
  openFollowUpTask({
    input: { visitId: 'v-06', personId: null, source: 'VisitClose', taskType: 'PaymentFollowUp', title: 'Collect the rest', instructions: null, ownerId: 'u-rec01', dueDate: toLocalDate('2026-09-07'), dueTime: toLocalTime('09:00') },
    tx: db.tx, clock, ids: SeqIds('ft-new'), staffId: 'u-rec01',
  })
  return closeVisit({ visitId: 'v-06', tx: db.tx, clock, ids, staffId: 'u-rec01' })
}
const bounties = (db: TestDatabase) =>
  db.sqlite.prepare("SELECT l.event_type AS event, l.receptionist_id AS staff, ce.commission_rule_id AS rule, ce.amount FROM receptionist_performance_log l JOIN commission_entry ce ON ce.performance_log_id = l.id WHERE l.id LIKE 'rpl-new%' ORDER BY l.event_type").all()

function refusal(fn: () => unknown): string {
  try {
    fn()
  } catch (error) {
    if (AppError.is(error)) return error.code
    throw error
  }
  throw new Error('expected a refusal, but the command succeeded')
}

describe('closing a visit earns the desk its bounties', () => {
  it('Ngọc’s first visit closes: the receptionist who registered her earns 100,000', () => {
    const db = database()
    closeV06(db)
    expect(bounties(db)).toEqual([{ event: 'NewPatientRegistered', staff: 'st-rec01', rule: 'cr-05', amount: 100_000 }])
  })

  it('and when a follow-up they booked brought her back, 50,000 more', () => {
    const db = database()
    asFollowUp(db, 'u-rec01')
    closeV06(db)
    expect(bounties(db)).toEqual([
      { event: 'NewPatientRegistered', staff: 'st-rec01', rule: 'cr-05', amount: 100_000 },
      { event: 'SuccessfulFollowUp', staff: 'st-rec01', rule: 'cr-06', amount: 50_000 },
    ])
  })

  it('a follow-up booked by a doctor earns no bounty, and the visit still closes', () => {
    const db = database()
    asFollowUp(db, 'u-doc01')
    expect(closeV06(db).status).toBe('Closed')
    expect(bounties(db).map((b) => (b as { event: string }).event)).toEqual(['NewPatientRegistered'])
  })

  it('once only: a second visit is not a first visit, and the same follow-up is not paid twice', () => {
    const db = database()
    asFollowUp(db, 'u-rec01')
    closeV06(db)
    const again = db.tx.write((t) => creditReception(t, { visitId: 'v-06', at: toInstant(TEST_NOW), ids: SeqIds('rpl-again') }))
    expect(again).toEqual([])
    expect(db.tx.write((t) => creditReception(t, { visitId: 'v-07', at: toInstant(TEST_NOW), ids: SeqIds('rpl-v07') }))).toEqual([])
  })

  it('a draft run already open for the receptionist takes the bounty as it is written', () => {
    const db = database()
    const run = openPayrollRun({ input: { staffId: 'st-rec01', month: '2026-09' }, tx: db.tx, ids: SeqIds('pay-rec') })
    expect(run.commissionVnd).toBe(50_000)
    closeV06(db)
    expect(db.sqlite.prepare('SELECT commission_total AS c FROM payroll_record WHERE id = ?').get(run.id)).toEqual({ c: 150_000 })
  })

  it('rollback: a bounty that cannot be written undoes the close — the visit stays at Checkout', () => {
    const db = database()
    expect(() => closeV06(db, { next: () => 'rpl-01' })).toThrow()
    expect(db.sqlite.prepare("SELECT status FROM visit WHERE id = 'v-06'").get()).toEqual({ status: 'Checkout' })
  })
})

describe('logging a bounty — one refusal per rule', () => {
  const good: Bounty = {
    logId: 'rpl-t', entryId: 'ce-t', receptionistId: 'st-rec01', eventType: 'NewPatientRegistered', patientId: 'pp-03',
    appointmentId: null, occurredAt: TEST_NOW, ruleId: 'cr-05', amountVnd: 100_000,
  }
  it.each([
    ['72 a doctor', { receptionistId: 'st-doc01' }, 'RPL_NOT_A_RECEPTIONIST'],
    ['53 an amount the rule does not pay', { amountVnd: 120_000 }, 'CE_AMOUNT_NOT_PER_RULE'],
    ['54 a rule not yet in force', { ruleId: 'cr-late' }, 'CE_RULE_NOT_YET_IN_FORCE'],
    ['56 the follow-up rule on a registration', { ruleId: 'cr-06', amountVnd: 50_000 }, 'CE_NOT_APPLICABLE_RULE'],
  ])('rule %s → %s', (_name, change, code) => {
    const db = database()
    db.sqlite.prepare("INSERT INTO commission_rule (id, role, event_type, commission_type, commission_value, effective_from, set_by) VALUES ('cr-late', 'Receptionist', 'NewPatientRegistered', 'FixedAmount', 100000, '2026-12-01', 'u-mgr01')").run()
    expect(refusal(() => db.tx.write((t) => logReceptionistPerformance(t, { ...good, ...change })))).toBe(code)
  })
})

describe('booking from a follow-up', () => {
  it('the desk marks a booking as coming from its follow-up contact: the booker is credited, and it counts as booked', () => {
    const db = database()
    const book = (fromFollowUp: boolean, time: string) =>
      bookAppointment({ input: { personId: 'u-pat03', doctorId: 'st-doc04', date: '2026-09-21', time, durationMinutes: 30, type: 'Followup', fromFollowUp }, tx: db.tx, clock, ids: SeqIds(`ap-${time}`), staffId: 'u-rec01' })
    const recalled = book(true, '09:00')
    const plain = book(false, '10:00')
    const by = (id: string) => (db.sqlite.prepare('SELECT followed_up_by AS f FROM appointment WHERE id = ?').get(id) as { f: string | null }).f
    expect([by(recalled.id), by(plain.id)]).toEqual(['u-rec01', null])
    expect(getReceptionistKpi({ tx: db.tx, month: '2026-09' }).find((k) => k.staff.id === 'st-rec01')?.followUpsBooked).toBe(3)
  })
})

describe('the receptionist KPI', () => {
  it('September: follow-ups booked and kept, registrations, first visits and bounties, per receptionist', () => {
    const db = database()
    asFollowUp(db, 'u-rec01')
    closeV06(db)
    const [desk] = getReceptionistKpi({ tx: db.tx, month: '2026-09' }).filter((k) => k.staff.id === 'st-rec01')
    expect(desk).toMatchObject({ followUpsCompleted: 2, firstVisitsCompleted: 1, bountiesVnd: 200_000 })
    // booked: the seed's ap-05 (not yet kept) and ap-06 (kept, rpl-03), and ap-fu here
    expect(desk?.followUpsBooked).toBe(3)
    expect(desk?.bounties.map((b) => [b.occurredOn, b.eventType, b.patient, b.amountVnd])).toEqual([
      ['2026-09-02', 'SuccessfulFollowUp', 'Lý Văn Hùng', 50_000],
      ['2026-09-04', 'NewPatientRegistered', 'Phạm Thị Ngọc', 100_000],
      ['2026-09-04', 'SuccessfulFollowUp', 'Phạm Thị Ngọc', 50_000],
    ])
  })
})
