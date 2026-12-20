/**
 * Gathering a draft pay run (slice S20.1): everything the period owes the
 * staff member joins it, and the totals follow from what joined.
 *   - commission entries earned in the period (rules 64/65),
 *   - closed shifts worked in it, which fixes them (rule 49),
 *   - adjustments raised on or before its last day (rules 46/47).
 * Runs inside the caller's write: opening a run, re-gathering one, approving one.
 */

import type { Tx } from '@kpx/db'

import { unprocessable } from '../../shared/errors/AppError.js'
import { clinicDateOf, instantOfStored } from '../../shared/time.js'
import { pendingEntriesOf } from '../commission/commission.repository.js'
import { settleEntry, type PayPeriod } from '../commission/settle-entry.js'
import { pendingAdjustmentsOf, pendingShiftsIn, refreshTotals, runStatus, settleShift } from './payroll.repository.js'
import { settleAdjustment } from './settle-adjustment.js'

/** Rule 70: an approved run is fixed: a correction is a new adjustment, paid by a later run. */
export function assertDraft(t: Tx, recordId: string): void {
  const status = runStatus(t, recordId)
  if (status !== undefined && status !== 'Draft') throw unprocessable('PAYROLL_LOCKED_ONCE_APPROVED')
}

export function gather(t: Tx, record: PayPeriod): void {
  assertDraft(t, record.id)
  for (const e of pendingEntriesOf(t, record.staff_id)) {
    const earnedOn = clinicDateOf(instantOfStored(e.earned_at))
    if (earnedOn >= record.period_start && earnedOn <= record.period_end) settleEntry(t, { id: e.id, staffId: e.staff_id, earnedAt: e.earned_at }, record)
  }
  for (const id of pendingShiftsIn(t, record)) settleShift(t, id, record.id)
  for (const a of pendingAdjustmentsOf(t, record.staff_id)) {
    if (clinicDateOf(instantOfStored(a.created_at)) <= record.period_end) settleAdjustment(t, { id: a.id, staffId: a.staff_id, createdAt: a.created_at }, record)
  }
  refreshTotals(t, record.id)
}
