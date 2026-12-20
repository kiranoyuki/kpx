/**
 * A shift's arithmetic (slice S18). Pure: no database, no clock.
 *
 * `attendance_log` keeps its times in SQLite's UTC shape, `YYYY-MM-DD HH:MM:SS`,
 * like the seed, so every stored time compares as a string with every other
 * (`shared/time.ts`). Shifts are kept to the minute: `total_minutes` is then
 * exactly the gap between the two clocks (rules 50 and 51).
 */

import { instantOfStored, type Instant } from '../../../shared/time.js'

/** Longer than this, a shift is a forgotten clock-out, which the manager corrects. */
export const MAX_SHIFT_MINUTES = 16 * 60

/** An instant as `attendance_log` stores it, cut to the minute. */
export function storedOf(instant: Instant): string {
  return `${instant.slice(0, 10)} ${instant.slice(11, 16)}:00`
}

/** The UTC day of a stored time: what `ck_att_date_is_clock_in` holds `date` to. */
export const dayOfStored = (stored: string): string => stored.slice(0, 10)

/** Whole minutes from one stored time to another. */
export function minutesBetween(from: string, to: string): number {
  return Math.round((Date.parse(instantOfStored(to)) - Date.parse(instantOfStored(from))) / 60_000)
}
