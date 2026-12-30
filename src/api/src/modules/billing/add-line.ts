/**
 * Put a piece of work on a draft invoice: one completed session (a
 * pay-as-you-go plan) or one whole procedure (an Upfront plan).
 *
 * | Rule | Code                          | Field                    | Status |
 * |------|-------------------------------|--------------------------|--------|
 * | 26   | `LINE_SESSION_NOT_COMPLETED`  | `sessionId`              | 422    |
 * | 27   | `LINE_PROCEDURE_NOT_BILLABLE` | `procedureId`            | 422    |
 * | 28   | `LINE_FREE_REWORK`            | `sessionId`/`procedureId`| 422    |
 * | 108  | `CHOICE_FUTURE_WORK_BILLED_TODAY` | the source           | 409    |
 * | —    | `INVOICE_NOT_DRAFT`           | —                        | 409    |
 * | —    | `LINE_OTHER_PLAN`             | the source               | 422    |
 * | —    | `LINE_ALREADY_BILLED`         | the source               | 409    |
 * | —    | `LINE_PRICE_NOT_SET`          | the source               | 422    |
 * | —    | `LINE_QUANTITY_UNKNOWN`       | the source               | 422    |
 * | —    | `LINE_SESSION_BEYOND_PLAN`    | `sessionId`              | 422    |
 *
 * Rule 108 (slice S9): the patient chose "another day" for this work at the
 * chair today, so it is not charged today (`domain/deferred-work.ts`).
 *
 * Rules 26–28 are the ported `trg_line_billable_source`. Work is billed once:
 * a session that is already on a line, or whose procedure was billed whole, is
 * refused, and so is a procedure with any of its work already billed.
 *
 * In the same `write()`: the line is priced (`price-work.ts`), the procedure's
 * price binds (rule 29), the session learns what its work was worth (rule 32;
 * an Upfront line spreads the charge over the planned sessions, rule 29), and
 * the invoice's totals are derived again from its lines (rule 25). VAT on a
 * draft line is that of the whole price; a discount, if any, is applied when
 * the invoice is issued.
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { multiply } from '../../shared/money.js'
import { clinicDateOf, type Instant } from '../../shared/time.js'
import {
  bindProcedurePrice,
  chairChoicesFor,
  chargesFor,
  getInvoice,
  getSession,
  insertLine,
  openVisitOf,
  planForBilling,
  procedureWork,
  sessionIdsOf,
  setSessionWorth,
  type SessionRow,
} from './billing.repository.js'
import {
  isBillableProcedure,
  isBillableSession,
  isFreeRework,
  lineVat,
  procedureCharge,
  sessionCharge,
  spreadOverSessions,
  workValue,
} from './domain/line-pricing.js'
import { deferredToday } from './domain/deferred-work.js'
import { getInvoiceDetail, retotal, type InvoiceDetail } from './get-invoice.js'
import { describeWork, priceWork } from './price-work.js'

/** Exactly one source; the HTTP boundary guarantees it. */
export type LineSource = { sessionId: string; procedureId: null } | { sessionId: null; procedureId: string }

export type AddLineInput = { invoiceId: string } & LineSource

export interface AddLineDeps {
  input: AddLineInput
  tx: Transactor
  clock: Clock
  ids: Ids
}

export function addLine({ input, tx, clock, ids }: AddLineDeps): InvoiceDetail & { addedLineId: string } {
  return tx.write((t) => addLineWithin(t, { input, at: clock.now(), ids }))
}

