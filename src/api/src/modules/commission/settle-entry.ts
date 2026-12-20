/**
 * Settling commission into a pay period (slice S19.2): the API's port of
 * module 8's settlement triggers. An entry joins a payroll record either when
 * it is written (the earner finds a draft run already open) or when a run
 * gathers it; both paths pass the same two checks, each with its own code.
 *
 * | Rule | Path   | Code                                   |
 * |------|--------|----------------------------------------|
 * | 62   | insert | `CE_SETTLES_INTO_OWN_RECORD`           |
 * | 63   | insert | `CE_SETTLES_WITHIN_PERIOD`             |
 * | 64   | update | `CE_SETTLES_INTO_OWN_RECORD_ON_UPDATE` |
 * | 65   | update | `CE_SETTLES_WITHIN_PERIOD_ON_UPDATE`   |
 */

import type { Tx } from '@kpx/db'

import { unprocessable } from '../../shared/errors/AppError.js'
import { clinicDateOf, instantOfStored } from '../../shared/time.js'
import { settleEntryRow } from './commission.repository.js'

export interface PayPeriod {
  id: string
  staff_id: string
  period_start: string
  period_end: string
}

export function checkSettlement(entry: { staffId: string; earnedAt: string }, record: PayPeriod, path: 'insert' | 'update'): void {
  const update = path === 'update'
  if (entry.staffId !== record.staff_id) throw unprocessable(update ? 'CE_SETTLES_INTO_OWN_RECORD_ON_UPDATE' : 'CE_SETTLES_INTO_OWN_RECORD', undefined, 'payrollRecordId')
  const earnedOn = clinicDateOf(instantOfStored(entry.earnedAt))
  if (earnedOn < record.period_start || earnedOn > record.period_end) {
    throw unprocessable(update ? 'CE_SETTLES_WITHIN_PERIOD_ON_UPDATE' : 'CE_SETTLES_WITHIN_PERIOD', undefined, 'payrollRecordId')
  }
}

/** Settle a pending entry into a record: the one update an entry ever takes (rule 57). */
export function settleEntry(t: Tx, entry: { id: string; staffId: string; earnedAt: string }, record: PayPeriod): void {
  checkSettlement(entry, record, 'update')
  settleEntryRow(t, entry.id, record.id)
}
