/**
 * What a line on an invoice charges, and what the invoice adds up to. Pure:
 * the caller reads the procedure, its price and its teeth; this file does the
 * arithmetic (`conventions.md` §5 — no money formula inline in a use case).
 *
 * | Rule | What it decides                                                    |
 * |------|--------------------------------------------------------------------|
 * | 25   | invoice totals are derived from the lines, never asserted          |
 * | 26   | only a Completed session may be billed                             |
 * | 27   | a Proposed or Declined procedure can never be billed               |
 * | 28   | free rework (a remedy for the clinic's own failure) bills nothing  |
 * | 29   | billing binds the procedure's price, and Upfront billing spreads   |
 * |      | the charge across the planned sessions                             |
 * | 32   | a billed session learns what its work was worth                    |
 *
 * A procedure's charge is unit price × quantity. Billed **per session**, a
 * multi-session procedure charges each session its share, split with
 * `allocate` so the shares add up to exactly the procedure's charge.
 *
 * Prices include VAT (ruling 2026-12-28): what a line charges is its price, and
 * its VAT is the part of that which is tax. An invoice from before says
 * `vatIncluded: false`. There VAT came on top, and it stays that way for the
 * credits made on it too.
 */

import { add, allocate, applyBasisPoints, multiply, subtract, sum, vatWithin, type BasisPoints, type Vnd } from '../../../shared/money.js'

/** Rule 26. */
export const isBillableSession = (status: string): boolean => status === 'Completed'

/** Rule 27 — the statuses `trg_line_billable_source` let through, verbatim. */
const BILLABLE_PROCEDURE = new Set(['Accepted', 'Scheduled', 'InProgress', 'Completed'])
export const isBillableProcedure = (status: string): boolean => BILLABLE_PROCEDURE.has(status)

/** Rule 28 — work that exists because the clinic was at fault is never charged. */
export const isFreeRework = (remedyForFailureId: string | null): boolean => remedyForFailureId !== null

export interface Charge {
  unitPriceVnd: Vnd
  quantity: number
}

/** The whole procedure, as an Upfront line bills it. */
export function procedureCharge(unitPriceVnd: Vnd, quantity: number): Charge {
  return { unitPriceVnd, quantity }
}

/**
 * What session `sessionNumber` of `plannedSessions` charges. A one-session
 * procedure keeps its unit price and quantity (3 surfaces at 800,000). A longer
 * one charges each session its share of the whole, as one unit, so the line's
 * own arithmetic still holds (`ck_line_total_is_price_times_qty`).
 *
 * Undefined past the planned sessions: an extra session was never priced.
 */
export function sessionCharge(
  unitPriceVnd: Vnd,
  quantity: number,
  plannedSessions: number,
  sessionNumber: number,
): Charge | undefined {
  if (sessionNumber < 1 || sessionNumber > plannedSessions) return undefined
  if (plannedSessions === 1) return { unitPriceVnd, quantity }
  const shares = allocate(multiply(unitPriceVnd, quantity), Array.from({ length: plannedSessions }, () => 1))
  return { unitPriceVnd: shares[sessionNumber - 1] ?? 0, quantity: 1 }
}

/**
 * Rule 29, Upfront: the procedure is billed whole, so its sessions would never
 * learn what their work was worth. Each gets an equal share, remainder on the
 * last.
 */
export function spreadOverSessions(lineTotalVnd: Vnd, plannedSessions: number): Vnd[] {
  return allocate(lineTotalVnd, Array.from({ length: plannedSessions }, () => 1))
}

/** VAT falls on the line after its discount, never on the gross (`ck_line_vat_after_discount`). */
export function lineVat(lineTotalVnd: Vnd, discountVnd: Vnd, vat: BasisPoints, vatIncluded: boolean): Vnd {
  const net = subtract(lineTotalVnd, discountVnd)
  return vatIncluded ? vatWithin(net, vat) : applyBasisPoints(net, vat)
}

/**
 * Rule 32 — what the work itself was worth: its price without the VAT in it,
 * and before any discount. Commission follows this, and nobody earns on a tax.
 */
export function workValue(lineTotalVnd: Vnd, vat: BasisPoints): Vnd {
  return subtract(lineTotalVnd, vatWithin(lineTotalVnd, vat))
}

export interface LineFigures {
  lineTotalVnd: Vnd
  discountVnd: Vnd
  vatVnd: Vnd
  vatIncluded: boolean
}

/** What the patient pays for the line. */
export function lineCharge(l: LineFigures): Vnd {
  const net = subtract(l.lineTotalVnd, l.discountVnd)
  return l.vatIncluded ? net : add(net, l.vatVnd)
}

export interface InvoiceTotals {
  subtotalVnd: Vnd
  discountVnd: Vnd
  vatVnd: Vnd
  totalVnd: Vnd
}

/** Rule 25 — each a sum over the lines, and the total is what they charge. */
export function invoiceTotals(lines: readonly LineFigures[]): InvoiceTotals {
  const subtotalVnd = sum(lines.map((l) => l.lineTotalVnd))
  const discountVnd = sum(lines.map((l) => l.discountVnd))
  const vatVnd = sum(lines.map((l) => l.vatVnd))
  return { subtotalVnd, discountVnd, vatVnd, totalVnd: sum(lines.map(lineCharge)) }
}

/**
 * A credit reverses exactly what a charged line cost the patient: its net
 * (total less its discount) at quantity 1, negated, with the same VAT rate and
 * the same way of charging it, so the credit's amount is the line's amount with
 * the sign turned. VAT rounds half away from zero, so the credit's VAT is the
 * line's VAT, negated.
 */
export function creditOf(lineTotalVnd: Vnd, discountVnd: Vnd, vat: BasisPoints, vatIncluded: boolean): LineFigures & { unitPriceVnd: Vnd } {
  const net = subtract(lineTotalVnd, discountVnd)
  return { unitPriceVnd: net, lineTotalVnd: -net, discountVnd: 0, vatVnd: lineVat(-net, 0, vat, vatIncluded), vatIncluded }
}
