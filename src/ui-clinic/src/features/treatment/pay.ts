/** What the slip shows, worked out from what the server says: which plans to invoice, what is not finished yet, and what each service has been paid. */

import type { InvoiceSummary, PlanPageData, UnbilledPlan } from '../../shared/desk/api'
import { isLive } from '../planning/openPlan'

/** A plan whose finished work has no price yet cannot be invoiced. */
export const billsOf = (unbilled: readonly UnbilledPlan[]): UnbilledPlan[] => unbilled.filter((u) => u.items.some((x) => x.amountVnd !== null))

/** Work that is still to be done and paid for. A plan paid up front asks for what was agreed at once, so only what waits for the patient is left. */
export function unfinished(plans: readonly PlanPageData[]): { n: number; vnd: number } {
  const items = plans.filter(isLive).flatMap((plan) => plan.procedures.filter((i) => !i.isFree && (plan.paymentMode === 'Upfront' ? ['Proposed'] : ['Proposed', 'Accepted', 'Scheduled', 'InProgress']).includes(i.status)))
  return { n: items.length, vnd: items.reduce((sum, i) => sum + Math.round(((i.priceVnd ?? 0) * Math.max(i.plannedSessions - i.sessionsDone, 0)) / i.plannedSessions), 0) }
}

/** Per service: paid, or on an invoice that is not. Nothing while part of its finished work is on none. */
export function paidOf(invoices: readonly InvoiceSummary[], unbilled: readonly UnbilledPlan[]): ReadonlyMap<string, 'Paid' | 'Owed'> {
  const waits = new Set(unbilled.flatMap((u) => u.items.map((x) => x.procedureId)))
  const billed = new Map<string, { vnd: number; owed: boolean }>()
  for (const invoice of invoices) {
    for (const { procedureId, amountVnd } of invoice.lines) {
      if (procedureId === null) continue
      const was = billed.get(procedureId)
      billed.set(procedureId, { vnd: (was?.vnd ?? 0) + amountVnd, owed: was?.owed === true || invoice.leftVnd > 0 })
    }
  }
  // Credited in full, it is on no invoice any more.
  return new Map([...billed].filter(([id, x]) => x.vnd > 0 && !waits.has(id)).map(([id, x]) => [id, x.owed ? 'Owed' : 'Paid']))
}
