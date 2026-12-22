/**
 * Issue a draft: it becomes a legal invoice with the next number in the year's
 * serial, its discount lands on its lines, and its lines are frozen (rule 30).
 *
 * | Rule | Code                       | Field         | Status |
 * |------|----------------------------|---------------|--------|
 * | 21   | `INVOICE_NO_LINES`         | —             | 422    |
 * | 22   | `DISCOUNT_MISMATCH`        | `discountVnd` | 422    |
 * | 23   | `PROMOTION_NOT_REDEEMABLE` | `voucherCode` | 422    |
 * | 24   | `DISCOUNT_NEEDS_SOURCE`    | `discountVnd` | 422    |
 * | —    | `PROMOTION_NOT_FOUND`      | `voucherCode` | 422    |
 * | —    | `INVOICE_NOT_DRAFT`        | —             | 409    |
 *
 * The desk sends the discount it showed the patient (`discountVnd`). The API
 * works out the discount itself (`issue-terms.ts`) and refuses when the two
 * differ (rule 22), so the patient is never charged a figure nobody saw: a
 * voucher that ran out of redemptions a moment ago, say. A discount with
 * nothing to grant it is refused (rule 24).
 *
 * Runs once per `Idempotency-Key` (`platform/idempotency.ts`): a repeat returns
 * the invoice as first issued rather than issuing twice. One `write()`: the
 * line discounts, the totals, the number and the key commit together or not
 * at all.
 *
 * Issuing binds the value of the sessions on its lines, so the completed ones
 * earn their commission in the same write (slice S19,
 * `commission/earn-session-commission.ts`).
 */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { conflict, notFound, unprocessable } from '../../shared/errors/AppError.js'
import { once } from '../../platform/idempotency.js'
import type { Ids } from '../../shared/ids.js'
import { sessionsBilledBy } from '../commission/commission.repository.js'
import { earnSessionCommission } from '../commission/earn-session-commission.js'
import { clinicDateOf, type Instant } from '../../shared/time.js'
import { getInvoice, lastNumberIn, setLineDiscount, stampIssued } from './billing.repository.js'
import { getInvoiceDetail, retotal, type InvoiceDetail } from './get-invoice.js'
import { issueTerms } from './issue-terms.js'

export interface IssueInvoiceInput {
  invoiceId: string
  voucherCode: string | null
  discountVnd: number
  idempotencyKey: string
}

export interface IssueInvoiceDeps {
  input: IssueInvoiceInput
  tx: Transactor
  clock: Clock
  ids: Ids
}

/** The legal serial for invoices issued in a year: form 1, coded, 2-digit year, TAA. */
export const serialFor = (issueDate: string): string => `1C${issueDate.slice(2, 4)}TAA`

export function issueInvoice({ input, tx, clock, ids }: IssueInvoiceDeps): InvoiceDetail {
  const at = clock.now()
  const { invoiceId, voucherCode, discountVnd } = input
  const call = { command: 'issue-invoice', key: input.idempotencyKey, request: { invoiceId, voucherCode, discountVnd }, at }

  return tx.write((t) =>
    once(t, call, () => issueWithin(t, { invoiceId, voucherCode, discountVnd, at, ids })),
  )
}

/** The same, inside the caller's write (`bill-plan.ts`). A null `discountVnd` takes whatever applies. */
export function issueWithin(t: Tx, { invoiceId, voucherCode, discountVnd, at, ids }: {
  invoiceId: string
  voucherCode: string | null
  discountVnd: number | null
  at: Instant
  ids: Ids
}): InvoiceDetail {
  const invoice = getInvoice(t, invoiceId)
  if (invoice === undefined) throw notFound('NOT_FOUND')
  if (invoice.status !== 'Draft') throw conflict('INVOICE_NOT_DRAFT')

  const terms = issueTerms(t, invoice, voucherCode, clinicDateOf(at))
  if (terms.lines.length === 0) throw unprocessable('INVOICE_NO_LINES')
  if (terms.voucher?.problem != null) throw unprocessable(terms.voucher.problem, undefined, 'voucherCode')
  if (discountVnd !== null && discountVnd > 0 && terms.chosen === null) throw unprocessable('DISCOUNT_NEEDS_SOURCE', undefined, 'discountVnd')
  if (discountVnd !== null && discountVnd !== (terms.chosen?.discountVnd ?? 0)) throw unprocessable('DISCOUNT_MISMATCH', undefined, 'discountVnd')

  for (const line of terms.lines) setLineDiscount(t, line.id, line.discountVnd, line.vatVnd)
  retotal(t, invoice.id)

  const serial = serialFor(terms.issueDate)
  const chosen = terms.chosen
  stampIssued(t, invoice.id, {
    serial,
    number: String(lastNumberIn(t, serial) + 1).padStart(7, '0'),
    at,
    promotion: chosen?.kind === 'voucher' ? { id: chosen.id, code: chosen.code ?? '' } : null,
    proposalId: chosen?.kind === 'approved' ? chosen.id : null,
  })
  for (const sessionId of sessionsBilledBy(t, invoice.id)) earnSessionCommission(t, { sessionId, at, ids })

  const detail = getInvoiceDetail(t, invoice.id)
  if (detail === undefined) throw notFound('NOT_FOUND')
  return detail
}
