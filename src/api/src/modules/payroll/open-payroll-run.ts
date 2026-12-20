/**
 * Opening a pay run (slice S19.2): one staff member's draft payroll record for
 * a month, with the commission they earned in it settled in.
 *
 * Every pending entry earned inside the month joins the run, each through
 * `settleEntry` (rules 64/65), and the run's commission total and net pay are
 * computed from what joined. Entries earned while the run stays a draft join
 * it as they are written (`earn-session-commission.ts`). Hours, base pay and
 * adjustments are gathered in S20, which also approves the run.
 *
 * Rule 71: a staff member's pay periods never overlap (`PAYROLL_NO_OVERLAP`).
 * One `write()`: the record, the settlements and the totals land together.
 */

import type { Transactor } from '@kpx/db'

import { notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { clinicDateOf, instantOfStored } from '../../shared/time.js'
import { staffRole, pendingEntriesOf } from '../commission/commission.repository.js'
import { settleEntry } from '../commission/settle-entry.js'
import { monthBounds, overlaps } from './domain/period.js'
import { insertRun, periodsOf, refreshTotals, runById } from './payroll.repository.js'
import { runOf, type PayRun } from './run-view.js'

export interface OpenPayrollRunInput {
  staffId: string
  /** `YYYY-MM`. */
  month: string
}

export function openPayrollRun({ input, tx, ids }: { input: OpenPayrollRunInput; tx: Transactor; ids: Ids }): PayRun {
  const period = monthBounds(input.month)
  return tx.write((t) => {
    if (staffRole(t, input.staffId) === undefined) throw notFound('NOT_FOUND')
    if (periodsOf(t, input.staffId).some((p) => overlaps(period, { start: p.period_start, end: p.period_end }))) {
      throw unprocessable('PAYROLL_NO_OVERLAP', undefined, 'month')
    }
    const record = { id: ids.next(), staff_id: input.staffId, period_start: period.start, period_end: period.end }
    insertRun(t, { id: record.id, staffId: input.staffId, start: period.start, end: period.end })
    for (const e of pendingEntriesOf(t, input.staffId)) {
      const earnedOn = clinicDateOf(instantOfStored(e.earned_at))
      if (earnedOn >= period.start && earnedOn <= period.end) settleEntry(t, { id: e.id, staffId: e.staff_id, earnedAt: e.earned_at }, record)
    }
    refreshTotals(t, record.id)
    return runOf(t, runById(t, record.id) as NonNullable<ReturnType<typeof runById>>)
  })
}
