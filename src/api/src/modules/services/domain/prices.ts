/**
 * Which price of a service counts, on a day and beside the others it has had.
 * Pure: the price list, a plan's prices and an invoice all ask here.
 *
 * A price is never rewritten. A new one is a new row that says from which day it
 * counts, and of two for the same day the one typed last does. That is how a
 * slip of the finger is put right the day it was made. A price taken back before
 * its day is a row as well: then that day has no price of its own, and the one
 * before it goes on.
 */

import type { Vnd } from '../../../shared/money.js'

export interface Price {
  /** Null is the service's base price. */
  materialOptionId: string | null
  unitPriceVnd: Vnd
  /** Clinic-local `YYYY-MM-DD`. */
  effectiveFrom: string
  /** When it was typed in; null on the opening price list. */
  setAt: string | null
  /** Takes back the price typed before it for the same day; the amount is that price's. */
  takenBack: boolean
}

const newestFirst = (a: Price, b: Price): number =>
  b.effectiveFrom.localeCompare(a.effectiveFrom) || (b.setAt ?? '').localeCompare(a.setAt ?? '')

/** One for each day and material: the one typed last, unless it was taken back. Newest first. */
function standing<T extends Price>(rows: readonly T[]): T[] {
  const seen = new Set<string>()
  return [...rows].sort(newestFirst).filter((row) => {
    const key = `${row.materialOptionId ?? ''}|${row.effectiveFrom}`
    if (seen.has(key)) return false
    seen.add(key)
    return !row.takenBack
  })
}

/** The base price that starts on `day` itself. Undefined when none does, or it was taken back. */
export const priceStarting = <T extends Price>(rows: readonly T[], day: string): T | undefined =>
  standing(rows).find((row) => row.materialOptionId === null && row.effectiveFrom === day)

/**
 * The price in force on `day`: `v_current_price`'s rule, without its
 * `date('now')`. The material's own row beats the base row, and the latest
 * wins within each. Undefined when nothing is priced yet.
 */
export function resolveUnitPrice(rows: readonly Price[], materialOptionId: string | null, day: string): Vnd | undefined {
  const inForce = standing(rows).filter((row) => row.effectiveFrom <= day)
  const own = materialOptionId === null ? undefined : inForce.find((row) => row.materialOptionId === materialOptionId)
  return (own ?? inForce.find((row) => row.materialOptionId === null))?.unitPriceVnd
}

export type PriceState =
  /** In force today. */
  | 'Current'
  /** Starts on a later day. */
  | 'Upcoming'
  /** Was in force before the current one. */
  | 'Past'
  /** Another was typed for the same day after it. */
  | 'Corrected'
  /** Was taken back before its day. */
  | 'TakenBack'

/** Base prices only, newest first, each with what it is on `today`. */
export function priceHistory<T extends Price>(rows: readonly T[], today: string): Array<T & { state: PriceState }> {
  const base = rows.filter((row) => row.materialOptionId === null).sort(newestFirst)
  const current = standing(base).find((row) => row.effectiveFrom <= today)
  return base.flatMap((row, i) => {
    if (row.takenBack) return []
    const after = base[i - 1]?.effectiveFrom === row.effectiveFrom ? base[i - 1] : undefined
    const state = after !== undefined ? (after.takenBack ? 'TakenBack' : 'Corrected')
      : row === current ? 'Current'
        : row.effectiveFrom <= today ? 'Past' : 'Upcoming'
    return [{ ...row, state }]
  })
}
