/** HTTP shapes for visit waits (slice S7.3): Zod in, plain values out. */

import { z } from 'zod'

import { blankToUndefined, clockTime, id, optionalText } from '../../platform/http/fields.js'
import { toLocalTime } from '../../shared/time.js'
import { WAIT_REASONS, type AddVisitWaitInput } from './add-visit-wait.js'

export const addWaitBody = z.object({
  reason: z.enum(WAIT_REASONS),
  detail: optionalText(500),
  ownerId: id,
  expectedTime: z.preprocess(blankToUndefined, clockTime.optional()),
  blocksChair: z.boolean().default(true),
})

export const resolveWaitBody = z.object({
  note: z.string().trim().min(1).max(1000),
})

export function toAddVisitWaitInput(visitId: string, body: z.infer<typeof addWaitBody>): AddVisitWaitInput {
  return {
    visitId,
    reason: body.reason,
    detail: body.detail ?? null,
    ownerId: body.ownerId,
    expectedTime: body.expectedTime === undefined ? null : toLocalTime(body.expectedTime),
    blocksChair: body.blocksChair,
  }
}
