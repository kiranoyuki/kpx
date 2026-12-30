/**
 * Add someone to the staff list ("Thêm nhân sự"). The list is for recording
 * work and paying people: a role here picks which "Ghi nhận cho" box the name
 * appears in and which commission applies. It gives nobody a login
 * (`decisions.md`, 2026-12-22). Everything is one `write()`.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { clinicDateOf } from '../../shared/time.js'
import { insertStaffProfile, insertStaffUser, personWithEmail, putWage } from './people.repository.js'

export const EMPLOYMENT = ['Active', 'Intern', 'OnLeave', 'Departed'] as const
/** The roles work is recorded for. Nobody is made Quản lý here. */
export const RECORDED_ROLES = ['Doctor', 'Assistant', 'Receptionist', 'Accountant'] as const

export interface StaffDetails {
  fullName: string
  phone: string
  email: string | null
  /** Said about a doctor only; ignored for the other roles. */
  specialty: string | null
  licenseNumber: string | null
}

export interface AddStaffInput extends StaffDetails {
  role: (typeof RECORDED_ROLES)[number]
  employmentStatus: (typeof EMPLOYMENT)[number]
  /** Null: today. */
  joinDate: string | null
  wage: { type: 'Monthly' | 'Hourly'; rateVnd: number } | null
}

export interface AddStaffDeps {
  input: AddStaffInput
  tx: Transactor
  clock: Clock
  ids: Ids
  staffId: string
}

export function addStaff({ input, tx, clock, ids, staffId: actingUserId }: AddStaffDeps): { id: string; userId: string } {
  return tx.write((t) => {
    const now = clock.now()
    const today = clinicDateOf(now)
    const joinDate = input.joinDate ?? today
    if (input.email !== null && personWithEmail(t, input.email) !== undefined) throw conflict('EMAIL_TAKEN', undefined, 'email')
    const id = ids.next()
    const userId = ids.next()
    const doctor = input.role === 'Doctor'
    insertStaffUser(t, { id: userId, fullName: input.fullName, phone: input.phone, email: input.email, role: input.role, verifiedBy: actingUserId, at: now })
    insertStaffProfile(t, {
      id, userId, joinDate, employmentStatus: input.employmentStatus, endDate: input.employmentStatus === 'Departed' ? today : null,
      specialty: doctor ? input.specialty : null, licenseNumber: doctor ? input.licenseNumber : null,
    })
    // The first wage starts with the job, so days worked before it was typed in are priced too.
    if (input.wage !== null) putWage(t, { id: ids.next(), staffId: id, type: input.wage.type, rateVnd: input.wage.rateVnd, from: joinDate, reason: null, setBy: actingUserId })
    return { id, userId }
  })
}
