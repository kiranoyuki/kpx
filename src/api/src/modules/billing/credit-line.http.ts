/**
 * The HTTP boundary for crediting a line: which line, and why. The amount is
 * never sent: a credit reverses exactly what the line charged.
 */

import { z } from 'zod'

import { id } from '../../platform/http/fields.js'
import type { CreditLineInput } from './credit-line.js'

export const creditBody = z.object({ lineId: id, reason: z.string().trim().min(3).max(200) })

/** Without an item: the whole plan. */
export const removalQuery = z.object({ procedureId: id.optional() })

export const toCreditInput = (invoiceId: string, body: z.infer<typeof creditBody>): CreditLineInput => ({
  invoiceId,
  lineId: body.lineId,
  reason: body.reason,
})
