/**
 * Put a completed session on a draft invoice.
 *
 * | Rule | Code                          | Field       | Status |
 * |------|-------------------------------|-------------|--------|
 * | 26   | `LINE_SESSION_NOT_COMPLETED`  | `sessionId` | 422    |
 * | 28   | `LINE_FREE_REWORK`            | `sessionId` | 422    |
 * | —    | `INVOICE_NOT_DRAFT`           | —           | 409    |
 * | —    | `LINE_OTHER_PLAN`             | `sessionId` | 422    |
 * | —    | `LINE_ALREADY_BILLED`         | `sessionId` | 409    |
 * | —    | `LINE_PRICE_NOT_SET`          | `sessionId` | 422    |
 * | —    | `LINE_QUANTITY_UNKNOWN`       | `sessionId` | 422    |
 * | —    | `LINE_SESSION_BEYOND_PLAN`    | `sessionId` | 422    |
 *
 * Rules 26 and 28 are the ported `trg_line_billable_source`. Work is billed
 * once: a session already on a line, or whose procedure was billed whole, is
 * refused.
 *
 * In the same `write()`: the line is priced (`price-work.ts`), the procedure's
 * price binds (rule 29), the session learns what its work was worth (rule 32),
 * and the invoice's totals are derived again from its lines (rule 25). VAT on
 * a draft line is on the gross; a discount, if any, is applied at issue.
 */

import type { Transactor } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import { multiply } from '../../shared/money.js'
import { clinicDateOf } from '../../shared/time.js'
import {
  bindProcedurePrice,
  chargesFor,
  getInvoice,
  getSession,
  insertLine,
  procedureWork,
  setSessionWorth,
} from './billing.repository.js'
import { isBillableSession, isFreeRework, lineVat, sessionCharge } from './domain/line-pricing.js'
import { getInvoiceDetail, retotal, type InvoiceDetail } from './get-invoice.js'
import { describeWork, priceWork } from './price-work.js'

export interface AddLineInput {
  invoiceId: string
  sessionId: string
}

export interface AddLineDeps {
  input: AddLineInput
  tx: Transactor
  clock: Clock
  ids: Ids
}

export function addLine({ input, tx, clock, ids }: AddLineDeps): InvoiceDetail & { addedLineId: string } {
  return tx.write((t) => {
    const invoice = getInvoice(t, input.invoiceId)
    if (invoice === undefined) throw notFound('NOT_FOUND')
    if (invoice.status !== 'Draft') throw conflict('INVOICE_NOT_DRAFT')

    const field = 'sessionId'
    const session = getSession(t, input.sessionId)
    if (session === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, field)
    const work = procedureWork(t, session.procedure_id)
    if (work === undefined) throw unprocessable('REFERENCED_ROW_MISSING', undefined, field)
    if (work.plan_id !== invoice.treatment_plan_id) throw unprocessable('LINE_OTHER_PLAN', undefined, field)

    // Rule 26 — a session is billed only once the work was done.
    if (!isBillableSession(session.status)) throw unprocessable('LINE_SESSION_NOT_COMPLETED', undefined, field)
    // Rule 28 — the clinic's own remedy is free.
    if (isFreeRework(work.remedy_for_failure_id)) throw unprocessable('LINE_FREE_REWORK', undefined, field)

    const charges = chargesFor(t, work.procedure_id)
    if (charges.some((c) => c.session_id === null || c.session_id === session.id)) {
      throw conflict('LINE_ALREADY_BILLED', undefined, field)
    }

    const priced = priceWork(t, work, clinicDateOf(clock.now()))
    if (!priced.ok) throw unprocessable(priced.code, undefined, field)
    const charge = sessionCharge(priced.unitPriceVnd, priced.quantity, work.planned_sessions, session.session_number)
    if (charge === undefined) throw unprocessable('LINE_SESSION_BEYOND_PLAN', undefined, field)

    const lineTotalVnd = multiply(charge.unitPriceVnd, charge.quantity)
    const id = ids.next()
    insertLine(t, {
      id,
      invoiceId: invoice.id,
      sessionId: session.id,
      procedureId: null,
      description: describeWork(work, priced, { number: session.session_number }),
      toothCodes: priced.toothCodes,
      surfaces: priced.surfaces,
      unitPriceVnd: charge.unitPriceVnd,
      quantity: charge.quantity,
      vatRate: priced.vatRate,
      vatVnd: lineVat(lineTotalVnd, 0, priced.vatBasisPoints),
      lineTotalVnd,
      visitId: session.visit_id,
      at: clock.now(),
    })

    // Rule 29 — the price binds the first time the work is charged.
    bindProcedurePrice(t, work.procedure_id, priced.unitPriceVnd)
    // Rule 32 — the session now knows what its work was worth.
    setSessionWorth(t, session.id, lineTotalVnd)

    // Rule 25.
    retotal(t, invoice.id)
    const detail = getInvoiceDetail(t, invoice.id)
    if (detail === undefined) throw notFound('NOT_FOUND')
    return { ...detail, addedLineId: id }
  })
}
