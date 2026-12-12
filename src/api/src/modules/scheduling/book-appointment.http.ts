/**
 * The HTTP boundary for booking: Zod in, plain values out. Nothing here is
 * imported by the use case (`conventions.md` §2).
 */

import { z } from 'zod'

import type { BookAppointmentInput } from './book-appointment.js'

/**
 * An empty string — or an explicit null, which is how the clinic UI sends
 * "no chair / no assistant" — means "not supplied", not a value. Passing the
 * null through would fail `.optional()` and refuse a valid booking.
 */
const blankToUndefined = (value: unknown): unknown =>
  value === null || (typeof value === 'string' && value.trim() === '')
    ? undefined
    : value

const optionalId = z.preprocess(blankToUndefined, z.string().trim().min(1).max(100).optional())

function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (match === null) return false
  const [, y, m, d] = match.map(Number) as [string, number, number, number]
  if (m < 1 || m > 12 || d < 1) return false
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return d <= daysInMonth
}

export const bookAppointmentBody = z.object({
  personId: z.string().trim().min(1).max(100),
  doctorId: z.string().trim().min(1).max(100),
  chairId: optionalId,
  assistantId: optionalId,
  // Clinic-local business time, as written; never converted (conventions §4).
  date: z
    .string()
    .trim()
    .refine(isCalendarDate, 'date must be a real calendar day (YYYY-MM-DD)'),
  time: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'time must be HH:MM'),
  durationMinutes: z.number().int().min(1).max(1440),
  type: z.enum(['Consultation', 'Procedure', 'Followup']).default('Consultation'),
  notes: z.preprocess(blankToUndefined, z.string().trim().max(1000).optional()),
})

export type BookAppointmentBody = z.infer<typeof bookAppointmentBody>

export function toBookAppointmentInput(body: BookAppointmentBody): BookAppointmentInput {
  return {
    personId: body.personId,
    doctorId: body.doctorId,
    chairId: body.chairId ?? null,
    assistantId: body.assistantId ?? null,
    date: body.date,
    time: body.time,
    durationMinutes: body.durationMinutes,
    type: body.type,
    notes: body.notes ?? null,
  }
}
