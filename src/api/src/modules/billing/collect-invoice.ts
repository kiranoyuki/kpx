/**
 * "Thu tiền": take money for an issued invoice, in one entry, by cash, transfer
 * or card, or out of the deposits the clinic already holds.
 *
 * The amount is spread over the invoice's lines, oldest first, so each visit's
 * balance (rule 96) follows without anyone picking lines. The two commands it
 * is made of keep their rules: `record-payment.ts` (115–121) and `deposits.ts`
 * (109–114). Lines are billed once the work is done, so money taken here is
 * "after the chair" (rule 120).
 *
 * | Code                             | Field       | Status |
 * |----------------------------------|-------------|--------|
 * | `INVOICE_NOT_PAYABLE`            | —           | 409    |
 * | `PAYMENT_EXCEEDS_BALANCE`        | `amountVnd` | 422    |
 * | `DEPOSIT_ALLOCATION_EXCEEDS_BALANCE` | `amountVnd` | 422 |
 *
 * Runs once per `Idempotency-Key`.
 */

import type { Transactor, Tx } from '@kpx/db'

import { once } from '../../platform/idempotency.js'
import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { getInvoice, linesOf } from './billing.repository.js'
import { depositUse, heldDepositsOf, lineFunded } from './deposits.repository.js'
import { applyDepositWithin } from './deposits.js'
import { depositRemaining } from './domain/funding.js'
import { chargeLeftOn } from './line-charge.js'
import { balanceDue } from './domain/settlement.js'
import { getInvoiceDetail, settlementFor, type InvoiceDetail } from './get-invoice.js'
import { recordPaymentWithin } from './record-payment.js'

export const COLLECT_METHODS = ['Cash', 'BankTransfer', 'Card', 'Deposit'] as const

export interface CollectInvoiceDeps {
  input: { invoiceId: string; amountVnd: number; method: (typeof COLLECT_METHODS)[number]; referenceNumber: string | null; idempotencyKey: string }
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}

const PAYABLE = new Set(['Issued', 'PartiallyPaid', 'Overdue'])

/** The amount spread over the lines still short, in invoice order. */
function spread(t: Tx, invoiceId: string, amountVnd: number): Array<{ invoiceLineId: string; amountVnd: number }> {
  const parts: Array<{ invoiceLineId: string; amountVnd: number }> = []
  let left = amountVnd
  for (const line of linesOf(t, invoiceId)) {
    const funded = lineFunded(t, line.id)
    const charge = chargeLeftOn(t, line)
    const part = Math.min(left, charge - funded.paid - funded.deposit)
    if (part <= 0) continue
    parts.push({ invoiceLineId: line.id, amountVnd: part })
    left -= part
  }
  return parts
}

export function collectInvoice({ input, tx, clock, ids, actingUserId }: CollectInvoiceDeps): InvoiceDetail {
  const at = clock.now()
  const { idempotencyKey, ...request } = input
  return tx.write((t) =>
    once(t, { command: 'collect-invoice', key: idempotencyKey, request, at }, () => collectWithin(t, { input: request, at, ids, actingUserId })),
  )
}

/** The same, inside the caller's write (`settle-work.ts`). */
export function collectWithin(t: Tx, { input, at, ids, actingUserId }: {
  input: Omit<CollectInvoiceDeps['input'], 'idempotencyKey'>
  at: Instant
  ids: Ids
  actingUserId: string
}): InvoiceDetail {
  const invoice = getInvoice(t, input.invoiceId)
  if (invoice === undefined) throw notFound('NOT_FOUND')
  if (!PAYABLE.has(invoice.status)) throw conflict('INVOICE_NOT_PAYABLE')
  if (input.amountVnd > balanceDue(invoice.total, settlementFor(t, invoice.id))) {
    throw unprocessable('PAYMENT_EXCEEDS_BALANCE', undefined, 'amountVnd')
  }
  const parts = spread(t, invoice.id, input.amountVnd)
  if (input.method !== 'Deposit') {
    return recordPaymentWithin(t, {
      input: {
        invoiceId: invoice.id, amountVnd: input.amountVnd, method: input.method, referenceNumber: input.referenceNumber,
        notes: null, timing: 'PostChair', visitId: null, allocations: parts,
      },
      at, ids, actingUserId,
    })
  }

  const held = heldDepositsOf(t, invoice.patient_id).map((d) => {
    const use = depositUse(t, d.id)
    return { id: d.id, left: depositRemaining({ amountVnd: d.amount_vnd, allocatedVnd: use.allocated, refundedVnd: use.refunded }) }
  })
  if (input.amountVnd > held.reduce((n, d) => n + d.left, 0)) {
    throw unprocessable('DEPOSIT_ALLOCATION_EXCEEDS_BALANCE', undefined, 'amountVnd')
  }
  for (const part of parts) {
    let need = part.amountVnd
    for (const deposit of held) {
      const amountVnd = Math.min(need, deposit.left)
      if (amountVnd === 0) continue
      applyDepositWithin(t, { input: { depositId: deposit.id, invoiceLineId: part.invoiceLineId, amountVnd, note: null }, at, ids, actingUserId })
      deposit.left -= amountVnd
      need -= amountVnd
    }
  }
  const detail = getInvoiceDetail(t, invoice.id)
  if (detail === undefined) throw notFound('NOT_FOUND')
  return detail
}
