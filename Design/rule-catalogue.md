# KPX — Rule Catalogue

> **This is the design document, not the runtime source of truth.**
> `src/api/src/shared/errors/catalogue.ts` is authoritative for the wording a user
> actually sees, and for anything a test or the runtime reads. Nothing parses this
> file — a test that scrapes prose Markdown fails on formatting and passes on a wrong
> message. Keeping the wording here in step with `catalogue.ts` is a manual step, and
> it is fine for it to lag: this file describes *intent*, and the reason each rule
> exists, which is what the third column is for.
>
> Every rule the database enforced procedurally, captured **before** the triggers were
> removed, plus any rule added since that would have been a trigger had one existed.
> This is the specification the API implements, and the test plan for it.
>
> The 65 named `ck_*` CHECK constraints are **not** listed here — they were never
> triggers and are still enforced by SQLite. They reach the API through
> `shared/errors/constraint-map.ts`, which a test keeps in step with the schema in
> both directions.
>
> Declarative constraints are **not** listed here — the CHECK, foreign-key and unique
> constraints stay in the schema and continue to be enforced by SQLite. This document
> covers only what the API now has to own.

**How to read the third column.** A `CHECK` constraint can only see the row being
written. Every rule below needed to look somewhere else, which is why none of them
could be declarative, and why each one now becomes application code. Where it reads
`—`, the rule is enforced simply by the API exposing no such operation.

