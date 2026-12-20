/**
 * Commission rows (slice S19). An entry records work done: once written, only
 * its settlement into a payroll record ever changes (rule 57), and the one
 * update here sets nothing else.
 */

import type { Tx } from '@kpx/db'

import type { RuleRow } from './domain/commission.js'

export interface SessionWork {
  id: string
  procedure_id: string
  status: string
  performed_by: string
  assistant_id: string | null
  billable_amount: number | null
  service_category_id: string
  description: string
  /** The patient's `app_user`: a staff member is never paid for their own treatment (rule 61). */
  patient_user_id: string
  /** Rework the clinic owes after a failure it was at fault for (rule 60). */
  free_rework: number
}

export function sessionWork(tx: Tx, sessionId: string): SessionWork | undefined {
  return tx.get<SessionWork>(
    tx.qb.selectFrom('procedure_session as ps')
      .innerJoin('treatment_procedure as pr', 'pr.id', 'ps.procedure_id')
      .innerJoin('treatment_plan as tp', 'tp.id', 'pr.treatment_plan_id')
      .innerJoin('patient_profile as pp', 'pp.id', 'tp.patient_id')
      .leftJoin('service_category as sc', 'sc.id', 'pr.service_category_id')
      .leftJoin('treatment_failure as tf', 'tf.id', 'pr.remedy_for_failure_id')
      .select((eb) => [
        'ps.id', 'ps.procedure_id', 'ps.status', 'ps.performed_by', 'ps.assistant_id', 'ps.billable_amount',
        'pr.service_category_id', 'sc.name as description', 'pp.user_id as patient_user_id',
        eb.case().when('tf.remedy', 'in', ['FreeRework', 'Both']).then(1).else(0).end().as('free_rework'),
      ])
      .where('ps.id', '=', sessionId),
  )
}

/** The session's value is bound by an invoice that has left Draft (and was not voided). */
export function pricedByIssuedInvoice(tx: Tx, session: { id: string; procedure_id: string }): boolean {
  return tx.get(
    tx.qb.selectFrom('invoice_line as l').innerJoin('invoice as i', 'i.id', 'l.invoice_id').select('l.id')
      .where((eb) => eb.or([eb('l.session_id', '=', session.id), eb('l.procedure_id', '=', session.procedure_id)]))
      .where('l.credits_line_id', 'is', null)
      .where('i.status', 'in', ['Issued', 'PartiallyPaid', 'Paid', 'Overdue'])
      .limit(1),
  ) !== undefined
}

/** Completed sessions whose value an invoice's lines bind. */
export function sessionsBilledBy(tx: Tx, invoiceId: string): string[] {
  return tx.all<{ id: string }>(
    tx.qb.selectFrom('procedure_session as ps').select('ps.id').distinct()
      .where('ps.status', '=', 'Completed')
      .where((eb) => eb.or([
        eb('ps.id', 'in', eb.selectFrom('invoice_line').select('session_id').where('invoice_id', '=', invoiceId).where('session_id', 'is not', null)),
        eb('ps.procedure_id', 'in', eb.selectFrom('invoice_line').select('procedure_id').where('invoice_id', '=', invoiceId).where('procedure_id', 'is not', null)),
      ]))
      .orderBy('ps.id'),
  ).map((r) => r.id)
}

export function staffRole(tx: Tx, staffId: string): { role: string; user_id: string } | undefined {
  return tx.get<{ role: string; user_id: string }>(
    tx.qb.selectFrom('staff_profile as s').innerJoin('app_user as u', 'u.id', 's.user_id').select(['u.role', 's.user_id']).where('s.id', '=', staffId),
  )
}

/** The role's session rules already in force on `date` (no receptionist events). */
export function rulesInForce(tx: Tx, role: string, date: string): RuleRow[] {
  return tx.all<RuleRow>(
    tx.qb.selectFrom('commission_rule')
      .select(['id', 'role', 'staff_id', 'service_category_id', 'commission_type', 'commission_value', 'effective_from'])
      .where('role', '=', role).where('event_type', 'is', null).where('effective_from', '<=', date),
  )
}

