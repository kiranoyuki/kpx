/**
 * Payroll records (slices S19.2, S20): a draft run, the rows settled into it
 * (commission, shifts, adjustments), and the totals that follow from them.
 */

import type { Tx } from '@kpx/db'

import type { PayPeriod } from '../commission/settle-entry.js'
import { basePayOf, hoursOf, netOf, type Totals, type Wage } from './domain/pay.js'

export interface RunRow extends PayPeriod {
  staff_name: string
  status: string
  approved_by: string | null
  approved_by_name: string | null
  approved_at: string | null
  paid_at: string | null
  total_hours_worked: number
  base_pay: number
  commission_total: number
  total_credits: number
  total_debits: number
  net_pay: number
}

export const payPeriod = (tx: Tx, id: string): PayPeriod | undefined =>
  tx.get<PayPeriod>(tx.qb.selectFrom('payroll_record').select(['id', 'staff_id', 'period_start', 'period_end']).where('id', '=', id))

/** The draft run, if one is open, for this staff member covering this day. */
export const draftPeriodCovering = (tx: Tx, staffId: string, date: string): PayPeriod | undefined =>
  tx.get<PayPeriod>(
    tx.qb.selectFrom('payroll_record').select(['id', 'staff_id', 'period_start', 'period_end'])
      .where('staff_id', '=', staffId).where('status', '=', 'Draft').where('period_start', '<=', date).where('period_end', '>=', date),
  )

/** The last day whose pay is approved or paid, and so never changes (rule 70). */
export const lastApprovedDay = (tx: Tx, staffId: string): string | null =>
  tx.get<{ day: string | null }>(
    tx.qb.selectFrom('payroll_record').select((s) => s.fn.max<string | null>('period_end').as('day')).where('staff_id', '=', staffId).where('status', '!=', 'Draft'),
  )?.day ?? null

/** Drafts that a wage starting on `day` can change. */
export const draftsFrom = (tx: Tx, staffId: string, day: string): string[] =>
  tx.all<{ id: string }>(
    tx.qb.selectFrom('payroll_record').select('id').where('staff_id', '=', staffId).where('status', '=', 'Draft').where('period_end', '>=', day),
  ).map((r) => r.id)

export const periodsOf = (tx: Tx, staffId: string): PayPeriod[] =>
  tx.all<PayPeriod>(tx.qb.selectFrom('payroll_record').select(['id', 'staff_id', 'period_start', 'period_end']).where('staff_id', '=', staffId))

export function insertRun(tx: Tx, r: { id: string; staffId: string; start: string; end: string }): void {
  tx.run(tx.qb.insertInto('payroll_record').values({ id: r.id, staff_id: r.staffId, period_start: r.start, period_end: r.end }))
}

/** The wage in force on `date`. */
export const wageOn = (tx: Tx, staffId: string, date: string): Wage | undefined =>
  tx.get<Wage>(tx.qb.selectFrom('wage_rate').select(['wage_type', 'rate']).where('staff_id', '=', staffId).where('effective_from', '<=', date).orderBy('effective_from', 'desc').limit(1))

/** What the rows settled into a record add up to (rules 66–69 check these on approval). */
export function totalsOf(tx: Tx, record: PayPeriod): Totals {
  const shifts = tx.all<{ date: string; minutes: number }>(
    tx.qb.selectFrom('attendance_log').select(['date', 'total_minutes as minutes']).where('payroll_record_id', '=', record.id).where('total_minutes', 'is not', null),
  ).map((s) => ({ minutes: Number(s.minutes), rate: Number(wageOn(tx, record.staff_id, s.date)?.rate ?? 0) }))
  const commission = tx.get<{ t: number | null }>(tx.qb.selectFrom('commission_entry').select((s) => s.fn.sum<number>('amount').as('t')).where('payroll_record_id', '=', record.id))?.t
  const adjusted = (direction: 'Credit' | 'Debit') =>
    Number(tx.get<{ t: number | null }>(
      tx.qb.selectFrom('payroll_adjustment').select((s) => s.fn.sum<number>('amount').as('t')).where('payroll_record_id', '=', record.id).where('direction', '=', direction),
    )?.t ?? 0)
  return {
    hoursWorked: hoursOf(shifts),
    basePayVnd: basePayOf(wageOn(tx, record.staff_id, record.period_end), shifts),
    commissionVnd: Number(commission ?? 0),
    creditsVnd: adjusted('Credit'),
    debitsVnd: adjusted('Debit'),
  }
}

