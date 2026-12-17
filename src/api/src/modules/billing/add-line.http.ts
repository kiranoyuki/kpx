/**
 * The HTTP boundary for adding a line: name exactly one piece of work, a
 * session or a whole procedure. No price, quantity or total is accepted —
 * the API derives every figure (rules 25 and 29).
 */

import { z } from 'zod'

import { id, optionalId } from '../../platform/http/fields.js'
import type { AddLineInput } from './add-line.js'

export const addLineBody = z
  .object({ sessionId: optionalId, procedureId: optionalId })
  .refine((body) => (body.sessionId === undefined) !== (body.procedureId === undefined), {
    message: 'name exactly one of sessionId or procedureId',
    path: ['sessionId'],
  })

export const invoiceLineParams = z.object({ id, lineId: id })

export function toAddLineInput(invoiceId: string, body: z.infer<typeof addLineBody>): AddLineInput {
  return body.sessionId !== undefined
    ? { invoiceId, sessionId: body.sessionId, procedureId: null }
    : { invoiceId, sessionId: null, procedureId: body.procedureId ?? '' }
}