| # | Rule | Needs to look at | Message to the user |
|---|------|------------------|---------------------|
| 1 | `trg_appt_chair_available` <br> *before insert on* `appointment` | chair | chair is not Available |
| 2 | `trg_appt_chair_overlap_ins` <br> *before insert on* `appointment` | other appointment rows | chair double-booked: another appointment overlaps this chair |
| 3 | `trg_appt_chair_overlap_upd` <br> *before update on* `appointment` | other appointment rows | chair double-booked: another appointment overlaps this chair |
| 4 | `trg_appt_doctor_bookable` (1/2) <br> *before insert on* `appointment` | staff_profile | doctor is not currently bookable (OnLeave or Departed) |
| 5 | `trg_appt_doctor_bookable` (2/2) <br> *before insert on* `appointment` | staff_profile | assistant is not currently bookable (OnLeave or Departed) |
| 6 | `trg_appt_doctor_overlap_ins` <br> *before insert on* `appointment` | other appointment rows | doctor double-booked: another appointment overlaps this doctor |
| 7 | `trg_decision_applies` <br> *after insert on* `procedure_decision` | derives treatment_procedure.status | *derived value — no refusal* |
| 8 | `trg_decision_chain` (1/3) <br> *before insert on* `procedure_decision` | earlier procedure_decision rows | from_status does not match the procedure's current status |
| 9 | `trg_decision_chain` (2/3) <br> *before insert on* `procedure_decision` | earlier procedure_decision rows | decided_at is earlier than the previous decision on this procedure |
| 10 | `trg_decision_chain` (3/3) <br> *before insert on* `procedure_decision` | earlier procedure_decision rows | illegal status transition |
| 11 | `trg_decision_no_delete` <br> *before delete on* `procedure_decision` | —  (no delete path in the API) | procedure_decision is append-only: it cannot be deleted |
| 12 | `trg_decision_no_update` <br> *before update on* `procedure_decision` | —  (no update path in the API) | procedure_decision is append-only: it cannot be updated |
| 13 | `trg_proc_material_required` (1/2) <br> *before insert on* `treatment_procedure` | service_category, material_option | this service requires a material choice |
| 14 | `trg_proc_material_required` (2/2) <br> *before insert on* `treatment_procedure` | service_category, material_option | material does not belong to this service category |
| 15 | `trg_cond_no_delete` <br> *before delete on* `tooth_condition` | —  (no delete path) | tooth_condition is append-only: mark it EnteredInError instead |
| 16 | `trg_cond_surfaces_valid` <br> *before insert on* `tooth_condition` | tooth | surfaces are not a canonical subset of this tooth's valid surfaces |
| 17 | `trg_ptooth_condition_same_patient` (1/2) <br> *before insert on* `procedure_tooth` | tooth_condition, treatment_plan | that finding belongs to a different patient |
| 18 | `trg_ptooth_condition_same_patient` (2/2) <br> *before insert on* `procedure_tooth` | tooth_condition, treatment_plan | that finding is on a different tooth |
| 19 | `trg_ptooth_surfaces_valid` <br> *before insert on* `procedure_tooth` | tooth | surfaces are not a canonical subset of this tooth's valid surfaces |
| 20 | `trg_session_needs_accepted` <br> *before insert on* `procedure_session` | treatment_procedure | cannot open a session on a procedure that is not at least Accepted |
| 21 | `trg_invoice_issue_validates` (1/4) <br> *before update on* `invoice` | invoice_line rows | cannot issue an invoice with no lines |
| 22 | `trg_invoice_issue_validates` (2/4) <br> *before update on* `invoice` | invoice_line rows | discount does not match the promotion rate |
| 23 | `trg_invoice_issue_validates` (3/4) <br> *before update on* `invoice` | invoice_line rows | promotion is not redeemable on the invoice date |
| 24 | `trg_invoice_issue_validates` (4/4) <br> *before update on* `invoice` | invoice_line rows | a discount needs a source: a voucher or an approved proposal |
| 25 | `trg_invoice_totals_ins` <br> *after insert on* `invoice_line` | derives invoice subtotal/vat/total | *derived value — no refusal* |
| 26 | `trg_line_billable_source` (1/3) <br> *before insert on* `invoice_line` | treatment_procedure, procedure_session | only a Completed session may be billed |
| 27 | `trg_line_billable_source` (2/3) <br> *before insert on* `invoice_line` | treatment_procedure, procedure_session | a Declined or Proposed procedure can never be billed |
| 28 | `trg_line_billable_source` (3/3) <br> *before insert on* `invoice_line` | treatment_procedure, procedure_session | free rework is non-billable: it exists because the clinic was at fault |
| 29 | `trg_line_binds_procedure_price` <br> *after insert on* `invoice_line` | derives unit_price and billable_amount | *derived value — no refusal* |
| 30 | `trg_line_immutable_once_issued` <br> *before update on* `invoice_line` | invoice.status | invoice lines are immutable once the invoice leaves Draft |
| 31 | `trg_line_resettles` <br> *after insert on* `invoice_line` | derives invoice totals after a credit | *derived value — no refusal* |
| 32 | `trg_line_settles_session` <br> *after insert on* `invoice_line` | derives procedure_session billed state | *derived value — no refusal* |
| 33 | `trg_payment_settles` <br> *after insert on* `payment` | derives invoice.status | *derived value — no refusal* |
| 34 | `trg_refund_needs_determination` <br> *before insert on* `payment` | treatment_failure, invoice_line | a refund requires a credit line on this invoice |
| 35 | `trg_batch_starts_empty` <br> *before insert on* `inventory_batch` | —  (single row) | a new batch starts with quantity_remaining = 0; record a Restocked log to fill it |
| 36 | `trg_log_applies` <br> *after insert on* `inventory_log` | derives quantity_on_hand and quantity_remaining | *derived value — no refusal* |
| 37 | `trg_log_batch_required` (1/2) <br> *before insert on* `inventory_log` | inventory_item | that batch belongs to a different item |
| 38 | `trg_log_batch_required` (2/2) <br> *before insert on* `inventory_log` | inventory_item | quantity_after does not match quantity_on_hand + quantity_delta |
| 39 | `trg_log_fefo` <br> *before insert on* `inventory_log` | other inventory_batch rows | an older unexpired lot still has stock: FEFO requires opening that one first |
| 40 | `trg_log_no_expired_consumption` <br> *before insert on* `inventory_log` | inventory_batch.expiry_date | that lot has expired: it must be written off, not used |
| 41 | `trg_log_procedure_must_have_started` <br> *before insert on* `inventory_log` | treatment_procedure | that procedure has not started: it cannot have consumed anything |
| 42 | `trg_log_procedure_must_have_started_upd` <br> *before update of related_procedure_id on* `inventory_log` | treatment_procedure | that procedure has not started: it cannot have consumed anything |
| 43 | `trg_adj_locked_once_settled` <br> *before update on* `payroll_adjustment` | —  (no edit path once settled) | a settled adjustment is immutable: raise an offsetting one instead |
| 44 | `trg_adj_settles_into_own_record` (1/2) <br> *before insert on* `payroll_adjustment` | payroll_record | that payroll record belongs to a different staff member |
| 45 | `trg_adj_settles_into_own_record` (2/2) <br> *before insert on* `payroll_adjustment` | payroll_record | that adjustment was raised after this pay period closed |
| 46 | `trg_adj_settles_into_own_record_upd` (1/2) <br> *before update on* `payroll_adjustment` | payroll_record | that payroll record belongs to a different staff member |
| 47 | `trg_adj_settles_into_own_record_upd` (2/2) <br> *before update on* `payroll_adjustment` | payroll_record | that adjustment was raised after this pay period closed |
| 48 | `trg_att_hourly_only` <br> *before insert on* `attendance_log` | wage_rate | attendance prices hourly wages: this staff member is not on one |
| 49 | `trg_att_locked_once_settled` <br> *before update on* `attendance_log` | —  (no edit path once paid) | this shift has already been paid: correct it with an adjustment |
| 50 | `trg_att_minutes_match` <br> *before insert on* `attendance_log` | —  (single row) | total_minutes does not match clock_in and clock_out |
| 51 | `trg_att_minutes_match_upd` <br> *before update on* `attendance_log` | —  (single row) | total_minutes does not match clock_in and clock_out |
| 52 | `trg_att_no_overlap` <br> *before insert on* `attendance_log` | other attendance_log rows | that shift overlaps one already logged for this staff member |
| 53 | `trg_ce_amount_matches_rule` (1/2) <br> *before insert on* `commission_entry` | commission_rule | commission amount does not match the rule it cites |
| 54 | `trg_ce_amount_matches_rule` (2/2) <br> *before insert on* `commission_entry` | commission_rule | that rule was not yet in force when the commission was earned |
| 55 | `trg_ce_base_is_session_value` <br> *before insert on* `commission_entry` | procedure_session | commission_base must equal the session's billable_amount |
| 56 | `trg_ce_cites_the_applicable_rule` <br> *before insert on* `commission_entry` | commission_rule (precedence) | that is not the rule that applies to this staff member and this work |
| 57 | `trg_ce_facts_immutable` <br> *before update on* `commission_entry` | —  (no edit path) | a commission entry records work done: only its settlement may change |
| 58 | `trg_ce_must_have_worked` (1/3) <br> *before insert on* `commission_entry` | procedure_session, treatment_procedure | that staff member did not work this session |
| 59 | `trg_ce_must_have_worked` (2/3) <br> *before insert on* `commission_entry` | procedure_session, treatment_procedure | commission is earned on completed work only |
| 60 | `trg_ce_must_have_worked` (3/3) <br> *before insert on* `commission_entry` | procedure_session, treatment_procedure | free rework earns no commission: the clinic was at fault |
| 61 | `trg_ce_not_own_treatment` <br> *before insert on* `commission_entry` | session → plan → patient → user | no commission on your own treatment: the staff member is the patient |
| 62 | `trg_ce_settles_into_own_period` (1/2) <br> *before insert on* `commission_entry` | payroll_record | that payroll record belongs to a different staff member |
| 63 | `trg_ce_settles_into_own_period` (2/2) <br> *before insert on* `commission_entry` | payroll_record | that commission was not earned inside this pay period |
| 64 | `trg_ce_settles_into_own_period_upd` (1/2) <br> *before update on* `commission_entry` | payroll_record | that payroll record belongs to a different staff member |
| 65 | `trg_ce_settles_into_own_period_upd` (2/2) <br> *before update on* `commission_entry` | payroll_record | that commission was not earned inside this pay period |
| 66 | `trg_payroll_approval_validates` (1/4) <br> *before update of status on* `payroll_record` | attendance, entries, adjustments | base_pay does not follow from the wage rate and the hours logged |
| 67 | `trg_payroll_approval_validates` (2/4) <br> *before update of status on* `payroll_record` | attendance, entries, adjustments | total_hours_worked does not match the attendance settled into this record |
| 68 | `trg_payroll_approval_validates` (3/4) <br> *before update of status on* `payroll_record` | attendance, entries, adjustments | commission_total does not equal the entries settled into this record |
| 69 | `trg_payroll_approval_validates` (4/4) <br> *before update of status on* `payroll_record` | attendance, entries, adjustments | credits and debits do not equal the adjustments settled into this record |
| 70 | `trg_payroll_locked_once_approved` <br> *before update on* `payroll_record` | —  (no edit path once approved) | an approved payroll record is immutable: raise a new adjustment instead |
| 71 | `trg_payroll_no_overlap` <br> *before insert on* `payroll_record` | other payroll_record rows | that pay period overlaps another already recorded for this staff member |
| 72 | `trg_rpl_is_a_receptionist` <br> *before insert on* `receptionist_performance_log` | app_user.role | only a receptionist earns a receptionist performance bounty |
| 73 | `trg_notif_content_immutable` <br> *before update on* `notification` | —  (no edit path) | a sent notification is a record of what was sent: only its read state may change |
| 74 | `trg_notif_not_to_departed` <br> *before insert on* `notification` | staff_profile | that staff member has left the clinic |
| 75 | `trg_notif_patient_sees_own` (1/4) <br> *before insert on* `notification` | appointment / invoice / plan / procedure | that appointment belongs to another patient |
| 76 | `trg_notif_patient_sees_own` (2/4) <br> *before insert on* `notification` | appointment / invoice / plan / procedure | that invoice belongs to another patient |
| 77 | `trg_notif_patient_sees_own` (3/4) <br> *before insert on* `notification` | appointment / invoice / plan / procedure | that treatment plan belongs to another patient |
| 78 | `trg_notif_patient_sees_own` (4/4) <br> *before insert on* `notification` | appointment / invoice / plan / procedure | that procedure belongs to another patient |
| 79 | `trg_notif_read_is_one_way` <br> *before update of is_read on* `notification` | —  (single row) | a notification cannot be un-read |
| 80 | `trg_notif_target_exists` (1/8) <br> *before insert on* `notification` | eight possible target tables | the appointment this notification refers to does not exist |
| 81 | `trg_notif_target_exists` (2/8) <br> *before insert on* `notification` | eight possible target tables | the treatment plan this notification refers to does not exist |
| 82 | `trg_notif_target_exists` (3/8) <br> *before insert on* `notification` | eight possible target tables | the procedure this notification refers to does not exist |
| 83 | `trg_notif_target_exists` (4/8) <br> *before insert on* `notification` | eight possible target tables | the invoice this notification refers to does not exist |
| 84 | `trg_notif_target_exists` (5/8) <br> *before insert on* `notification` | eight possible target tables | the treatment failure this notification refers to does not exist |
| 85 | `trg_notif_target_exists` (6/8) <br> *before insert on* `notification` | eight possible target tables | the inventory item this notification refers to does not exist |
| 86 | `trg_notif_target_exists` (7/8) <br> *before insert on* `notification` | eight possible target tables | the equipment this notification refers to does not exist |
| 87 | `trg_notif_target_exists` (8/8) <br> *before insert on* `notification` | eight possible target tables | the payroll record this notification refers to does not exist |
| 88 | *no trigger — new with Phase P* <br> *on booking a* `booking_request` | `booking_request.status` | this booking request has already been handled |
| 89 | *no trigger — new with Phase P* <br> *on booking a* `booking_request` | `appointment` | *atomicity, not a refusal — the appointment and the request's new status commit together* |

