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
import type { SettleWorkInput } from './settle-work.js'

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

/** "Thu" on a patient's page: something to invoice, or something to pay. */
export const settleBody = z.object({
  bills: z.array(z.object({ planId: id, totalVnd: z.number().int().min(0) })).max(20).default([]),
  invoiceIds: z.array(id).max(50).default([]),
  payment: collectBody.nullable().default(null),
}).refine((b) => b.bills.length > 0 || (b.payment !== null && b.invoiceIds.length > 0), { path: ['bills'], message: 'nothing to invoice or to pay' })

export const allocationsBody = z.object({
  allocations: z.array(z.object({ invoiceLineId: id, amountVnd: z.number().int().positive() })).min(1).max(50),
})

export function toSettleInput(personId: string, { bills, invoiceIds, payment }: z.infer<typeof settleBody>, idempotencyKey: string): SettleWorkInput {
  return {
    personId, bills, invoiceIds, idempotencyKey,
    payment: payment === null ? null : { amountVnd: payment.amountVnd, method: payment.method, referenceNumber: payment.referenceNumber ?? null },
  }
}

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
