/**
 * SQL for billing (module 6): invoices, their lines, and the work they bill.
 * Everything takes a `Tx`; the caller decides whether it is inside a
 * transaction (`conventions.md` §3). Nothing here decides a rule.
 */

import type { Tx } from '@kpx/db'

// ---- plans and invoices ---------------------------------------------------

export interface PlanBillingRow {
  id: string
  title: string
  status: string
  payment_mode: 'Upfront' | 'PerSession'
  patient_id: string
  person_id: string
  patient_name: string
}

export function planForBilling(tx: Tx, planId: string): PlanBillingRow | undefined {
  return tx.get<PlanBillingRow>(
    tx.qb
      .selectFrom('treatment_plan as tp')
      .innerJoin('patient_profile as pp', 'pp.id', 'tp.patient_id')
      .innerJoin('app_user as u', 'u.id', 'pp.user_id')
      .select(['tp.id as id', 'tp.title as title', 'tp.status as status', 'tp.payment_mode as payment_mode'])
      .select(['tp.patient_id as patient_id', 'pp.user_id as person_id', 'u.full_name as patient_name'])
      .where('tp.id', '=', planId),
  )
}

export interface InvoiceRow {
  id: string
  treatment_plan_id: string
  patient_id: string
  status: string
  invoice_serial: string | null
  invoice_number: string | null
  issued_at: string | null
  subtotal: number
  discount_amount: number
  vat_total: number
  total: number
  /** 1: the prices on it include VAT. 0: an invoice from before 2026-12-28. */
  vat_included: number
  promotion_code: string | null
  discount_proposal_id: string | null
}

const INVOICE_COLUMNS = [
  ...['id', 'treatment_plan_id', 'patient_id', 'status', 'invoice_serial', 'invoice_number', 'issued_at'],
  ...['subtotal', 'discount_amount', 'vat_total', 'total', 'vat_included', 'promotion_code', 'discount_proposal_id'],
] as const

export function getInvoice(tx: Tx, id: string): InvoiceRow | undefined {
  return tx.get<InvoiceRow>(tx.qb.selectFrom('invoice').select(INVOICE_COLUMNS).where('id', '=', id))
}

export function invoicesOfPlan(tx: Tx, planId: string): InvoiceRow[] {
  return tx.all<InvoiceRow>(
    tx.qb
      .selectFrom('invoice')
      .select(INVOICE_COLUMNS)
      .where('treatment_plan_id', '=', planId)
      .orderBy('issued_at', 'desc')
      .orderBy('id'),
  )
}

export function draftOfPlan(tx: Tx, planId: string): { id: string } | undefined {
  return tx.get<{ id: string }>(
    tx.qb.selectFrom('invoice').select('id').where('treatment_plan_id', '=', planId).where('status', '=', 'Draft'),
  )
}

export interface LineRow {
  id: string
  invoice_id: string
  session_id: string | null
  procedure_id: string | null
  description: string
  tooth_codes: string | null
  surfaces: string | null
  unit_price: number
  quantity: number
  discount_amount: number
  vat_rate: number
  vat_amount: number
  vat_included: number
  line_total: number
  credits_line_id: string | null
}

export function linesOf(tx: Tx, invoiceId: string): LineRow[] {
  return tx.all<LineRow>(
    tx.qb
      .selectFrom('invoice_line')
      .select(['id', 'invoice_id', 'session_id', 'procedure_id', 'description', 'tooth_codes', 'surfaces'])
      .select(['unit_price', 'quantity', 'discount_amount', 'vat_rate', 'vat_amount', 'vat_included', 'line_total', 'credits_line_id'])
      .where('invoice_id', '=', invoiceId)
      .orderBy('issued_at')
      .orderBy('id'),
  )
}

/** The credits made against a line. */
export function creditsOn(tx: Tx, lineId: string): Array<Pick<LineRow, 'line_total' | 'discount_amount' | 'vat_amount' | 'vat_included'>> {
  return tx.all<Pick<LineRow, 'line_total' | 'discount_amount' | 'vat_amount' | 'vat_included'>>(
    tx.qb.selectFrom('invoice_line').select(['line_total', 'discount_amount', 'vat_amount', 'vat_included']).where('credits_line_id', '=', lineId),
  )
}

/** The invoice line that bills this procedure whole (an Upfront plan), if there is one. */
export function wholeCharge(tx: Tx, procedureId: string): { id: string; invoice_id: string } | undefined {
  return tx.get<{ id: string; invoice_id: string }>(
    tx.qb.selectFrom('invoice_line').select(['id', 'invoice_id']).where('procedure_id', '=', procedureId).where('credits_line_id', 'is', null),
  )
}