> **Rules 88–89 never had a trigger.** Every rule above was extracted from one that existed
> before the triggers were removed; these two arrive with the `booking_request` entity in
> Phase P, and are listed here because this document is the API's specification, not a record
> of what SQLite used to do.

---

## Visit-operations rules (90–134)

The three published flows — Bệnh nhân, Tiếp tân, Trợ thủ — add the operating layer between
the booked slot and the invoice. None of these rules had a trigger; each would have been one
had the database still enforced procedural rules. They live in module 12
(`1201_visit_operations_schema.sql`).

Single-row rules are inline CHECKs in that file and are not repeated here. Module 12
deliberately uses **unnamed** CHECKs: the 65 named `ck_*` constraints, `constraint-map.ts`
and its test are unchanged by this change set. The codes below are the stable identifiers
the API will use; they stay design-doc-only until the visit-operations endpoints exist, at
which point they move into `src/api/src/shared/errors/catalogue.ts` and the rule-assertion
set grows.

| # | Rule | Needs to look at | Message to the user | Stable code |
|---|------|------------------|---------------------|-------------|
| 90 | *no trigger — visit lifecycle* <br> *before insert on* `visit` | `appointment.person_id` | that appointment belongs to a different person | `VISIT_APPOINTMENT_OTHER_PERSON` |
| 91 | *no trigger — visit lifecycle* <br> *before insert on* `visit` | `appointment.status` | that appointment was cancelled or marked no-show | `VISIT_APPOINTMENT_NOT_ATTENDABLE` |
| 92 | *no trigger — visit lifecycle* <br> *before update of status on* `visit` | `chair_readiness.status` | the chair is not ready for this appointment | `VISIT_CHAIR_NOT_READY` |
| 93 | *no trigger — visit lifecycle* <br> *before update of status on* `visit` | `visit_handover` | the chair handover has not been accepted | `VISIT_TO_CHAIR_NOT_ACCEPTED` |
| 94 | *no trigger — visit lifecycle* <br> *before update of status on* `visit` | `visit.new_issue_reported`, `visit.assessment_requested_at` | the new issue has not been assessed by a doctor | `VISIT_NEW_ISSUE_NOT_ASSESSED` |
| 95 | *no trigger — visit lifecycle* <br> *before update of status on* `visit` | open `visit_wait`, pending `visit_handover` | the visit still has an open blocker or an unaccepted desk handover | `VISIT_CLOSE_BLOCKED` |
| 96 | *no trigger — visit lifecycle* <br> *before update of status on* `visit` | `v_visit_balance`, `follow_up_task` | the visit still has an unpaid balance and no agreed follow-up | `VISIT_CLOSE_BALANCE` |
| 97 | *no trigger — chair readiness* <br> *before insert or update on* `chair_readiness` | `appointment.chair_id` | the readiness check is for a different chair than the appointment | `READINESS_CHAIR_MISMATCH` |
| 98 | *no trigger — chair readiness* <br> *before update of status on* `chair_readiness` | `appointment.status` | that appointment is cancelled or no-show | `READINESS_APPOINTMENT_CLOSED` |
| 99 | *no trigger — chair readiness* <br> *before insert or update on* `chair_readiness` | `staff_profile.employment_status` | the blocker owner is not currently working | `READINESS_OWNER_NOT_ACTIVE` |
| 100 | *no trigger — handover* <br> *before update of status on* `visit_handover` | `app_user.role` | that user does not hold the role this handover was sent to | `HANDOVER_ROLE_MISMATCH` — not enforced since 2026-12-22 (`plan/decisions.md`) |
| 101 | *no trigger — handover* <br> *on update/delete of* `visit_handover` | —  (no re-open path) | a declined handover cannot be re-opened; raise a new ticket | `HANDOVER_DECLINED_FINAL` |
| 102 | *no trigger — staff change* <br> *before insert on* `visit_staff_change` | `staff_profile` → `app_user.role` | that staff member does not hold the role being handed over | `STAFF_CHANGE_ROLE_MISMATCH` — not enforced since 2026-12-22 (`plan/decisions.md`) |
| 103 | *no trigger — staff change* <br> *before insert on* `visit_staff_change` | `staff_profile.employment_status` | the incoming staff member is not currently bookable | `STAFF_CHANGE_INCOMING_NOT_BOOKABLE` |
| 104 | *no trigger — staff change* <br> *before update of status on* `visit_staff_change` | `visit.status` | the visit is already closed | `STAFF_CHANGE_VISIT_CLOSED` |
| 105 | *no trigger — at-chair choice* <br> *before insert on* `chair_choice` | `treatment_procedure` → `treatment_plan.patient_id` | that procedure belongs to a different patient | `CHOICE_PROCEDURE_OTHER_PATIENT` |
| 106 | *no trigger — at-chair choice* <br> *before insert on* `chair_choice` | `follow_up_task.patient_id` | that follow-up task belongs to a different patient | `CHOICE_TASK_OTHER_PATIENT` |
| 107 | *no trigger — at-chair choice* <br> *before insert on* `chair_choice` | `visit.status` | the visit is already closed | `CHOICE_VISIT_CLOSED` |
| 108 | *no trigger — at-chair choice* <br> *before insert on* `invoice_line` | `chair_choice` | work the patient deferred cannot be charged today | `CHOICE_FUTURE_WORK_BILLED_TODAY` |
| 109 | *no trigger — deposit* <br> *before insert on* `deposit_allocation` | earlier `deposit_allocation`, refund `deposit` rows | the deposit does not have enough left for this allocation | `DEPOSIT_ALLOCATION_EXCEEDS_BALANCE` |
| 110 | *no trigger — deposit* <br> *before insert on* `deposit` | earlier `deposit_allocation`, refund `deposit` rows | the refund is larger than the deposit balance | `DEPOSIT_REFUND_EXCEEDS_BALANCE` |
| 111 | *no trigger — deposit* <br> *before insert on* `deposit_allocation` | `invoice_line` → `invoice.patient_id` | that invoice line belongs to a different patient | `DEPOSIT_LINE_OTHER_PATIENT` |
| 112 | *no trigger — deposit* <br> *before insert on* `deposit` | `treatment_plan.patient_id` | that treatment plan belongs to a different patient | `DEPOSIT_PLAN_OTHER_PATIENT` |
| 113 | *no trigger — deposit* <br> *before insert on* `deposit` | `deposit.direction` of the referenced row | a refund must point at the original deposit, not at another refund | `DEPOSIT_REFUND_NOT_ORIGINAL` |
| 114 | *no trigger — deposit* <br> *before insert on* `deposit_allocation` | `invoice_line`, earlier funding | the line is already settled; the deposit cannot be applied to it | `DEPOSIT_ALLOCATION_EXCEEDS_LINE` |
| 115 | *no trigger — payment allocation* <br> *before insert on* `payment_allocation` | earlier `payment_allocation` rows | the allocations add up to more than the payment | `PAYMENT_ALLOCATION_EXCEEDS_PAYMENT` |
| 116 | *no trigger — payment allocation* <br> *before insert on* `payment_allocation` | `invoice_line`, earlier funding | the line is already settled; the payment cannot be applied to it | `PAYMENT_ALLOCATION_EXCEEDS_LINE` |
| 117 | *no trigger — payment allocation* <br> *before insert on* `payment_allocation` | `invoice_line.invoice_id`, `payment.invoice_id` | that line is on a different invoice | `PAYMENT_LINE_OTHER_INVOICE` |
| 118 | *no trigger — payment allocation* <br> *before insert on* `payment_allocation` | `payment.direction` | a refund is not applied to a line; it reverses money already received | `REFUND_NOT_ALLOCATABLE` |
| 119 | *no trigger — payment allocation* <br> *before insert on* `payment_allocation` | `payment.visit_id`, `invoice_line.visit_id` | the payment is linked to a different visit than the lines it settles | `PAYMENT_VISIT_MISMATCH` |
| 120 | *no trigger — payment allocation* <br> *before insert on* `payment` | `procedure_session.completed_at` | the payment timing does not match when the chair work happened | `PAYMENT_TIMING_MISMATCH` |
| 121 | *no trigger — payment allocation* <br> *before insert on* `payment` | `payment.direction` | record whether the money was taken before or after the chair | `PAYMENT_TIMING_REQUIRED` |
| 122 | *no trigger — follow-up* <br> *before insert on* `contact_attempt` | `follow_up_task.status` | that follow-up task is already closed | `FOLLOW_UP_TASK_CLOSED` |
| 123 | *no trigger — follow-up* <br> *before update of status on* `follow_up_task` | `contact_attempt.next_attempt_at` | the next attempt is still scheduled; complete or cancel it first | `FOLLOW_UP_NEXT_ATTEMPT_PENDING` |
| 124 | *no trigger — follow-up* <br> *before insert on* `follow_up_task` | `visit` → `patient_profile` | that task belongs to a different patient than the visit | `FOLLOW_UP_PATIENT_MISMATCH` |
| 125 | *no trigger — follow-up* <br> *before insert on* `follow_up_task` | `staff_profile.employment_status` | the task owner is not currently working | `FOLLOW_UP_OWNER_NOT_ACTIVE` |
| 126 | *no trigger — follow-up* <br> *before insert on* `follow_up_task` | `chair_choice` | record the patient's still-considering choice before opening the task | `FOLLOW_UP_CONSIDERING_NO_CHOICE` |
| 127 | *no trigger — clinical audit* <br> *after insert or update on* clinical tables | `clinical_entry_log` | clinical data entered by another user needs an audit entry | `CLINICAL_ENTRY_LOG_REQUIRED` |
| 128 | *no trigger — clinical audit* <br> *before insert on* `clinical_entry_log` | `procedure_session` / `tooth_condition` / `patient_media` / `health_record` | that clinical record belongs to a different patient | `CLINICAL_LOG_ENTITY_OTHER_PATIENT` |
| 129 | *no trigger — clinical audit* <br> *on update/delete of* `clinical_entry_log` | —  (no edit path) | the clinical audit trail is append-only | `CLINICAL_LOG_APPEND_ONLY` |
| 130 | *no trigger — clinical audit* <br> *before update of* `procedure_session.performed_by` | `clinical_entry_log`, `app_user.role` | the treating clinician is a clinical fact, not a data-entry field | `CLINICAL_PERFORMER_IMMUTABLE` |
| 131 | *no trigger — appointment change* <br> *before insert on* `appointment_change` | `appointment.chair_id` | the old chair was not released | `APPOINTMENT_CHAIR_NOT_RELEASED` |
| 132 | *no trigger — appointment change* <br> *before insert on* `appointment_change` | `appointment.scheduled_at`, `chair_id` | the appointment has moved since this change was prepared | `APPOINTMENT_CHANGE_STALE` |
| 133 | *no trigger — appointment change* <br> *before update of status on* `appointment` | `visit.status` | that appointment is closed but its visit is still open | `APPOINTMENT_CLOSED_VISIT_OPEN` |
| 134 | *no trigger — appointment change* <br> *on update/delete of* `appointment_change` | —  (no edit path) | appointment changes are history; add a new change instead | `APPOINTMENT_CHANGE_APPEND_ONLY` |

