/**
 * Take back a price that has not started yet ("Rút lại giá này").
 *
 * | Rule | Code             | Field  | Status |
 * |------|------------------|--------|--------|
 * | —    | `NOT_FOUND`      |        | 404 — no price starts that day, or it was taken back already |
 * | —    | `PRICE_IN_FORCE` | `from` | 409 — it counts already: a new price takes its place (`set-prices.ts`) |
 *
 * The price list is append-only, so this is a row too. It says the day has no
 * price of its own, not what the price is: whatever is in force before that day
 * goes on, also when it is changed in the meantime.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { clinicDateOf, type LocalDate } from '../../shared/time.js'
import { priceStarting } from './domain/prices.js'
import { insertPrice, pricesFor } from './services.repository.js'

export function takeBackPrice({ serviceId, from, tx, clock, ids, actingUserId }: {
  serviceId: string
  /** The day it was to start. */
  from: LocalDate
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}): { from: string } {
  const at = clock.now()
  return tx.write((t) => {
    const price = priceStarting(pricesFor(t, [serviceId]), from)
    if (price === undefined) throw notFound('NOT_FOUND')
    if (from <= clinicDateOf(at)) throw conflict('PRICE_IN_FORCE', undefined, 'from')
    insertPrice(t, { id: ids.next(), serviceId, unitPriceVnd: price.unitPriceVnd, effectiveFrom: from, setBy: actingUserId, setAt: at, takenBack: true })
    return { from }
  })
}
