/**
 * "Đổi lương": what someone is paid from a day on. A wage is never rewritten:
 * each change is its own `wage_rate` row with the day it starts and why, and
 * the rate in force on a day is what that day is paid by (rules 46–48). A
 * second change for the same first day replaces the first.
 *
 * | Rule | Code                   | Status | Field  | How |
 * |------|------------------------|--------|--------|-----|
 * | —    | `WAGE_BEFORE_START`    | 422    | `from` | nobody is paid before their first day |
 * | 70   | `WAGE_MONTH_APPROVED`  | 409    | `from` | pay up to a later day is approved, and that does not change |
 * | 48   | `WAGE_SHIFTS_RECORDED` | 409    | `from` | shifts are paid by the hour, so a monthly wage starts after them |
 *
 * A pay run still in draft follows the new wage at once.
 */

import type { Transactor } from '@kpx/db'

import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { draftsFrom, lastApprovedDay, refreshTotals } from '../payroll/payroll.repository.js'
import type { AddStaffInput } from './add-staff.js'
import { getStaffProfile, putWage, shiftsPaidFrom } from './people.repository.js'

export interface SetWageDeps {
  input: NonNullable<AddStaffInput['wage']> & { staffId: string; from: string; reason: string | null }
  tx: Transactor
  ids: Ids
  staffId: string
}

export function setWage({ input, tx, ids, staffId: actingUserId }: SetWageDeps): { id: string } {
  return tx.write((t) => {
    const staff = getStaffProfile(t, input.staffId)
    if (staff === undefined) throw notFound('NOT_FOUND')
    if (input.from < staff.join_date) throw unprocessable('WAGE_BEFORE_START', undefined, 'from')
    const approved = lastApprovedDay(t, staff.id)
    if (approved !== null && input.from <= approved) throw conflict('WAGE_MONTH_APPROVED', undefined, 'from')
    if (input.type === 'Monthly' && shiftsPaidFrom(t, staff.id, input.from)) throw conflict('WAGE_SHIFTS_RECORDED', undefined, 'from')
    putWage(t, { id: ids.next(), staffId: staff.id, type: input.type, rateVnd: input.rateVnd, from: input.from, reason: input.reason, setBy: actingUserId })
    for (const id of draftsFrom(t, staff.id, input.from)) refreshTotals(t, id)
    return { id: staff.id }
  })
}
