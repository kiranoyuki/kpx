/**
 * HTTP shapes for appointment changes (slice S3): Zod in, plain values out.
 * The expected-previous-state fields carry rule 132 across the boundary —
 * the day-sheet row the dialog was opened from, as the client saw it.
 */

import { z } from 'zod'

const blankToUndefined = (value: unknown): unknown =>
  value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value

const optionalId = z.preprocess(blankToUndefined, z.string().trim().min(1).max(100).optional())
const optionalText = z.preprocess(blankToUndefined, z.string().trim().max(1000).optional())
const date = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD')
const time = z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'time must be HH:MM')

const expected = {
  expectedScheduledAt: z.string().trim().min(1).max(100),
  expectedChairId: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(100).nullable()),
}

export const rescheduleBody = z.object({
  date, time, chairId: optionalId, reason: optionalText, ...expected,
})
export const cancelBody = z.object({
  reason: z.string().trim().min(1).max(1000), ...expected,
})
export const noShowBody = z.object({ reason: optionalText, ...expected })
export const lateArrivalBody = z.object({
  date: z.preprocess(blankToUndefined, date.optional()),
  time: z.preprocess(blankToUndefined, time.optional()),
  capacityChecked: z.boolean().default(false),
  capacityCheckedBy: optionalId,
  reason: optionalText,
  ...expected,
})
export const chairChangeBody = z.object({
  chairId: z.string().trim().min(1).max(100), reason: optionalText, ...expected,
})

export type RescheduleBody = z.infer<typeof rescheduleBody>
export type CancelBody = z.infer<typeof cancelBody>
export type NoShowBody = z.infer<typeof noShowBody>
export type LateArrivalBody = z.infer<typeof lateArrivalBody>
export type ChairChangeBody = z.infer<typeof chairChangeBody>
