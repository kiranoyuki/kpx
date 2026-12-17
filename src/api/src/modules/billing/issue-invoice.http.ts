/**
 * The HTTP boundary for issuing. The body names the voucher, if any, and the
 * discount the desk showed the patient; the `Idempotency-Key` header is
 * required, since issuing takes a legal number (`conventions.md` §7).
 */

import { z } from 'zod'

import { optionalText } from '../../platform/http/fields.js'
import { badRequest } from '../../shared/errors/AppError.js'
import type { IssueInvoiceInput } from './issue-invoice.js'

const voucherCode = optionalText(50)

export const issueBody = z.object({ voucherCode, discountVnd: z.number().int().min(0) })

export const issuePreviewQuery = z.object({ voucherCode })

export function idempotencyKeyOf(headers: Record<string, unknown>): string {
  const key = headers['idempotency-key']
  if (typeof key !== 'string' || key.trim() === '' || key.length > 200) {
    throw badRequest('IDEMPOTENCY_KEY_REQUIRED', undefined, 'Idempotency-Key')
  }
  return key.trim()
}

export function toIssueInput(invoiceId: string, body: z.infer<typeof issueBody>, idempotencyKey: string): IssueInvoiceInput {
  return { invoiceId, voucherCode: body.voucherCode ?? null, discountVnd: body.discountVnd, idempotencyKey }
}
