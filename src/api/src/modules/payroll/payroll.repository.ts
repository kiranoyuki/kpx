/**
 * Payroll records (slice S19.2). S19 opens a draft run and keeps its
 * commission total; gathering attendance and adjustments, and approval, are S20.
 */

import type { Tx } from '@kpx/db'

import type { PayPeriod } from '../commission/settle-entry.js'

export interface RunRow extends PayPeriod {
  staff_name: string
  status: string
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

export const periodsOf = (tx: Tx, staffId: string): PayPeriod[] =>
  tx.all<PayPeriod>(tx.qb.selectFrom('payroll_record').select(['id', 'staff_id', 'period_start', 'period_end']).where('staff_id', '=', staffId))

export function insertRun(tx: Tx, r: { id: string; staffId: string; start: string; end: string }): void {
  tx.run(tx.qb.insertInto('payroll_record').values({ id: r.id, staff_id: r.staffId, period_start: r.start, period_end: r.end }))
}

/** Bring a draft's commission total, and so its net pay, up to the entries settled into it (one update: `ck_pay_net`). */
export function refreshTotals(tx: Tx, recordId: string): void {
  const total = Number(
    tx.get<{ t: number | null }>(tx.qb.selectFrom('commission_entry').select((s) => s.fn.sum<number>('amount').as('t')).where('payroll_record_id', '=', recordId))?.t ?? 0,
  )
  tx.run(
    tx.qb.updateTable('payroll_record')
      .set((eb) => ({ commission_total: total, net_pay: eb(eb('base_pay', '+', total), '+', eb('total_credits', '-', eb.ref('total_debits'))) }))
      .where('id', '=', recordId).where('status', '=', 'Draft'),
  )
}

const runColumns = ['r.id', 'r.staff_id', 'u.full_name as staff_name', 'r.period_start', 'r.period_end', 'r.status', 'r.total_hours_worked', 'r.base_pay',
  'r.commission_total', 'r.total_credits', 'r.total_debits', 'r.net_pay'] as const

export const runById = (tx: Tx, id: string): RunRow | undefined =>
  tx.get<RunRow>(
    tx.qb.selectFrom('payroll_record as r').innerJoin('staff_profile as s', 's.id', 'r.staff_id').innerJoin('app_user as u', 'u.id', 's.user_id')
      .select([...runColumns]).where('r.id', '=', id),
  )

export const runsStarting = (tx: Tx, start: string): RunRow[] =>
  tx.all<RunRow>(
    tx.qb.selectFrom('payroll_record as r').innerJoin('staff_profile as s', 's.id', 'r.staff_id').innerJoin('app_user as u', 'u.id', 's.user_id')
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
