/**
 * What a line still charges the patient: its own amount, less any credit made
 * against it. Money is placed on lines by this, so a payment taken after an
 * item was removed goes to the work that stays, never to the removed line.
 */

import type { Tx } from '@kpx/db'

import { creditsOn } from './billing.repository.js'
import { lineCharge, type LineFigures } from './domain/line-pricing.js'

export interface ChargedLine { line_total: number; discount_amount: number; vat_amount: number; vat_included: number }

export const figuresOf = (l: ChargedLine): LineFigures => ({
  lineTotalVnd: l.line_total, discountVnd: l.discount_amount, vatVnd: l.vat_amount, vatIncluded: l.vat_included === 1,
})
const own = (l: ChargedLine): number => lineCharge(figuresOf(l))

/** A credit's own amount is negative, so it is added. */
export const chargeLeftOn = (t: Tx, line: ChargedLine & { id: string }): number => creditsOn(t, line.id).reduce((left, credit) => left + own(credit), own(line))