---

## Booking-waitlist rules (135–139)

These five arrive with the `booking_request` entity in Phase P. They are listed here now
because the flows settle the shape: a public request is a **waitlist entry**, not a
confirmed booking. The module 10 schema is still planned; no table is added by this change
set.

| # | Rule | Needs to look at | Message to the user | Stable code |
|---|------|------------------|---------------------|-------------|
| 135 | *no trigger — waitlist* <br> *on create of a public request* | `booking_request`, `appointment` | a public request is a waitlist entry until staff confirms it | `WAITLIST_NOT_APPOINTMENT` |
| 136 | *no trigger — waitlist* <br> *on create or confirm* | `booking_request`, `chair` | a waitlist request cannot reserve a chair | `WAITLIST_NO_CAPACITY_HOLD` |
| 137 | *no trigger — waitlist* <br> *after insert on* `booking_request` | `notification` | the assistant and manager must be notified of a new request | `WAITLIST_NOTIFY_STAFF` |
| 138 | *no trigger — waitlist* <br> *on create of a request* | `deposit`, `payment` | a waitlist request cannot take money | `WAITLIST_NO_PAYMENT` |
| 139 | *no trigger — waitlist* <br> *before insert on* `booking_request` | open `booking_request` rows | an open request already exists for this phone and window | `WAITLIST_DUPLICATE` |

