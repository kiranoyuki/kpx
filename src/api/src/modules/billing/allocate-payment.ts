/**
 * Which bill items a payment settles (slice S10). One step, used two ways:
 * while recording a payment (`record-payment.ts`, the collect screen), and
 * afterwards for a payment taken as a lump (`POST /payments/:id/allocations`).
 *
 * | Rule | Code                                  | Field         | Status |
 * |------|---------------------------------------|---------------|--------|
 * | 118  | `REFUND_NOT_ALLOCATABLE`              | —             | 422    |
 * | 115  | `PAYMENT_ALLOCATION_EXCEEDS_PAYMENT`  | `allocations` | 422    |
 * | 116  | `PAYMENT_ALLOCATION_EXCEEDS_LINE`     | `allocations` | 422    |
 * | 117  | `PAYMENT_LINE_OTHER_INVOICE`          | `allocations` | 422    |
 * | 119  | `PAYMENT_VISIT_MISMATCH`              | `allocations` | 422    |
 * | 120  | `PAYMENT_TIMING_MISMATCH`             | `timing`      | 422    |
 *
 * The payment is judged first (118, 115), then each line in numeric rule
 * order. A line named twice counts both amounts against what it owes.
 */

import type { Transactor, Tx } from '@kpx/db'

import { once } from '../../platform/idempotency.js'
import type { Clock } from '../../shared/clock.js'
import { notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { sum, type Vnd } from '../../shared/money.js'
import { instantOfStored, type Instant } from '../../shared/time.js'
import { getInvoice } from './billing.repository.js'
import {
  allocatedFromPayment,
  getFundingLine,
  getPaymentForAllocation,
  insertPaymentAllocation,
  lineFunded,
} from './deposits.repository.js'
import { lineCharge, lineOutstanding, timingAgrees, type Timing } from './domain/funding.js'
import { balanceDue } from './domain/settlement.js'
import { settlementFor } from './get-invoice.js'

export interface AllocationRequest {
  invoiceLineId: string
  amountVnd: number
}

export interface PaymentToAllocate {
  id: string
  invoiceId: string
  direction: 'In' | 'Out'
  amountVnd: Vnd
  timing: Timing
  visitId: string | null
  paidAt: Instant
  /** Already allocated from this payment. */
  allocatedVnd: Vnd
  /** What the invoice can still take: a line is never funded beyond it. */
  invoiceCapVnd: Vnd
}

export function allocatePaymentRows(
  t: Tx,
  payment: PaymentToAllocate,
  requests: readonly AllocationRequest[],
  ctx: { ids: Ids; by: string; at: string },
): void {
  if (requests.length === 0) return
  // Rule 118.
  if (payment.direction === 'Out') throw unprocessable('REFUND_NOT_ALLOCATABLE')
  // Rule 115.
  if (payment.allocatedVnd + sum(requests.map((r) => r.amountVnd)) > payment.amountVnd) {
    throw unprocessable('PAYMENT_ALLOCATION_EXCEEDS_PAYMENT', undefined, 'allocations')
  }

  const pending = new Map<string, Vnd>()
  for (const r of requests) {
    const line = getFundingLine(t, r.invoiceLineId)
    if (line === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'allocations')
    const funded = lineFunded(t, line.id)
    const already = pending.get(line.id) ?? 0
    const charge = lineCharge({ lineTotalVnd: line.line_total, discountVnd: line.discount_amount, vatVnd: line.vat_amount })
    // Rule 116.
    if (already + r.amountVnd > lineOutstanding({ chargeVnd: charge, paidVnd: funded.paid, depositVnd: funded.deposit }, payment.invoiceCapVnd)) {
      throw unprocessable('PAYMENT_ALLOCATION_EXCEEDS_LINE', undefined, 'allocations')
    }
    // Rule 117.
    if (line.invoice_id !== payment.invoiceId) throw unprocessable('PAYMENT_LINE_OTHER_INVOICE', undefined, 'allocations')
    // Rule 119.
    if (payment.visitId !== null && line.visit_id !== null && payment.visitId !== line.visit_id) {
      throw unprocessable('PAYMENT_VISIT_MISMATCH', undefined, 'allocations')
    }
    // Rule 120.
    const work = { hasSession: line.has_session === 1, completedAt: line.session_completed_at === null ? null : instantOfStored(line.session_completed_at) }
    if (!timingAgrees(payment.timing, work, payment.paidAt)) throw unprocessable('PAYMENT_TIMING_MISMATCH', undefined, 'timing')

    pending.set(line.id, already + r.amountVnd)
    insertPaymentAllocation(t, { id: ctx.ids.next(), paymentId: payment.id, lineId: line.id, amountVnd: r.amountVnd, by: ctx.by, at: ctx.at })
  }
}

export interface AllocatePaymentInput {
  paymentId: string
  allocations: AllocationRequest[]
  idempotencyKey: string
}

/** Allocate a payment taken earlier as a lump. Runs once per `Idempotency-Key`. */
export function allocatePayment({ input, tx, clock, ids, actingUserId }: {
  input: AllocatePaymentInput
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}): { paymentId: string; allocatedVnd: Vnd } {
  const at = clock.now()
  const { idempotencyKey, ...request } = input
  return tx.write((t) =>
    once(t, { command: 'allocate-payment', key: idempotencyKey, request, at }, () => {
      const p = getPaymentForAllocation(t, input.paymentId)
      if (p === undefined) throw notFound('NOT_FOUND')
      const invoice = getInvoice(t, p.invoice_id)
      if (invoice === undefined) throw notFound('NOT_FOUND')
      const allocated = allocatedFromPayment(t, p.id)
      // The payment is already counted as paid, so what it has not yet placed is still room on the invoice.
      const cap = Math.max(0, balanceDue(invoice.total, settlementFor(t, invoice.id))) + (p.amount - allocated)
      allocatePaymentRows(t, {
        id: p.id, invoiceId: p.invoice_id, direction: p.direction, amountVnd: p.amount, timing: p.timing as Timing,
        visitId: p.visit_id, paidAt: instantOfStored(p.paid_at), allocatedVnd: allocated, invoiceCapVnd: cap,
      }, input.allocations, { ids, by: actingUserId, at })
      return { paymentId: p.id, allocatedVnd: allocatedFromPayment(t, p.id) }
    }),
  )
}
