/**
 * The desk quote (TT04 — "Nêu hạng mục hôm nay, tổng giá, khoản đến hạn và
 * khoản của các đợt tương lai"): what each item costs, what is due today, and
 * what falls to later installments.
 *
 * A proposal invoice is **computed, never stored** (`entities.md`, "Proposal
 * invoice"): generated from the plan and the prices in force on the day. So
 * this file is pure arithmetic over values the caller read.
 *
 * | Step       | Source                                                         |
 * |------------|----------------------------------------------------------------|
 * | unit price | `price_list` for (service, material, today), base as fallback  |
 * | quantity   | the category's pricing basis against the procedure's teeth     |
 * | VAT        | the category's rate, as basis points, half away from zero      |
 * | due        | `Upfront`: in full at acceptance. `PerSession`: split across   |
 * |            | the planned sessions, remainder on the last (`allocate`)       |
 *
 * Discounts and vouchers are **not** applied here: their stacking and rounding
 * are open questions 1–3, owned by billing (S6). The quote is list price + VAT.
 */

import {
  add,
  allocate,
  applyBasisPoints,
  multiply,
  sum,
  type BasisPoints,
  type Vnd,
} from '../../../shared/money.js'

export type PricingBasis = 'PerProcedure' | 'PerTooth' | 'PerSurface' | 'PerQuadrant' | 'PerUnit'
export type PaymentMode = 'Upfront' | 'PerSession'

export interface PriceRow {
  /** Null is the category's base price. */
  materialOptionId: string | null
  unitPriceVnd: Vnd
  /** Clinic-local `YYYY-MM-DD`. */
  effectiveFrom: string
}

/**
 * The price in force on `today` — `v_current_price`'s rule, without its
 * `date('now')`: the material's own row beats the base row, and the latest
 * effective date wins within each. Undefined when nothing is priced yet.
 */
export function resolveUnitPrice(
  rows: readonly PriceRow[],
  materialOptionId: string | null,
  today: string,
): Vnd | undefined {
  const inForce = rows.filter(
    (row) =>
      row.effectiveFrom <= today &&
      (row.materialOptionId === null || row.materialOptionId === materialOptionId),
  )
  const latest = (own: boolean) =>
    inForce
      .filter((row) => (row.materialOptionId !== null) === own)
      .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1))[0]
  return (latest(true) ?? latest(false))?.unitPriceVnd
}

export interface ToothLink {
  toothCode: string
  /** Canonical surface letters, e.g. `MOD`; null for whole-tooth work. */
  surfaces: string | null
}

/**
 * How many units the basis counts. Teeth are charted in S5; until a procedure
 * has any, the count is 1 and the line says the quantity is assumed.
 */
export function quantityFor(
  basis: PricingBasis,
  teeth: readonly ToothLink[],
  /** `treatment_procedure.quantity`: the pieces, for a service counted in them. */
  pieces = 1,
): { quantity: number; assumed: boolean } {
  const counted = (() => {
    switch (basis) {
      case 'PerProcedure':
        return 1
      case 'PerUnit':
        return pieces
      case 'PerTooth':
        return teeth.length
      case 'PerSurface':
        return teeth.reduce((n, tooth) => n + (tooth.surfaces?.length ?? 0), 0)
      case 'PerQuadrant':
        return new Set(teeth.map((tooth) => tooth.toothCode.slice(0, 1))).size
    }
  })()
  return counted > 0 ? { quantity: counted, assumed: false } : { quantity: 1, assumed: basis !== 'PerProcedure' }
}

/**
 * `service_category.vat_rate` is stored as a percentage (10 = 10%). Money
 * takes basis points (§5); a rate that is not a whole number of basis points
 * is refused rather than rounded.
 */
export function percentToBasisPoints(percent: number): BasisPoints {
  const bp = percent * 100
  // Nearest integer only to absorb binary noise (8.5 * 100 = 850.0000…01);
  // anything genuinely fractional is refused below.
  const whole = Math.round(bp)
  if (Math.abs(bp - whole) > 1e-9) {
    throw new RangeError(`VAT rate ${String(percent)}% is not a whole number of basis points`)
  }
  return whole
}

export interface QuoteItemInput {
  procedureId: string
  /** Null when no price is in force — the line is shown, never totalled. */
  unitPriceVnd: Vnd | null
  quantity: number
  vatBasisPoints: BasisPoints
  plannedSessions: number
  /** The desk marked this item as done (or committed to) today. */
  today: boolean
}

export interface Installment {
  procedureId: string
  /** 1-based; Upfront items have a single installment, due at acceptance. */
  index: number
  of: number
  amountVnd: Vnd
}

export interface QuoteLine {
  procedureId: string
  unitPriceVnd: Vnd | null
  quantity: number
  lineTotalVnd: Vnd
  vatVnd: Vnd
  amountVnd: Vnd
  dueTodayVnd: Vnd
  installments: Installment[]
}

export interface Quote {
  lines: QuoteLine[]
  totalVnd: Vnd
  dueTodayVnd: Vnd
  futureVnd: Vnd
  /** Everything not due today, in item order. */
  futureInstallments: Installment[]
}

function quoteLine(item: QuoteItemInput, mode: PaymentMode): QuoteLine {
  if (item.unitPriceVnd === null) {
    return {
      procedureId: item.procedureId,
      unitPriceVnd: null,
      quantity: item.quantity,
      lineTotalVnd: 0,
      vatVnd: 0,
      amountVnd: 0,
      dueTodayVnd: 0,
      installments: [],
    }
  }
  const lineTotalVnd = multiply(item.unitPriceVnd, item.quantity)
  const vatVnd = applyBasisPoints(lineTotalVnd, item.vatBasisPoints)
  const amountVnd = add(lineTotalVnd, vatVnd)
  // Upfront bills the accepted procedure in full; PerSession bills each
  // session as it happens (`entities.md`, TreatmentPlan.paymentMode).
  const shares =
    mode === 'Upfront' ? [amountVnd] : allocate(amountVnd, Array.from({ length: item.plannedSessions }, () => 1))
  const installments = shares.map((amount, i) => ({
    procedureId: item.procedureId,
    index: i + 1,
    of: shares.length,
    amountVnd: amount,
  }))
  return {
    procedureId: item.procedureId,
    unitPriceVnd: item.unitPriceVnd,
    quantity: item.quantity,
    lineTotalVnd,
    vatVnd,
    amountVnd,
    dueTodayVnd: item.today ? (installments[0]?.amountVnd ?? 0) : 0,
    installments,
  }
}

export function computeQuote(items: readonly QuoteItemInput[], mode: PaymentMode): Quote {
  const lines = items.map((item) => quoteLine(item, mode))
  const totalVnd = sum(lines.map((line) => line.amountVnd))
  const dueTodayVnd = sum(lines.map((line) => line.dueTodayVnd))
  const futureInstallments = lines.flatMap((line, i) =>
    items[i]?.today === true ? line.installments.slice(1) : line.installments,
  )
  return {
    lines,
    totalVnd,
    dueTodayVnd,
    futureVnd: sum(futureInstallments.map((installment) => installment.amountVnd)),
    futureInstallments,
  }
}
