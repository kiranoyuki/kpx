/**
 * SQL for deposits and per-line funding (slice S10). Queries only; the rules
 * live in the use cases and `domain/funding.ts`.
 */

import type { Tx } from '@kpx/db'

export interface DepositRow {
  id: string
  patient_id: string
  treatment_plan_id: string | null
  direction: 'In' | 'Out'
  amount_vnd: number
}

export function patientOfPerson(tx: Tx, personId: string): { id: string; name: string } | undefined {
  return tx.get<{ id: string; name: string }>(
    tx.qb
      .selectFrom('patient_profile as pp')
      .innerJoin('app_user as u', 'u.id', 'pp.user_id')
      .select(['pp.id as id', 'u.full_name as name'])
      .where('pp.user_id', '=', personId),
  )
}

export function patientOfPlan(tx: Tx, planId: string): string | undefined {
  return tx.get<{ patient_id: string }>(tx.qb.selectFrom('treatment_plan').select('patient_id').where('id', '=', planId))
    ?.patient_id
}

export function getDeposit(tx: Tx, id: string): DepositRow | undefined {
  return tx.get<DepositRow>(
    tx.qb
      .selectFrom('deposit')
      .select(['id', 'patient_id', 'treatment_plan_id', 'direction', 'amount_vnd'])
      .where('id', '=', id),
  )
}

/** Money received from this patient as deposits, oldest first; some may be used up. */
export function heldDepositsOf(tx: Tx, patientId: string): Array<{ id: string; amount_vnd: number }> {
  return tx.all<{ id: string; amount_vnd: number }>(
    tx.qb.selectFrom('deposit').select(['id', 'amount_vnd']).where('patient_id', '=', patientId).where('direction', '=', 'In')
      .orderBy('received_at').orderBy('id'),
  )
}

/** What has left a deposit: applied to lines, and refunded. */
export function depositUse(tx: Tx, depositId: string): { allocated: number; refunded: number } {
  const allocated = tx.get<{ n: number | null }>(
    tx.qb.selectFrom('deposit_allocation').select((eb) => eb.fn.sum<number>('amount_vnd').as('n')).where('deposit_id', '=', depositId),
  )
  const refunded = tx.get<{ n: number | null }>(
    tx.qb.selectFrom('deposit').select((eb) => eb.fn.sum<number>('amount_vnd').as('n')).where('refund_of_deposit_id', '=', depositId),
  )
  return { allocated: allocated?.n ?? 0, refunded: refunded?.n ?? 0 }
}

export interface NewDeposit {
  id: string
  patientId: string
  planId: string | null
  direction: 'In' | 'Out'
  amountVnd: number
  method: string
  at: string
  receivedBy: string
  refundOf: string | null
  reason: string | null
  referenceNumber: string | null
  notes: string | null
}

export function insertDeposit(tx: Tx, d: NewDeposit): void {
  tx.run(
    tx.qb.insertInto('deposit').values({
      id: d.id,
      patient_id: d.patientId,
      treatment_plan_id: d.planId,
      direction: d.direction,
      amount_vnd: d.amountVnd,
      method: d.method,
      received_at: d.at,
      received_by: d.receivedBy,
      refund_of_deposit_id: d.refundOf,
      reason: d.reason,
      reference_number: d.referenceNumber,
      notes: d.notes,
    }),
  )
}

export interface FundingLineRow {
  id: string
  invoice_id: string
  patient_id: string
  invoice_status: string
  invoice_total: number
  visit_id: string | null
  line_total: number
  discount_amount: number
  vat_amount: number
  vat_included: number
  session_completed_at: string | null
  has_session: number
}

