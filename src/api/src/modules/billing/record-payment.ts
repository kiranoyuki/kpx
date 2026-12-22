/**
 * Record money the patient paid against an issued invoice.
 *
 * | Rule | Code                      | Field      | Status |
 * |------|---------------------------|------------|--------|
 * | 121  | `PAYMENT_TIMING_REQUIRED` | `timing`   | 422    |
 * | —    | `INVOICE_NOT_PAYABLE`     | —          | 409    |
 * | —    | `PAYMENT_EXCEEDS_BALANCE` | `amountVnd`| 422    |
 * | 115–120 | (`allocate-payment.ts`) | `allocations` / `timing` | 422 |
 *
 * A draft is not yet an invoice, so it takes no payment. A payment may not be
 * more than the balance still due: a patient is never charged more than the
 * invoice. Overpaying by mistake would otherwise need a refund to undo.
 *
 * Slice S10: every payment says whether it was taken before or after the
 * chair (rule 121), may name the visit it belongs to, and may say which bill
 * items it settles — the collect screen always does. The payment and its
 * allocations are one write: a refused line leaves no payment behind.
 *
 * Rule 33: the invoice's status follows from what has been paid
 * (`domain/settlement.ts`), in the same `write()` as the payment.
 *
 * Runs once per `Idempotency-Key` (`platform/idempotency.ts`): a double-clicked
 * "Record payment" records one payment, not two. A rollback test covers the
 * payment, the status and the key together.
 */

import type { Transactor, Tx } from '@kpx/db'

import { once } from '../../platform/idempotency.js'
import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { add } from '../../shared/money.js'
import type { Instant } from '../../shared/time.js'
import { allocatePaymentRows, type AllocationRequest } from './allocate-payment.js'
import { getInvoice, insertPayment, setInvoiceStatus } from './billing.repository.js'
import { visitExists } from './deposits.repository.js'
import type { Timing } from './domain/funding.js'
import { balanceDue, settledStatus } from './domain/settlement.js'
import { getInvoiceDetail, settlementFor, type InvoiceDetail } from './get-invoice.js'

export const PAYMENT_METHODS = ['Cash', 'BankTransfer', 'Card', 'Other'] as const

/** Money in or out of an invoice: what a refund needs too. */
export interface MoneyInput {
  invoiceId: string
  amountVnd: number
  method: (typeof PAYMENT_METHODS)[number]
  referenceNumber: string | null
  notes: string | null
  idempotencyKey: string
}

export interface RecordPaymentInput extends MoneyInput {
  /** Before or after the chair; null is refused (rule 121). */
  timing: Exclude<Timing, 'Other'> | null
  visitId: string | null
  allocations: AllocationRequest[]
}

export interface RecordPaymentDeps {
  input: RecordPaymentInput
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}

const PAYABLE = new Set(['Issued', 'PartiallyPaid', 'Paid', 'Overdue'])

export function recordPayment({ input, tx, clock, ids, actingUserId }: RecordPaymentDeps): InvoiceDetail {
  // Rule 121.
  if (input.timing === null) throw unprocessable('PAYMENT_TIMING_REQUIRED', undefined, 'timing')
  const timing = input.timing
  const at = clock.now()
  const { idempotencyKey, ...request } = input

  return tx.write((t) =>
    once(t, { command: 'record-payment', key: idempotencyKey, request, at }, () => recordPaymentWithin(t, { input: { ...input, timing }, at, ids, actingUserId })),
  )
}

/** The same, inside the caller's write (`collect-invoice.ts`). */
export function recordPaymentWithin(t: Tx, { input, at, ids, actingUserId }: {
  input: Omit<RecordPaymentInput, 'idempotencyKey' | 'timing'> & { timing: Exclude<Timing, 'Other'> }
  at: Instant
  ids: Ids
  actingUserId: string
}): InvoiceDetail {
  const { timing } = input
  const invoice = getInvoice(t, input.invoiceId)
  if (invoice === undefined) throw notFound('NOT_FOUND')
  if (!PAYABLE.has(invoice.status)) throw conflict('INVOICE_NOT_PAYABLE')

  const settlement = settlementFor(t, invoice.id)
  if (input.amountVnd > balanceDue(invoice.total, settlement)) {
    throw unprocessable('PAYMENT_EXCEEDS_BALANCE', undefined, 'amountVnd')
  }

  if (input.visitId !== null && !visitExists(t, input.visitId)) {
    throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'visitId')
  }

  const paymentId = ids.next()
  insertPayment(t, {
    id: paymentId,
    invoiceId: invoice.id,
    direction: 'In',
    amountVnd: input.amountVnd,
    method: input.method,
    at,
    receivedBy: actingUserId,
    referenceNumber: input.referenceNumber,
    notes: input.notes,
    timing,
    visitId: input.visitId,
  })
  allocatePaymentRows(t, {
    id: paymentId, invoiceId: invoice.id, direction: 'In', amountVnd: input.amountVnd, timing, visitId: input.visitId,
    paidAt: at, allocatedVnd: 0, invoiceCapVnd: balanceDue(invoice.total, settlement),
  }, input.allocations, { ids, by: actingUserId, at })
  const after = { ...settlement, receivedVnd: add(settlement.receivedVnd, input.amountVnd) }
  setInvoiceStatus(t, invoice.id, settledStatus(invoice.total, after))

  const detail = getInvoiceDetail(t, invoice.id)
  if (detail === undefined) throw notFound('NOT_FOUND')
  return detail
}