/** The session numbers of a procedure that were done. */
export function doneSessionNumbers(tx: Tx, procedureId: string): number[] {
  return tx.all<{ session_number: number }>(
    tx.qb.selectFrom('procedure_session').select('session_number').where('procedure_id', '=', procedureId).where('status', '=', 'Completed'),
  ).map((s) => s.session_number)
}

// ---- the work a line bills ------------------------------------------------

export interface WorkRow {
  procedure_id: string
  plan_id: string
  sequence: number
  status: string
  planned_sessions: number
  unit_price: number | null
  remedy_for_failure_id: string | null
  service_category_id: string
  material_option_id: string | null
  service: string
  material: string | null
  pricing_basis: string
  vat_rate: number
  quantity: number
}

function workQuery(tx: Tx) {
  return tx.qb
    .selectFrom('treatment_procedure as pr')
    .innerJoin('service_category as sc', 'sc.id', 'pr.service_category_id')
    .leftJoin('material_option as mo', 'mo.id', 'pr.material_option_id')
    .select(['pr.id as procedure_id', 'pr.treatment_plan_id as plan_id', 'pr.sequence as sequence', 'pr.status as status'])
    .select(['pr.planned_sessions as planned_sessions', 'pr.unit_price as unit_price'])
    .select(['pr.remedy_for_failure_id as remedy_for_failure_id', 'pr.service_category_id as service_category_id'])
    .select(['pr.material_option_id as material_option_id', 'sc.name as service', 'mo.name as material'])
    .select(['sc.pricing_basis as pricing_basis', 'sc.vat_rate as vat_rate', 'pr.quantity as quantity'])
}

export function procedureWork(tx: Tx, procedureId: string): WorkRow | undefined {
  return tx.get<WorkRow>(workQuery(tx).where('pr.id', '=', procedureId))
}

export function proceduresOfPlan(tx: Tx, planId: string): WorkRow[] {
  return tx.all<WorkRow>(workQuery(tx).where('pr.treatment_plan_id', '=', planId).orderBy('pr.sequence'))
}

export interface SessionRow {
  id: string
  procedure_id: string
  session_number: number
  status: string
  visit_id: string | null
  completed_at: string | null
}

const SESSION_COLUMNS = ['id', 'procedure_id', 'session_number', 'status', 'visit_id', 'completed_at'] as const

export function getSession(tx: Tx, id: string): SessionRow | undefined {
  return tx.get<SessionRow>(tx.qb.selectFrom('procedure_session').select(SESSION_COLUMNS).where('id', '=', id))
}

export function sessionsOfPlan(tx: Tx, planId: string): SessionRow[] {
  return tx.all<SessionRow>(
    tx.qb
      .selectFrom('procedure_session')
      .select(SESSION_COLUMNS)
      .where('procedure_id', 'in', tx.qb.selectFrom('treatment_procedure').select('id').where('treatment_plan_id', '=', planId))
      .orderBy('session_number'),
  )
}

/** The charge lines (not credits) already billing this procedure, whole or by session. */
export function chargesFor(tx: Tx, procedureId: string): Array<{ id: string; session_id: string | null }> {
  return tx.all<{ id: string; session_id: string | null }>(
    tx.qb
      .selectFrom('invoice_line')
      .select(['id', 'session_id'])
      .where('credits_line_id', 'is', null)
      .where((eb) =>
        eb.or([
          eb('procedure_id', '=', procedureId),
          eb(
            'session_id',
            'in',
            eb.selectFrom('procedure_session').select('id').where('procedure_id', '=', procedureId),
          ),
        ]),
      ),
  )
}

/** The person's one open visit, if any (`uq_visit_open_person`). */
export function openVisitOf(tx: Tx, personId: string): string | undefined {
  return tx.get<{ id: string }>(
    tx.qb
      .selectFrom('visit')
      .select('id')
      .where('person_id', '=', personId)
      .where('status', 'not in', ['Closed', 'LeftWithoutBeingSeen']),
  )?.id
}

// ---- discounts and the legal number ----------------------------------------

export interface PromotionRow {
  id: string
  code: string
  discount_type: 'Percentage' | 'FixedAmount'
  discount_value: number
  start_date: string
  end_date: string
  max_redemptions: number | null
  is_active: number
}

/** Codes match regardless of case, as `uq_promotion_code` does. */
export function promotionByCode(tx: Tx, code: string): PromotionRow | undefined {
  return tx.get<PromotionRow>(
    tx.qb
      .selectFrom('promotion')
      .select(['id', 'code', 'discount_type', 'discount_value', 'start_date', 'end_date', 'max_redemptions', 'is_active'])
      .where((eb) => eb(eb.fn('upper', ['code']), '=', code.toUpperCase())),
  )
}