/** A line with what the funding rules need: its invoice, patient, charge and the work behind it. */
export function getFundingLine(tx: Tx, lineId: string): FundingLineRow | undefined {
  return tx.get<FundingLineRow>(
    tx.qb
      .selectFrom('invoice_line as l')
      .innerJoin('invoice as i', 'i.id', 'l.invoice_id')
      .leftJoin('procedure_session as s', 's.id', 'l.session_id')
      .select([
        'l.id', 'l.invoice_id', 'i.patient_id', 'i.status as invoice_status', 'i.total as invoice_total', 'l.visit_id',
        'l.line_total', 'l.discount_amount', 'l.vat_amount', 'l.vat_included', 's.completed_at as session_completed_at',
      ])
      .select((eb) => eb.case().when('l.session_id', 'is not', null).then(1).else(0).end().as('has_session'))
      .where('l.id', '=', lineId),
  )
}

/** Payments and deposits already allocated to a line. */
export function lineFunded(tx: Tx, lineId: string): { paid: number; deposit: number } {
  const paid = tx.get<{ n: number | null }>(
    tx.qb.selectFrom('payment_allocation').select((eb) => eb.fn.sum<number>('amount_vnd').as('n')).where('invoice_line_id', '=', lineId),
  )
  const deposit = tx.get<{ n: number | null }>(
    tx.qb.selectFrom('deposit_allocation').select((eb) => eb.fn.sum<number>('amount_vnd').as('n')).where('invoice_line_id', '=', lineId),
  )
  return { paid: paid?.n ?? 0, deposit: deposit?.n ?? 0 }
}

export function insertDepositAllocation(
  tx: Tx,
  a: { id: string; depositId: string; lineId: string; amountVnd: number; by: string; at: string; note: string | null },
): void {
  tx.run(
    tx.qb.insertInto('deposit_allocation').values({
      id: a.id,
      deposit_id: a.depositId,
      invoice_line_id: a.lineId,
      amount_vnd: a.amountVnd,
      allocated_by: a.by,
      allocated_at: a.at,
      note: a.note,
    }),
  )
}

// ---- the deposits panel ----------------------------------------------------

export interface DepositListRow {
  id: string
  plan: string | null
  amount_vnd: number
  method: string
  received_at: string
  received_by: string
  reference_number: string | null
  notes: string | null
}

export function listDepositsOf(tx: Tx, patientId: string): DepositListRow[] {
  return tx.all<DepositListRow>(
    tx.qb
      .selectFrom('deposit as d')
      .innerJoin('app_user as u', 'u.id', 'd.received_by')
      .leftJoin('treatment_plan as tp', 'tp.id', 'd.treatment_plan_id')
      .select([
        'd.id', 'tp.title as plan', 'd.amount_vnd', 'd.method', 'd.received_at', 'u.full_name as received_by',
        'd.reference_number', 'd.notes',
      ])
      .where('d.patient_id', '=', patientId)
      .where('d.direction', '=', 'In')
      .orderBy('d.received_at', 'desc')
      .orderBy('d.id'),
  )
}

export interface RefundRow {
  id: string
  amount_vnd: number
  method: string
  reason: string
  received_at: string
}

export function refundsOf(tx: Tx, depositId: string): RefundRow[] {
  return tx.all<RefundRow>(
    tx.qb
      .selectFrom('deposit')
      .select(['id', 'amount_vnd', 'method', 'reason', 'received_at'])
      .where('refund_of_deposit_id', '=', depositId)
      .orderBy('received_at'),
  )
}

export interface DepositAllocationRow {
  id: string
  amount_vnd: number
  allocated_at: string
  description: string
  invoice_id: string
}

export function allocationsOf(tx: Tx, depositId: string): DepositAllocationRow[] {
  return tx.all<DepositAllocationRow>(
    tx.qb
      .selectFrom('deposit_allocation as da')
      .innerJoin('invoice_line as l', 'l.id', 'da.invoice_line_id')
      .select(['da.id', 'da.amount_vnd', 'da.allocated_at', 'l.description', 'l.invoice_id'])
      .where('da.deposit_id', '=', depositId)
      .orderBy('da.allocated_at'),
  )
}

// ---- payments per item (S10.2) -------------------------------------------------

export interface PaymentForAllocationRow {
  id: string
  invoice_id: string
  direction: 'In' | 'Out'
  amount: number
  timing: string
  visit_id: string | null
  paid_at: string
}

