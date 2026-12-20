/**
 * HTTP shapes for the public waitlist (slice S17). A request asks for a
 * window; the fields that would make it a booking are refused by name, each
 * with its rule, before anything else is read (135, 136, 138).
 */

import { z } from 'zod'

import { isCalendarDate, optionalId, optionalText } from '../../platform/http/fields.js'
import { unprocessable } from '../../shared/errors/AppError.js'
import { PERIODS } from './domain/request.js'
import type { SubmitRequestInput } from './submit-request.js'

const BOOKING_FIELDS: Readonly<Record<string, string>> = {
  doctorId: 'WAITLIST_NOT_APPOINTMENT',
  time: 'WAITLIST_NOT_APPOINTMENT',
  scheduledAt: 'WAITLIST_NOT_APPOINTMENT',
  appointmentId: 'WAITLIST_NOT_APPOINTMENT',
  chairId: 'WAITLIST_NO_CAPACITY_HOLD',
  depositVnd: 'WAITLIST_NO_PAYMENT',
  amountVnd: 'WAITLIST_NO_PAYMENT',
  paymentMethod: 'WAITLIST_NO_PAYMENT',
}

/** Rules 135, 136, 138: a request that tries to be a booking says which rule it broke. */
export function refuseBookingFields(body: unknown): void {
  if (typeof body !== 'object' || body === null) return
  for (const key of Object.keys(body)) {
    const code = BOOKING_FIELDS[key]
    if (code !== undefined) throw unprocessable(code, undefined, key)
  }
}

export const submitRequestBody = z.object({
  fullName: z.string().trim().min(1).max(120),
  phone: z.string().trim().regex(/^\+?[\d\s.()-]{9,20}$/, 'phone must be a phone number'),
  email: z.preprocess((v) => (v === '' ? undefined : v), z.email().max(200).optional()),
  preferredDate: z.string().trim().refine(isCalendarDate, 'preferredDate must be a real calendar day (YYYY-MM-DD)'),
  preferredPeriod: z.enum(PERIODS),
  serviceCategoryId: optionalId,
  note: optionalText(500),
}).strict()

export const toSubmitRequestInput = (b: z.infer<typeof submitRequestBody>): SubmitRequestInput => ({
  fullName: b.fullName,
  phone: b.phone,
  email: b.email ?? null,
  preferredDate: b.preferredDate,
  preferredPeriod: b.preferredPeriod,
  serviceCategoryId: b.serviceCategoryId ?? null,
  note: b.note ?? null,
})

export const referenceParam = z.object({ reference: z.string().trim().min(4).max(20) })
