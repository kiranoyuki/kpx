/** What each labo made for a service the last time, and asked for it: filled in when work is sent there again. */

import type { Transactor } from '@kpx/db'

import { notFound } from '../../shared/errors/AppError.js'
import { getPlan, teethFor } from '../planning/planning.repository.js'
import { unitsOf, type TripPrice } from './domain/lab-order.js'
import { linesBefore, servicesOf } from './lab.repository.js'

export interface LastPrices {
  procedureId: string
  /** How many of an item it takes when nobody says: the teeth of a bridge. */
  units: number
  /** At most one for each labo: every line that service had then. */
  last: Array<{ labId: string; sentOn: string; prices: Array<Omit<TripPrice, 'procedureId'>> }>
}

export function getLastPrices(tx: Transactor, planId: string): { services: LastPrices[] } {
  return tx.read((t) => {
    if (getPlan(t, planId) === undefined) throw notFound('NOT_FOUND')
    const items = servicesOf(t, planId)
    const ids = items.map((i) => i.id)
    const teeth = teethFor(t, ids)
    const before = linesBefore(t, ids)
    return {
      services: items.map((i) => {
        const own = before.filter((p) => p.procedure_id === i.id)
        const latest = own.filter((p, n) => own.findIndex((q) => q.lab_id === p.lab_id) === n)
        return {
          procedureId: i.id,
          units: unitsOf({ toothScope: i.tooth_scope, quantity: i.quantity, teeth: teeth.filter((x) => x.procedure_id === i.id) }, 'First'),
          last: latest.map((p) => ({
            labId: p.lab_id, sentOn: p.sent_on,
            prices: own.filter((q) => q.trip_id === p.trip_id && q.made_for === p.made_for).map((q) => ({ item: q.item, unit: q.unit, units: q.units, priceVnd: q.price_vnd })),
          })),
        }
      }),
    }
  })
}
