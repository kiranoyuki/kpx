/**
 * Where an order at a labo stands, and what a trip there may cost. Pure.
 *
 * ```
 * Out ──► Back ──► Fitted        an order that is not cancelled ──► Cancelled
 *  ▲        │         │
 *  └────────┴─────────┘  sent again, as often as it takes
 * ```
 *
 * Late is Out past the day the labo named. Nothing is stored about it: it
 * follows from the last trip and today.
 */

import { daysBetween, type LocalDate } from '../../../shared/time.js'

/** Why work went back to the labo after its first trip. */
export const AGAIN_REASONS = ['TryIn', 'LabFault', 'ClinicFault'] as const
export type AgainReason = (typeof AGAIN_REASONS)[number]

/** Going on after a try-in is part of the first cost, and a labo mends its own mistake for nothing. */
export const mayCost = (reason: string): boolean => reason === 'First' || reason === 'ClinicFault'

/**
 * How many of an item go to one service when nobody says. The first time a crown
 * is one tooth and a bridge as many as it has; work made by the piece counts its
 * pieces. What a labo asks for a mistake of the clinic is one amount for the service.
 */
export function unitsOf(item: { toothScope: string; teeth: readonly unknown[]; quantity: number }, reason: string): number {
  if (reason !== 'First') return 1
  if (item.toothScope === 'Quantity') return Math.max(1, item.quantity)
  return item.toothScope === 'Bridge' ? Math.max(1, item.teeth.length) : 1
}

/** One item for one service of a trip, in the labo's own words. `item` null: nobody said which. `priceVnd` null: not written down yet. */
export interface TripPrice {
  procedureId: string
  item: string | null
  unit: string | null
  priceVnd: number | null
  units: number
}

/** "1 Khung liên kết, 2 Attach đơn". Null when no item is named. */
export const itemsSaid = (lines: readonly TripPrice[]): string | null =>
  lines.filter((l) => l.item !== null).map((l) => `${String(l.units)} ${l.item ?? ''}`).join(', ') || null

/** What is written down so far, and how many items still have no price. */
export const costOf = (prices: readonly TripPrice[]): { costVnd: number; notWritten: number } => ({
  costVnd: prices.reduce((sum, p) => sum + (p.priceVnd ?? 0) * p.units, 0),
  notWritten: prices.filter((p) => p.priceVnd === null).length,
})

export type LabState = 'Late' | 'Out' | 'Back' | 'Fitted' | 'Cancelled'

export interface LastTrip {
  due_on: string
  returned_on: string | null
}

export function stateOf(order: { fitted_on: string | null; cancelled_at: string | null }, last: LastTrip, today: string): LabState {
  if (order.cancelled_at !== null) return 'Cancelled'
  if (order.fitted_on !== null) return 'Fitted'
  if (last.returned_on !== null) return 'Back'
  return last.due_on < today ? 'Late' : 'Out'
}

export const isAtLab = (state: LabState): boolean => state === 'Late' || state === 'Out'
/** Still to be dealt with: at the labo, or back and not fitted. */
export const isOpenOrder = (state: LabState): boolean => isAtLab(state) || state === 'Back'

export const daysLate = (state: LabState, last: LastTrip, today: string): number =>
  state === 'Late' ? daysBetween(last.due_on as LocalDate, today as LocalDate) : 0

/** The work will not be back when its patient comes: late already, or due that day or after it. */
export const missesVisit = (state: LabState, last: LastTrip, visitDay: string): boolean => state === 'Late' || (state === 'Out' && last.due_on >= visitDay)
