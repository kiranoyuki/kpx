/**
 * What "Lập hoá đơn" would make of a plan today: the lines, the discount that
 * applies and the exact total, before there is an invoice. `bill-plan.ts` bills
 * from the same list and `issue-invoice.ts` takes the same terms, so the amount
 * the desk asks for is the amount that gets invoiced.
 */

import type { Tx } from '@kpx/db'

import type { Vnd } from '../../shared/money.js'
import type { LocalDate } from '../../shared/time.js'
import { chairChoicesFor, draftOfPlan, getInvoice, linesOf } from './billing.repository.js'
import { deferredToday } from './domain/deferred-work.js'
import { billableOf, type BillableItem } from './get-plan-billing.js'
import { termsFor, termsLinesOf } from './issue-terms.js'

export interface BillLine {
  /** Null on a line already waiting on the plan's draft. */
  procedureId: string | null
  sessionId: string | null
  sessionNumber: number | null
  description: string
  /** Before the discount; null when it cannot be priced yet, and `problem` says why. */
  amountVnd: Vnd | null
  problem: string | null
}

export interface ToBill {
  draftId: string | null
  /** On the draft already, ready to go on it, and what still lacks a price. */
  lines: BillLine[]
  ready: BillableItem[]
  /** Why something cannot be invoiced yet. */
  problem: string | null
  discountVnd: Vnd
  totalVnd: Vnd
}

export function toBill(t: Tx, plan: { id: string; payment_mode: string }, today: LocalDate): ToBill {
  const draft = draftOfPlan(t, plan.id)
  const waiting = draft === undefined ? [] : linesOf(t, draft.id)
  // A draft from before 2026-12-28 puts VAT on top, also of what is added to it now.
  const vatIncluded = draft === undefined || getInvoice(t, draft.id)?.vat_included === 1
  // Rule 108: put off at the chair today, so not on today's invoice.
  const billable = billableOf(t, plan, today).filter((b) => !deferredToday(chairChoicesFor(t, b.procedureId), today))
  const ready = billable.filter((b) => b.problem === null)
  const terms = termsFor(t, {
    planId: plan.id, voucherCode: null, today,
    lines: [
      ...(draft === undefined ? [] : termsLinesOf(t, draft.id)),
      ...ready.map((b) => ({ id: b.sessionId ?? b.procedureId, lineTotalVnd: b.lineTotalVnd ?? 0, vatRate: b.vatRate ?? 0, vatIncluded })),
    ],
  })
  return {
    draftId: draft?.id ?? null,
    lines: [
      ...waiting.map((l) => ({ procedureId: null, sessionId: null, sessionNumber: null, description: l.description, amountVnd: l.line_total, problem: null })),
      ...billable.map(({ procedureId, sessionId, sessionNumber, description, amountVnd, problem }) => ({ procedureId, sessionId, sessionNumber, description, amountVnd, problem })),
    ],
    ready,
    problem: billable.find((b) => b.problem !== null)?.problem ?? null,
    discountVnd: terms.chosen?.discountVnd ?? 0,
    totalVnd: terms.totalVnd,
  }
}
