/**
 * The HTTP boundary for adding a line: name the completed session to bill. No
 * price, quantity or total is accepted — the API derives every figure (rules
 * 25 and 29).
 */

import { z } from 'zod'

import { id } from '../../platform/http/fields.js'
import type { AddLineInput } from './add-line.js'

export const addLineBody = z.object({ sessionId: id })

export function toAddLineInput(invoiceId: string, body: z.infer<typeof addLineBody>): AddLineInput {
  return { invoiceId, sessionId: body.sessionId }
}