/** Bring a draft's totals up to the rows settled into it, in one update (`ck_pay_net`). An approved run is never touched (rule 70). */
export function refreshTotals(tx: Tx, recordId: string): void {
  const record = payPeriod(tx, recordId)
  if (record === undefined) return
  const t = totalsOf(tx, record)
  tx.run(
    tx.qb.updateTable('payroll_record')
      .set({ total_hours_worked: t.hoursWorked, base_pay: t.basePayVnd, commission_total: t.commissionVnd, total_credits: t.creditsVnd, total_debits: t.debitsVnd, net_pay: netOf(t) })
      .where('id', '=', recordId).where('status', '=', 'Draft'),
  )
}

/** Draft → Approved: the totals are fixed from here on (rule 70). */
export function markApproved(tx: Tx, id: string, by: string, at: string): void {
  tx.run(tx.qb.updateTable('payroll_record').set({ status: 'Approved', approved_by: by, approved_at: at }).where('id', '=', id).where('status', '=', 'Draft'))
}

/** Approved → Paid. */
export function markPaid(tx: Tx, id: string, at: string): void {
  tx.run(tx.qb.updateTable('payroll_record').set({ status: 'Paid', paid_at: at }).where('id', '=', id).where('status', '=', 'Approved'))
}

export const runStatus = (tx: Tx, id: string): string | undefined =>
  tx.get<{ status: string }>(tx.qb.selectFrom('payroll_record').select('status').where('id', '=', id))?.status

/** Closed shifts in the period not yet paid by any run. */
export const pendingShiftsIn = (tx: Tx, record: PayPeriod): string[] =>
  tx.all<{ id: string }>(
    tx.qb.selectFrom('attendance_log').select('id').where('staff_id', '=', record.staff_id).where('payroll_record_id', 'is', null)
      .where('total_minutes', 'is not', null).where('date', '>=', record.period_start).where('date', '<=', record.period_end).orderBy('clock_in'),
  ).map((r) => r.id)

export function settleShift(tx: Tx, shiftId: string, recordId: string): void {
  tx.run(tx.qb.updateTable('attendance_log').set({ payroll_record_id: recordId }).where('id', '=', shiftId).where('payroll_record_id', 'is', null))
}

export interface AdjustmentRow {
  id: string
  staff_id: string
  direction: string
  amount: number
  reason: string
  status: string
  payroll_record_id: string | null
  created_at: string
}

const adjustments = (tx: Tx) =>
  tx.qb.selectFrom('payroll_adjustment').select(['id', 'staff_id', 'direction', 'amount', 'reason', 'status', 'payroll_record_id', 'created_at'])

export const pendingAdjustmentsOf = (tx: Tx, staffId: string): AdjustmentRow[] =>
  tx.all<AdjustmentRow>(adjustments(tx).where('staff_id', '=', staffId).where('status', '=', 'Pending').orderBy('created_at').orderBy('id'))

export const adjustmentsSettledInto = (tx: Tx, recordId: string): AdjustmentRow[] =>
  tx.all<AdjustmentRow>(adjustments(tx).where('payroll_record_id', '=', recordId).orderBy('created_at').orderBy('id'))

