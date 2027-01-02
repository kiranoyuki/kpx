/**
 * Has anything been recorded for this person? Only a name nothing points at can
 * be deleted ("Xoá"): one added twice, or by mistake. Everyone else is marked
 * as having left, so what they did keeps their name.
 *
 * The lists are every column with a foreign key to a staff member, and
 * `staff-records.test.ts` compares them with the schema. They cannot be left to
 * the database to refuse: several of these cascade, and a delete would take a
 * payslip or a shift with it without a word.
 */

import { sql, type DB, type Tx } from '@kpx/db'

/** What goes with the person: their own profile, wage and weekly hours say nothing about work done. */
export const GOES_WITH_THEM = ['doctor_schedule.doctor_id', 'staff_profile.user_id', 'wage_rate.staff_id']

type Columns = Partial<Record<keyof DB, readonly string[]>>

/** Pointing at `staff_profile.id`. */
export const TO_STAFF: Columns = {
  appointment: ['assistant_id', 'doctor_id'], attendance_log: ['staff_id'], commission_entry: ['staff_id'], commission_rule: ['staff_id'],
  payroll_adjustment: ['staff_id'], payroll_record: ['staff_id'], procedure_instruction: ['created_by'],
  procedure_session: ['assistant_id', 'performed_by'], receptionist_performance_log: ['receptionist_id'], treatment_plan: ['doctor_id'],
  visit_staff_change: ['from_staff_id', 'to_staff_id'],
}

/** Pointing at `app_user.id`: who recorded, decided or received something, and the staff member who is a patient too. */
export const TO_USER: Columns = {
  app_user: ['verified_by'], appointment: ['created_by', 'followed_up_by', 'person_id'], appointment_change: ['capacity_checked_by', 'changed_by'],
  attribution_correction: ['corrected_by', 'now_by', 'was_by'], booking_request: ['handled_by'], chair_choice: ['decided_by'],
  chair_readiness: ['blocker_owner_id', 'checked_by'], clinical_entry_log: ['recorded_by'], clinical_record: ['opened_by'],
  commission_rule: ['set_by'], contact_attempt: ['attempted_by'], deposit: ['received_by'], deposit_allocation: ['allocated_by'],
  discount_proposal: ['proposed_by', 'reviewed_by'], equipment_maintenance: ['performed_by'], follow_up_task: ['created_by', 'owner_id'],
  health_question_set: ['made_by'], health_record: ['last_updated_by'], health_survey: ['opened_by', 'reviewed_by'], inventory_log: ['logged_by'],
  lab: ['added_by'], lab_order_event: ['done_by', 'recorded_by'], lab_product: ['added_by'],
  notification: ['recipient_id', 'sender_id'], patient_media: ['taken_by', 'uploaded_by'], patient_profile: ['created_by', 'user_id'],
  payment: ['received_by'], payment_allocation: ['allocated_by'], payroll_adjustment: ['created_by'], payroll_record: ['approved_by'],
  plan_decision: ['decided_by'], price_list: ['set_by'], procedure_decision: ['decided_by'], promotion: ['created_by'],
  service_category: ['added_by'], service_change: ['changed_by'],
  special_procedure_proposal: ['proposed_by', 'reviewed_by'], tooth_condition: ['observed_by'], treatment_failure: ['determined_by', 'examined_by'],
  visit: ['closed_by', 'opened_by', 'person_id'], visit_handover: ['accepted_by', 'from_user_id', 'open_task_owner_id', 'to_user_id'],
  visit_staff_change: ['requested_by'], visit_wait: ['owner_id', 'resolved_by'], wage_rate: ['set_by'],
}

export function hasRecords(tx: Tx, staff: { id: string; user_id: string }): boolean {
  const points = (at: Columns, id: string): boolean =>
    (Object.entries(at) as Array<[keyof DB, readonly string[]]>).some(([table, columns]) =>
      columns.some((column) => tx.get(tx.qb.selectFrom(table).select(sql`1`.as('found')).where(sql.ref(column), '=', id).limit(1)) !== undefined))
  return points(TO_STAFF, staff.id) || points(TO_USER, staff.user_id)
}
