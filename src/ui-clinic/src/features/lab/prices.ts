/**
 * The services in a window and what the labo asks for each. What was done there
 * is kept as one text, `a,b=800000,c=`: `a` is chosen and nobody typed its price,
 * so the last one this labo asked counts; `c` was emptied by hand, so it has none.
 */

import type { GivenPrice } from './api'

export interface PriceLine {
  id: string
  label: string
  /** The service and its material, and where it is done: the same service can take the same price. */
  service: string
  place: string
  /** What the price is multiplied by, and what that counts. */
  units: number
  per?: 'tooth' | 'piece' | undefined
  /** Why it cannot be chosen. */
  note?: string | undefined
  /** What this labo asked last time. */
  last?: { priceVnd: number; sentOn: string } | undefined
}

/** By service: a price that was typed, null for one emptied by hand, undefined when nobody touched it. */
export type Chosen = ReadonlyMap<string, number | null | undefined>

export function readChosen(value: unknown): Map<string, number | null | undefined> {
  if (typeof value !== 'string' || value === '') return new Map()
  return new Map(value.split(',').map((part) => {
    const [id = '', price] = part.split('=')
    return [id, price === undefined ? undefined : price === '' ? null : Number(price)]
  }))
}

export const writeChosen = (chosen: Chosen): string =>
  [...chosen].map(([id, price]) => (price === undefined ? id : `${id}=${price === null ? '' : String(price)}`)).join()

export const priceOf = (line: PriceLine, chosen: Chosen): number | null => {
  const typed = chosen.get(line.id)
  return typed === undefined ? line.last?.priceVnd ?? null : typed
}

export const pricesOf = (lines: readonly PriceLine[], chosen: Chosen): GivenPrice[] => lines.map((l) => ({ procedureId: l.id, priceVnd: priceOf(l, chosen) }))

export function totalOf(lines: readonly PriceLine[], chosen: Chosen): { costVnd: number; notWritten: number } {
  const prices = lines.map((l) => ({ price: priceOf(l, chosen), units: l.units }))
  return { costVnd: prices.reduce((sum, p) => sum + (p.price ?? 0) * p.units, 0), notWritten: prices.filter((p) => p.price === null).length }
}

/** Those of the same service that still have no price. */
export const sameWithout = (line: PriceLine, lines: readonly PriceLine[], chosen: Chosen): PriceLine[] =>
  priceOf(line, chosen) === null ? [] : lines.filter((l) => l.id !== line.id && l.service === line.service && priceOf(l, chosen) === null)
