/**
 * Change someone's details ("Sửa"), Quản lý's own too. A role or a status that
 * is not sent stays as it is, and Quản lý's never changes: it is the one login
 * (`decisions.md`, 2026-12-22).
 * What they are paid is changed apart, with its own first day (`set-wage.ts`).
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import { clinicDateOf } from '../../shared/time.js'
import type { AddStaffInput, StaffDetails } from './add-staff.js'
import { getStaffProfile, personWithEmail, updateStaff } from './people.repository.js'

export interface EditStaffInput extends StaffDetails {
  staffId: string
  role: AddStaffInput['role'] | null
  employmentStatus: AddStaffInput['employmentStatus'] | null
  joinDate: string | null
}

export interface EditStaffDeps {
  input: EditStaffInput
  tx: Transactor
  clock: Clock
}

export function editStaff({ input, tx, clock }: EditStaffDeps): { id: string; userId: string } {
  return tx.write((t) => {
    const today = clinicDateOf(clock.now())
    const staff = getStaffProfile(t, input.staffId)
    if (staff === undefined) throw notFound('NOT_FOUND')
    const manager = staff.role === 'Manager'
    const role = manager ? staff.role : (input.role ?? staff.role)
    const employmentStatus = manager ? staff.employment_status : (input.employmentStatus ?? staff.employment_status)
    const endDate = employmentStatus === 'Departed' ? (staff.end_date ?? today) : null
    const joinDate = input.joinDate ?? staff.join_date
    if (endDate !== null && joinDate > endDate) throw unprocessable('STAFF_END_BEFORE_JOIN', undefined, 'joinDate')
    if (input.email !== null && (personWithEmail(t, input.email) ?? staff.user_id) !== staff.user_id) throw conflict('EMAIL_TAKEN', undefined, 'email')
    updateStaff(t, staff, {
      fullName: input.fullName, phone: input.phone, email: input.email, role, employmentStatus, endDate, joinDate,
      // Hidden for the other roles, so a doctor recorded as something else by mistake loses nothing.
      ...(role === 'Doctor' ? { specialty: input.specialty, licenseNumber: input.licenseNumber } : { specialty: staff.specialty, licenseNumber: staff.license_number }),
    })
    return { id: staff.id, userId: staff.user_id }
  })
}
