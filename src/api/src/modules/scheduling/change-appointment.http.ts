/**
 * HTTP shapes for appointment changes (slice S3): Zod in, plain values out.
 * The expected-previous-state fields carry rule 132 across the boundary —
 * the day-sheet row the dialog was opened from, as the client saw it.
 */

import { z } from 'zod'

import { blankToUndefined, clockTime as time, id, optionalId, optionalText } from '../../platform/http/fields.js'

const reason = optionalText(1000)
// Checks the format only; booking also checks the day exists (isCalendarDate).
// Left as it was: this change only shares the helpers.
const date = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD')

const expected = {
  expectedScheduledAt: z.string().trim().min(1).max(100),
  expectedChairId: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(100).nullable()),
}

export const rescheduleBody = z.object({
  date, time, chairId: optionalId, reason, ...expected,
})
export const cancelBody = z.object({
  reason: z.string().trim().min(1).max(1000), ...expected,
})
export const noShowBody = z.object({ reason, ...expected })
export const lateArrivalBody = z.object({
  date: z.preprocess(blankToUndefined, date.optional()),
  time: z.preprocess(blankToUndefined, time.optional()),
  capacityChecked: z.boolean().default(false),
  capacityCheckedBy: optionalId,
  reason,
  ...expected,
})
export const chairChangeBody = z.object({
  chairId: id, reason, ...expected,
})

export type RescheduleBody = z.infer<typeof rescheduleBody>
export type CancelBody = z.infer<typeof cancelBody>
export type NoShowBody = z.infer<typeof noShowBody>
export type LateArrivalBody = z.infer<typeof lateArrivalBody>
export type ChairChangeBody = z.infer<typeof chairChangeBody>
