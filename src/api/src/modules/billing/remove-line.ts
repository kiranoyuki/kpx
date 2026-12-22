/**
 * Take a line off a draft invoice — the desk added the wrong session.
 *
 * | Rule | Code                         | Field | Status |
 * |------|------------------------------|-------|--------|
 * | 30   | `LINE_IMMUTABLE_ONCE_ISSUED` | —     | 422    |
 *
 * Rule 30 is the ported `trg_line_immutable_once_issued`: once the invoice
 * leaves Draft its lines are a legal record. A correction to an issued invoice
 * is a credit line, never an edit or a deletion (`conventions.md` §6). This is
 * the only route that removes a line, and it refuses everything but a draft.
 *
 * What adding the line derived is undone in the same `write()`: the session no
 * longer has a billed worth (rule 32), the price binding is released if no
 * other line charges the procedure (rule 29), and the totals are derived again
 * (rule 25).
 */

import type { Transactor, Tx } from '@kpx/db'

import { notFound, unprocessable } from '../../shared/errors/AppError.js'
import {
  chargesFor,
  deleteLine,
  getInvoice,
  getSession,
  linesOf,
  releaseProcedurePrice,
  sessionIdsOf,
  setSessionWorth,
} from './billing.repository.js'
import { getInvoiceDetail, retotal, type InvoiceDetail } from './get-invoice.js'

export interface RemoveLineDeps {
  input: { invoiceId: string; lineId: string }
  tx: Transactor
}

export function removeLine({ input, tx }: RemoveLineDeps): InvoiceDetail {
  return tx.write((t) => removeLineWithin(t, input))
}

/** The same, inside the caller's write (`credit-removed-work.ts`). */
export function removeLineWithin(t: Tx, input: RemoveLineDeps['input']): InvoiceDetail {
  const invoice = getInvoice(t, input.invoiceId)
  if (invoice === undefined) throw notFound('NOT_FOUND')
  const line = linesOf(t, invoice.id).find((l) => l.id === input.lineId)
  if (line === undefined) throw notFound('NOT_FOUND')
  // Rule 30.
  if (invoice.status !== 'Draft') throw unprocessable('LINE_IMMUTABLE_ONCE_ISSUED')

  deleteLine(t, line.id)

  const procedureId = line.procedure_id ?? (line.session_id === null ? undefined : getSession(t, line.session_id)?.procedure_id)
  if (line.session_id !== null) setSessionWorth(t, line.session_id, null)
  if (line.procedure_id !== null) {
    for (const s of sessionIdsOf(t, line.procedure_id)) setSessionWorth(t, s.id, null)
  }
  if (procedureId !== undefined && chargesFor(t, procedureId).length === 0) releaseProcedurePrice(t, procedureId)

  retotal(t, invoice.id)
  const detail = getInvoiceDetail(t, invoice.id)
  if (detail === undefined) throw notFound('NOT_FOUND')
  return detail
}
