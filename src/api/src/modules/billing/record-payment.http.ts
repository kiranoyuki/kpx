/**
 * The HTTP boundary for recording a payment: the amount in whole đồng, how it
 * was paid, and the bank or card reference if there is one. The
 * `Idempotency-Key` header is required (`conventions.md` §7).
 */

import { z } from 'zod'

import { optionalText } from '../../platform/http/fields.js'
import { PAYMENT_METHODS, type RecordPaymentInput } from './record-payment.js'

export const paymentBody = z.object({
  amountVnd: z.number().int().positive(),
  method: z.enum(PAYMENT_METHODS),
  referenceNumber: optionalText(100),
  notes: optionalText(500),
})

export function toPaymentInput(invoiceId: string, body: z.infer<typeof paymentBody>, idempotencyKey: string): RecordPaymentInput {
  return {
    invoiceId,
    amountVnd: body.amountVnd,
    method: body.method,
    referenceNumber: body.referenceNumber ?? null,
    notes: body.notes ?? null,
    idempotencyKey,
  }
}
