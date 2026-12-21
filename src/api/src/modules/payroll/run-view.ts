/** How a pay run reads over the API (slice S19.2): money in whole đồng. */

import type { Tx } from '@kpx/db'

import { clinicDateOf, instantOfStored } from '../../shared/time.js'
import { adjustmentsSettledInto, entriesSettledInto, type RunRow } from './payroll.repository.js'

export interface PayRunSummary {
  id: string
  staff: { id: string; name: string }
  periodStart: string
  periodEnd: string
  status: string
  approvedBy: string | null
  approvedByName: string | null
  approvedAt: string | null
  paidAt: string | null
  hoursWorked: number
  basePayVnd: number
  commissionVnd: number
  creditsVnd: number
  debitsVnd: number
  netPayVnd: number
}

export interface PayRun extends PayRunSummary {
  commission: { id: string; earnedOn: string; sessionId: string | null; source: string; amountVnd: number }[]
  shifts: { id: string; date: string; minutes: number }[]
  adjustments: { id: string; raisedOn: string; direction: string; amountVnd: number; reason: string }[]
}

export const summaryOf = (r: RunRow): PayRunSummary => ({
  id: r.id,
  staff: { id: r.staff_id, name: r.staff_name },
  periodStart: r.period_start,
  periodEnd: r.period_end,
  status: r.status,
  approvedBy: r.approved_by,
  approvedByName: r.approved_by_name,
  approvedAt: r.approved_at,
  paidAt: r.paid_at,
  hoursWorked: Number(r.total_hours_worked),
  basePayVnd: Number(r.base_pay),
  commissionVnd: Number(r.commission_total),
  creditsVnd: Number(r.total_credits),
  debitsVnd: Number(r.total_debits),
  netPayVnd: Number(r.net_pay),
})

export const runOf = (t: Tx, r: RunRow): PayRun => ({
  ...summaryOf(r),
  commission: entriesSettledInto(t, r.id).map((e) => ({
    id: e.id, earnedOn: clinicDateOf(instantOfStored(e.earned_at)), sessionId: e.session_id, source: e.source_type, amountVnd: Number(e.amount),
  })),
  shifts: t.all<{ id: string; date: string; minutes: number }>(
    t.qb.selectFrom('attendance_log').select(['id', 'date', 'total_minutes as minutes']).where('payroll_record_id', '=', r.id).orderBy('clock_in'),
  ).map((s) => ({ id: s.id, date: s.date, minutes: Number(s.minutes) })),
  adjustments: adjustmentsSettledInto(t, r.id).map((a) => ({
    id: a.id, raisedOn: clinicDateOf(instantOfStored(a.created_at)), direction: a.direction, amountVnd: Number(a.amount), reason: a.reason,
  })),
})