export const getRule = (tx: Tx, id: string): RuleRow | undefined =>
  tx.get<RuleRow>(tx.qb.selectFrom('commission_rule').select(['id', 'role', 'staff_id', 'service_category_id', 'commission_type', 'commission_value', 'effective_from']).where('id', '=', id))

export const entryExists = (tx: Tx, staffId: string, sessionId: string): boolean =>
  tx.get(tx.qb.selectFrom('commission_entry').select('id').where('staff_id', '=', staffId).where('session_id', '=', sessionId)) !== undefined

export function insertEntry(tx: Tx, e: { id: string; staffId: string; sessionId: string; ruleId: string; baseVnd: number; amountVnd: number; earnedAt: string; payrollRecordId?: string | null }): void {
  const settled = (e.payrollRecordId ?? null) !== null
  tx.run(tx.qb.insertInto('commission_entry').values({
    id: e.id, staff_id: e.staffId, source_type: 'SessionCompleted', session_id: e.sessionId, performance_log_id: null,
    commission_rule_id: e.ruleId, commission_base: e.baseVnd, amount: e.amountVnd,
    status: settled ? 'IncludedInPayroll' : 'Pending', payroll_record_id: e.payrollRecordId ?? null, earned_at: e.earnedAt,
  }))
}

export interface EntryRow {
  id: string
  earned_at: string
  session_id: string | null
  work: string | null
  commission_rule_id: string
  commission_type: string
  commission_value: number
  staff_id: string | null
  service_category_id: string | null
  commission_base: number
  amount: number
  status: string
}

export function entriesOf(tx: Tx, staffId: string): { staff: { id: string; name: string } | undefined; rows: EntryRow[] } {
  const staff = tx.get<{ id: string; name: string }>(
    tx.qb.selectFrom('staff_profile as s').innerJoin('app_user as u', 'u.id', 's.user_id').select(['s.id', 'u.full_name as name']).where('s.id', '=', staffId),
  )
  const rows = tx.all<EntryRow>(
    tx.qb.selectFrom('commission_entry as ce')
      .innerJoin('commission_rule as r', 'r.id', 'ce.commission_rule_id')
      .leftJoin('procedure_session as ps', 'ps.id', 'ce.session_id')
      .leftJoin('treatment_procedure as pr', 'pr.id', 'ps.procedure_id')
      .leftJoin('service_category as sc', 'sc.id', 'pr.service_category_id')
      .select(['ce.id', 'ce.earned_at', 'ce.session_id', 'sc.name as work', 'ce.commission_rule_id', 'r.commission_type', 'r.commission_value',
        'r.staff_id', 'r.service_category_id', 'ce.commission_base', 'ce.amount', 'ce.status'])
      .where('ce.staff_id', '=', staffId)
      .orderBy('ce.earned_at').orderBy('ce.id'),
  )
  return { staff, rows }
}

/** Settlement only: the status and the record, never the facts (rule 57). */
export function settleEntryRow(tx: Tx, entryId: string, payrollRecordId: string): void {
  tx.run(tx.qb.updateTable('commission_entry').set({ status: 'IncludedInPayroll', payroll_record_id: payrollRecordId }).where('id', '=', entryId).where('status', '=', 'Pending'))
}

/** A staff member's unsettled entries, oldest first. */
export const pendingEntriesOf = (tx: Tx, staffId: string): { id: string; staff_id: string; earned_at: string }[] =>
  tx.all<{ id: string; staff_id: string; earned_at: string }>(tx.qb.selectFrom('commission_entry').select(['id', 'staff_id', 'earned_at']).where('staff_id', '=', staffId).where('status', '=', 'Pending').orderBy('earned_at').orderBy('id'))