export function getPaymentForAllocation(tx: Tx, paymentId: string): PaymentForAllocationRow | undefined {
  return tx.get<PaymentForAllocationRow>(
    tx.qb
      .selectFrom('payment')
      .select(['id', 'invoice_id', 'direction', 'amount', 'timing', 'visit_id', 'paid_at'])
      .where('id', '=', paymentId),
  )
}

export function allocatedFromPayment(tx: Tx, paymentId: string): number {
  return (
    tx.get<{ n: number | null }>(
      tx.qb.selectFrom('payment_allocation').select((eb) => eb.fn.sum<number>('amount_vnd').as('n')).where('payment_id', '=', paymentId),
    )?.n ?? 0
  )
}

export function insertPaymentAllocation(
  tx: Tx,
  a: { id: string; paymentId: string; lineId: string; amountVnd: number; by: string; at: string },
): void {
  tx.run(
    tx.qb.insertInto('payment_allocation').values({
      id: a.id,
      payment_id: a.paymentId,
      invoice_line_id: a.lineId,
      amount_vnd: a.amountVnd,
      allocated_by: a.by,
      allocated_at: a.at,
      note: null,
    }),
  )
}

export function visitExists(tx: Tx, visitId: string): boolean {
  return tx.get(tx.qb.selectFrom('visit').select('id').where('id', '=', visitId)) !== undefined
}

// ---- what is due today (S10.2) ----------------------------------------------------

export function visitPatient(tx: Tx, visitId: string): { patient_id: string; person_id: string; patient: string } | undefined {
  return tx.get<{ patient_id: string; person_id: string; patient: string }>(
    tx.qb
      .selectFrom('visit as v')
      .innerJoin('patient_profile as pp', 'pp.user_id', 'v.person_id')
      .innerJoin('app_user as u', 'u.id', 'v.person_id')
      .select(['pp.id as patient_id', 'v.person_id', 'u.full_name as patient'])
      .where('v.id', '=', visitId),
  )
}

export interface OpenInvoiceRow {
  id: string
  status: string
  total: number
  invoice_serial: string | null
  invoice_number: string | null
  plan: string
}

/** The patient's invoices that can still take money, oldest first. */
export function payableInvoicesOf(tx: Tx, patientId: string): OpenInvoiceRow[] {
  return tx.all<OpenInvoiceRow>(
    tx.qb
      .selectFrom('invoice as i')
      .innerJoin('treatment_plan as tp', 'tp.id', 'i.treatment_plan_id')
      .select(['i.id', 'i.status', 'i.total', 'i.invoice_serial', 'i.invoice_number', 'tp.title as plan'])
      .where('i.patient_id', '=', patientId)
      .where('i.status', 'in', ['Issued', 'PartiallyPaid', 'Overdue'])
      .orderBy('i.issued_at')
      .orderBy('i.id'),
  )
}

export interface DueLineRow {
  id: string
  description: string
  visit_id: string | null
  line_total: number
  discount_amount: number
  vat_amount: number
  vat_included: number
  session_completed_at: string | null
  has_session: number
}

export function linesForDue(tx: Tx, invoiceId: string): DueLineRow[] {
  return tx.all<DueLineRow>(
    tx.qb
      .selectFrom('invoice_line as l')
      .leftJoin('procedure_session as s', 's.id', 'l.session_id')
      .select(['l.id', 'l.description', 'l.visit_id', 'l.line_total', 'l.discount_amount', 'l.vat_amount', 'l.vat_included', 's.completed_at as session_completed_at'])
      .select((eb) => eb.case().when('l.session_id', 'is not', null).then(1).else(0).end().as('has_session'))
      .where('l.invoice_id', '=', invoiceId)
      .orderBy('l.issued_at')
      .orderBy('l.id'),
  )
}

/** What the visit's own charges still owe (`v_visit_balance`). */
export function visitBalance(tx: Tx, visitId: string): number {
  return tx.get<{ balance_vnd: number }>(tx.qb.selectFrom('v_visit_balance').select('balance_vnd').where('visit_id', '=', visitId))?.balance_vnd ?? 0
}
