/**
 * Opening a pay run (slices S19.2, S20.1): one staff member's draft payroll
 * record for a month, with everything the month owes them gathered in
 * (`gather.ts`: commission, shifts, adjustments) and the totals computed from
 * what joined. Commission and adjustments that arrive while the run is a draft
 * join it as they are written; re-gathering picks up a shift logged late.
 *
 * Rule 71: a staff member's pay periods never overlap (`PAYROLL_NO_OVERLAP`).
 * One `write()`: the record, the settlements and the totals land together.
 */

import type { Transactor } from '@kpx/db'

import { notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { staffRole } from '../commission/commission.repository.js'
import { monthBounds, overlaps } from './domain/period.js'
import { gather } from './gather.js'
import { insertRun, periodsOf, runById } from './payroll.repository.js'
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
    gather(t, record)
    return runOf(t, runById(t, record.id) as NonNullable<ReturnType<typeof runById>>)
  })
}
