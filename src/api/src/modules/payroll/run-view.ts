/** How a pay run reads over the API (slice S19.2): money in whole đồng. */

import type { Tx } from '@kpx/db'

import { clinicDateOf, instantOfStored } from '../../shared/time.js'
import { entriesSettledInto, type RunRow } from './payroll.repository.js'

export interface PayRunSummary {
  id: string
  staff: { id: string; name: string }
  periodStart: string
  periodEnd: string
  status: string
  hoursWorked: number
  basePayVnd: number
  commissionVnd: number
  creditsVnd: number
  debitsVnd: number
  netPayVnd: number
}

export interface PayRun extends PayRunSummary {
  commission: { id: string; earnedOn: string; sessionId: string | null; source: string; amountVnd: number }[]
}

export const summaryOf = (r: RunRow): PayRunSummary => ({
  id: r.id,
  staff: { id: r.staff_id, name: r.staff_name },
  periodStart: r.period_start,
  periodEnd: r.period_end,
  status: r.status,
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
})
