/** Request shapes for attendance (slice S18). Times are clinic wall time. */

import { z } from 'zod'

import { clockTime, id, isCalendarDate, optionalText } from '../../platform/http/fields.js'
import { toLocalDate, toLocalTime } from '../../shared/time.js'
import type { ShiftTimes } from './log-shift.js'

export const monthQuery = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'month must be YYYY-MM').optional() })

export const staffMonthQuery = monthQuery.extend({ staffId: id })

const times = {
  date: z.string().trim().refine(isCalendarDate, 'date must be a real calendar day (YYYY-MM-DD)'),
  clockIn: clockTime,
  clockOut: clockTime,
  totalMinutes: z.number().int().positive().optional(),
}

export const logShiftBody = z.object({ staffId: id, ...times, notes: optionalText(500) }).strict()

export const correctShiftBody = z.object({ ...times, reason: z.string().max(500) }).strict()

export const toShiftTimes = (b: { date: string; clockIn: string; clockOut: string; totalMinutes?: number | undefined }): ShiftTimes => ({
  date: toLocalDate(b.date),
  clockIn: toLocalTime(b.clockIn),
  clockOut: toLocalTime(b.clockOut),
  totalMinutes: b.totalMinutes ?? null,
})