/** Issued invoices that redeemed the promotion. A draft has redeemed nothing. */
export function redemptionsOf(tx: Tx, promotionId: string): number {
  const row = tx.get<{ n: number }>(
    tx.qb
      .selectFrom('invoice')
      .select((eb) => eb.fn.countAll<number>().as('n'))
      .where('promotion_id', '=', promotionId)
      .where('status', '!=', 'Draft'),
  )
  return row?.n ?? 0
}

export interface ProposalRow {
  id: string
  discount_type: 'Percentage' | 'FixedAmount'
  discount_value: number
  status: string
  expires_on: string | null
}

export function proposalsOf(tx: Tx, planId: string): ProposalRow[] {
  return tx.all<ProposalRow>(
    tx.qb
      .selectFrom('discount_proposal')
      .select(['id', 'discount_type', 'discount_value', 'status', 'expires_on'])
      .where('treatment_plan_id', '=', planId)
      .orderBy('id'),
  )
}

/** The highest number taken in a serial; 0 when the serial is new. */
export function lastNumberIn(tx: Tx, serial: string): number {
  const row = tx.get<{ n: string | null }>(
    tx.qb
      .selectFrom('invoice')
      .select((eb) => eb.fn.max('invoice_number').as('n'))
      .where('invoice_serial', '=', serial),
  )
  return row?.n == null ? 0 : Number(row.n)
}

// ---- payments --------------------------------------------------------------

/** Money in, money out, and deposits applied to the invoice's lines. */
export function settlementOf(tx: Tx, invoiceId: string): { received: number; refunded: number; deposit_applied: number } {
  const money = tx.get<{ received: number | null; refunded: number | null }>(
    tx.qb
      .selectFrom('payment')
      .select((eb) => [
        eb.fn.sum<number>(eb.case().when('direction', '=', 'In').then(eb.ref('amount')).end()).as('received'),
        eb.fn.sum<number>(eb.case().when('direction', '=', 'Out').then(eb.ref('amount')).end()).as('refunded'),
      ])
      .where('invoice_id', '=', invoiceId),
  )
  const deposits = tx.get<{ applied: number | null }>(
    tx.qb
      .selectFrom('deposit_allocation as da')
      .innerJoin('invoice_line as l', 'l.id', 'da.invoice_line_id')
      .select((eb) => eb.fn.sum<number>('da.amount_vnd').as('applied'))
      .where('l.invoice_id', '=', invoiceId),
  )
  return { received: money?.received ?? 0, refunded: money?.refunded ?? 0, deposit_applied: deposits?.applied ?? 0 }
}

export interface PaymentRow {
  id: string
  direction: 'In' | 'Out'
  amount: number
  method: string
  paid_at: string
  reference_number: string | null
  notes: string | null
  received_by_name: string
}

export function paymentsOf(tx: Tx, invoiceId: string): PaymentRow[] {
  return tx.all<PaymentRow>(
    tx.qb
      .selectFrom('payment as p')
      .innerJoin('app_user as u', 'u.id', 'p.received_by')
      .select(['p.id as id', 'p.direction as direction', 'p.amount as amount', 'p.method as method', 'p.paid_at as paid_at'])
      .select(['p.reference_number as reference_number', 'p.notes as notes', 'u.full_name as received_by_name'])
      .where('p.invoice_id', '=', invoiceId)
      .orderBy('p.paid_at')
      .orderBy('p.id'),
  )
}

// ---- writes ---------------------------------------------------------------

export function insertInvoice(tx: Tx, row: { id: string; planId: string; patientId: string }): void {
  tx.run(
    tx.qb.insertInto('invoice').values({ id: row.id, treatment_plan_id: row.planId, patient_id: row.patientId, status: 'Draft', vat_included: 1 }),
  )
}

export interface NewLine {
  id: string
  invoiceId: string
  sessionId: string | null
  procedureId: string | null
  description: string
  toothCodes: string | null
  surfaces: string | null
  unitPriceVnd: number
  quantity: number
  vatRate: number
  vatVnd: number
  /** The invoice's: VAT inside the price, or on top of it on an old one. */
  vatIncluded: boolean
  lineTotalVnd: number
  visitId: string | null
  at: string
  /** Set on a credit: the charged line it reverses. */
  creditsLineId?: string
}

export function insertLine(tx: Tx, line: NewLine): void {
  tx.run(
    tx.qb.insertInto('invoice_line').values({
      id: line.id,
      invoice_id: line.invoiceId,
      session_id: line.sessionId,
      procedure_id: line.procedureId,
      description: line.description,
      tooth_codes: line.toothCodes,
      surfaces: line.surfaces,
      unit_price: line.unitPriceVnd,
      quantity: line.quantity,
      discount_amount: 0,
      vat_rate: line.vatRate,
      vat_amount: line.vatVnd,
      vat_included: line.vatIncluded ? 1 : 0,
      line_total: line.lineTotalVnd,
      visit_id: line.visitId,
      issued_at: line.at,
      credits_line_id: line.creditsLineId ?? null,
    }),
  )
}

