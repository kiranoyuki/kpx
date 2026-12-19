/** HTTP shapes for deposits (slice S10): Zod in, plain values out. Money is whole đồng. */

import { z } from 'zod'

import { id, optionalId, optionalText } from '../../platform/http/fields.js'
import type { ApplyDepositInput, RefundDepositInput, TakeDepositInput } from './deposits.js'
import { PAYMENT_METHODS } from './record-payment.js'

const amountVnd = z.number().int().positive()

export const takeDepositBody = z.object({
  amountVnd,
  method: z.enum(PAYMENT_METHODS),
  planId: optionalId,
  referenceNumber: optionalText(100),
  notes: optionalText(500),
})

export const refundDepositBody = z.object({
  amountVnd,
  method: z.enum(PAYMENT_METHODS),
  reason: z.string().max(500),
  referenceNumber: optionalText(100),
})

export const applyDepositBody = z.object({ invoiceLineId: id, amountVnd, note: optionalText(500) })

export const toTakeDepositInput = (personId: string, b: z.infer<typeof takeDepositBody>, key: string): TakeDepositInput => ({
  personId,
  planId: b.planId ?? null,
  amountVnd: b.amountVnd,
  method: b.method,
  referenceNumber: b.referenceNumber ?? null,
  notes: b.notes ?? null,
  idempotencyKey: key,
})

export const toRefundDepositInput = (depositId: string, b: z.infer<typeof refundDepositBody>, key: string): RefundDepositInput => ({
  depositId,
  amountVnd: b.amountVnd,
  method: b.method,
  reason: b.reason,
  referenceNumber: b.referenceNumber ?? null,
  idempotencyKey: key,
})

export const toApplyDepositInput = (depositId: string, b: z.infer<typeof applyDepositBody>, key: string): ApplyDepositInput => ({
  depositId,
  invoiceLineId: b.invoiceLineId,
  amountVnd: b.amountVnd,
  note: b.note ?? null,
  idempotencyKey: key,
})
