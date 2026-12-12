/**
 * The overlap predicate behind rules 2 and 6 (`Design/rule-catalogue.md`).
 *
 * Pure, no database, no clock: intervals arrive as plain numbers and the
 * answer is a boolean. An interval is half-open — `[start, end)` — which is
 * exactly how the removed triggers read:
 *
 * ```
 * datetime(NEW.scheduled_at) < datetime(a.scheduled_at, '+' || a.duration_minutes || ' minutes')
 * AND datetime(a.scheduled_at) < datetime(NEW.scheduled_at, '+' || NEW.duration_minutes || ' minutes')
 * ```
 *
 * Consequences, each pinned by `chair-overlap.test.ts`:
 *
 * - **Touching ends do not overlap.** One appointment ending at 09:30 and the
 *   next starting at 09:30 share no minute.
 * - **Containment and identical intervals do overlap.**
 * - **A zero-length interval overlaps nothing**, not even an interval that
 *   surrounds its instant: it occupies no time, so it cannot clash. (The
 *   `duration_minutes > 0` CHECK means the database never stores one; the
 *   predicate is still total, because a rule function should not return a
 *   surprising answer at its edges.)
 */

export interface Interval {
  /** Minutes from the civil-day epoch (see `toAbsoluteMinutes`). */
  startMinutes: number
  /** Exclusive end. `endMinutes <= startMinutes` is an empty interval. */
  endMinutes: number
}

export function intervalsOverlap(a: Interval, b: Interval): boolean {
  if (a.endMinutes <= a.startMinutes || b.endMinutes <= b.startMinutes) return false
  return a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes
}

/**
 * Days from civil date (Howard Hinnant's algorithm). Pure calendar arithmetic
 * on the parts as written — a LocalDate is never round-tripped through a
 * `Date` (`conventions.md` §4).
 */
function daysFromCivil(y: number, m: number, d: number): number {
  const yy = m <= 2 ? y - 1 : y
  const era = Math.floor(yy / 400)
  const yoe = yy - era * 400
  const mp = (m + 9) % 12
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy
  return era * 146097 + doe - 719468
}

/** `2026-09-10` + `09:30` → absolute minutes, so intervals compare across days. */
export function toAbsoluteMinutes(date: string, time: string): number {
  const [y = 0, mo = 0, d = 0] = date.split('-').map(Number)
  const [hh = 0, mm = 0] = time.split(':').map(Number)
  return daysFromCivil(y, mo, d) * 1440 + hh * 60 + mm
}

/** The `[start, start+duration)` interval of a booking, in absolute minutes. */
export function intervalFor(date: string, time: string, durationMinutes: number): Interval {
  const startMinutes = toAbsoluteMinutes(date, time)
  return { startMinutes, endMinutes: startMinutes + durationMinutes }
}

/**
 * The interval of a stored `scheduled_at` (`2026-09-10 09:30:00`, the seed's
 * format). Date and time are read as written; no timezone enters.
 */
export function intervalFromScheduledAt(scheduledAt: string, durationMinutes: number): Interval {
  // Both stored shapes put the date at [0,10) and `HH:MM` at [11,16) —
  // `2026-09-10 09:00:00` (seed) and `2026-09-10T09:00:00` alike.
  return intervalFor(scheduledAt.slice(0, 10), scheduledAt.slice(11, 16), durationMinutes)
}
