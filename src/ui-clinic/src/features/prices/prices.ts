/** What "Bảng giá" works out from the price list and from what has been typed. */

import { useSyncExternalStore } from 'react'

import { plain } from '../../shared/desk/format'

export interface PricedService {
  id: string
  /** The clinic's own number, DV00049; null on Khám và tư vấn. */
  code: string | null
  name: string
  group: string
  toothScope: string
  vatRate: number
  /** What the patient pays today, VAT included; null when it has no price yet. */
  unitPriceVnd: number | null
  next: { unitPriceVnd: number; from: string } | null
  hasHistory: boolean
  /** What finished work leaves on the tooth chart; null for nothing. */
  leaves: string | null
  /** Choosing it needs a reason. */
  isSpecial: boolean
  /** False once stopped: it cannot be chosen any more. */
  isActive: boolean
  /** A patient has it, so how it is counted is settled. */
  isUsed: boolean
  /** Added here, so it can be taken off again while no patient has it. */
  isAdded: boolean
  /** Patients read about it and ask for it on their own site. */
  onPatientSite: boolean
}

export interface ServiceGroup {
  id: string
  name: string
}

export interface PriceList {
  today: string
  /** In the clinic's order; one can be empty. */
  groups: ServiceGroup[]
  services: PricedService[]
  /** The number the next service would get. */
  nextCode: string
  /** What a service can leave on the tooth chart. */
  leaves: Array<{ code: string; name: string }>
}

/** `off`: the stopped ones, which are in none of the others. */
export type Show = 'all' | 'none' | 'has' | 'off'
export const ALL = 'all'

/** Every service offered, and a stopped one while a patient has it: that is still to be invoiced. */
export const takesPrice = (s: PricedService): boolean => s.isActive || s.isUsed

const isPriced = (s: PricedService): boolean => s.unitPriceVnd !== null
export const countOf = (services: readonly PricedService[]) => {
  const offered = services.filter((s) => s.isActive)
  const priced = offered.filter(isPriced).length
  return { all: offered.length, none: offered.length - priced, has: priced, off: services.length - offered.length }
}

/** What to show: a search goes through every group, without accents; otherwise the group pressed. In the order of the groups. */
export function shownOf(services: readonly PricedService[], groups: readonly string[], at: { group: string; show: Show; typed: string }): PricedService[] {
  const words = plain(at.typed).split(/\s+/).filter(Boolean)
  const found = services.filter((s) => {
    if (s.isActive === (at.show === 'off')) return false
    if ((at.show === 'none' || at.show === 'has') && isPriced(s) !== (at.show === 'has')) return false
    if (words.length === 0) return at.group === ALL || s.group === at.group
    const text = plain(`${s.code ?? ''} ${s.name}`)
    return words.every((w) => text.includes(w))
  })
  return groups.flatMap((group) => found.filter((s) => s.group === group))
}

/** For each service offered whose name another has too, the numbers of the others. */
export function sameNames(services: readonly PricedService[]): ReadonlyMap<string, string> {
  const byName = new Map<string, PricedService[]>()
  for (const s of services.filter((x) => x.isActive)) byName.set(plain(s.name.trim()), [...(byName.get(plain(s.name.trim())) ?? []), s])
  return new Map([...byName.values()].filter((same) => same.length > 1).flatMap((same) => same.map((s): [string, string] => [s.id, same.filter((x) => x !== s).map((x) => x.code ?? x.name).join(', ')])))
}

/** The VAT inside a price, rounded as the API rounds it on an invoice. */
export const vatInside = (unitPriceVnd: number, vatRate: number): number => Math.round((unitPriceVnd * vatRate) / (100 + vatRate))

/** Under this a zero has usually been left out. */
export const looksShort = (vnd: number): boolean => vnd > 0 && vnd < 10_000

export const digitsOf = (typed: string): string => typed.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 10)
export const dotted = (vnd: number): string => vnd.toLocaleString('vi-VN')

/** Where the caret goes when the dots have moved: as many digits after it as before. */
export function caretIn(text: string, digitsAfter: number): number {
  let at = text.length
  for (let left = digitsAfter; left > 0 && at > 0;) {
    at -= 1
    if (/\d/.test(text[at] ?? '')) left -= 1
  }
  return at
}

export type Drafts = Readonly<Record<string, number>>

/** What is typed and not saved yet. A price typed back to what it is does not wait, nor does one that nobody can be charged any more. */
export const waitingOf = (drafts: Drafts, services: readonly PricedService[]): Array<{ serviceId: string; unitPriceVnd: number }> =>
  services.flatMap((s) => { const typed = drafts[s.id]; return typed === undefined || typed === s.unitPriceVnd || !takesPrice(s) ? [] : [{ serviceId: s.id, unitPriceVnd: typed }] })

// Outside the page, so leaving it with the browser's Back does not lose them (`shared/desk/leaving.ts`).
let drafts: Drafts = {}
const listeners = new Set<() => void>()

export function changeDrafts(change: (was: Drafts) => Drafts): void {
  drafts = change(drafts)
  for (const listener of listeners) listener()
}

export const without = (was: Drafts, id: string): Drafts => Object.fromEntries(Object.entries(was).filter(([key]) => key !== id))

export const useDrafts = (): Drafts => useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener) } }, () => drafts)
