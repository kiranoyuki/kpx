/**
 * Pay money back to the patient: a payment going Out.
 *
 * | Rule | Code                  | Field       | Status |
 * |------|-----------------------|-------------|--------|
 * | 34   | `REFUND_NEEDS_CREDIT` | —           | 422    |
 * | —    | `INVOICE_NOT_PAYABLE` | —           | 409    |
 * | —    | `REFUND_EXCEEDS_OWED` | `amountVnd` | 422    |
 *
 * Rule 34, ported from `trg_refund_needs_determination`: a refund follows a
 * credit on the invoice, never stands alone. It is never more than the patient
 * is owed: what they paid beyond the invoice's total once credited.
 *
 * Rule 33: the status follows what is left paid. Runs once per
 * `Idempotency-Key`; one `write()` for the refund, the status and the key.
 */

import type { Transactor } from '@kpx/db'

import { once } from '../../platform/idempotency.js'
import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { add } from '../../shared/money.js'
import { getInvoice, insertPayment, linesOf, setInvoiceStatus } from './billing.repository.js'
import { owedToPatient, settledStatus } from './domain/settlement.js'
import { getInvoiceDetail, settlementFor, type InvoiceDetail } from './get-invoice.js'
import type { RecordPaymentInput } from './record-payment.js'

export interface RefundDeps {
  input: RecordPaymentInput
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}

const REFUNDABLE = new Set(['Issued', 'PartiallyPaid', 'Paid', 'Overdue'])

export function refundPayment({ input, tx, clock, ids, actingUserId }: RefundDeps): InvoiceDetail {
  const at = clock.now()
  const { idempotencyKey, ...request } = input

  return tx.write((t) =>
    once(t, { command: 'refund-payment', key: idempotencyKey, request, at }, () => {
      const invoice = getInvoice(t, input.invoiceId)
      if (invoice === undefined) throw notFound('NOT_FOUND')
      if (!REFUNDABLE.has(invoice.status)) throw conflict('INVOICE_NOT_PAYABLE')

      // Rule 34.
      if (!linesOf(t, invoice.id).some((l) => l.line_total < 0)) throw unprocessable('REFUND_NEEDS_CREDIT')

      const settlement = settlementFor(t, invoice.id)
      if (input.amountVnd > owedToPatient(invoice.total, settlement)) {
        throw unprocessable('REFUND_EXCEEDS_OWED', undefined, 'amountVnd')
      }

      insertPayment(t, {
        id: ids.next(),
        invoiceId: invoice.id,
        direction: 'Out',
        amountVnd: input.amountVnd,
        method: input.method,
        at,
        receivedBy: actingUserId,
        referenceNumber: input.referenceNumber,
        notes: input.notes,
      })
      const after = { ...settlement, refundedVnd: add(settlement.refundedVnd, input.amountVnd) }
      setInvoiceStatus(t, invoice.id, settledStatus(invoice.total, after))

      const detail = getInvoiceDetail(t, invoice.id)
      if (detail === undefined) throw notFound('NOT_FOUND')
      return detail
    }),
  )
}