/** Staff whose role carries a commission rate, by name: who the payroll side looks up. */
export const earningStaff = (tx: Tx): { id: string; name: string; role: string }[] =>
  tx.all<{ id: string; name: string; role: string }>(
    tx.qb.selectFrom('staff_profile as s').innerJoin('app_user as u', 'u.id', 's.user_id')
      .select(['s.id', 'u.full_name as name', 'u.role'])
      .where('u.role', 'in', (eb) => eb.selectFrom('commission_rule').select('role').distinct())
      .orderBy('u.full_name'),
  )

// ---- Receptionist bounties (slice S20.3) ------------------------------------

export type BountyEventType = 'NewPatientRegistered' | 'SuccessfulFollowUp'

export const staffOfUserId = (tx: Tx, userId: string): { id: string; role: string } | undefined =>
  tx.get<{ id: string; role: string }>(tx.qb.selectFrom('staff_profile as s').innerJoin('app_user as u', 'u.id', 's.user_id').select(['s.id', 'u.role']).where('s.user_id', '=', userId))

/** The receptionist rule for an event, most recently in force on `date`. */
export const eventRuleInForce = (tx: Tx, eventType: BountyEventType, date: string): RuleRow | undefined =>
  tx.get<RuleRow>(
    tx.qb.selectFrom('commission_rule').select(['id', 'role', 'staff_id', 'service_category_id', 'commission_type', 'commission_value', 'effective_from'])
      .where('role', '=', 'Receptionist').where('event_type', '=', eventType).where('effective_from', '<=', date)
      .orderBy('effective_from', 'desc').limit(1),
  )

/** The facts closing a visit needs: who the patient is, who registered them, who brought them back. */
export interface VisitFacts {
  person_id: string
  appointment_id: string | null
  patient_id: string | null
  registered_by: string | null
  followed_up_by: string | null
}

export const visitFacts = (tx: Tx, visitId: string): VisitFacts | undefined =>
  tx.get<VisitFacts>(
    tx.qb.selectFrom('visit as v')
      .leftJoin('patient_profile as pp', 'pp.user_id', 'v.person_id')
      .leftJoin('appointment as a', 'a.id', 'v.appointment_id')
      .select(['v.person_id', 'v.appointment_id', 'pp.id as patient_id', 'pp.created_by as registered_by', 'a.followed_up_by'])
      .where('v.id', '=', visitId),
  )

/** Has this person closed a visit before this one? */
export const closedBefore = (tx: Tx, personId: string, visitId: string): boolean =>
  tx.get(tx.qb.selectFrom('visit').select('id').where('person_id', '=', personId).where('status', '=', 'Closed').where('id', '<>', visitId).limit(1)) !== undefined

export const bountyLogged = (tx: Tx, eventType: BountyEventType, key: { patientId?: string; appointmentId?: string }): boolean =>
  tx.get(
    tx.qb.selectFrom('receptionist_performance_log').select('id').where('event_type', '=', eventType)
      .where(key.appointmentId !== undefined ? 'appointment_id' : 'patient_id', '=', key.appointmentId ?? key.patientId ?? ''),
  ) !== undefined

export function insertPerformanceLog(tx: Tx, e: { id: string; receptionistId: string; eventType: BountyEventType; patientId: string; appointmentId: string | null; occurredAt: string }): void {
  tx.run(tx.qb.insertInto('receptionist_performance_log').values({
    id: e.id, receptionist_id: e.receptionistId, event_type: e.eventType, patient_id: e.patientId, appointment_id: e.appointmentId, occurred_at: e.occurredAt,
  }))
}

export function insertEventEntry(tx: Tx, e: { id: string; staffId: string; logId: string; ruleId: string; amountVnd: number; earnedAt: string; payrollRecordId: string | null }): void {
  tx.run(tx.qb.insertInto('commission_entry').values({
    id: e.id, staff_id: e.staffId, source_type: 'ReceptionistEvent', session_id: null, performance_log_id: e.logId,
    commission_rule_id: e.ruleId, commission_base: 0, amount: e.amountVnd,
    status: e.payrollRecordId === null ? 'Pending' : 'IncludedInPayroll', payroll_record_id: e.payrollRecordId, earned_at: e.earnedAt,
  }))
}
