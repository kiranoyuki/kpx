/**
 * A plan's billing at a glance: its invoices, and the work that can still be
 * put on one, with what each piece would charge.
 *
 * What may be billed is a business decision, so it goes through the same
 * domain code `add-line` uses (`conventions.md` §2), never a SQL filter of its
 * own. A pay-as-you-go plan offers its completed, unbilled sessions; an
 * Upfront plan offers each agreed procedure whole. Work that cannot be priced
 * yet is listed with the reason, so the desk knows what to fix.
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { multiply } from '../../shared/money.js'
import { clinicDateOf } from '../../shared/time.js'
import {
  chargesFor,
  invoicesOfPlan,
  planForBilling,
  proceduresOfPlan,
  sessionsOfPlan,
  type WorkRow,
} from './billing.repository.js'
import {
  isBillableProcedure,
  isBillableSession,
  isFreeRework,
  lineCharge,
  lineVat,
  procedureCharge,
  sessionCharge,
  type Charge,
} from './domain/line-pricing.js'
import { legalNumber } from './get-invoice.js'
import { describeWork, priceWork } from './price-work.js'

export interface BillableItem {
  sessionId: string | null
  /** Null when the whole service is billed at once. */
  sessionNumber: number | null
  procedureId: string
  description: string
  /** Null when it cannot be priced yet; `problem` says why. */
  lineTotalVnd: number | null
  /** A percentage, as an invoice's line stores it. */
  vatRate: number | null
  /** The part of it that is VAT. */
  vatVnd: number | null
  amountVnd: number | null
  problem: string | null
}

export interface PlanBilling {
  plan: { id: string; title: string; status: string; paymentMode: string; personId: string; patientName: string }
  invoices: Array<{
    id: string
    status: string
    legalNumber: string | null
    issuedAt: string | null
    totalVnd: number
  }>
  billable: BillableItem[]
}

function item(
  tx: Tx,
  work: WorkRow,
  today: string,
  session: { id: string; number: number } | undefined,
): BillableItem {
  const priced = priceWork(tx, work, today)
  const base = { sessionId: session?.id ?? null, sessionNumber: session?.number ?? null, procedureId: work.procedure_id }
  if (!priced.ok) {
    return { ...base, description: describeWork(work, { toothCodes: null, surfaces: null }, session), lineTotalVnd: null, vatRate: null, vatVnd: null, amountVnd: null, problem: priced.code }
  }
  const charge: Charge | undefined =
    session === undefined
      ? procedureCharge(priced.unitPriceVnd, priced.quantity)
      : sessionCharge(priced.unitPriceVnd, priced.quantity, work.planned_sessions, session.number)
  const description = describeWork(work, priced, session)
  if (charge === undefined) {
    return { ...base, description, lineTotalVnd: null, vatRate: null, vatVnd: null, amountVnd: null, problem: 'LINE_SESSION_BEYOND_PLAN' }
  }
  const lineTotalVnd = multiply(charge.unitPriceVnd, charge.quantity)
  const vatVnd = lineVat(lineTotalVnd, 0, priced.vatBasisPoints, true)
  return { ...base, description, lineTotalVnd, vatRate: priced.vatRate, vatVnd, amountVnd: lineCharge({ lineTotalVnd, discountVnd: 0, vatVnd, vatIncluded: true }), problem: null }
}

/** Work that belongs on an invoice and is on none yet, whether or not it can be priced. */
export function unchargedWork(t: Tx, plan: { id: string; payment_mode: string }): Array<{ work: WorkRow; session: { id: string; number: number } | undefined }> {
  const works = proceduresOfPlan(t, plan.id).filter((w) => !isFreeRework(w.remedy_for_failure_id))
  const uncharged: ReturnType<typeof unchargedWork> = []
  if (plan.payment_mode === 'Upfront') {
    for (const work of works) {
      if (isBillableProcedure(work.status) && chargesFor(t, work.procedure_id).length === 0) {
        uncharged.push({ work, session: undefined })
      }
    }
  } else {
    const sessions = sessionsOfPlan(t, plan.id)
    for (const work of works) {
      const charges = chargesFor(t, work.procedure_id)
      if (charges.some((c) => c.session_id === null)) continue
      for (const s of sessions.filter((x) => x.procedure_id === work.procedure_id)) {
        if (isBillableSession(s.status) && !charges.some((c) => c.session_id === s.id)) {
          uncharged.push({ work, session: { id: s.id, number: s.session_number } })
        }
      }
    }
  }
  return uncharged
}

/** What the plan could be billed for now: agreed work when it is paid up front, else each finished session. */
export function billableOf(t: Tx, plan: { id: string; payment_mode: string }, today: string): BillableItem[] {
  return unchargedWork(t, plan).map(({ work, session }) => item(t, work, today, session))
}

export function getPlanBilling(tx: Transactor, planId: string, clock: Clock): PlanBilling | undefined {
  return tx.read((t) => {
    const plan = planForBilling(t, planId)
    if (plan === undefined) return undefined
    const today = clinicDateOf(clock.now())

    const billable = billableOf(t, plan, today)

    return {
      plan: {
        id: plan.id,
        title: plan.title,
        status: plan.status,
        paymentMode: plan.payment_mode,
        personId: plan.person_id,
        patientName: plan.patient_name,
      },
      invoices: invoicesOfPlan(t, plan.id).map((i) => ({
        id: i.id,
        status: i.status,
        legalNumber: legalNumber(i.invoice_serial, i.invoice_number),
        issuedAt: i.issued_at,
        totalVnd: i.total,
      })),
      billable,
    }
  })
}
