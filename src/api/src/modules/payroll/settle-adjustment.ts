/**
 * Settling an adjustment into a pay run (slice S20.1): the port of module 8's
 * adjustment triggers. An adjustment joins a run when it is raised (a draft run
 * already covers the day) or when a run gathers it. It may wait for a later
 * run, but an earlier one never pays it.
 *
 * | Rule | Path   | Code                                      |
 * |------|--------|-------------------------------------------|
 * | 44   | insert | `ADJ_SETTLES_INTO_OWN_RECORD`             |
 * | 45   | insert | `ADJ_SETTLES_NOT_BEFORE_RAISED`           |
 * | 46   | update | `ADJ_SETTLES_INTO_OWN_RECORD_ON_UPDATE`   |
 * | 47   | update | `ADJ_SETTLES_NOT_BEFORE_RAISED_ON_UPDATE` |
 *
 * Rule 43 (a settled adjustment never changes) holds by structure: the only
 * update to `payroll_adjustment` is this settlement. A wrong one is corrected
 * by raising an offsetting adjustment (`payroll.adjustments.test.ts`).
 */

import type { Tx } from '@kpx/db'

import { unprocessable } from '../../shared/errors/AppError.js'
import { clinicDateOf, instantOfStored } from '../../shared/time.js'
import type { PayPeriod } from '../commission/settle-entry.js'
import { settleAdjustmentRow } from './payroll.repository.js'

export function checkAdjustmentSettlement(adj: { staffId: string; createdAt: string }, record: PayPeriod, path: 'insert' | 'update'): void {
  const update = path === 'update'
  if (adj.staffId !== record.staff_id) throw unprocessable(update ? 'ADJ_SETTLES_INTO_OWN_RECORD_ON_UPDATE' : 'ADJ_SETTLES_INTO_OWN_RECORD', undefined, 'payrollRecordId')
  if (clinicDateOf(instantOfStored(adj.createdAt)) > record.period_end) {
    throw unprocessable(update ? 'ADJ_SETTLES_NOT_BEFORE_RAISED_ON_UPDATE' : 'ADJ_SETTLES_NOT_BEFORE_RAISED', undefined, 'payrollRecordId')
  }
}

export function settleAdjustment(t: Tx, adj: { id: string; staffId: string; createdAt: string }, record: PayPeriod): void {
  checkAdjustmentSettlement(adj, record, 'update')
  settleAdjustmentRow(t, adj.id, record.id)
}
