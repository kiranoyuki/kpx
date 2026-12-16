/**
 * Zod pieces every module's `.http.ts` files share. HTTP boundary only: no use
 * case imports this (`conventions.md` §2, "Zod stops at the boundary").
 *
 * A field that only one module needs stays in that module's `fields.http.ts`
 * (planning's procedure `status`, for one). Error messages here are log-level
 * detail; the response carries `VALIDATION_FAILED` and the field (§8).
 */

import { z } from 'zod'

/**
 * An empty string, or an explicit null, means "not supplied", not a value. The
 * clinic UI sends null for "no chair / no assistant"; passing it through would
 * fail `.optional()` and refuse a valid request.
 */
export const blankToUndefined = (value: unknown): unknown =>
  value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value

/** `YYYY-MM-DD` that names a real day: `2026-02-29` is refused, `2028-02-29` is not. */
export function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (match === null) return false
  const [, y, m, d] = match.map(Number) as [string, number, number, number]
  if (m < 1 || m > 12 || d < 1) return false
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate()
}

export const id = z.string().trim().min(1).max(100)
export const optionalId = z.preprocess(blankToUndefined, id.optional())
export const optionalText = (max: number) =>
  z.preprocess(blankToUndefined, z.string().trim().max(max).optional())

/** Clinic wall-clock time, `HH:MM`, 24-hour (conventions §4). */
export const clockTime = z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'time must be HH:MM')

/** `/:id` route params. */
export const idParam = z.object({ id })
