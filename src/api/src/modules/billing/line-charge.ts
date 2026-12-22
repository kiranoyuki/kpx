/**
 * What a line still charges the patient: its own amount, less any credit made
 * against it. Money is placed on lines by this, so a payment taken after an
 * item was removed goes to the work that stays, never to the removed line.
 */

import type { Tx } from '@kpx/db'

import { creditsOn } from './billing.repository.js'
import { lineCharge } from './domain/funding.js'

interface Line { id: string; line_total: number; discount_amount: number; vat_amount: number }

const own = (l: Omit<Line, 'id'>): number => lineCharge({ lineTotalVnd: l.line_total, discountVnd: l.discount_amount, vatVnd: l.vat_amount })

/** A credit's own amount is negative, so it is added. */
export const chargeLeftOn = (t: Tx, line: Line): number => creditsOn(t, line.id).reduce((left, credit) => left + own(credit), own(line))
