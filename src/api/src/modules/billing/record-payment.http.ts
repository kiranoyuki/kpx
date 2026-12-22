/**
 * The HTTP boundary for recording a payment: the amount in whole đồng, how it
 * was paid, and the bank or card reference if there is one. The
 * `Idempotency-Key` header is required (`conventions.md` §7).
 */

import { z } from 'zod'

import { id, optionalId, optionalText } from '../../platform/http/fields.js'
import { COLLECT_METHODS } from './collect-invoice.js'
import { TIMINGS } from './domain/funding.js'
import { PAYMENT_METHODS, type RecordPaymentInput } from './record-payment.js'

export const paymentBody = z.object({
  amountVnd: z.number().int().positive(),
  method: z.enum(PAYMENT_METHODS),
  referenceNumber: optionalText(100),
  notes: optionalText(500),
  /** Required for money in (rule 121, checked by the use case); a refund ignores it. */
  timing: z.enum(TIMINGS).optional(),
  visitId: optionalId,
  allocations: z.array(z.object({ invoiceLineId: id, amountVnd: z.number().int().positive() })).max(50).default([]),
})

export const collectBody = z.object({
  amountVnd: z.number().int().positive(),
  method: z.enum(COLLECT_METHODS),
  referenceNumber: optionalText(100),
})

export const allocationsBody = z.object({
  allocations: z.array(z.object({ invoiceLineId: id, amountVnd: z.number().int().positive() })).min(1).max(50),
})

export function toPaymentInput(invoiceId: string, body: z.infer<typeof paymentBody>, idempotencyKey: string): RecordPaymentInput {
  return {
    invoiceId,
    amountVnd: body.amountVnd,
    method: body.method,
    referenceNumber: body.referenceNumber ?? null,
    notes: body.notes ?? null,
    timing: body.timing ?? null,
    visitId: body.visitId ?? null,
    allocations: body.allocations,
    idempotencyKey,
  }
}
