/** The money lists: issued invoices with what is left on them, work not billed yet, and deposits held. */

import type { Transactor, Tx } from '@kpx/db'

import type { Clock } from '../../shared/clock.js'
import { clinicDateOf, instantOfStored, type LocalDate } from '../../shared/time.js'
import { toBill, type BillLine } from '../billing/to-bill.js'
import { heldDeposits, invoiceLines, invoices, plansWithWork, type InvoiceRow } from './desk.repository.js'

export interface InvoiceSummary {
  id: string
  number: string | null
  status: string
  date: string
  personId: string
  patient: string
  planId: string
  plan: string
  lines: Array<{ description: string; amountVnd: number; procedureId: string | null }>
  discountVnd: number
  /** The part of the total that is VAT. */
  vatVnd: number
  totalVnd: number
  paidVnd: number
  /** Below zero: the clinic owes the patient. */
  leftVnd: number
}

export function invoiceSummaries(t: Tx, rows: readonly InvoiceRow[]): InvoiceSummary[] {
  const lines = invoiceLines(t, rows.map((r) => r.id))
  return rows.map((r) => ({
    id: r.id, number: r.number, status: r.status, date: r.issued_at === null ? '' : clinicDateOf(instantOfStored(r.issued_at)),
    personId: r.person_id, patient: r.patient, planId: r.plan_id, plan: r.plan,
    lines: lines.filter((l) => l.invoice_id === r.id).map((l) => ({ description: l.description, amountVnd: Number(l.line_total), procedureId: l.procedure_id })),
    discountVnd: Number(r.discount), vatVnd: Number(r.vat), totalVnd: Number(r.total),
    paidVnd: Number(r.total) - Number(r.balance), leftVnd: Number(r.balance),
  }))
}

export interface UnbilledPlan {
  planId: string
  plan: string
  personId: string
  patient: string
  items: BillLine[]
  /** What the plan's approved discount takes off today. */
  discountVnd: number
  /** What the invoice will come to, VAT and discount included; items that cannot be priced yet are not in it. */
  amountVnd: number
}

/** Work that could be invoiced today, by plan. Only finished or agreed work, never a guess at the rest. */
export function unbilledPlans(t: Tx, today: LocalDate, personId?: string): UnbilledPlan[] {
  return plansWithWork(t).filter((p) => personId === undefined || p.person_id === personId).flatMap((p) => {
    const { lines: items, discountVnd, totalVnd: amountVnd } = toBill(t, p, today)
    return items.length === 0 ? [] : [{ planId: p.id, plan: p.title, personId: p.person_id, patient: p.patient, items, discountVnd, amountVnd }]
  })
}

export interface Cashier {
  unbilled: UnbilledPlan[]
  invoices: InvoiceSummary[]
  deposits: Array<{ personId: string; patient: string; remainingVnd: number }>
}

export function depositsHeld(t: Tx): Cashier['deposits'] {
  return heldDeposits(t).map((d) => ({ personId: d.person_id, patient: d.patient, remainingVnd: Number(d.remaining) }))
}

export function getCashier(tx: Transactor, clock: Clock): Cashier {
  return tx.read((t) => ({
    unbilled: unbilledPlans(t, clinicDateOf(clock.now())),
    invoices: invoiceSummaries(t, invoices(t)),
    deposits: depositsHeld(t),
  }))
}

/** One plan's invoices, and what of its work could be invoiced now. */
export function getPlanInvoices(tx: Transactor, clock: Clock, planId: string): { invoices: InvoiceSummary[]; unbilled: UnbilledPlan | null } {
  return tx.read((t) => ({
    invoices: invoiceSummaries(t, invoices(t, { planId })),
    unbilled: unbilledPlans(t, clinicDateOf(clock.now())).find((p) => p.planId === planId) ?? null,
  }))
}
