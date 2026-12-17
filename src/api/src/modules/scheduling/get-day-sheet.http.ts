/**
 * The HTTP boundary for the day sheet: one required clinic-local date.
 */

import { z } from 'zod'

import { isCalendarDate } from '../../platform/http/fields.js'
import type { GetDaySheetDeps } from './get-day-sheet.js'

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
