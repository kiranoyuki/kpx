/** One order as a command needs it: where it stands today, and its last trip. */

import type { Tx } from '@kpx/db'

import { conflict, notFound } from '../../shared/errors/AppError.js'
import { stateOf, type LabState } from './domain/lab-order.js'
import { itemsIn, ordersWhere, tripsOf, type OrderRow, type TripRow } from './lab.repository.js'

export interface Order extends OrderRow {
  state: LabState
  trips: TripRow[]
  last: TripRow
}

/** `allowed`: the states the command is for. In any other the page the button was on is out of date. */
export function orderIn(t: Tx, orderId: string, today: string, allowed: readonly LabState[]): Order {
  const row = ordersWhere(t, { orderId })[0]
  const trips = tripsOf(t, [orderId])
  const last = trips.at(-1)
  if (row === undefined || last === undefined) throw notFound('NOT_FOUND')
  const state = stateOf(row, last, today)
  if (!allowed.includes(state)) throw conflict('LAB_ORDER_MOVED_ON')
  return { ...row, state, trips, last }
}

/** Of these services, whether one is on another order that is still open. */
export function onOpenOrder(t: Tx, planId: string, procedureIds: readonly string[], self?: string): boolean {
  const open = ordersWhere(t, { planId }).filter((o) => o.id !== self && o.cancelled_at === null && o.fitted_on === null)
  return itemsIn(t, open.map((o) => o.id)).some((i) => procedureIds.includes(i.procedure_id))
}
