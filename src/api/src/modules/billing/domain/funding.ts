/**
 * Money per item (slice S10): what a line still needs, and what a deposit
 * still holds. Pure; the use cases read the sums, this file does the sums.
 *
 * A line is owed its charge — gross, less its discount, plus its VAT, the
 * same figure `v_invoice_detail` calls `line_charge`. It is funded by
 * payments and deposits allocated to it, and never beyond what it is owed
 * (rules 114, 116). The invoice's own balance caps it too, so money paid as
 * a lump before allocations existed is not collected a second time.
 *
 * A deposit holds its amount, less what was applied to lines, less what was
 * refunded; it never goes below zero (rules 109, 110).
 */

import { add, subtract, type Vnd } from '../../../shared/money.js'
import { isAfter, type Instant } from '../../../shared/time.js'

export interface LineCharge {
  lineTotalVnd: Vnd
  discountVnd: Vnd
  vatVnd: Vnd
}

export const lineCharge = (l: LineCharge): Vnd => add(subtract(l.lineTotalVnd, l.discountVnd), l.vatVnd)

export interface LineFunding {
  chargeVnd: Vnd
  paidVnd: Vnd
  depositVnd: Vnd
}

/** What the line can still take: its own shortfall, and never more than the invoice still owes. */
export function lineOutstanding(f: LineFunding, invoiceBalanceVnd: Vnd): Vnd {
  const own = subtract(f.chargeVnd, add(f.paidVnd, f.depositVnd))
  return Math.max(0, Math.min(own, invoiceBalanceVnd))
}

export interface DepositUse {
  amountVnd: Vnd
  allocatedVnd: Vnd
  refundedVnd: Vnd
}

export const depositRemaining = (d: DepositUse): Vnd => subtract(d.amountVnd, add(d.allocatedVnd, d.refundedVnd))

export const TIMINGS = ['PreChair', 'PostChair'] as const
export type Timing = (typeof TIMINGS)[number] | 'Other'

/**
 * Rule 120 — money "before the chair" is for work not yet done, money "after
 * the chair" for work that was. Only a line billed per session says when its
 * work happened; an Upfront line (the whole procedure) and a pre-flow `Other`
 * payment agree with either.
 */
export function timingAgrees(timing: Timing, work: { hasSession: boolean; completedAt: Instant | null }, paidAt: Instant): boolean {
  if (timing === 'Other' || !work.hasSession) return true
  const done = work.completedAt !== null && !isAfter(work.completedAt, paidAt)
  return timing === 'PostChair' ? done : !done
}
