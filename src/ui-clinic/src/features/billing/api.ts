/**
 * Billing API shapes and calls (slice S6). Types mirror the API's DTOs; the
 * API owns every figure and every rule, so nothing here computes money.
 */

import { apiFetch, jsonBody } from '../../shared/api/client'

export interface InvoiceLine {
  id: string
  kind: 'charge' | 'credit'
  /** On a credit: the charged line it reverses. */
  creditsLineId: string | null
  sessionId: string | null
  procedureId: string | null
  description: string
  toothCodes: string | null
  surfaces: string | null
  unitPriceVnd: number
  quantity: number
  lineTotalVnd: number
  discountVnd: number
  vatRate: number
  vatVnd: number
  amountVnd: number
}

export interface Invoice {
  id: string
  planId: string
  planTitle: string
  personId: string
  patientName: string
  status: string
  legalNumber: string | null
  issuedAt: string | null
  subtotalVnd: number
  discountVnd: number
  vatVnd: number
  /** The VAT is part of the prices and the total; false on an invoice from before 2026-12-28. */
  vatIncluded: boolean
  totalVnd: number
  /** Where the discount came from, once issued. */
  voucherCode: string | null
  approvedDiscountId: string | null
  /** Received less refunds, plus deposits applied. */
  paidVnd: number
  depositAppliedVnd: number
  refundedVnd: number
  balanceDueVnd: number
  /** Paid beyond the total once a credit lowered it: what may be refunded. */
  owedToPatientVnd: number
  lines: InvoiceLine[]
  payments: Payment[]
}

export interface Payment {
  id: string
  direction: 'In' | 'Out'
  amountVnd: number
  method: PaymentMethod
  paidAt: string
  referenceNumber: string | null
  notes: string | null
  receivedBy: string
}

export type PaymentMethod = 'Cash' | 'BankTransfer' | 'Card' | 'Other'

/** In the order the desk offers them; labels are `method.*` in messages.ts. */
export const PAYMENT_METHODS: readonly PaymentMethod[] = ['Cash', 'BankTransfer', 'Card', 'Other']

export const TIMINGS = ['PreChair', 'PostChair'] as const
export type Timing = (typeof TIMINGS)[number]

export interface NewPayment {
  amountVnd: number
  method: PaymentMethod
  referenceNumber: string | null
  notes: string | null
  /** Money in says before or after the chair (rule 121); a refund sends none. */
  timing?: Timing
}

export type DiscountTerms = { type: 'Percentage'; rate: number } | { type: 'FixedAmount'; amountVnd: number }

export interface DiscountSource {
  kind: 'voucher' | 'approved'
  id: string
  code: string | null
  terms: DiscountTerms
  discountVnd: number
}

/** What issuing would do today (`GET /invoices/:id/issue-preview`). */
export interface IssuePreview {
  issueDate: string
  voucher: { code: string; problem: 'PROMOTION_NOT_FOUND' | 'PROMOTION_NOT_REDEEMABLE' | null } | null
  options: DiscountSource[]
  chosen: DiscountSource | null
  subtotalVnd: number
  discountVnd: number
  vatVnd: number
  totalVnd: number
}

export interface BillableItem {
  sessionId: string | null
  procedureId: string
  description: string
  lineTotalVnd: number | null
  vatVnd: number | null
  amountVnd: number | null
  problem: string | null
}

export interface PlanBilling {
  plan: { id: string; title: string; status: string; paymentMode: string; personId: string; patientName: string }
  invoices: Array<{ id: string; status: string; legalNumber: string | null; issuedAt: string | null; totalVnd: number }>
  billable: BillableItem[]
}

const enc = encodeURIComponent

export const billingApi = {
  planBilling: (planId: string) => apiFetch<PlanBilling>(`/api/clinic/plans/${enc(planId)}/billing`),
  invoice: (invoiceId: string) => apiFetch<Invoice>(`/api/clinic/invoices/${enc(invoiceId)}`),
  openInvoice: (planId: string) => apiFetch<Invoice>(`/api/clinic/plans/${enc(planId)}/invoices`, jsonBody({})),
  addLine: (invoiceId: string, source: { sessionId: string } | { procedureId: string }) =>
    apiFetch<Invoice>(`/api/clinic/invoices/${enc(invoiceId)}/lines`, jsonBody(source)),
  removeLine: (invoiceId: string, lineId: string) =>
    apiFetch<Invoice>(`/api/clinic/invoices/${enc(invoiceId)}/lines/${enc(lineId)}`, { method: 'DELETE' }),
  issuePreview: (invoiceId: string, voucherCode: string) =>
    apiFetch<IssuePreview>(
      `/api/clinic/invoices/${enc(invoiceId)}/issue-preview${voucherCode === '' ? '' : `?voucherCode=${enc(voucherCode)}`}`,
    ),
  /** Money-changing: `key` makes a repeat of the same press return the first answer (conventions §7). */
  issue: (invoiceId: string, body: { voucherCode: string | null; discountVnd: number }, key: string) => {
    const init = jsonBody(body)
    return apiFetch<Invoice>(`/api/clinic/invoices/${enc(invoiceId)}/issue`, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), 'Idempotency-Key': key },
    })
  },
  /** Money-changing, like issuing: one key per press of "Record payment". */
  recordPayment: (invoiceId: string, payment: NewPayment, key: string) => withKey(`/api/clinic/invoices/${enc(invoiceId)}/payments`, payment, key),
  /** Money back to the patient; one key per press of "Refund". */
  refund: (invoiceId: string, payment: NewPayment, key: string) => withKey(`/api/clinic/invoices/${enc(invoiceId)}/refunds`, payment, key),
  /** Correct an issued invoice: a credit line reverses what the line charged. */
  creditLine: (invoiceId: string, lineId: string, reason: string) =>
    apiFetch<Invoice>(`/api/clinic/invoices/${enc(invoiceId)}/credits`, jsonBody({ lineId, reason })),
}

function withKey(path: string, body: unknown, key: string): Promise<Invoice> {
  const init = jsonBody(body)
  return apiFetch<Invoice>(path, { ...init, headers: { ...(init.headers as Record<string, string>), 'Idempotency-Key': key } })
}

/** `{ Percentage, 1000 }` → `10%`; a fixed amount in đồng. */
export const describeTerms = (terms: DiscountTerms): string =>
  terms.type === 'Percentage' ? `${String(terms.rate / 100)}%` : formatVnd(terms.amountVnd)

const clinicTime = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' })

/**
 * An event time in clinic wall time. Stored times are UTC; the seed writes
 * them without a zone (`2026-09-03 03:40:00`), which a browser would read as
 * local time, so a zone-less time is read as UTC.
 */
export const formatClinicTime = (utc: string): string =>
  clinicTime.format(new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(utc) ? utc : `${utc.replace(' ', 'T')}Z`))

const vnd = new Intl.NumberFormat('vi-VN')

/** `3850000` → `3.850.000 ₫`. Display only: the API sends whole đồng. */
export const formatVnd = (amount: number): string => `${vnd.format(amount)} ₫`

export const INVOICE_STATUS_COLOR: Record<string, string> = {
  Draft: 'default',
  Issued: 'blue',
  PartiallyPaid: 'gold',
  Paid: 'green',
  Overdue: 'red',
  Voided: 'default',
}