/** The same, inside the caller's write (`bill-plan.ts`). */
export function addLineWithin(t: Tx, { input, at, ids }: { input: AddLineInput; at: Instant; ids: Ids }): InvoiceDetail & { addedLineId: string } {
  const invoice = getInvoice(t, input.invoiceId)
  if (invoice === undefined) throw notFound('NOT_FOUND')
  if (invoice.status !== 'Draft') throw conflict('INVOICE_NOT_DRAFT')

  const field = input.sessionId !== null ? 'sessionId' : 'procedureId'
  let session: SessionRow | undefined
  if (input.sessionId !== null) {
    session = getSession(t, input.sessionId)
    if (session === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, field)
  }
  const work = procedureWork(t, session?.procedure_id ?? input.procedureId ?? '')
  if (work === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, field)
  if (work.plan_id !== invoice.treatment_plan_id) throw unprocessable('LINE_OTHER_PLAN', undefined, field)

  // Rule 26 — a session is billed only once the work was done.
  if (session !== undefined && !isBillableSession(session.status)) {
    throw unprocessable('LINE_SESSION_NOT_COMPLETED', undefined, field)
  }
  // Rule 27 — a whole procedure only once the patient agreed to it.
  if (session === undefined && !isBillableProcedure(work.status)) {
    throw unprocessable('LINE_PROCEDURE_NOT_BILLABLE', undefined, field)
  }
  // Rule 28 — the clinic's own remedy is free.
  if (isFreeRework(work.remedy_for_failure_id)) throw unprocessable('LINE_FREE_REWORK', undefined, field)
  // Rule 108 — deferred at the chair today, so not on today's invoice.
  if (deferredToday(chairChoicesFor(t, work.procedure_id), clinicDateOf(at))) {
    throw conflict('CHOICE_FUTURE_WORK_BILLED_TODAY', undefined, field)
  }

  const charges = chargesFor(t, work.procedure_id)
  const billedAlready =
    session === undefined
      ? charges.length > 0
      : charges.some((c) => c.session_id === null || c.session_id === session.id)
  if (billedAlready) throw conflict('LINE_ALREADY_BILLED', undefined, field)

  const priced = priceWork(t, work, clinicDateOf(at))
  if (!priced.ok) throw unprocessable(priced.code, undefined, field)
  const charge =
    session === undefined
      ? procedureCharge(priced.unitPriceVnd, priced.quantity)
      : sessionCharge(priced.unitPriceVnd, priced.quantity, work.planned_sessions, session.session_number)
  if (charge === undefined) throw unprocessable('LINE_SESSION_BEYOND_PLAN', undefined, field)

  const lineTotalVnd = multiply(charge.unitPriceVnd, charge.quantity)
  const vatIncluded = invoice.vat_included === 1
  const plan = planForBilling(t, invoice.treatment_plan_id)
  const id = ids.next()
  insertLine(t, {
    id,
    invoiceId: invoice.id,
    sessionId: session?.id ?? null,
    procedureId: session === undefined ? work.procedure_id : null,
    description: describeWork(work, priced, session === undefined ? undefined : { number: session.session_number }),
    toothCodes: priced.toothCodes,
    surfaces: priced.surfaces,
    unitPriceVnd: charge.unitPriceVnd,
    quantity: charge.quantity,
    vatRate: priced.vatRate,
    vatVnd: lineVat(lineTotalVnd, 0, priced.vatBasisPoints, vatIncluded),
    vatIncluded,
    lineTotalVnd,
    visitId: session !== undefined ? session.visit_id : plan === undefined ? null : (openVisitOf(t, plan.person_id) ?? null),
    at,
  })

  // Rule 29 — the price binds the first time the work is charged.
  bindProcedurePrice(t, work.procedure_id, priced.unitPriceVnd)
  const worthVnd = workValue(lineTotalVnd, priced.vatBasisPoints)
  if (session !== undefined) {
    // Rule 32 — the session now knows what its work was worth.
    setSessionWorth(t, session.id, worthVnd)
  } else {
    // Rule 29, Upfront — spread over the planned sessions.
    const shares = spreadOverSessions(worthVnd, work.planned_sessions)
    for (const s of sessionIdsOf(t, work.procedure_id)) {
      const share = shares[s.session_number - 1]
      if (share !== undefined) setSessionWorth(t, s.id, share)
    }
  }

  // Rule 25.
  retotal(t, invoice.id)
  const detail = getInvoiceDetail(t, invoice.id)
  if (detail === undefined) throw notFound('NOT_FOUND')
  return { ...detail, addedLineId: id }
}
