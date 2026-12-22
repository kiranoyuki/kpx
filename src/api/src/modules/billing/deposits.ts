/**
 * Deposits (slice S10): patient money held before it belongs to a line.
 * Taking one, refunding part of one, and applying one to a line are three
 * money commands; each runs once per `Idempotency-Key` and in one `write()`.
 *
 * | Rule | Code                                 | Command  | Field          | Status |
 * |------|--------------------------------------|----------|----------------|--------|
 * | 112  | `DEPOSIT_PLAN_OTHER_PATIENT`         | take     | `planId`       | 422    |
 * | 110  | `DEPOSIT_REFUND_EXCEEDS_BALANCE`     | refund   | `amountVnd`    | 422    |
 * | 113  | `DEPOSIT_REFUND_NOT_ORIGINAL`        | refund   | `depositId`    | 422    |
 * | 109  | `DEPOSIT_ALLOCATION_EXCEEDS_BALANCE` | apply    | `amountVnd`    | 422    |
 * | 111  | `DEPOSIT_LINE_OTHER_PATIENT`         | apply    | `invoiceLineId`| 422    |
 * | 114  | `DEPOSIT_ALLOCATION_EXCEEDS_LINE`    | apply    | `amountVnd`    | 422    |
 * | —    | `INVOICE_NOT_PAYABLE`                | apply    | —              | 409    |
 *
 * A refund is a new `Out` row pointing at the original; nothing is edited.
 * Applying a deposit pays the line, so the invoice's status follows (rule 33)
 * in the same write.
 */

import type { Transactor, Tx } from '@kpx/db'

import { once } from '../../platform/idempotency.js'
import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { setInvoiceStatus } from './billing.repository.js'
import {
  depositUse,
  getDeposit,
  getFundingLine,
  insertDeposit,
  insertDepositAllocation,
  lineFunded,
  patientOfPerson,
  patientOfPlan,
} from './deposits.repository.js'
import { depositRemaining, lineCharge, lineOutstanding } from './domain/funding.js'
import { balanceDue, settledStatus } from './domain/settlement.js'
import { settlementFor } from './get-invoice.js'
import { PAYMENT_METHODS } from './record-payment.js'

type Method = (typeof PAYMENT_METHODS)[number]

interface MoneyDeps {
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}

export interface TakeDepositInput {
  personId: string
  planId: string | null
  amountVnd: number
  method: Method
  referenceNumber: string | null
  notes: string | null
  idempotencyKey: string
}

export function takeDeposit({ input, tx, clock, ids, actingUserId }: MoneyDeps & { input: TakeDepositInput }): { id: string } {
  const at = clock.now()
  const { idempotencyKey, ...request } = input
  return tx.write((t) =>
    once(t, { command: 'take-deposit', key: idempotencyKey, request, at }, () => {
      const patient = patientOfPerson(t, input.personId)
      if (patient === undefined) throw notFound('NOT_FOUND')
      if (input.planId !== null) {
        const owner = patientOfPlan(t, input.planId)
        if (owner === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'planId')
        // Rule 112.
        if (owner !== patient.id) throw unprocessable('DEPOSIT_PLAN_OTHER_PATIENT', undefined, 'planId')
      }
      const id = ids.next()
      insertDeposit(t, {
        id, patientId: patient.id, planId: input.planId, direction: 'In', amountVnd: input.amountVnd, method: input.method,
        at, receivedBy: actingUserId, refundOf: null, reason: null, referenceNumber: input.referenceNumber, notes: input.notes,
      })
      return { id }
    }),
  )
}

export interface RefundDepositInput {
  depositId: string
  amountVnd: number
  method: Method
  reason: string
  referenceNumber: string | null
  idempotencyKey: string
}

