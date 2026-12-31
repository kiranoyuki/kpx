/**
 * "Thu" on a patient's page: invoice the work that is finished and take the
 * money for it, in one entry, with what is still owed on older invoices if the
 * patient pays that too. Without a payment it only makes the invoices, to be
 * paid later.
 *
 * The desk sends the total it showed for each plan. A total that is another by
 * now, because a price, a discount or the work itself changed on another
 * screen, is refused: the patient is never charged an amount nobody saw. That
 * is what rule 22 asks of a discount.
 *
 * Money goes to the oldest invoice first, so a part payment leaves the newest
 * one open. The commands this is made of keep their rules: `bill-plan.ts`
 * (21-30) and `collect-invoice.ts` (109-121).
 *
 * | Code                                 | Field       | Status |
 * |--------------------------------------|-------------|--------|
 * | `BILL_TOTAL_CHANGED`                 | `bills`     | 409    |
 * | `REFERENCED_ROW_MISSING`             | `bills`, `invoiceIds` | 422 |
 * | `INVOICE_NOT_PAYABLE`                | none        | 409    |
 * | `PAYMENT_EXCEEDS_BALANCE`            | `amountVnd` | 422    |
 * | `DEPOSIT_ALLOCATION_EXCEEDS_BALANCE` | `amountVnd` | 422    |
 *
 * Runs once per `Idempotency-Key`. One `write()`: a payment that is refused
 * leaves no invoice behind.
 */

import type { Transactor } from '@kpx/db'

import { once } from '../../platform/idempotency.js'
import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { clinicDateOf } from '../../shared/time.js'
import { billPlanWithin } from './bill-plan.js'
import { getInvoice, planForBilling } from './billing.repository.js'
import { collectWithin, type COLLECT_METHODS } from './collect-invoice.js'
import { patientOfPerson, payableInvoicesOf } from './deposits.repository.js'
import { balanceDue } from './domain/settlement.js'
import { legalNumber, settlementFor } from './get-invoice.js'
import { toBill } from './to-bill.js'

export interface SettleWorkInput {
  personId: string
  /** The plans to invoice, each with the total the desk was shown. */
  bills: Array<{ planId: string; totalVnd: number }>
  /** Older invoices this payment is for as well. */
  invoiceIds: string[]
  /** None: the invoices are made and paid later. */
  payment: { amountVnd: number; method: (typeof COLLECT_METHODS)[number]; referenceNumber: string | null } | null
  idempotencyKey: string
}

export interface SettledWork {
  /** What was invoiced or paid, oldest first. */
  invoices: Array<{ id: string; number: string | null; isNew: boolean; leftVnd: number }>
  paidVnd: number
}

export interface SettleWorkDeps {
  input: SettleWorkInput
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}

export function settleWork({ input, tx, clock, ids, actingUserId }: SettleWorkDeps): SettledWork {
  const at = clock.now()
  const { idempotencyKey, ...request } = input
  return tx.write((t) =>
    once(t, { command: 'settle-work', key: idempotencyKey, request, at }, () => {
      const patient = patientOfPerson(t, input.personId)
      if (patient === undefined) throw notFound('NOT_FOUND')

      for (const { planId, totalVnd } of input.bills) {
        const plan = planForBilling(t, planId)
        if (plan?.patient_id !== patient.id) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'bills')
        // Also when nothing is left of it, because somebody else invoiced it first.
        if (toBill(t, plan, clinicDateOf(at)).totalVnd !== totalVnd) throw conflict('BILL_TOTAL_CHANGED', undefined, 'bills')
      }
      for (const id of input.invoiceIds) {
        if (getInvoice(t, id)?.patient_id !== patient.id) throw unprocessable('REFERENCED_ROW_MISSING', undefined, 'invoiceIds')
      }
      // Read before the new ones are made, which are the newest.
      const inOrder = payableInvoicesOf(t, patient.id).map((i) => i.id)
      const older = [...new Set(input.invoiceIds)].sort((a, b) => inOrder.indexOf(a) - inOrder.indexOf(b))
      const made = input.bills.map(({ planId, totalVnd }) => {
        const invoice = billPlanWithin(t, { planId, at, ids })
        // What was made is what was shown, to the đồng.
        if (invoice.totalVnd !== totalVnd) throw conflict('BILL_TOTAL_CHANGED', undefined, 'bills')
        return invoice.id
      })

      const all = [...older, ...made]
      const leftOn = (id: string): number => balanceDue(getInvoice(t, id)?.total ?? 0, settlementFor(t, id))
      const { payment } = input
      if (payment !== null) {
        let left = payment.amountVnd
        for (const invoiceId of all) {
          const amountVnd = Math.min(left, leftOn(invoiceId))
          if (amountVnd <= 0) continue
          collectWithin(t, { input: { ...payment, invoiceId, amountVnd }, at, ids, actingUserId })
          left -= amountVnd
        }
        if (left > 0) throw unprocessable('PAYMENT_EXCEEDS_BALANCE', undefined, 'amountVnd')
      }

      return {
        invoices: all.map((id) => {
          const invoice = getInvoice(t, id)
          return { id, number: legalNumber(invoice?.invoice_serial ?? null, invoice?.invoice_number ?? null), isNew: made.includes(id), leftVnd: leftOn(id) }
        }),
        paidVnd: payment?.amountVnd ?? 0,
      }
    }),
  )
}
