/**
 * Pay runs and commission settlement (slice S19.2) on the use cases. Codes only (§8).
 *
 * Seed facts (`0809`): August is paid for everyone (pay-2608-*). September
 * has no runs yet, and its entries are pending: the assistant (`st-ast01`)
 * has ce-08, ce-10, ce-12 and ce-14, 320,000 in all; Dr Minh (`st-doc01`)
 * has ce-13, 360,000. The test clock is 2026-09-04.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds } from '../../shared/ids.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { recordCommissionEntry, type EntryToRecord } from '../commission/record-entry.js'
import { settleEntry } from '../commission/settle-entry.js'
import { earnSessionCommission } from '../commission/earn-session-commission.js'
import { toInstant } from '../../shared/time.js'
import { openPayrollRun } from './open-payroll-run.js'

const open: TestDatabase[] = []
afterEach(() => {
  for (const db of open.splice(0)) db.close()
})
function database(): TestDatabase {
  const db = createTestDatabase()
  open.push(db)
  return db
}
const run = (db: TestDatabase, staffId: string, month: string, id = `pay-${staffId}-${month}`) =>
  openPayrollRun({ input: { staffId, month }, tx: db.tx, ids: SeqIds(id) })
const status = (db: TestDatabase, entryId: string) =>
  db.sqlite.prepare('SELECT status, payroll_record_id AS record FROM commission_entry WHERE id = ?').get(entryId) as { status: string; record: string | null }

function refusal(fn: () => unknown): string {
  try {
    fn()
  } catch (error) {
    if (AppError.is(error)) return error.code
    throw error
  }
  throw new Error('expected a refusal, but the command succeeded')
}

describe('opening a pay run', () => {
  it("gathers the month's pending commission and totals it: the assistant's September is 320,000", () => {
    const db = database()
    const r = run(db, 'st-ast01', '2026-09')
    expect([r.periodStart, r.periodEnd, r.status]).toEqual(['2026-09-01', '2026-09-30', 'Draft'])
    expect(r.commission.map((e) => [e.id, e.amountVnd])).toEqual([['ce-08', 150_000], ['ce-10', 25_000], ['ce-12', 25_000], ['ce-14', 120_000]])
    // 540 + 480 minutes at 55,000/h, the 500,000 credit adj-02, and the commission; at-11 is still open, so not yet.
    expect([r.hoursWorked, r.basePayVnd, r.commissionVnd, r.creditsVnd, r.debitsVnd, r.netPayVnd]).toEqual([17, 935_000, 320_000, 500_000, 0, 1_755_000])
    expect(r.shifts.map((s) => s.id)).toEqual(['at-09', 'at-10'])
    expect(status(db, 'ce-14')).toEqual({ status: 'IncludedInPayroll', record: r.id })
  })

  it('takes only that staff member and that month: Dr Minh’s ce-13 stays pending, as does an October run’s empty gather', () => {
    const db = database()
    run(db, 'st-ast01', '2026-09')
    expect(status(db, 'ce-13').status).toBe('Pending')
    expect(run(db, 'st-ast01', '2026-10').commission).toEqual([])
  })

  it('rule 71: a period that overlaps one already recorded → PAYROLL_NO_OVERLAP', () => {
    const db = database()
    expect(refusal(() => run(db, 'st-doc01', '2026-08'))).toBe('PAYROLL_NO_OVERLAP')
    run(db, 'st-doc01', '2026-09')
    expect(refusal(() => run(db, 'st-doc01', '2026-09', 'again'))).toBe('PAYROLL_NO_OVERLAP')
  })

  it('an unknown staff member → NOT_FOUND', () => {
    expect(refusal(() => run(database(), 'st-nope', '2026-09'))).toBe('NOT_FOUND')
  })

  it('rollback: a settlement that fails undoes the run — no record, every entry still pending', () => {
    const db = database()
    db.sqlite.exec("CREATE TEMP TRIGGER fail_ce14 BEFORE UPDATE ON commission_entry WHEN OLD.id = 'ce-14' BEGIN SELECT RAISE(ABORT, 'forced'); END")
    expect(() => run(db, 'st-ast01', '2026-09')).toThrow()
    expect(db.sqlite.prepare("SELECT count(*) AS n FROM payroll_record WHERE period_start = '2026-09-01'").get()).toEqual({ n: 0 })
    expect(status(db, 'ce-08').status).toBe('Pending')
  })

  it('an entry earned while the run is a draft joins it as it is written, and the totals follow', () => {
    const db = database()
    const r = run(db, 'st-doc01', '2026-09')
    db.sqlite.prepare("INSERT INTO procedure_session (id, procedure_id, session_number, status, performed_by, completed_at, billable_amount) VALUES ('ps-new', 'pr-07', 2, 'Completed', 'st-doc01', '2026-09-04 03:00:00', 1000000)").run()
    db.sqlite.prepare("INSERT INTO invoice (id, treatment_plan_id, patient_id, status, invoice_serial, invoice_number, issued_at) VALUES ('inv-x', 'tp-03', 'pp-03', 'Issued', '1C26TAA', '0000098', '2026-09-04 03:00:00')").run()
    db.sqlite.prepare("INSERT INTO invoice_line (id, invoice_id, session_id, description, unit_price, quantity, discount_amount, vat_rate, vat_amount, line_total) VALUES ('il-x', 'inv-x', 'ps-new', 'RCT review', 1000000, 1, 0, 0, 0, 1000000)").run()
    const [earned] = db.tx.write((t) => earnSessionCommission(t, { sessionId: 'ps-new', at: toInstant(TEST_NOW), ids: SeqIds('ce-new') }))
    expect(status(db, earned?.id ?? '')).toEqual({ status: 'IncludedInPayroll', record: r.id })
    expect(db.sqlite.prepare('SELECT commission_total AS c, net_pay AS n FROM payroll_record WHERE id = ?').get(r.id)).toEqual({ c: 510_000, n: 40_000_000 + 510_000 - 1_500_000 })
  })
})

describe('settling — one refusal per rule', () => {
  const entry13 = { id: 'ce-13', staffId: 'st-doc01', earnedAt: '2026-09-03 03:35:00' }

  it('64: into another staff member’s record → CE_SETTLES_INTO_OWN_RECORD_ON_UPDATE', () => {
    const db = database()
    const r = run(db, 'st-ast01', '2026-09')
    const record = { id: r.id, staff_id: 'st-ast01', period_start: r.periodStart, period_end: r.periodEnd }
    expect(refusal(() => db.tx.write((t) => settleEntry(t, entry13, record)))).toBe('CE_SETTLES_INTO_OWN_RECORD_ON_UPDATE')
  })

  it('65: into a period it was not earned in → CE_SETTLES_WITHIN_PERIOD_ON_UPDATE', () => {
    const db = database()
    const august = { id: 'pay-2608-doc01', staff_id: 'st-doc01', period_start: '2026-08-01', period_end: '2026-08-31' }
    expect(refusal(() => db.tx.write((t) => settleEntry(t, entry13, august)))).toBe('CE_SETTLES_WITHIN_PERIOD_ON_UPDATE')
  })

  // Written straight into a record: Dr Minh on ps-09 at 15%, with ce-13 out of the way.
  const good: EntryToRecord = { id: 'ce-test', staffId: 'st-doc01', sessionId: 'ps-09', ruleId: 'cr-01', baseVnd: 2_400_000, amountVnd: 360_000, earnedAt: TEST_NOW }
  it.each([
    ['62 another staff member’s record', 'st-ast01', 'CE_SETTLES_INTO_OWN_RECORD'],
    ['63 a record whose period does not cover the day', 'st-doc01:2026-10', 'CE_SETTLES_WITHIN_PERIOD'],
  ])('rule %s → %s', (_name, target, code) => {
    const db = database()
    db.sqlite.prepare("DELETE FROM commission_entry WHERE id = 'ce-13'").run()
    const [staffId, month] = target.split(':') as [string, string | undefined]
    const r = run(db, staffId, month ?? '2026-09')
    expect(refusal(() => db.tx.write((t) => recordCommissionEntry(t, { ...good, payrollRecordId: r.id })))).toBe(code)
  })

  it('a good settlement on write lands in the record', () => {
    const db = database()
    db.sqlite.prepare("DELETE FROM commission_entry WHERE id = 'ce-13'").run()
    const r = run(db, 'st-doc01', '2026-09')
    db.tx.write((t) => recordCommissionEntry(t, { ...good, payrollRecordId: r.id }))
    expect(status(db, 'ce-test')).toEqual({ status: 'IncludedInPayroll', record: r.id })
  })
})
