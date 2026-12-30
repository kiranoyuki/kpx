/** What each service of a plan would cost at each labo, going by the last time it made one: filled in when work is sent. */

import type { Transactor } from '@kpx/db'

import { notFound } from '../../shared/errors/AppError.js'
import { getPlan, teethFor } from '../planning/planning.repository.js'
import { unitsOf } from './domain/lab-order.js'
import { pricesBefore, servicesOf } from './lab.repository.js'

export interface LastPrices {
  procedureId: string
  /** How many times the price is asked: the teeth of a bridge. */
  units: number
  /** At most one for each labo. `priceVnd` is for one unit. */
  last: Array<{ labId: string; priceVnd: number; sentOn: string }>
}

export function getLastPrices(tx: Transactor, planId: string): { services: LastPrices[] } {
  return tx.read((t) => {
    if (getPlan(t, planId) === undefined) throw notFound('NOT_FOUND')
    const items = servicesOf(t, planId)
    const ids = items.map((i) => i.id)
    const teeth = teethFor(t, ids)
    const before = pricesBefore(t, ids)
    return {
      services: items.map((i) => {
        const own = before.filter((p) => p.procedure_id === i.id)
        return {
          procedureId: i.id,
          units: unitsOf({ toothScope: i.tooth_scope, quantity: i.quantity, teeth: teeth.filter((x) => x.procedure_id === i.id) }, 'First'),
          last: own.filter((p, n) => own.findIndex((q) => q.lab_id === p.lab_id) === n).map((p) => ({ labId: p.lab_id, priceVnd: p.price_vnd, sentOn: p.sent_on })),
        }
      }),
    }
  })
}
