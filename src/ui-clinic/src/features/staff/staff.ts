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
  /** The first one that will take its place. */
  nextWage: { type: 'Monthly' | 'Hourly'; rateVnd: number; from: string } | null
  minutes: number
  baseVnd: number
}

/** Hours worked every week on one day; a day with a break has two. */
export interface Stretch {
  /** 0 is Sunday. */
  weekday: number
  from: string
  until: string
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
  hours: Stretch[]
  booked: Array<{ id: string; date: string; time: string; patient: string }>
  /** Nothing is recorded for them. */
  canDelete: boolean
  commission: Array<{ date: string; patient: string | null; service: string | null; baseVnd: number; amountVnd: number }>
  adjustments: Array<{ reason: string; amountVnd: number }>
}

/** 0 is none: not agreed yet, or taken away again. */
export const hasWage = (s: Pick<StaffEntry, 'wage'>): boolean => s.wage !== null && s.wage.rateVnd > 0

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

/** Monday first. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0] as const
export const stretchesOf = (value: unknown): Stretch[] => (typeof value === 'string' && value !== '' ? (JSON.parse(value) as Stretch[]) : [])

/** A day worked straight through midday can have a break in it. */
export const hasMidday = ([first, second]: readonly Stretch[]): boolean => first !== undefined && second === undefined && first.from < '12:00' && first.until > '13:00'
export const withBreak = (day: readonly Stretch[]): Stretch[] => day.flatMap((h) => [{ ...h, until: '12:00' }, { ...h, from: '13:00' }])
export const withoutBreak = (day: readonly Stretch[]): Stretch[] => day.slice(0, 1).map((h) => ({ ...h, until: day.at(-1)?.until ?? h.until }))
