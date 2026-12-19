/**
 * What an issued invoice has been paid, what is still owed, and the status that
 * follows. Pure: `record-payment` and the invoice read both use it.
 *
 * Paid so far is money received, less money refunded, plus deposits applied to
 * the invoice's lines, which is what `v_invoice_balance` shows.
 *
 * Rule 33, ported from `trg_payment_settles`: an invoice is **Paid** once what
 * was paid reaches its total, **PartiallyPaid** while something but not all
 * of it is paid, and **Issued** while nothing is.
 */

import { add, subtract, type Vnd } from '../../../shared/money.js'

export interface Settlement {
  receivedVnd: Vnd
  refundedVnd: Vnd
  depositAppliedVnd: Vnd
}

export function paidSoFar(s: Settlement): Vnd {
  return add(subtract(s.receivedVnd, s.refundedVnd), s.depositAppliedVnd)
}

export function balanceDue(totalVnd: Vnd, s: Settlement): Vnd {
  return subtract(totalVnd, paidSoFar(s))
}

/**
 * What the clinic owes the patient back: what they paid beyond the total,
 * which happens once a credit lowers the total below what was paid.
 */
export function owedToPatient(totalVnd: Vnd, s: Settlement): Vnd {
  return Math.max(0, subtract(paidSoFar(s), totalVnd))
}

/** Rule 33. */
export function settledStatus(totalVnd: Vnd, s: Settlement): 'Issued' | 'PartiallyPaid' | 'Paid' {
  const paid = paidSoFar(s)
  if (paid >= totalVnd) return 'Paid'
  return paid > 0 ? 'PartiallyPaid' : 'Issued'
}