---

## By module

| Module | | Triggers | Rules |
|---|---|---|---|
| 3 | Scheduling | 5 | 6 |
| 4 | Treatment Planning | 5 | 8 |
| 5 | Clinical Record | 5 | 6 |
| 6 | Billing | 9 | 14 |
| 7 | Inventory | 7 | 8 |
| 8 | Payroll & Commission | 20 | 30 |
| 9 | Notifications | 5 | 15 |
| 10 | Booking Requests | 0 | 7 |
| 12 | Visit Operations | 0 | 45 |
| | **total** | **56** | **139** |

---

## The seven derived-value rules

These carry no refusal message; they *maintain* data. Removing them means the API
becomes responsible for writing these values on every path that touches them, and
the seed files now do so explicitly as a working example of what the API must do.

| Trigger | Maintained |
|---|---|
| `trg_decision_applies` | treatment_procedure.status |
| `trg_invoice_totals_ins` | invoice subtotal/vat/total |
| `trg_line_settles_session` | procedure_session billed state |
| `trg_line_binds_procedure_price` | unit_price and billable_amount |
| `trg_payment_settles` | invoice.status |
| `trg_line_resettles` | invoice totals after a credit |
| `trg_log_applies` | quantity_on_hand and quantity_remaining |

Two of these are candidates for becoming **views** rather than API-maintained columns,
removing the duplicated state entirely: `treatment_procedure.status` (the head of the
decision log) and the inventory quantities (a sum of the log). Invoice totals must stay
stored — a Vietnamese legal invoice records what was printed, not a later recomputation.

---

## Retrieving the original implementations

Every trigger body remains in git. The last commit before removal:

```
git show 8d9ec14:db/modules/0801_payroll_schema.sql
```
