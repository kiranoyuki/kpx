/**
 * Credit a charged line on an issued invoice: the way an issued invoice is
 * corrected, since its lines can never be changed or removed (rule 30). The
 * credit is a new line that reverses exactly what the charged line cost the
 * patient, VAT included (`domain/line-pricing.ts`, `creditOf`).
 *
 * | Rule | Code                    | Field    | Status |
 * |------|-------------------------|----------|--------|
 * | —    | `INVOICE_NOT_ISSUED`    | —        | 409    |
 * | —    | `LINE_NOT_CREDITABLE`   | `lineId` | 422    |
 * | —    | `LINE_ALREADY_CREDITED` | `lineId` | 409    |
 *
 * Rule 31, ported from `trg_line_resettles`: once the credit is on, the
 * invoice's totals are derived again and its status follows what has been
 * paid against the new total. A Paid invoice whose total drops below what was
 * paid now owes the patient the difference, which a refund pays back
 * (`refund-payment.ts`).
 *
 * One `write()`: the credit line, the totals and the status. A rollback test
 * covers them together. Crediting a line twice is refused, so a double-click
 * credits it once.
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import type { Ids } from '../../shared/ids.js'
import type { Instant } from '../../shared/time.js'
import { percentToBasisPoints } from '../planning/domain/quote.js'
import { getInvoice, getSession, insertLine, linesOf, setInvoiceStatus, type InvoiceRow, type LineRow } from './billing.repository.js'
import { creditOf } from './domain/line-pricing.js'
import { settledStatus } from './domain/settlement.js'
import { getInvoiceDetail, retotal, settlementFor, type InvoiceDetail } from './get-invoice.js'

export interface CreditLineInput {
  invoiceId: string
  lineId: string
  /** Why the work is credited, for the patient and the accountant. */
  reason: string
}

export interface CreditLineDeps {
  input: CreditLineInput
  tx: Transactor
  clock: Clock
  ids: Ids
}

export const CREDITABLE = new Set(['Issued', 'PartiallyPaid', 'Paid', 'Overdue'])

export function creditLine({ input, tx, clock, ids }: CreditLineDeps): InvoiceDetail {
  return tx.write((t) => {
    const invoice = getInvoice(t, input.invoiceId)
    if (invoice === undefined) throw notFound('NOT_FOUND')
    if (!CREDITABLE.has(invoice.status)) throw conflict('INVOICE_NOT_ISSUED')

    const lines = linesOf(t, invoice.id)
    const line = lines.find((l) => l.id === input.lineId)
    if (line === undefined) throw notFound('NOT_FOUND')
    if (line.credits_line_id !== null) throw unprocessable('LINE_NOT_CREDITABLE', undefined, 'lineId')
    if (lines.some((l) => l.credits_line_id === line.id)) throw conflict('LINE_ALREADY_CREDITED', undefined, 'lineId')

    // A line has exactly one source; the credit names the procedure, since a
    // session is billed once (`uq_line_session`).
    const procedureId = line.procedure_id ?? (line.session_id === null ? undefined : getSession(t, line.session_id)?.procedure_id)
    if (procedureId === undefined) throw notFound('NOT_FOUND')

    writeCredit(t, { invoice, line, procedureId, netVnd: line.line_total - line.discount_amount, reason: input.reason, at: clock.now(), ids })

    const detail = getInvoiceDetail(t, invoice.id)
    if (detail === undefined) throw notFound('NOT_FOUND')
    return detail
  })
}

/**
 * The credit line, then the totals and the status that follow it (rule 31),
 * inside the caller's write. `netVnd` is how much of the line's net comes off:
 * all of it, or the part for sessions that will not happen (`credit-removed-work.ts`).
 */
export function writeCredit(t: Tx, { invoice, line, procedureId, netVnd, reason, at, ids }: {
  invoice: InvoiceRow
  line: LineRow
  procedureId: string
  netVnd: number
  reason: string
  at: Instant
  ids: Ids
}): void {
  const credit = creditOf(netVnd, 0, percentToBasisPoints(line.vat_rate), line.vat_included === 1)
  insertLine(t, {
    id: ids.next(),
    invoiceId: invoice.id,
    sessionId: null,
    procedureId,
    description: `Credit — ${line.description}: ${reason}`,
    toothCodes: line.tooth_codes,
    surfaces: line.surfaces,
    unitPriceVnd: credit.unitPriceVnd,
    quantity: 1,
    vatRate: line.vat_rate,
    vatVnd: credit.vatVnd,
    vatIncluded: credit.vatIncluded,
    lineTotalVnd: credit.lineTotalVnd,
    visitId: null,
    at,
    creditsLineId: line.id,
  })
  retotal(t, invoice.id)
  const total = getInvoice(t, invoice.id)?.total ?? invoice.total
  setInvoiceStatus(t, invoice.id, settledStatus(total, settlementFor(t, invoice.id)))
}
