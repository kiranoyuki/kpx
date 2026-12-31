/**
 * The booking form's option lists: every chair, doctor and assistant, with
 * the status/employment the desk needs to see.
 *
 * A simple projection (`conventions.md` §2). Nobody is filtered out here —
 * a departed doctor appears, labelled by their employment status, and
 * `book-appointment` refuses with `DOCTOR_NOT_BOOKABLE`. The read lists;
 * the command decides.
 */

import type { Transactor } from '@kpx/db'

import { chairsInUse } from './chairs.repository.js'
import { listStaffByRole } from './scheduling.repository.js'

export interface ChairOption {
  id: string
  code: string
  status: string
  bookable: boolean
}

export interface StaffOption {
  /** `staff_profile.id` — what an appointment's doctor/assistant columns hold. */
  id: string
  fullName: string
  employmentStatus: string
  bookable: boolean
}

export interface SchedulingOptions {
  chairs: ChairOption[]
  doctors: StaffOption[]
  assistants: StaffOption[]
}

function isBookable(employmentStatus: string): boolean {
  return employmentStatus === 'Intern' || employmentStatus === 'Active'
}

export function getSchedulingOptions(tx: Transactor): SchedulingOptions {
  return tx.read((t) => ({
    chairs: chairsInUse(t).map((chair) => ({
      id: chair.id,
      code: chair.code,
      status: chair.status,
      bookable: chair.status === 'Available',
    })),
    doctors: listStaffByRole(t, 'Doctor').map((row) => ({
      id: row.id,
      fullName: row.full_name,
      employmentStatus: row.employment_status,
      bookable: isBookable(row.employment_status),
    })),
    assistants: listStaffByRole(t, 'Assistant').map((row) => ({
      id: row.id,
      fullName: row.full_name,
      employmentStatus: row.employment_status,
      bookable: isBookable(row.employment_status),
    })),
  }))
}