export function refundDeposit({ input, tx, clock, ids, actingUserId }: MoneyDeps & { input: RefundDepositInput }): { id: string } {
  const reason = input.reason.trim()
  if (reason === '') throw unprocessable('REQUIRED_FIELD_MISSING', undefined, 'reason')
  const at = clock.now()
  const { idempotencyKey, ...request } = input
  return tx.write((t) =>
    once(t, { command: 'refund-deposit', key: idempotencyKey, request, at }, () => {
      const deposit = getDeposit(t, input.depositId)
      if (deposit === undefined) throw notFound('NOT_FOUND')
      // Rule 113 — a refund points at the money received, never at another refund.
      if (deposit.direction !== 'In') throw unprocessable('DEPOSIT_REFUND_NOT_ORIGINAL', undefined, 'depositId')
      const use = depositUse(t, deposit.id)
      // Rule 110.
      if (input.amountVnd > depositRemaining({ amountVnd: deposit.amount_vnd, allocatedVnd: use.allocated, refundedVnd: use.refunded })) {
        throw unprocessable('DEPOSIT_REFUND_EXCEEDS_BALANCE', undefined, 'amountVnd')
      }
      const id = ids.next()
      insertDeposit(t, {
        id, patientId: deposit.patient_id, planId: deposit.treatment_plan_id, direction: 'Out', amountVnd: input.amountVnd,
        method: input.method, at, receivedBy: actingUserId, refundOf: deposit.id, reason,
        referenceNumber: input.referenceNumber, notes: null,
      })
      return { id }
    }),
  )
}

export interface ApplyDepositInput {
  depositId: string
  invoiceLineId: string
  amountVnd: number
  note: string | null
  idempotencyKey: string
}

export interface AppliedDeposit {
  id: string
  depositId: string
  invoiceLineId: string
  amountVnd: number
  invoiceStatus: string
}

const PAYABLE = new Set(['Issued', 'PartiallyPaid', 'Overdue'])

export function applyDeposit({ input, tx, clock, ids, actingUserId }: MoneyDeps & { input: ApplyDepositInput }): AppliedDeposit {
  const at = clock.now()
  const { idempotencyKey, ...request } = input
  return tx.write((t) =>
    once(t, { command: 'apply-deposit', key: idempotencyKey, request, at }, () => applyDepositWithin(t, { input, at, ids, actingUserId })),
  )
}

/** The same, inside the caller's write (`collect-invoice.ts`). */
export function applyDepositWithin(t: Tx, { input, at, ids, actingUserId }: {
  input: Omit<ApplyDepositInput, 'idempotencyKey'>
  at: Instant
  ids: Ids
  actingUserId: string
}): AppliedDeposit {
  const deposit = getDeposit(t, input.depositId)
  if (deposit === undefined || deposit.direction !== 'In') throw notFound('NOT_FOUND')
  const line = getFundingLine(t, input.invoiceLineId)
  if (line === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'invoiceLineId')

  const use = depositUse(t, deposit.id)
  // Rule 109.
  if (input.amountVnd > depositRemaining({ amountVnd: deposit.amount_vnd, allocatedVnd: use.allocated, refundedVnd: use.refunded })) {
    throw unprocessable('DEPOSIT_ALLOCATION_EXCEEDS_BALANCE', undefined, 'amountVnd')
  }
  // Rule 111.
  if (line.patient_id !== deposit.patient_id) throw unprocessable('DEPOSIT_LINE_OTHER_PATIENT', undefined, 'invoiceLineId')
  if (!PAYABLE.has(line.invoice_status)) throw conflict('INVOICE_NOT_PAYABLE', undefined, 'invoiceLineId')

  const settlement = settlementFor(t, line.invoice_id)
  const funded = lineFunded(t, line.id)
  const charge = lineCharge({ lineTotalVnd: line.line_total, discountVnd: line.discount_amount, vatVnd: line.vat_amount })
  // Rule 114.
  if (input.amountVnd > lineOutstanding({ chargeVnd: charge, paidVnd: funded.paid, depositVnd: funded.deposit }, balanceDue(line.invoice_total, settlement))) {
    throw unprocessable('DEPOSIT_ALLOCATION_EXCEEDS_LINE', undefined, 'amountVnd')
  }

  const id = ids.next()
  insertDepositAllocation(t, { id, depositId: deposit.id, lineId: line.id, amountVnd: input.amountVnd, by: actingUserId, at, note: input.note })
  // Rule 33 — the deposit pays the line, so the invoice may now be settled.
  const status = settledStatus(line.invoice_total, { ...settlement, depositAppliedVnd: settlement.depositAppliedVnd + input.amountVnd })
  setInvoiceStatus(t, line.invoice_id, status)
  return { id, depositId: deposit.id, invoiceLineId: line.id, amountVnd: input.amountVnd, invoiceStatus: status }
}

