/**
 * The services in a window, and for each the items of the labo with their number
 * and price. What was done there is kept as one text. A service nobody touched
 * has no lines of its own: it takes those of the last time at the labo chosen.
 */

import { plain } from '../../shared/desk/format'
import type { GivenPrice, LabProduct, LastLines } from './api'

export interface ServiceLine {
  id: string
  label: string
  /** The service and its material, and where it is done: the same service can take the same items. */
  service: string
  place: string
  /** The teeth of a bridge, or how many pieces there are. */
  units: number
  per?: 'tooth' | 'piece' | undefined
  /** Why it cannot be chosen. */
  note?: string | undefined
  /** What it was sent with last time. */
  last?: LastLines | undefined
}

export interface ItemLine {
  item: string | null
  unit: string | null
  /** Not there: as many as it starts with. */
  units?: number
  /** Not there: the price on the labo's list, or else what it cost last time (`was`). Null: emptied by hand. */
  price?: number | null
  was?: number | null
  /** Typed by hand, and to be put on the labo's list as well. */
  other?: boolean
  keep?: boolean
}

/** `lab`: where the lines were written for. A service with null is chosen, and nobody touched its lines. */
export interface Chosen {
  lab?: string | undefined
  on: Array<[id: string, lines: ItemLine[] | null]>
}
export const readChosen = (value: unknown): Chosen => (typeof value === 'string' && value !== '' ? JSON.parse(value) as Chosen : { on: [] })
/** Empty when nothing is chosen, so the window can ask for it. */
export const writeChosen = (chosen: Chosen): string => (chosen.on.length === 0 ? '' : JSON.stringify(chosen))

type Products = readonly LabProduct[]
const listed = (products: Products, item: string | null): LabProduct | undefined =>
  item === null ? undefined : products.find((p) => plain(p.name) === plain(item.trim()))

const startUnits = (s: ServiceLine, l: ItemLine): number =>
  l.item === null || s.per === 'piece' || (l.unit !== null && plain(l.unit) === 'rang') ? s.units : 1
export const unitsOf = (s: ServiceLine, l: ItemLine): number => l.units ?? startUnits(s, l)
export const priceOf = (l: ItemLine, products: Products): number | null => (l.price !== undefined ? l.price : listed(products, l.item)?.priceVnd ?? l.was ?? null)

/** As last time, with today's names and prices. Work by the tooth takes the teeth of this bridge, not of the last one. */
const filled = (s: ServiceLine, products: Products): ItemLine[] =>
  s.last?.prices.map(({ item, unit, units, priceVnd }) => {
    const now = listed(products, item)
    const line: ItemLine = { item: now?.name ?? item, unit: now?.unit ?? unit, was: priceVnd }
    return item === null || (s.per !== 'piece' && startUnits(s, line) > 1) ? line : { ...line, units }
  }) ?? [{ item: null, unit: null }]

/** The lines of a service at the labo now chosen. What was written for another labo stays where this one has the item too. */
export function linesOf(s: ServiceLine, chosen: Chosen, lab: string | undefined, products: Products): ItemLine[] {
  const own = chosen.on.find(([id]) => id === s.id)?.[1] ?? null
  if (own === null) return filled(s, products)
  if (chosen.lab === lab) return own
  const kept = own.flatMap((l): ItemLine[] => {
    const now = listed(products, l.item)
    return now === undefined ? [] : [{ item: now.name, unit: now.unit, ...(l.units === undefined ? {} : { units: l.units }) }]
  })
  return kept.length > 0 ? kept : filled(s, products)
}

/** What the API is told of one service: every line that says something, or one that says nothing yet. */
export function givenOf(s: ServiceLine, lines: readonly ItemLine[], products: Products): GivenPrice[] {
  const given = lines.map((l) => ({ procedureId: s.id, item: l.item?.trim() || null, unit: l.unit, units: unitsOf(s, l), priceVnd: priceOf(l, products), addToList: l.keep === true }))
  const real = given.filter((g) => g.item !== null || g.priceVnd !== null)
  return real.length > 0 ? real : [{ procedureId: s.id, item: null, unit: null, units: s.units, priceVnd: null, addToList: false }]
}

export const totalOf = (given: readonly GivenPrice[]): { costVnd: number; notWritten: number } =>
  ({ costVnd: given.reduce((sum, g) => sum + (g.priceVnd ?? 0) * g.units, 0), notWritten: given.filter((g) => g.priceVnd === null).length })
