/**
 * Prices a procedure for billing: the unit price, the quantity its pricing
 * basis counts, the VAT rate, and what the line says. Shared by `add-line` and
 * the billing read, so what the desk is offered is what a line will charge.
 *
 * Planning owns how a price and a quantity are found (`planning/domain/quote.ts`,
 * the desk quote). Billing reuses those rules rather than keeping a second
 * copy that could drift from the quote the patient was shown.
 *
 * Rule 29: once a procedure has been charged its price is bound
 * (`treatment_procedure.unit_price`), and later lines use the bound price even
 * if the price list has moved since.
 */

import type { Tx } from '@kpx/db'

import type { BasisPoints, Vnd } from '../../shared/money.js'
import { percentToBasisPoints, quantityFor, resolveUnitPrice, type PricingBasis } from '../planning/domain/quote.js'
import { pricesFor, teethFor } from '../planning/planning.repository.js'
import type { WorkRow } from './billing.repository.js'

export type PricedWork =
  | {
      ok: true
      unitPriceVnd: Vnd
      quantity: number
      /** `service_category.vat_rate`, a percentage, as the line stores it. */
      vatRate: number
      vatBasisPoints: BasisPoints
      toothCodes: string | null
      surfaces: string | null
    }
  | { ok: false; code: 'LINE_PRICE_NOT_SET' | 'LINE_QUANTITY_UNKNOWN' }

export function priceWork(tx: Tx, work: WorkRow, today: string): PricedWork {
  const unitPriceVnd =
    work.unit_price ??
    resolveUnitPrice(
      pricesFor(tx, [work.service_category_id]).map((row) => ({
        materialOptionId: row.material_option_id,
        unitPriceVnd: row.unit_price,
        effectiveFrom: row.effective_from,
      })),
      work.material_option_id,
      today,
    )
  if (unitPriceVnd === undefined) return { ok: false, code: 'LINE_PRICE_NOT_SET' }

  const teeth = teethFor(tx, [work.procedure_id]).map((t) => ({ toothCode: t.tooth_code, surfaces: t.surfaces }))
  const { quantity, assumed } = quantityFor(work.pricing_basis as PricingBasis, teeth, work.quantity)
  // A quote may assume one unit; a legal invoice may not.
  if (assumed) return { ok: false, code: 'LINE_QUANTITY_UNKNOWN' }

  return {
    ok: true,
    unitPriceVnd,
    quantity,
    vatRate: work.vat_rate,
    vatBasisPoints: percentToBasisPoints(work.vat_rate),
    toothCodes: teeth.length === 0 ? null : teeth.map((t) => t.toothCode).join(', '),
    surfaces: teeth.length === 1 ? (teeth[0]?.surfaces ?? null) : null,
  }
}

/** What the line says: a snapshot, so a later correction to the chart never moves an issued bill. */
export function describeWork(
  work: WorkRow,
  priced: { toothCodes: string | null; surfaces: string | null },
  session?: { number: number },
): string {
  const parts = [work.material === null ? work.service : `${work.service} — ${work.material}`]
  if (priced.toothCodes !== null) {
    parts.push(`tooth ${priced.toothCodes}${priced.surfaces === null ? '' : ` ${priced.surfaces}`}`)
  }
  const name = parts.join(', ')
  if (session === undefined || work.planned_sessions === 1) return name
  return `${name} (session ${String(session.number)} of ${String(work.planned_sessions)})`
}
