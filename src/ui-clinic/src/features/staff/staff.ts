/** Finding someone on the staff list, and the shapes `/desk/staff` answers with. */

import type { Role } from '../../shared/desk/api'
import { plain } from '../../shared/desk/format'

export interface StaffEntry {
  id: string
  userId: string
  fullName: string
  phone: string
  role: Role
  employmentStatus: string
  working: boolean
  entries: number
  commissionVnd: number
  payVnd: number
  wage: { type: 'Monthly' | 'Hourly'; rateVnd: number } | null
  minutes: number
  baseVnd: number
}

export interface OnePerson extends StaffEntry {
  month: string
  email: string | null
  joinDate: string
  endDate: string | null
  specialty: string | null
  licenseNumber: string | null
  /** The newest first. */
  wages: Array<{ type: 'Monthly' | 'Hourly'; rateVnd: number; from: string; reason: string | null; state: 'Next' | 'Now' | 'Past' }>
  wageOpenFrom: string
  booked: Array<{ id: string; date: string; time: string; patient: string }>
  /** Nothing is recorded for them. */
  canDelete: boolean
  commission: Array<{ date: string; patient: string | null; service: string | null; baseVnd: number; amountVnd: number }>
  adjustments: Array<{ reason: string; amountVnd: number }>
}

export const SHOW = {
  working: (s: StaffEntry) => s.working,
  away: (s: StaffEntry) => s.employmentStatus === 'OnLeave',
  left: (s: StaffEntry) => s.employmentStatus === 'Departed',
  all: () => true,
} as const
export type Show = keyof typeof SHOW
export const SHOWS = Object.keys(SHOW) as Show[]

const digits = (text: string): string => text.replace(/\D/g, '')

/** By name without accents, or by three digits or more of the phone number. */
export function findStaff<S extends Pick<StaffEntry, 'fullName' | 'phone' | 'role'>>(staff: readonly S[], typed: string, role: string | null): S[] {
  const words = plain(typed).split(/\s+/).filter(Boolean)
  const number = digits(typed)
  return staff.filter((s) => (role === null || s.role === role) && (words.every((w) => plain(s.fullName).includes(w)) || (number.length > 2 && digits(s.phone).includes(number))))
}

/** How many digits, when that is not the ten a phone number here has. A foreign number is still saved. */
export function oddLength(phone: string | undefined): number | undefined {
  const n = digits(phone ?? '').length
  return n === 0 || n === 10 ? undefined : n
}

/** Someone else on the list with the same number: often one person added twice. */
export function sameNumber<S extends Pick<StaffEntry, 'id' | 'phone'>>(staff: readonly S[], phone: string | undefined, but?: string): S | undefined {
  const number = digits(phone ?? '')
  return number === '' ? undefined : staff.find((s) => s.id !== but && digits(s.phone) === number)
}
