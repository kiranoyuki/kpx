/**
 * Billing API shapes and calls (slice S6). Types mirror the API's DTOs; the
 * API owns every figure and every rule, so nothing here computes money.
 */

import { apiFetch, jsonBody } from '../../shared/api/client'

export interface InvoiceLine {
  id: string
  kind: 'charge' | 'credit'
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
  totalVnd: number
  lines: InvoiceLine[]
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
}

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
