/** HTTP shapes for chair readiness (slice S8.1): Zod in, plain values out. */

import { z } from 'zod'

import { blankToUndefined, clockTime, id, isCalendarDate, optionalId, optionalText } from '../../platform/http/fields.js'
import { toLocalTime } from '../../shared/time.js'
import { READINESS_STATUSES, type SetChairReadinessInput } from './set-chair-readiness.js'

export const readinessBody = z.object({
  chairId: id,
  status: z.enum(READINESS_STATUSES),
  blockerReason: optionalText(500),
  blockerOwnerId: optionalId,
  expectedTime: z.preprocess(blankToUndefined, clockTime.optional()),
  note: optionalText(1000),
})

export const readinessBoardQuery = z.object({
  date: z.preprocess(blankToUndefined, z.string().refine(isCalendarDate, 'date must be YYYY-MM-DD').optional()),
})

export function toSetChairReadinessInput(
  appointmentId: string,
  body: z.infer<typeof readinessBody>,
): SetChairReadinessInput {
  return {
    appointmentId,
    chairId: body.chairId,
    status: body.status,
    blockerReason: body.blockerReason ?? null,
    blockerOwnerId: body.blockerOwnerId ?? null,
    expectedTime: body.expectedTime === undefined ? null : toLocalTime(body.expectedTime),
    note: body.note ?? null,
  }
}
