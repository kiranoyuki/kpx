/** What was typed for the services of an order: the items of the labo, how many, and what it asks for each. */

import type { Tx } from '@kpx/db'

import type { TripPrice } from './domain/lab-order.js'
import { addMissing } from './lab-products.js'

/** One line. Null: not said. */
export interface GivenPrice {
  procedureId: string
  /** In the labo's own words. */
  item: string | null
  unit: string | null
  /** For one of it. Null: not known yet. */
  priceVnd: number | null
  /** How many. Not said: as many as the service asks for. */
  units: number | null
  /** Put the item on the labo's list as well. */
  addToList: boolean
}

/** What is written down for one service: every line given for it, or one that says nothing yet. */
export function linesFor(procedureId: string, units: number, given: readonly GivenPrice[]): TripPrice[] {
  const own = given.filter((g) => g.procedureId === procedureId)
  return own.length === 0 ? [{ procedureId, item: null, unit: null, priceVnd: null, units }]
    : own.map((g) => ({ procedureId, item: g.item, unit: g.unit, priceVnd: g.priceVnd, units: g.units ?? units }))
}

/** "Thêm vào bảng giá": what is not on that labo's list yet. */
export function listNew(t: Tx, labId: string, given: readonly GivenPrice[], entry: { nextId: () => string; by: string; at: string }): void {
  addMissing(t, labId, given.flatMap((g) => (g.addToList && g.item !== null ? [{ name: g.item, unit: g.unit, priceVnd: g.priceVnd, note: null }] : [])), entry)
}
