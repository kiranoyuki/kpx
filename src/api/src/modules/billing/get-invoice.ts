/**
 * An invoice as the desk sees it, and the one place its totals are written.
 * Rule 25: totals are derived from the lines on every line write, never handed in.
 */

import type { Tx } from '@kpx/db'

import { getInvoice, linesOf, paymentsOf, planForBilling, settlementOf, writeTotals } from './billing.repository.js'
import { invoiceTotals, lineCharge } from './domain/line-pricing.js'
import { balanceDue, owedToPatient, paidSoFar, type Settlement } from './domain/settlement.js'
import { figuresOf } from './line-charge.js'

export interface InvoiceLineDto {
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
  /** A percentage, as stored: 10 is 10%. */
  vatRate: number
  vatVnd: number
  /** What the line adds to the bill: its total less its discount, and VAT on top on an old invoice. */
  amountVnd: number
}

export interface InvoiceDetail {
  id: string
  planId: string
  planTitle: string
  personId: string
  patientName: string
  status: string
  /** `serial-number` once issued; null on a draft, which is not yet an invoice. */
  legalNumber: string | null
  issuedAt: string | null
  subtotalVnd: number
  discountVnd: number
  vatVnd: number
  /** The VAT is inside the prices and the total; false on an invoice from before 2026-12-28. */
  vatIncluded: boolean
  totalVnd: number
  /** Where the discount came from, once issued: the voucher's code, or the approved discount. */
  voucherCode: string | null
  approvedDiscountId: string | null
  /** Money received less refunds, plus deposits applied to its lines. */
  paidVnd: number
  depositAppliedVnd: number
  refundedVnd: number
  balanceDueVnd: number
  /** Paid beyond the total, once a credit lowered it: what may be refunded. */
  owedToPatientVnd: number
  lines: InvoiceLineDto[]
  payments: PaymentDto[]
}

export interface PaymentDto {
  id: string
  direction: 'In' | 'Out'
  amountVnd: number
  method: string
  paidAt: string
  referenceNumber: string | null
  notes: string | null
  receivedBy: string
}

/** Rule 25 — re-derive and store the invoice's totals from its lines. */
export function retotal(tx: Tx, invoiceId: string): void {
  writeTotals(tx, invoiceId, invoiceTotals(linesOf(tx, invoiceId).map(figuresOf)))
}

/** What has been paid against an invoice so far. */
export function settlementFor(tx: Tx, invoiceId: string): Settlement {
  const s = settlementOf(tx, invoiceId)
  return { receivedVnd: s.received, refundedVnd: s.refunded, depositAppliedVnd: s.deposit_applied }
}

export function legalNumber(serial: string | null, number: string | null): string | null {
  return serial === null || number === null ? null : `${serial}-${number}`
}

export function getInvoiceDetail(tx: Tx, invoiceId: string): InvoiceDetail | undefined {
  const invoice = getInvoice(tx, invoiceId)
  if (invoice === undefined) return undefined
  const plan = planForBilling(tx, invoice.treatment_plan_id)
  const settlement = settlementFor(tx, invoice.id)
  return {
    id: invoice.id,
    planId: invoice.treatment_plan_id,
    planTitle: plan?.title ?? '',
    personId: plan?.person_id ?? '',
    patientName: plan?.patient_name ?? '',
    status: invoice.status,
    legalNumber: legalNumber(invoice.invoice_serial, invoice.invoice_number),
    issuedAt: invoice.issued_at,
    subtotalVnd: invoice.subtotal,
    discountVnd: invoice.discount_amount,
    vatVnd: invoice.vat_total,
    vatIncluded: invoice.vat_included === 1,
    totalVnd: invoice.total,
    voucherCode: invoice.promotion_code,
    approvedDiscountId: invoice.discount_proposal_id,
    paidVnd: paidSoFar(settlement),
    depositAppliedVnd: settlement.depositAppliedVnd,
    refundedVnd: settlement.refundedVnd,
    balanceDueVnd: balanceDue(invoice.total, settlement),
    owedToPatientVnd: owedToPatient(invoice.total, settlement),
    payments: paymentsOf(tx, invoice.id).map((p) => ({
      id: p.id,
      direction: p.direction,
      amountVnd: p.amount,
      method: p.method,
      paidAt: p.paid_at,
      referenceNumber: p.reference_number,
      notes: p.notes,
      receivedBy: p.received_by_name,
    })),
    lines: linesOf(tx, invoice.id).map((l) => ({
      id: l.id,
      kind: l.credits_line_id === null ? 'charge' : 'credit',
      creditsLineId: l.credits_line_id,
      sessionId: l.session_id,
      procedureId: l.procedure_id,
      description: l.description,
      toothCodes: l.tooth_codes,
      surfaces: l.surfaces,
      unitPriceVnd: l.unit_price,
      quantity: l.quantity,
      lineTotalVnd: l.line_total,
      discountVnd: l.discount_amount,
      vatRate: l.vat_rate,
      vatVnd: l.vat_amount,
      amountVnd: lineCharge(figuresOf(l)),
    })),
  }
}