export function insertAdjustment(tx: Tx, a: { id: string; staffId: string; direction: string; amountVnd: number; reason: string; relatedCommissionEntryId: string | null; relatedInvoiceId: string | null; relatedFailureId: string | null; payrollRecordId: string | null; createdBy: string; createdAt: string }): void {
  tx.run(tx.qb.insertInto('payroll_adjustment').values({
    id: a.id, staff_id: a.staffId, direction: a.direction, amount: a.amountVnd, reason: a.reason,
    related_commission_entry_id: a.relatedCommissionEntryId, related_invoice_id: a.relatedInvoiceId, related_failure_id: a.relatedFailureId,
    payroll_record_id: a.payrollRecordId, status: a.payrollRecordId === null ? 'Pending' : 'IncludedInPayroll', created_by: a.createdBy, created_at: a.createdAt,
  }))
}

/** Settlement only: the one update an adjustment ever takes (rule 43). */
export function settleAdjustmentRow(tx: Tx, adjustmentId: string, recordId: string): void {
  tx.run(tx.qb.updateTable('payroll_adjustment').set({ status: 'IncludedInPayroll', payroll_record_id: recordId }).where('id', '=', adjustmentId).where('status', '=', 'Pending'))
}

/** Does a row with this id exist in this table? For the optional links on an adjustment. */
export const exists = (tx: Tx, table: 'commission_entry' | 'invoice' | 'treatment_failure', id: string): boolean =>
  tx.get(tx.qb.selectFrom(table).select('id').where('id', '=', id)) !== undefined

const runColumns = ['r.id', 'r.staff_id', 'u.full_name as staff_name', 'r.period_start', 'r.period_end', 'r.status', 'r.approved_by', 'au.full_name as approved_by_name', 'r.approved_at', 'r.paid_at', 'r.total_hours_worked', 'r.base_pay',
  'r.commission_total', 'r.total_credits', 'r.total_debits', 'r.net_pay'] as const

export const runById = (tx: Tx, id: string): RunRow | undefined =>
  tx.get<RunRow>(
    tx.qb.selectFrom('payroll_record as r').innerJoin('staff_profile as s', 's.id', 'r.staff_id').innerJoin('app_user as u', 'u.id', 's.user_id')
      .leftJoin('app_user as au', 'au.id', 'r.approved_by')
      .select([...runColumns]).where('r.id', '=', id),
  )

export const runsStarting = (tx: Tx, start: string): RunRow[] =>
  tx.all<RunRow>(
    tx.qb.selectFrom('payroll_record as r').innerJoin('staff_profile as s', 's.id', 'r.staff_id').innerJoin('app_user as u', 'u.id', 's.user_id')
      .leftJoin('app_user as au', 'au.id', 'r.approved_by')
      .select([...runColumns]).where('r.period_start', '=', start).orderBy('u.full_name'),
  )

export interface SettledEntry {
  id: string
  earned_at: string
  session_id: string | null
  source_type: string
  amount: number
}

export const entriesSettledInto = (tx: Tx, recordId: string): SettledEntry[] =>
  tx.all<SettledEntry>(
    tx.qb.selectFrom('commission_entry').select(['id', 'earned_at', 'session_id', 'source_type', 'amount']).where('payroll_record_id', '=', recordId).orderBy('earned_at').orderBy('id'),
  )

/** Everyone with a wage in force on `date`: who a pay run can be opened for (slice S20.4). */
export const paidStaff = (tx: Tx, date: string): { id: string; name: string; role: string }[] =>
  tx.all<{ id: string; name: string; role: string }>(
    tx.qb.selectFrom('staff_profile as s').innerJoin('app_user as u', 'u.id', 's.user_id').select(['s.id', 'u.full_name as name', 'u.role'])
      .where((eb) => eb.exists(eb.selectFrom('wage_rate as w').select('w.id').whereRef('w.staff_id', '=', 's.id').where('w.effective_from', '<=', date)))
      .orderBy('u.full_name'),
  )
