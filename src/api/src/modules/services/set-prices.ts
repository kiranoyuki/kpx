/**
 * Set the prices of any number of services from one day on (the "Bảng giá" page).
 *
 * | Rule | Code                     | Field                    | Status |
 * |------|--------------------------|--------------------------|--------|
 * | —    | `PRICE_DATE_PAST`        | `effectiveFrom`          | 422    |
 * | —    | `REFERENCED_ROW_MISSING` | `prices.<i>.serviceId`   | 422    |
 *
 * The price list is append-only: each price is a new row, and what is there
 * stays (`domain/prices.ts`). It counts for everything not on an invoice yet,
 * since a price is bound only when the work is first charged (rule 29). An
 * earlier day is refused: what was charged then was right at the time.
 *
 * A price the service already has on that day writes nothing, so pressing twice
 * saves once. All of them are saved in one `write()`, or none.
 *
 * What is typed is the service's base price. A material with a price of its own
 * keeps that; none of the clinic's services has materials.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Vnd } from '../../shared/money.js'
import { clinicDateOf, type LocalDate } from '../../shared/time.js'
import { resolveUnitPrice } from './domain/prices.js'
import { insertPrice, pricesFor, serviceIds } from './services.repository.js'

export interface SetPricesInput {
  /** The first day they count, in the clinic. Null is today, whatever day the page was opened on. */
  effectiveFrom: LocalDate | null
  /** Each service once. What the patient pays, VAT included. */
  prices: ReadonlyArray<{ serviceId: string; unitPriceVnd: Vnd }>
}

export interface SetPricesDeps {
  input: SetPricesInput
  tx: Transactor
  clock: Clock
  ids: Ids
  actingUserId: string
}

export function setPrices({ input, tx, clock, ids, actingUserId }: SetPricesDeps): { saved: number } {
  const at = clock.now()
  const today = clinicDateOf(at)
  const effectiveFrom = input.effectiveFrom ?? today
  if (effectiveFrom < today) throw unprocessable('PRICE_DATE_PAST', undefined, 'effectiveFrom')

  return tx.write((t) => {
    const asked = input.prices.map((p) => p.serviceId)
    const known = serviceIds(t, asked)
    const missing = asked.findIndex((id) => !known.has(id))
    if (missing !== -1) throw unprocessable('REFERENCED_ROW_MISSING', undefined, `prices.${String(missing)}.serviceId`)

    const listed = pricesFor(t, asked)
    const changed = input.prices.filter(
      (p) => resolveUnitPrice(listed.filter((row) => row.serviceId === p.serviceId), null, effectiveFrom) !== p.unitPriceVnd,
    )
    for (const p of changed) insertPrice(t, { id: ids.next(), ...p, effectiveFrom, setBy: actingUserId, setAt: at })
    return { saved: changed.length }
  })
}
