/**
 * Change someone's details ("Sửa"), Quản lý's own too. A role or a status that
 * is not sent stays as it is, and Quản lý's never changes: it is the one login
 * (`decisions.md`, 2026-12-22).
 * Leaving and coming back are their own commands (`leave-staff.ts`), so someone
 * who left stays so here. What they are paid is changed apart, with its own first day (`set-wage.ts`).
 */

import type { Transactor } from '@kpx/db'

import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { AddStaffInput, StaffDetails } from './add-staff.js'
import { getStaffProfile, personWithEmail, updateStaff } from './people.repository.js'

export const WORKING_HERE = ['Active', 'Intern', 'OnLeave'] as const

export interface EditStaffInput extends StaffDetails {
  staffId: string
  role: AddStaffInput['role'] | null
  employmentStatus: (typeof WORKING_HERE)[number] | null
  joinDate: string | null
}

export interface EditStaffDeps {
  input: EditStaffInput
  tx: Transactor
}

export function editStaff({ input, tx }: EditStaffDeps): { id: string; userId: string } {
  return tx.write((t) => {
    const staff = getStaffProfile(t, input.staffId)
    if (staff === undefined) throw notFound('NOT_FOUND')
    const manager = staff.role === 'Manager'
    const role = manager ? staff.role : (input.role ?? staff.role)
    const employmentStatus = manager || staff.end_date !== null ? staff.employment_status : (input.employmentStatus ?? staff.employment_status)
    const joinDate = input.joinDate ?? staff.join_date
    if (staff.end_date !== null && joinDate > staff.end_date) throw unprocessable('STAFF_END_BEFORE_JOIN', undefined, 'joinDate')
    if (input.email !== null && (personWithEmail(t, input.email) ?? staff.user_id) !== staff.user_id) throw conflict('EMAIL_TAKEN', undefined, 'email')
    updateStaff(t, staff, {
      fullName: input.fullName, phone: input.phone, email: input.email, role, employmentStatus, endDate: staff.end_date, joinDate,
      // Hidden for the other roles, so a doctor recorded as something else by mistake loses nothing.
      ...(role === 'Doctor' ? { specialty: input.specialty, licenseNumber: input.licenseNumber } : { specialty: staff.specialty, licenseNumber: staff.license_number }),
    })
    return { id: staff.id, userId: staff.user_id }
  })
}
