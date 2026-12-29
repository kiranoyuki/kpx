/**
 * "Xoá": a name added by mistake, with nothing recorded for it. Their wage and
 * weekly hours go with them. Anyone else is marked as having left instead.
 *
 * | Rule | Code                | Status | How |
 * |------|---------------------|--------|-----|
 * | —    | `MANAGER_STAYS`     | 422    | Quản lý is the one login |
 * | —    | `STAFF_HAS_RECORDS` | 409    | something points at them (`staff-records.ts`) |
 */

import type { Transactor } from '@kpx/db'

import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import { deletePerson, getStaffProfile } from './people.repository.js'
import { hasRecords } from './staff-records.js'

export function deleteStaff({ staffId, tx }: { staffId: string; tx: Transactor }): { id: string } {
  return tx.write((t) => {
    const staff = getStaffProfile(t, staffId)
    if (staff === undefined) throw notFound('NOT_FOUND')
    if (staff.role === 'Manager') throw unprocessable('MANAGER_STAYS')
    if (hasRecords(t, staff)) throw conflict('STAFF_HAS_RECORDS')
    deletePerson(t, staff.user_id)
    return { id: staffId }
  })
}
