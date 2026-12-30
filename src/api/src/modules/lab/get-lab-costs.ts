/**
 * What each labo costs over a span of days, for bookkeeping: a trip counts on
 * the day it was sent. Beside it, what the labo has now, and how often it had
 * to do work again because of its own mistake.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { clinicDateOf } from '../../shared/time.js'
import { itemsByOrder, type LabOrderItem } from './get-lab-orders.js'
import { heldByLabs, labs, tripsSent, type LabRow } from './lab.repository.js'

export interface LabCosts extends LabRow {
  /** Orders at this labo now, whatever the span; `late` is part of `held`. */
  held: number
  late: number
  /** Trips in the span that were its own mistake. */
  redone: number
  costVnd: number
  /** Trips in the span with no cost written down. */
  notWritten: number
  trips: Array<{ orderId: string; planId: string; personId: string; patient: string; items: LabOrderItem[]; number: number; reason: string; sentOn: string; costVnd: number | null }>
}

export function getLabCosts(tx: Transactor, clock: Clock, span: { from: string | null; to: string | null }): { labs: LabCosts[]; totalVnd: number; notWritten: number } {
  return tx.read((t) => {
    const sent = tripsSent(t, span)
    const itemsOf = itemsByOrder(t, [...new Set(sent.map((x) => x.lab_order_id))])
    const held = heldByLabs(t, clinicDateOf(clock.now()))
    const sum = (trips: typeof sent) => ({ costVnd: trips.reduce((n, x) => n + (x.cost_vnd ?? 0), 0), notWritten: trips.filter((x) => x.cost_vnd === null).length })
    const all = sum(sent)
    return {
      labs: labs(t).map((lab) => {
        const own = sent.filter((x) => x.lab_id === lab.id)
        return {
          ...lab, held: 0, late: 0, ...held.get(lab.id), ...sum(own), redone: own.filter((x) => x.reason === 'LabFault').length,
          trips: own.map((x) => ({
            orderId: x.lab_order_id, planId: x.plan_id, personId: x.person_id, patient: x.patient, items: itemsOf(x.lab_order_id), number: x.number, reason: x.reason, sentOn: x.sent_on, costVnd: x.cost_vnd,
          })),
        }
      }),
      totalVnd: all.costVnd, notWritten: all.notWritten,
    }
  })
}
