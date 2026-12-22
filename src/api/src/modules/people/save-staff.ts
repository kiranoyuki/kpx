/**
 * Add someone to the staff list, or change their details ("Thêm / Sửa nhân
 * sự"). The list is for recording work and paying people: a role here picks
 * which "Ghi nhận cho" box the name appears in and which commission applies.
 * It gives nobody a login (`decisions.md`, 2026-12-22).
 *
 * A new wage is a new `wage_rate` row from today, so past payslips keep theirs
 * (rules 46–48 read the rate in force on each day). Saving the same wage again
 * writes nothing. Everything is one `write()`.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { clinicDateOf } from '../../shared/time.js'
import { currentWage, getStaffProfile, insertStaffProfile, insertStaffUser, putWage, updateStaff } from './people.repository.js'

export const EMPLOYMENT = ['Active', 'Intern', 'OnLeave', 'Departed'] as const
export const RECORDED_ROLES = ['Doctor', 'Assistant', 'Receptionist', 'Accountant'] as const

export interface SaveStaffInput {
  /** Null adds someone new. */
  staffId: string | null
  fullName: string
  phone: string
  role: (typeof RECORDED_ROLES)[number]
  employmentStatus: (typeof EMPLOYMENT)[number]
  wage: { type: 'Monthly' | 'Hourly'; rateVnd: number } | null
}

export interface SaveStaffDeps {
  input: SaveStaffInput
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}

export function saveStaff({ input, tx, clock, ids, staffId: actingUserId }: SaveStaffDeps): { id: string; userId: string } {
  return tx.write((t) => {
    const now = clock.now()
    const today = clinicDateOf(now)
    let id = input.staffId
    let userId: string
    if (id === null) {
      id = ids.next()
      userId = ids.next()
      insertStaffUser(t, { id: userId, fullName: input.fullName, phone: input.phone, role: input.role, verifiedBy: actingUserId, at: now })
      insertStaffProfile(t, { id, userId, joinDate: today, employmentStatus: input.employmentStatus, endDate: input.employmentStatus === 'Departed' ? today : null })
    } else {
      const staff = getStaffProfile(t, id)
      if (staff === undefined) throw notFound('NOT_FOUND')
      userId = staff.user_id
      updateStaff(t, staff, {
        fullName: input.fullName, phone: input.phone, role: staff.role === 'Manager' ? 'Manager' : input.role, employmentStatus: input.employmentStatus,
        endDate: input.employmentStatus === 'Departed' ? (staff.end_date ?? today) : null,
      })
    }
    if (input.wage !== null) {
      const wage = currentWage(t, id, today)
      if (wage === undefined || wage.wage_type !== input.wage.type || Number(wage.rate) !== input.wage.rateVnd) {
        putWage(t, { id: ids.next(), staffId: id, type: input.wage.type, rateVnd: input.wage.rateVnd, from: today, setBy: actingUserId })
      }
    }
    return { id, userId }
  })
}
