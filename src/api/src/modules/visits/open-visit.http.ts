/** HTTP shape for opening a visit (slice S7): Zod in, plain values out. */

import { z } from 'zod'

import { blankToUndefined, id, optionalId, optionalText } from '../../platform/http/fields.js'
import { VISIT_PATHS, type OpenVisitInput } from './open-visit.js'

export const openVisitBody = z.object({
  personId: id,
  appointmentId: optionalId,
  reason: z.string().trim().min(1).max(500),
  path: z.preprocess(blankToUndefined, z.enum(VISIT_PATHS).optional()),
  waitingArea: optionalText(100),
  notes: optionalText(1000),
})

export type OpenVisitBody = z.infer<typeof openVisitBody>

export function toOpenVisitInput(body: OpenVisitBody): OpenVisitInput {
  return {
    personId: body.personId,
    appointmentId: body.appointmentId ?? null,
    reason: body.reason,
    path: body.path ?? null,
    waitingArea: body.waitingArea ?? null,
    notes: body.notes ?? null,
  }
}
