/**
 * Gathering a whole pay run, and pay adjustments (slice S20.1). Codes only (§8).
 *
 * Seed facts (`0809`): the assistant (`st-ast01`) is hourly, 45,000 until
 * 15 August and 55,000 from the 16th. Their paid August run holds 63.5 hours
 * worth 3,252,500. In September they have worked at-09 (540 minutes) and
 * at-10 (480), and at-11 is still open. Two adjustments are pending: adj-01,
 * a 1,500,000 debit to Dr Minh (`st-doc01`, monthly 40,000,000), and adj-02,
 * a 500,000 credit to the assistant. Both were raised on 1 September. The test
 * clock is 2026-09-04.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds } from '../../shared/ids.js'
import { toLocalDate, toLocalTime } from '../../shared/time.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { correctShift, logShift } from '../attendance/log-shift.js'
import { regatherPayrollRun } from './get-payroll-runs.js'
import { openPayrollRun } from './open-payroll-run.js'
import { payPeriod, totalsOf } from './payroll.repository.js'
import { raiseAdjustment, type RaiseAdjustmentInput } from './raise-adjustment.js'
import { checkAdjustmentSettlement, settleAdjustment } from './settle-adjustment.js'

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
const run = (db: TestDatabase, staffId: string, month: string) => openPayrollRun({ input: { staffId, month }, tx: db.tx, ids: SeqIds(`pay-${staffId}-${month}`) })
let n = 0
const raise = (db: TestDatabase, input: Partial<RaiseAdjustmentInput> & { staffId: string }) =>
  raiseAdjustment({
    input: { direction: 'Credit', amountVnd: 200_000, reason: 'Covered a Sunday clinic.', relatedCommissionEntryId: null, relatedInvoiceId: null, relatedFailureId: null, ...input },
    tx: db.tx, clock, ids: SeqIds(`adj-t${String((n += 1))}`), actingUserId: 'u-acc01',
  })

function refusal(fn: () => unknown): string {
  try {
    fn()
  } catch (error) {
    if (AppError.is(error)) return error.code
    throw error
  }
  throw new Error('expected a refusal, but the command succeeded')
}

describe('what a run adds up to', () => {
  it('golden case: the paid August run recomputes to the seed — 63.5 hours, each day at its own rate, 3,252,500', () => {
    const db = database()
    const august = db.tx.read((t) => totalsOf(t, payPeriod(t, 'pay-2608-ast01') as NonNullable<ReturnType<typeof payPeriod>>))
    expect(august).toEqual({ hoursWorked: 63.5, basePayVnd: 3_252_500, commissionVnd: 60_000, creditsVnd: 0, debitsVnd: 0 })
  })

  it('a monthly salary is paid whole, and debits come off: Dr Minh’s September', () => {
    const r = run(database(), 'st-doc01', '2026-09')
    expect([r.basePayVnd, r.commissionVnd, r.debitsVnd, r.netPayVnd]).toEqual([40_000_000, 360_000, 1_500_000, 38_860_000])
    expect(r.adjustments.map((a) => [a.id, a.direction, a.amountVnd])).toEqual([['adj-01', 'Debit', 1_500_000]])
  })

  it('a shift logged after the run was opened joins it on re-gathering, and is then fixed (rule 49)', () => {
    const db = database()
    const r = run(db, 'st-ast01', '2026-09')
    const late = logShift({ input: { staffId: 'st-ast01', date: toLocalDate('2026-08-31'), clockIn: toLocalTime('08:00'), clockOut: toLocalTime('10:00'), totalMinutes: null, notes: null }, tx: db.tx, ids: SeqIds('at-late') })
    const sept = logShift({ input: { staffId: 'st-ast01', date: toLocalDate('2026-09-02'), clockIn: toLocalTime('17:00'), clockOut: toLocalTime('19:00'), totalMinutes: null, notes: 'From the paper sheet.' }, tx: db.tx, ids: SeqIds('at-sept') })
    const again = regatherPayrollRun({ tx: db.tx, id: r.id })
    expect(again.shifts.map((s) => s.id)).toEqual(['at-09', 'at-10', sept.id])
    expect([again.hoursWorked, again.basePayVnd, again.netPayVnd]).toEqual([19, 935_000 + 110_000, 1_755_000 + 110_000])
    expect(again.shifts.map((s) => s.id)).not.toContain(late.id)
    const correct = () => correctShift({ shiftId: sept.id, input: { date: toLocalDate('2026-09-02'), clockIn: toLocalTime('17:00'), clockOut: toLocalTime('20:00'), totalMinutes: null, reason: 'Stayed on.' }, tx: db.tx, actingUserId: 'u-acc01' })
    expect(refusal(correct)).toBe('ATT_LOCKED_ONCE_SETTLED')
  })

  it('rule 70: a paid run is not re-gathered → PAYROLL_LOCKED_ONCE_APPROVED', () => {
    expect(refusal(() => regatherPayrollRun({ tx: database().tx, id: 'pay-2608-ast01' }))).toBe('PAYROLL_LOCKED_ONCE_APPROVED')
  })
})

describe('raising an adjustment', () => {
  it('with no run open it waits, and the next run gathers it', () => {
    const db = database()
    const raised = raise(db, { staffId: 'st-doc04' })
    expect(raised.payRunId).toBeNull()
    const r = run(db, 'st-doc04', '2026-09')
    expect(r.adjustments.map((a) => a.id)).toEqual([raised.id])
    expect(r.creditsVnd).toBe(200_000)
  })

  it('with a draft run covering today it joins that run as it is written, and the totals follow', () => {
    const db = database()
    const r = run(db, 'st-ast01', '2026-09')
    const raised = raise(db, { staffId: 'st-ast01', direction: 'Debit', amountVnd: 100_000, reason: 'Lost a loupe.' })
    expect(raised.payRunId).toBe(r.id)
    expect(db.sqlite.prepare('SELECT total_debits AS d, net_pay AS n FROM payroll_record WHERE id = ?').get(r.id)).toEqual({ d: 100_000, n: 1_755_000 - 100_000 })
  })

  it('rule 43: a wrong adjustment is put right by its opposite, not by editing it — the two net to nothing', () => {
    const db = database()
    const r = run(db, 'st-doc04', '2026-09')
    const before = r.netPayVnd
    raise(db, { staffId: 'st-doc04', direction: 'Credit', amountVnd: 300_000, reason: 'Saturday cover.' })
    raise(db, { staffId: 'st-doc04', direction: 'Debit', amountVnd: 300_000, reason: 'Reverses the Saturday cover: it was Dr Hùng.' })
    const after = db.sqlite.prepare('SELECT total_credits AS c, total_debits AS d, net_pay AS n FROM payroll_record WHERE id = ?').get(r.id)
    expect(after).toEqual({ c: 300_000, d: 300_000, n: before })
  })

  it('a link to a row that does not exist → REFERENCED_ROW_MISSING on its field', () => {
    const db = database()
    try {
      raise(db, { staffId: 'st-doc01', relatedFailureId: 'tf-nope' })
      throw new Error('expected a refusal')
    } catch (error) {
      expect(AppError.is(error) ? [error.code, error.field] : error).toEqual(['REFERENCED_ROW_MISSING', 'relatedFailureId'])
    }
  })

  it('rollback: if the run’s totals cannot be written, the adjustment is not raised either', () => {
    const db = database()
    const r = run(db, 'st-ast01', '2026-09')
    db.sqlite.exec('CREATE TEMP TRIGGER fail_pay BEFORE UPDATE ON payroll_record BEGIN SELECT RAISE(ABORT, \'forced\'); END')
    expect(() => raise(db, { staffId: 'st-ast01' })).toThrow()
    expect(db.sqlite.prepare('SELECT count(*) AS n FROM payroll_adjustment WHERE payroll_record_id = ?').get(r.id)).toEqual({ n: 1 })
    expect(db.sqlite.prepare("SELECT count(*) AS n FROM payroll_adjustment WHERE id LIKE 'adj-t%'").get()).toEqual({ n: 0 })
  })
})

describe('settling an adjustment — one refusal per rule', () => {
  const adj01 = { id: 'adj-01', staffId: 'st-doc01', createdAt: '2026-09-01 04:35:00' }
  const august = { id: 'pay-2608-doc01', staff_id: 'st-doc01', period_start: '2026-08-01', period_end: '2026-08-31' }
  const september = (staffId: string) => ({ id: 'pay-x', staff_id: staffId, period_start: '2026-09-01', period_end: '2026-09-30' })

  it.each([
    ['44 insert, another staff member’s record', () => checkAdjustmentSettlement(adj01, september('st-ast01'), 'insert'), 'ADJ_SETTLES_INTO_OWN_RECORD'],
    ['45 insert, a period that closed before it was raised', () => checkAdjustmentSettlement(adj01, august, 'insert'), 'ADJ_SETTLES_NOT_BEFORE_RAISED'],
    ['46 update, another staff member’s record', () => checkAdjustmentSettlement(adj01, september('st-ast01'), 'update'), 'ADJ_SETTLES_INTO_OWN_RECORD_ON_UPDATE'],
  ])('rule %s', (_name, fn, code) => {
    expect(refusal(fn)).toBe(code)
  })

  it('rule 47: August, already closed, cannot pay adj-01, raised on 1 September', () => {
    const db = database()
    expect(refusal(() => db.tx.write((t) => settleAdjustment(t, adj01, august)))).toBe('ADJ_SETTLES_NOT_BEFORE_RAISED_ON_UPDATE')
  })

  it('rule 43: the one update to an adjustment is its settlement, which sets only the status and the record; nothing deletes one', () => {
    const files: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name)
        if (statSync(path).isDirectory()) walk(path)
        else if (path.endsWith('.ts') && !path.endsWith('.test.ts')) files.push(path)
      }
    }
    walk(join(import.meta.dirname, '../..'))
    const writes = files.flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/(updateTable|deleteFrom)\('payroll_adjustment'\)(\.set\(\{([^}]*)\}\))?/g)].map((m) => [f.split('/src/').at(-1), m[1], m[3]?.trim()]),
    )
    expect(writes).toEqual([['modules/payroll/payroll.repository.ts', 'updateTable', "status: 'IncludedInPayroll', payroll_record_id: recordId"]])
  })
})
