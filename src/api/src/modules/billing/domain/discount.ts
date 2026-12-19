/**
 * Which discount an invoice gets when it is issued, and how it lands on the
 * lines. Pure: the issue command and its preview both call these.
 *
 * A discount comes from a **voucher** (a promotion code the patient brings) or
 * a manager-**approved** discount on the plan, never both (ruling 2026-12-17).
 *
 * - Rule 22, ported from `trg_invoice_issue_validates`: a Percentage takes that
 *   share of the subtotal, rounded half away from zero as SQLite's `ROUND` did;
 *   a FixedAmount takes its value, but never more than the subtotal.
 * - The ruling: of the sources still valid on the day, the one that takes more
 *   đồng off **this** invoice wins. On a tie the approved discount is used, so
 *   the voucher is not spent.
 */

import { allocate, applyBasisPoints, type BasisPoints, type Vnd } from '../../../shared/money.js'

/** A rate in basis points (1000 is 10%), or an amount in đồng. */
export type DiscountTerms = { type: 'Percentage'; rate: BasisPoints } | { type: 'FixedAmount'; amountVnd: Vnd }

export interface DiscountSource {
  kind: 'voucher' | 'approved'
  /** The promotion or the discount proposal. */
  id: string
  /** The voucher's code; null for an approved discount. */
  code: string | null
  terms: DiscountTerms
  /** What it takes off this invoice. */
  discountVnd: Vnd
}

/** Rule 22 — what a source takes off an invoice with this subtotal. */
export function discountGranted(terms: DiscountTerms, subtotalVnd: Vnd): Vnd {
  if (terms.type === 'Percentage') return applyBasisPoints(subtotalVnd, terms.rate)
  return Math.min(terms.amountVnd, subtotalVnd)
}

/** The steepest source; an approved discount wins a tie. Undefined when there is none. */
export function steepest(sources: readonly DiscountSource[]): DiscountSource | undefined {
  let best: DiscountSource | undefined
  for (const source of sources) {
    if (best === undefined || source.discountVnd > best.discountVnd) best = source
    else if (source.discountVnd === best.discountVnd && source.kind === 'approved') best = source
  }
  return best
}

/**
 * Spread the invoice's discount over its lines by their totals, so each line's
 * VAT is charged on what is actually paid for it. The leftover đồng goes on the
 * last line (`conventions.md` §5); if that would take a line below zero, the
 * excess moves to earlier lines that have room. No line is discounted past its
 * own total, and the shares always add up to the discount.
 */
export function spreadDiscount(lineTotals: readonly Vnd[], discountVnd: Vnd): Vnd[] {
  const room = lineTotals.reduce((a, b) => a + b, 0)
  if (discountVnd > room) throw new RangeError(`a discount of ${String(discountVnd)} exceeds the lines' ${String(room)}`)
  const shares = allocate(discountVnd, lineTotals)
  let excess = 0
  for (let i = shares.length - 1; i >= 0; i--) {
    const cap = lineTotals[i] ?? 0
    const share = shares[i] ?? 0
    if (share > cap) {
      excess += share - cap
      shares[i] = cap
    } else if (excess > 0) {
      const moved = Math.min(excess, cap - share)
      shares[i] = share + moved
      excess -= moved
    }
  }
  return shares
}
