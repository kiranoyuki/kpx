/**
 * What a plan's items add up to: how far it is, what it is worth, and the one
 * thing to do next. Pure; the list, the plan page and the patient page all
 * read their answer here.
 */

import { sum, type Vnd } from '../../../shared/money.js'
import { isOpenWork, isPlanClosed } from './plan-chain.js'

export interface SummaryItem {
  id: string
  name: string
  status: string
  /** Null when no price is in force; counted as nothing, never guessed. */
  priceVnd: Vnd | null
  /** VAT an invoice from before 2026-12-28 put on top of the price. 0 on any other: there it is in the price. */
  vatAddedVnd: Vnd
  nextVisitAt: string | null
}

export type NextStepKind = 'AddItems' | 'Working' | 'Visit' | 'Book' | 'AskPatient' | 'Complete'

export interface NextStep {
  kind: NextStepKind
  itemId: string | null
  item: string | null
  /** The booked slot, for a `Visit`. */
  at: string | null
}

const step = (kind: NextStepKind, item?: SummaryItem): NextStep => ({
  kind, itemId: item?.id ?? null, item: item?.name ?? null, at: kind === 'Visit' ? (item?.nextVisitAt ?? null) : null,
})

/** Null once the plan is closed: nothing is left to do. */
export function nextStep(planStatus: string, items: readonly SummaryItem[]): NextStep | null {
  if (isPlanClosed(planStatus)) return null
  const working = items.find((i) => i.status === 'InProgress')
  if (working !== undefined) return step('Working', working)
  const booked = items.filter((i) => i.nextVisitAt !== null).sort((a, b) => ((a.nextVisitAt ?? '') < (b.nextVisitAt ?? '') ? -1 : 1))[0]
  if (booked !== undefined) return step('Visit', booked)
  const agreed = items.find((i) => i.status === 'Accepted' || i.status === 'Scheduled')
  if (agreed !== undefined) return step('Book', agreed)
  const asked = items.find((i) => i.status === 'Proposed')
  if (asked !== undefined) return step('AskPatient', asked)
  // Nothing is left to ask or do: a started plan is finished, one the patient turned down whole needs other items.
  return step(planStatus === 'Active' ? 'Complete' : 'AddItems')
}

/** The items the plan still stands for: not the declined or skipped ones. */
export function standing<T extends { status: string }>(items: readonly T[]): T[] {
  return items.filter((i) => i.status !== 'Declined' && i.status !== 'Skipped')
}

export interface PlanProgress {
  done: number
  total: number
  /** Items that still stop the plan from being completed. */
  open: number
  /** VAT included. */
  valueVnd: Vnd
}

export function progressOf(items: readonly SummaryItem[]): PlanProgress {
  const live = standing(items)
  return {
    done: live.filter((i) => i.status === 'Completed').length,
    total: live.length,
    open: items.filter((i) => isOpenWork(i.status)).length,
    valueVnd: sum(live.map((i) => (i.priceVnd ?? 0) + i.vatAddedVnd)),
  }
}
