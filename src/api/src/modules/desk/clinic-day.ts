/** A clinic day or month as the half-open pair of stored-form instants its events fall between. */

import { addDays, instantOfSlot, toLocalDate, toLocalTime, type LocalDate } from '../../shared/time.js'

const MIDNIGHT = toLocalTime('00:00')

/** `2026-09-04T17:00:00.000Z` → `2026-09-04 17:00:00`, what `datetime(col)` gives. */
const stored = (instant: string): string => instant.slice(0, 19).replace('T', ' ')

export interface Span {
  from: string
  until: string
}

export function spanOf(first: LocalDate, afterLast: LocalDate): Span {
  return { from: stored(instantOfSlot(first, MIDNIGHT)), until: stored(instantOfSlot(afterLast, MIDNIGHT)) }
}

export const daySpan = (day: LocalDate): Span => spanOf(day, addDays(day, 1))

/** The first day of this day's month, and of the next. */
export function monthOf(day: LocalDate): { first: LocalDate; next: LocalDate } {
  const first = toLocalDate(`${day.slice(0, 7)}-01`)
  return { first, next: toLocalDate(`${addDays(first, 32).slice(0, 7)}-01`) }
}
