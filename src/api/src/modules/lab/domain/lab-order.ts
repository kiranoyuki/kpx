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
