/**
 * "Cho nghỉ việc" and "Nhận lại". Someone who left is no longer offered when
 * work is recorded; what they did, their wage and their pay stay as they are.
 * Appointments still booked with them are for the manager to move: they are
 * shown (`desk/get-staff.ts`), and never stop anyone from leaving.
 *
 * | Rule | Code                       | Status | Field     | How |
 * |------|----------------------------|--------|-----------|-----|
 * | —    | `MANAGER_STAYS`            | 422    | —         | Quản lý is the one login (`decisions.md`, 2026-12-22) |
 * | —    | `STAFF_LAST_DAY_AHEAD`     | 422    | `lastDay` | they work here until it comes: recorded on the day, or after |
 * | —    | `STAFF_END_BEFORE_JOIN`    | 422    | `lastDay` | the constraint of the same name |
 * | —    | `STAFF_HAS_NOT_LEFT`       | 409    | —         | nobody to take back |
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import { clinicDateOf } from '../../shared/time.js'
import { getStaffProfile, setEmployment } from './people.repository.js'

export function leaveStaff({ input, tx, clock }: { input: { staffId: string; lastDay: string }; tx: Transactor; clock: Clock }): { id: string } {
  return tx.write((t) => {
    const staff = getStaffProfile(t, input.staffId)
    if (staff === undefined) throw notFound('NOT_FOUND')
    if (staff.role === 'Manager') throw unprocessable('MANAGER_STAYS')
    if (input.lastDay > clinicDateOf(clock.now())) throw unprocessable('STAFF_LAST_DAY_AHEAD', undefined, 'lastDay')
    if (input.lastDay < staff.join_date) throw unprocessable('STAFF_END_BEFORE_JOIN', undefined, 'lastDay')
    setEmployment(t, staff.id, 'Departed', input.lastDay)
    return { id: staff.id }
  })
}

export function returnStaff({ input, tx }: { input: { staffId: string; employmentStatus: 'Active' | 'Intern' }; tx: Transactor }): { id: string } {
  return tx.write((t) => {
    const staff = getStaffProfile(t, input.staffId)
    if (staff === undefined) throw notFound('NOT_FOUND')
    if (staff.employment_status !== 'Departed') throw conflict('STAFF_HAS_NOT_LEFT')
    setEmployment(t, staff.id, input.employmentStatus, null)
    return { id: staff.id }
  })
}
