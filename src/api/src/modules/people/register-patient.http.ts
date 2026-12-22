/**
 * The HTTP boundary for registering a patient: Zod in, plain values out.
 *
 * Nothing here is imported by the use case. It may be deleted and replaced by a
 * script caller without touching a line of business logic.
 */

import { z } from 'zod'

import { isCalendarDate } from '../../platform/http/fields.js'
import type { RegisterPatientInput } from './register-patient.js'

/**
 * An empty string in a text field means "not supplied", not a value. Unlike
 * `platform/http/fields.ts`, an explicit null is *not* blank here: it is still
 * refused, as it always has been.
 */
const blankToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value

export const registerPatientBody = z.object({
  fullName: z.string().trim().min(1).max(200),
  phone: z.string().trim().min(1).max(30),
  // The schema enforces 12 digits too; refusing here names the field at the
  // boundary rather than letting a CHECK surface as a generic 422.
  nationalId: z.preprocess(
    blankToUndefined,
    z
      .string()
      .trim()
      .regex(/^\d{12}$/, 'a national ID is exactly 12 digits')
      .optional(),
  ),
  dateOfBirth: z.preprocess(blankToUndefined, z.string().trim().refine(isCalendarDate, 'must be a real calendar day (YYYY-MM-DD)').optional()),
})

export type RegisterPatientBody = z.infer<typeof registerPatientBody>

export function toRegisterPatientInput(body: RegisterPatientBody): RegisterPatientInput {
  return {
    fullName: body.fullName,
    phone: body.phone,
    nationalId: body.nationalId ?? null,
    dateOfBirth: body.dateOfBirth ?? null,
  }
}
