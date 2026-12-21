/**
 * Approving and paying a pay run (slice S20.2). Codes only (§8).
 *
 * The assistant's September, opened on the test clock (2026-09-04), totals
 * 17 hours, 935,000 base, 320,000 commission, a 500,000 credit and no debits
 * (`payroll.adjustments.test.ts` explains each figure).
 */

import { afterEach, describe, expect, it } from 'vitest'

import { FixedClock } from '../../shared/clock.js'
import { AppError } from '../../shared/errors/AppError.js'
import { SeqIds } from '../../shared/ids.js'
import { toLocalDate, toLocalTime } from '../../shared/time.js'
import { TEST_NOW } from '../../../test/helpers/api.js'
import { createTestDatabase, type TestDatabase } from '../../../test/helpers/db.js'
import { logShift } from '../attendance/log-shift.js'
import { approvePayrollRun, payPayrollRun } from './approve-payroll-run.js'
import type { Totals } from './domain/pay.js'
import { regatherPayrollRun } from './get-payroll-runs.js'
import { openPayrollRun } from './open-payroll-run.js'
import { raiseAdjustment } from './raise-adjustment.js'

const clock = FixedClock(TEST_NOW)
const open: TestDatabase[] = []
afterEach(() => {
  for (const db of open.splice(0)) db.close()
})
function september(): { db: TestDatabase; id: string } {
  const db = createTestDatabase()
  open.push(db)
  return { db, id: openPayrollRun({ input: { staffId: 'st-ast01', month: '2026-09' }, tx: db.tx, ids: SeqIds('pay-sep') }).id }
}
const SHOWN: Totals = { hoursWorked: 17, basePayVnd: 935_000, commissionVnd: 320_000, creditsVnd: 500_000, debitsVnd: 0 }
const approve = (db: TestDatabase, id: string, shown: Partial<Totals> = {}) =>
  approvePayrollRun({ id, approved: { ...SHOWN, ...shown }, tx: db.tx, clock, actingUserId: 'u-mgr01' })
const statusOf = (db: TestDatabase, id: string) => (db.sqlite.prepare('SELECT status FROM payroll_record WHERE id = ?').get(id) as { status: string }).status

function refusal(fn: () => unknown): [string, string | undefined] {
  try {
    fn()
  } catch (error) {
    if (AppError.is(error)) return [error.code, error.field]
    throw error
  }
  throw new Error('expected a refusal, but the command succeeded')
}

describe('approving', () => {
  it('the figures shown match the rows: approved by the manager, then paid', () => {
    const { db, id } = september()
    const approved = approve(db, id)
    expect([approved.status, approved.approvedBy, approved.approvedByName, approved.netPayVnd]).toEqual(['Approved', 'u-mgr01', 'Nguyễn Thị Hương', 1_755_000])
    const paid = payPayrollRun({ id, tx: db.tx, clock })
    expect([paid.status, Date.parse(paid.paidAt ?? '')]).toEqual(['Paid', Date.parse(TEST_NOW)])
  })

  it.each([
    ['66', { basePayVnd: 900_000 }, 'PAYROLL_BASE_PAY_MISMATCH', 'basePayVnd'],
    ['67', { hoursWorked: 16.5 }, 'PAYROLL_HOURS_MISMATCH', 'hoursWorked'],
    ['68', { commissionVnd: 200_000 }, 'PAYROLL_COMMISSION_MISMATCH', 'commissionVnd'],
    ['69 credits', { creditsVnd: 0 }, 'PAYROLL_ADJUSTMENTS_MISMATCH', 'creditsVnd'],
    ['69 debits', { debitsVnd: 50_000 }, 'PAYROLL_ADJUSTMENTS_MISMATCH', 'debitsVnd'],
  ])('rule %s: a figure that does not follow from the rows → %s', (_rule, shown, code, field) => {
    const { db, id } = september()
    expect(refusal(() => approve(db, id, shown))).toEqual([code, field])
    expect(statusOf(db, id)).toBe('Draft')
  })

  it('stale figures: an adjustment raised after the manager looked is refused on the credits', () => {
    const { db, id } = september()
    raiseAdjustment({ input: { staffId: 'st-ast01', direction: 'Credit', amountVnd: 100_000, reason: 'Late bonus.', relatedCommissionEntryId: null, relatedInvoiceId: null, relatedFailureId: null }, tx: db.tx, clock, ids: SeqIds('adj-late'), actingUserId: 'u-acc01' })
    expect(refusal(() => approve(db, id))).toEqual(['PAYROLL_ADJUSTMENTS_MISMATCH', 'creditsVnd'])
    expect(approve(db, id, { creditsVnd: 600_000 }).status).toBe('Approved')
  })

  it('rollback: a refused approval also undoes what it gathered — the late shift stays unpaid', () => {
    const { db, id } = september()
    const late = logShift({ input: { staffId: 'st-ast01', date: toLocalDate('2026-09-02'), clockIn: toLocalTime('17:00'), clockOut: toLocalTime('19:00'), totalMinutes: null, notes: null }, tx: db.tx, ids: SeqIds('at-late') })
    expect(refusal(() => approve(db, id))).toEqual(['PAYROLL_BASE_PAY_MISMATCH', 'basePayVnd'])
    expect(db.sqlite.prepare('SELECT payroll_record_id AS r FROM attendance_log WHERE id = ?').get(late.id)).toEqual({ r: null })
    expect(db.sqlite.prepare('SELECT total_hours_worked AS h FROM payroll_record WHERE id = ?').get(id)).toEqual({ h: 17 })
  })
})

describe('rule 70 — once approved, fixed', () => {
  it('not re-gathered or approved again; a new adjustment waits for the next run instead', () => {
    const { db, id } = september()
    approve(db, id)
    expect(refusal(() => regatherPayrollRun({ tx: db.tx, id }))[0]).toBe('PAYROLL_LOCKED_ONCE_APPROVED')
    expect(refusal(() => approve(db, id))[0]).toBe('PAYROLL_LOCKED_ONCE_APPROVED')
    const offset = raiseAdjustment({ input: { staffId: 'st-ast01', direction: 'Debit', amountVnd: 500_000, reason: 'adj-02 was paid twice.', relatedCommissionEntryId: null, relatedInvoiceId: null, relatedFailureId: null }, tx: db.tx, clock, ids: SeqIds('adj-offset'), actingUserId: 'u-mgr01' })
    expect(offset.payRunId).toBeNull()
    const october = openPayrollRun({ input: { staffId: 'st-ast01', month: '2026-10' }, tx: db.tx, ids: SeqIds('pay-oct') })
    expect([october.debitsVnd, october.adjustments.map((a) => a.id)]).toEqual([500_000, [offset.id]])
  })

  it('paying needs an approved run → PAYROLL_NOT_APPROVED for a draft, and for one already paid', () => {
    const { db, id } = september()
    expect(refusal(() => payPayrollRun({ id, tx: db.tx, clock }))[0]).toBe('PAYROLL_NOT_APPROVED')
    expect(refusal(() => payPayrollRun({ id: 'pay-2608-ast01', tx: db.tx, clock }))[0]).toBe('PAYROLL_NOT_APPROVED')
  })
})
