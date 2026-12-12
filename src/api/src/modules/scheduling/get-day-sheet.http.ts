/**
 * The HTTP boundary for the day sheet: one required clinic-local date.
 */

import { z } from 'zod'

import type { GetDaySheetDeps } from './get-day-sheet.js'

function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (match === null) return false
  const [, y, m, d] = match.map(Number) as [string, number, number, number]
  if (m < 1 || m > 12 || d < 1) return false
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate()
}

export const getDaySheetQuery = z.object({
  date: z
    .string()
    .trim()
    .refine(isCalendarDate, 'date must be a real calendar day (YYYY-MM-DD)'),
})

export type GetDaySheetQuery = z.infer<typeof getDaySheetQuery>

export function toGetDaySheetDeps(query: GetDaySheetQuery): Pick<GetDaySheetDeps, 'date'> {
  return { date: query.date }
}
