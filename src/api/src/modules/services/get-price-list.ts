/** The price list as the manager works on it, and what one service has cost over time. */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import type { Vnd } from '../../shared/money.js'
import { clinicDateOf } from '../../shared/time.js'
import { shownName } from './domain/names.js'
import { priceHistory, type PriceState } from './domain/prices.js'
import { clinicServices, groups, priceEntries, pricesFor, serviceIds } from './services.repository.js'

export interface PricedService {
  id: string
  /** The clinic's number for it; null on Khám và tư vấn. */
  code: string | null
  name: string
  group: string
  /** What it is counted by, which is what the price is for (`service_category.tooth_scope`). */
  toothScope: string
  /** A percentage: 10 is 10%. It is inside the price. */
  vatRate: number
  /** What the patient pays today; null when it has no price yet. */
  unitPriceVnd: Vnd | null
  /** The first price that will take its place. */
  next: { unitPriceVnd: Vnd; from: string } | null
  hasHistory: boolean
}

export interface PriceList {
  /** The clinic's day: a price may start from here on. */
  today: string
  /** In the clinic's order; one can be empty. */
  groups: Array<{ id: string; name: string }>
  services: PricedService[]
}

export function getPriceList(tx: Transactor, clock: Clock): PriceList {
  const today = clinicDateOf(clock.now())
  return tx.read((t) => {
    const services = clinicServices(t)
    const listed = pricesFor(t, services.map((s) => s.id))
    return {
      today,
      groups: groups(t),
      services: services.map((s) => {
        const history = priceHistory(listed.filter((p) => p.serviceId === s.id), today)
        const next = history.findLast((p) => p.state === 'Upcoming')
        return {
          id: s.id, code: s.code, name: shownName(s), group: s.service_group, toothScope: s.tooth_scope, vatRate: s.vat_rate,
          unitPriceVnd: history.find((p) => p.state === 'Current')?.unitPriceVnd ?? null,
          next: next === undefined ? null : { unitPriceVnd: next.unitPriceVnd, from: next.effectiveFrom },
          hasHistory: history.length > 0,
        }
      }),
    }
  })
}

export interface PriceHistory {
  prices: Array<{ id: string; unitPriceVnd: Vnd; from: string; setBy: string; state: PriceState }>
}

/** Newest first. Undefined when there is no such service. */
export function getPriceHistory(tx: Transactor, clock: Clock, serviceId: string): PriceHistory | undefined {
  const today = clinicDateOf(clock.now())
  return tx.read((t) => {
    if (!serviceIds(t, [serviceId]).has(serviceId)) return undefined
    return {
      prices: priceHistory(priceEntries(t, serviceId), today)
        .map((p) => ({ id: p.id, unitPriceVnd: p.unitPriceVnd, from: p.effectiveFrom, setBy: p.setBy, state: p.state })),
    }
  })
}
