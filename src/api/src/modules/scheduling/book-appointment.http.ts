/**
 * The HTTP boundary for booking: Zod in, plain values out. Nothing here is
 * imported by the use case (`conventions.md` §2).
 */

import { z } from 'zod'

import { clockTime, id, isCalendarDate, optionalId, optionalText } from '../../platform/http/fields.js'
import type { BookAppointmentInput } from './book-appointment.js'

export const bookAppointmentBody = z.object({
  personId: id,
  doctorId: id,
  chairId: optionalId,
  assistantId: optionalId,
  // Clinic-local business time, as written; never converted (conventions §4).
  date: z
    .string()
    .trim()
    .refine(isCalendarDate, 'date must be a real calendar day (YYYY-MM-DD)'),
  time: clockTime,
  durationMinutes: z.number().int().min(1).max(1440),
  type: z.enum(['Consultation', 'Procedure', 'Followup']).default('Consultation'),
  notes: optionalText(1000),
  fromFollowUp: z.boolean().optional(),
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
    fromFollowUp: body.fromFollowUp ?? false,
  }
}