export function deleteLine(tx: Tx, lineId: string): void {
  tx.run(tx.qb.deleteFrom('invoice_line').where('id', '=', lineId))
}

export function writeTotals(
  tx: Tx,
  invoiceId: string,
  totals: { subtotalVnd: number; discountVnd: number; vatVnd: number; totalVnd: number },
): void {
  const { subtotalVnd, discountVnd, vatVnd, totalVnd } = totals
  tx.run(
    tx.qb
      .updateTable('invoice')
      .set({ subtotal: subtotalVnd, discount_amount: discountVnd, vat_total: vatVnd, total: totalVnd })
      .where('id', '=', invoiceId),
  )
}

/** Rule 29 — a price is fixed when the work is first charged, never when planned. */
export function bindProcedurePrice(tx: Tx, procedureId: string, unitPriceVnd: number): void {
  tx.run(
    tx.qb
      .updateTable('treatment_procedure')
      .set({ unit_price: unitPriceVnd })
      .where('id', '=', procedureId)
      .where('unit_price', 'is', null),
  )
}

/** A draft line taken off before issue: nothing charges the procedure any more. */
export function releaseProcedurePrice(tx: Tx, procedureId: string): void {
  tx.run(tx.qb.updateTable('treatment_procedure').set({ unit_price: null }).where('id', '=', procedureId))
}

/** A line keeps the time it was added: its place on the invoice. */
export function setLineDiscount(tx: Tx, lineId: string, discountVnd: number, vatVnd: number): void {
  tx.run(tx.qb.updateTable('invoice_line').set({ discount_amount: discountVnd, vat_amount: vatVnd }).where('id', '=', lineId))
}

export interface IssueStamp {
  serial: string
  number: string
  at: string
  promotion: { id: string; code: string } | null
  proposalId: string | null
}

export function stampIssued(tx: Tx, invoiceId: string, stamp: IssueStamp): void {
  tx.run(
    tx.qb
      .updateTable('invoice')
      .set({
        status: 'Issued',
        invoice_serial: stamp.serial,
        invoice_number: stamp.number,
        issued_at: stamp.at,
        promotion_id: stamp.promotion?.id ?? null,
        promotion_code: stamp.promotion?.code ?? null,
        discount_proposal_id: stamp.proposalId,
      })
      .where('id', '=', invoiceId),
  )
}

export interface NewPayment {
  id: string
  invoiceId: string
  /** In: money received. Out: a refund. */
  direction: 'In' | 'Out'
  amountVnd: number
  method: string
  at: string
  receivedBy: string
  referenceNumber: string | null
  notes: string | null
  /** Before or after the chair (S10); a refund and a pre-flow payment say Other. */
  timing?: string
  visitId?: string | null
}

export function insertPayment(tx: Tx, p: NewPayment): void {
  tx.run(
    tx.qb.insertInto('payment').values({
      id: p.id,
      invoice_id: p.invoiceId,
      direction: p.direction,
      amount: p.amountVnd,
      method: p.method,
      paid_at: p.at,
      received_by: p.receivedBy,
      reference_number: p.referenceNumber,
      notes: p.notes,
      timing: p.timing ?? 'Other',
      visit_id: p.visitId ?? null,
    }),
  )
}

/** Rule 33 — the status the payments add up to. */
export function setInvoiceStatus(tx: Tx, invoiceId: string, status: string): void {
  tx.run(tx.qb.updateTable('invoice').set({ status }).where('id', '=', invoiceId))
}

/** Rules 29 and 32 — what a session's work was worth. Commission follows this. */
export function setSessionWorth(tx: Tx, sessionId: string, amountVnd: number | null): void {
  tx.run(tx.qb.updateTable('procedure_session').set({ billable_amount: amountVnd }).where('id', '=', sessionId))
}

export function sessionIdsOf(tx: Tx, procedureId: string): Array<{ id: string; session_number: number }> {
  return tx.all<{ id: string; session_number: number }>(
    tx.qb
      .selectFrom('procedure_session')
      .select(['id', 'session_number'])
      .where('procedure_id', '=', procedureId)
      .orderBy('session_number'),
  )
}

/** Every at-chair decision about a procedure (rule 108 reads today's). */
export function chairChoicesFor(tx: Tx, procedureId: string): Array<{ choice: string; decidedAt: string }> {
  return tx.all<{ choice: string; decidedAt: string }>(
    tx.qb.selectFrom('chair_choice').select(['choice', 'decided_at as decidedAt']).where('procedure_id', '=', procedureId),
  )
}
