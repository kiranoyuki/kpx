/**
 * What each labo costs over a span of days, for bookkeeping: a trip counts on
 * the day it was sent. Beside it, what the labo has now, and how often it had
 * to do work again because of its own mistake.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { clinicDateOf } from '../../shared/time.js'
import { costOf, type TripPrice } from './domain/lab-order.js'
import { itemsByOrder, type LabOrderItem } from './get-lab-orders.js'
import { everyLab, heldByLabs, tripsSent, type LabRow } from './lab.repository.js'

export interface LabCosts extends LabRow {
  /** Off the clinic's list; here only when something was sent there in the span. */
  removed: boolean
  /** Orders at this labo now, whatever the span; `late` is part of `held`. */
  held: number
  late: number
  /** Trips in the span that were its own mistake. */
  redone: number
  costVnd: number
  /** Services sent in the span with no price written down. */
  notWritten: number
  trips: Array<{ orderId: string; planId: string; personId: string; patient: string; items: LabOrderItem[]; number: number; reason: string; sentOn: string; prices: TripPrice[]; costVnd: number; notWritten: number }>
}

export function getLabCosts(tx: Transactor, clock: Clock, span: { from: string | null; to: string | null }): { labs: LabCosts[]; totalVnd: number; notWritten: number } {
  return tx.read((t) => {
    const sent = tripsSent(t, span)
    const itemsOf = itemsByOrder(t, [...new Set(sent.map((x) => x.lab_order_id))])
    const held = heldByLabs(t, clinicDateOf(clock.now()))
    const sum = (trips: typeof sent) => costOf(trips.flatMap((x) => x.prices))
    const all = sum(sent)
    return {
      labs: everyLab(t).flatMap(({ removed_at, ...lab }) => {
        const own = sent.filter((x) => x.lab_id === lab.id)
        const removed = removed_at !== null
        return removed && own.length === 0 ? [] : [{
          ...lab, removed, held: 0, late: 0, ...held.get(lab.id), ...sum(own), redone: own.filter((x) => x.reason === 'LabFault').length,
          trips: own.map((x) => ({
            orderId: x.lab_order_id, planId: x.plan_id, personId: x.person_id, patient: x.patient, items: itemsOf(x.lab_order_id), number: x.number, reason: x.reason, sentOn: x.sent_on, prices: x.prices, ...costOf(x.prices),
          })),
        }]
      }),
      totalVnd: all.costVnd, notWritten: all.notWritten,
    }
  })
}
