/**
 * What issuing a draft would do today: which discount it gets, how that lands
 * on each line, and the totals that result. Read-only, so the desk can show the
 * patient the figures before issuing (`GET /invoices/:id/issue-preview`), and
 * `issue-invoice.ts` applies exactly the same terms.
 *
 * - Rule 23, ported from `trg_invoice_issue_validates`: a voucher counts only if
 *   its promotion is active, the issue date is inside its window, and it has
 *   redemptions left.
 * - An approved discount counts only until its expiry date (ruling 2026-12-17).
 * - Of what counts, the steepest wins (`domain/discount.ts`).
 */

import type { Tx } from '@kpx/db'

import { conflict } from '../../shared/errors/AppError.js'
import { subtract, type Vnd } from '../../shared/money.js'
import type { LocalDate } from '../../shared/time.js'
import { percentToBasisPoints } from '../planning/domain/quote.js'
import {
  getInvoice,
  linesOf,
  promotionByCode,
  proposalsOf,
  redemptionsOf,
  type InvoiceRow,
  type PromotionRow,
} from './billing.repository.js'
import { discountGranted, spreadDiscount, steepest, type DiscountSource, type DiscountTerms } from './domain/discount.js'
import { invoiceTotals, lineVat, type InvoiceTotals } from './domain/line-pricing.js'

export type VoucherProblem = 'PROMOTION_NOT_FOUND' | 'PROMOTION_NOT_REDEEMABLE'

export interface IssueTerms extends InvoiceTotals {
  issueDate: LocalDate
  /** The code the desk entered, and why it does not count, if it does not. */
  voucher: { code: string; problem: VoucherProblem | null } | null
  /** Every source valid today, steepest first; an approved discount first on a tie. */
  options: DiscountSource[]
  /** The one the invoice gets; null when nothing applies. */
  chosen: DiscountSource | null
  lines: Array<{ id: string; discountVnd: Vnd; vatVnd: Vnd }>
}

/** Stored terms: a percentage (10 is 10%) or an amount in đồng. */
function termsOf(type: 'Percentage' | 'FixedAmount', value: number): DiscountTerms {
  return type === 'Percentage' ? { type, rate: percentToBasisPoints(value) } : { type, amountVnd: value }
}

/** Rule 23. */
function redeemable(t: Tx, promotion: PromotionRow, today: LocalDate): boolean {
  if (promotion.is_active !== 1) return false
  if (today < promotion.start_date || today > promotion.end_date) return false
  return promotion.max_redemptions === null || redemptionsOf(t, promotion.id) < promotion.max_redemptions
}

export function issueTerms(t: Tx, invoice: InvoiceRow, voucherCode: string | null, today: LocalDate): IssueTerms {
  const lines = linesOf(t, invoice.id)
  const subtotalVnd = lines.reduce((total, l) => total + l.line_total, 0)
  const options: DiscountSource[] = []

  let voucher: IssueTerms['voucher'] = null
  if (voucherCode !== null) {
    const promotion = promotionByCode(t, voucherCode)
    const problem =
      promotion === undefined ? 'PROMOTION_NOT_FOUND' : redeemable(t, promotion, today) ? null : 'PROMOTION_NOT_REDEEMABLE'
    voucher = { code: voucherCode, problem }
    if (promotion !== undefined && problem === null) {
      const terms = termsOf(promotion.discount_type, promotion.discount_value)
      options.push({ kind: 'voucher', id: promotion.id, code: promotion.code, terms, discountVnd: discountGranted(terms, subtotalVnd) })
    }
  }

  for (const proposal of proposalsOf(t, invoice.treatment_plan_id)) {
    if (proposal.status !== 'Approved' || proposal.expires_on === null || proposal.expires_on < today) continue
    const terms = termsOf(proposal.discount_type, proposal.discount_value)
    options.push({ kind: 'approved', id: proposal.id, code: null, terms, discountVnd: discountGranted(terms, subtotalVnd) })
  }

  const chosen = steepest(options) ?? null
  const shares = spreadDiscount(
    lines.map((l) => l.line_total),
    chosen?.discountVnd ?? 0,
  )
  const priced = lines.map((l, i) => {
    const discountVnd = shares[i] ?? 0
    return {
      id: l.id,
      lineTotalVnd: l.line_total,
      discountVnd,
      vatVnd: lineVat(l.line_total, discountVnd, percentToBasisPoints(l.vat_rate), l.vat_included === 1),
      vatIncluded: l.vat_included === 1,
    }
  })

  return {
    issueDate: today,
    voucher,
    options: options.sort((a, b) => subtract(b.discountVnd, a.discountVnd) || (a.kind === b.kind ? 0 : a.kind === 'approved' ? -1 : 1)),
    chosen,
    lines: priced.map(({ id, discountVnd, vatVnd }) => ({ id, discountVnd, vatVnd })),
    ...invoiceTotals(priced),
  }
}

/** The preview: what issuing would do today. Refuses an invoice that is no longer a draft. */
export function previewIssue(t: Tx, invoiceId: string, voucherCode: string | null, today: LocalDate): IssueTerms | undefined {
  const invoice = getInvoice(t, invoiceId)
  if (invoice === undefined) return undefined
  if (invoice.status !== 'Draft') throw conflict('INVOICE_NOT_DRAFT')
  return issueTerms(t, invoice, voucherCode, today)
}
