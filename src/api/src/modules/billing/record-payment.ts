/**
 * Record money the patient paid against an issued invoice.
 *
 * | Rule | Code                      | Field      | Status |
 * |------|---------------------------|------------|--------|
 * | —    | `INVOICE_NOT_PAYABLE`     | —          | 409    |
 * | —    | `PAYMENT_EXCEEDS_BALANCE` | `amountVnd`| 422    |
 *
 * A draft is not yet an invoice, so it takes no payment. A payment may not be
 * more than the balance still due: a patient is never charged more than the
 * invoice. Overpaying by mistake would otherwise need a refund to undo.
 *
 * Rule 33: the invoice's status follows from what has been paid
 * (`domain/settlement.ts`), in the same `write()` as the payment.
 *
 * Runs once per `Idempotency-Key` (`platform/idempotency.ts`): a double-clicked
 * "Record payment" records one payment, not two. A rollback test covers the
 * payment, the status and the key together.
 */

import type { Transactor } from '@kpx/db'

import { once } from '../../platform/idempotency.js'
import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { add } from '../../shared/money.js'
import { getInvoice, insertPayment, setInvoiceStatus } from './billing.repository.js'
import { balanceDue, settledStatus } from './domain/settlement.js'
import { getInvoiceDetail, settlementFor, type InvoiceDetail } from './get-invoice.js'

export const PAYMENT_METHODS = ['Cash', 'BankTransfer', 'Card', 'Other'] as const

export interface RecordPaymentInput {
  invoiceId: string
  amountVnd: number
  method: (typeof PAYMENT_METHODS)[number]
  referenceNumber: string | null
  notes: string | null
  idempotencyKey: string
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
  const at = clock.now()
  const { idempotencyKey, ...request } = input

  return tx.write((t) =>
    once(t, { command: 'record-payment', key: idempotencyKey, request, at }, () => {
      const invoice = getInvoice(t, input.invoiceId)
      if (invoice === undefined) throw notFound('NOT_FOUND')
      if (!PAYABLE.has(invoice.status)) throw conflict('INVOICE_NOT_PAYABLE')

      const settlement = settlementFor(t, invoice.id)
      if (input.amountVnd > balanceDue(invoice.total, settlement)) {
        throw unprocessable('PAYMENT_EXCEEDS_BALANCE', undefined, 'amountVnd')
      }

      insertPayment(t, {
        id: ids.next(),
        invoiceId: invoice.id,
        direction: 'In',
        amountVnd: input.amountVnd,
        method: input.method,
        at,
        receivedBy: actingUserId,
        referenceNumber: input.referenceNumber,
        notes: input.notes,
      })
      const after = { ...settlement, receivedVnd: add(settlement.receivedVnd, input.amountVnd) }
      setInvoiceStatus(t, invoice.id, settledStatus(invoice.total, after))

      const detail = getInvoiceDetail(t, invoice.id)
      if (detail === undefined) throw notFound('NOT_FOUND')
      return detail
    }),
  )
}
