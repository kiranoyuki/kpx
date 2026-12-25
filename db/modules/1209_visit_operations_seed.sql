-- =============================================================================
-- KPX — MODULE 12 seed: Visit Operations
--
-- The three published flows, walked through the existing people, appointments,
-- sessions, invoices and payments. No new clinical or billing facts are
-- invented here; the seed only records the operating layer around them:
--
--   · a booked visit that arrives, waits, is handed to the chair and back
--   · a walk-in with no appointment, and a return visit for the extraction
--   · a visit still in the chair and one waiting on a lab item
--   · the four at-chair choices, each with the consent and quote it needs
--   · a deposit held, part-allocated, part-refunded, and one still untouched
--   · per-item payment allocation, so pre-chair and post-chair money is visible
--   · follow-up work with owners, due times and contact attempts
--   · a receptionist entering a doctor's note, with the who-logged-what trail
--   · appointment changes: reschedule, cancellation, late arrival, chair move
--
-- Money stays integer đồng. Event timestamps are UTC; appointment times are
-- clinic wall time. The API owns every cross-row rule; these rows are the
-- evidence the rules are written against.
-- =============================================================================

PRAGMA foreign_keys = ON;

BEGIN TRANSACTION;

-- -----------------------------------------------------------------------------
-- Visits. A booked visit points at its appointment; a walk-in has none.
-- v-05, v-06 and v-08 are still open, so the queue has something to show.
-- -----------------------------------------------------------------------------
INSERT INTO visit
    (id, person_id, appointment_id, chair_id, source, arrived_at, reason, path,
     status, waiting_area, new_issue_reported, assessment_requested,
     assessment_requested_at, left_chair_at, opened_by, closed_at, closed_by, notes) VALUES
('v-01', 'u-pat01', 'ap-01', 'ch-01', 'Booked', '2026-08-25 01:30:00',
 'Routine check and implant discussion', 'TreatToday', 'Closed', 'Ghế chờ A',
 0, 0, NULL, '2026-08-25 02:50:00', 'u-rec01', '2026-08-25 03:30:00', 'u-rec01',
 'Exam and CBCT. Extraction booked for 28 Aug.'),
('v-02', 'u-pat02', 'ap-02', 'ch-02', 'Booked', '2026-08-25 01:40:00',
 'Orthodontic records and treatment-plan review', 'ExamOnly', 'Closed', 'Ghế chờ A',
 0, 0, NULL, '2026-08-25 03:05:00', 'u-rec01', '2026-08-25 03:20:00', 'u-rec01',
 'Records taken; appliance proposal still with the manager.'),
('v-03', 'u-doc01', NULL, 'ch-02', 'WalkIn', '2026-09-01 08:30:00',
 'Whitening and scale — staff booking', 'TreatToday', 'Closed', 'Phòng chờ nhân viên',
 0, 0, NULL, '2026-09-01 09:30:00', 'u-rec01', '2026-09-01 09:50:00', 'u-rec01',
 'Staff patient; no appointment was needed.'),
('v-04', 'u-pat04', 'ap-06', 'ch-02', 'Booked', '2026-09-02 07:05:00',
 'Six-month hygiene recall', 'ExamOnly', 'Closed', 'Ghế chờ B',
 0, 0, NULL, '2026-09-02 07:35:00', 'u-rec01', '2026-09-02 07:50:00', 'u-rec01',
 'Arrived five minutes late; chair 2 was free until 15:00.'),
('v-05', 'u-pat02', 'ap-07', 'ch-01', 'Booked', '2026-09-03 02:45:00',
 'Consultation and treatment-plan review', 'TreatToday', 'InChair', 'Ghế chờ A',
 0, 0, NULL, NULL, 'u-rec01', NULL, NULL,
 'Currently in chair 1.'),
('v-06', 'u-pat03', NULL, 'ch-03', 'WalkIn', '2026-09-03 02:30:00',
 'Composite filling — tooth 37', 'TreatToday', 'Checkout', 'Ghế chờ B',
 1, 1, '2026-09-03 02:35:00', '2026-09-03 03:30:00', 'u-rec01', NULL, NULL,
 'New sensitivity reported at the chair; assessed before the filling.'),
('v-07', 'u-pat01', NULL, 'ch-01', 'WalkIn', '2026-08-28 07:00:00',
 'Tooth extraction — #46', 'TreatToday', 'Closed', 'Ghế chờ A',
 0, 0, NULL, '2026-08-28 07:55:00', 'u-rec01', '2026-08-28 08:10:00', 'u-rec01',
 'Return visit for the extraction deferred on 25 Aug.'),
('v-08', 'u-pat04', NULL, NULL, 'WalkIn', '2026-09-03 03:00:00',
 'Denture adjustment — upper', 'TreatToday', 'Waiting', 'Ghế chờ B',
 0, 0, NULL, NULL, 'u-rec01', NULL, NULL,
 'Waiting on the lab to return the denture base.');

-- -----------------------------------------------------------------------------
-- Why someone is waiting, who owns the fix, and when it should clear. The open
-- row is the lab item for v-08; the rest are resolved history.
-- -----------------------------------------------------------------------------
INSERT INTO visit_wait
    (id, visit_id, reason, detail, owner_id, started_at, expected_ready_at,
     blocks_chair, resolved_at, resolved_by, resolution_note) VALUES
('vw-01', 'v-03', 'ChairNotReady', 'Chair 2 being turned over after the morning list.',
 'u-ast01', '2026-09-01 08:30:00', '2026-09-01 08:45:00', 1,
 '2026-09-01 08:40:00', 'u-ast01', 'Chair cleaned and set; whitening tray ready.'),
('vw-02', 'v-06', 'MissingSupplies', 'Composite shade A2 not in the operatory cabinet.',
 'u-ast01', '2026-09-03 02:35:00', '2026-09-03 02:45:00', 1,
 '2026-09-03 02:40:00', 'u-ast01', 'A2 composite fetched from the store; shade guide checked.'),
('vw-03', 'v-05', 'DoctorBusy', 'Dr Minh finishing the previous consultation.',
 'u-rec01', '2026-09-03 02:50:00', '2026-09-03 03:00:00', 1,
 '2026-09-03 03:00:00', 'u-rec01', 'Dr Minh ready; patient taken to chair 1.'),
('vw-04', 'v-04', 'PaymentPending', 'Insurance paperwork to confirm before the recall.',
 'u-rec01', '2026-09-02 07:05:00', '2026-09-02 07:10:00', 0,
 '2026-09-02 07:10:00', 'u-rec01', 'No insurance; patient pays after the visit.'),
('vw-05', 'v-07', 'ChairNotReady', 'Surgical tray being opened and checked.',
 'u-ast01', '2026-08-28 07:00:00', '2026-08-28 07:15:00', 1,
 '2026-08-28 07:10:00', 'u-ast01', 'Surgical tray opened and checked.'),
('vw-06', 'v-06', 'NewIssueAssessment', 'Patient reported a new sensitive area on the lower left.',
 'u-doc01', '2026-09-03 02:35:00', '2026-09-03 02:50:00', 1,
 '2026-09-03 02:45:00', 'u-doc01', 'No new caries; sensitivity from the existing lesion. Filling proceeded.'),
('vw-07', 'v-08', 'LabNotBack', 'Upper denture base at the lab for a reline; promised by 10:40.',
 'u-rec01', '2026-09-03 03:05:00', '2026-09-03 03:40:00', 1,
 NULL, NULL, NULL);

-- -----------------------------------------------------------------------------
-- The assistant's readiness check for booked appointments. ap-04 is blocked
-- until the implant tray is back from sterilisation.
-- -----------------------------------------------------------------------------
INSERT INTO chair_readiness
    (id, appointment_id, chair_id, status, checked_by, checked_at,
     blocker_reason, blocker_owner_id, expected_ready_at, ready_at, note) VALUES
('cr-01', 'ap-04', 'ch-01', 'Blocked', 'u-ast01', '2026-09-03 02:00:00',
 'Implant fixture tray is at sterilisation until 4 Sep', 'u-ast01',
 '2026-09-04 02:00:00', NULL, 'Confirm the tray is back before the 16:00 booking.'),
('cr-02', 'ap-05', 'ch-03', 'Ready', 'u-ast01', '2026-09-02 09:00:00',
 NULL, NULL, NULL, '2026-09-02 09:20:00', 'Surgical chair set for the fixture placement.'),
('cr-03', 'ap-06', 'ch-02', 'Ready', 'u-ast01', '2026-09-02 06:30:00',
 NULL, NULL, NULL, '2026-09-02 06:45:00', 'Hygiene tray and prophy paste ready.'),
('cr-04', 'ap-07', 'ch-01', 'Ready', 'u-ast01', '2026-09-03 02:30:00',
 NULL, NULL, NULL, '2026-09-03 02:40:00', 'Chair 1 set for the consultation.'),
('cr-05', 'ap-01', 'ch-01', 'Ready', 'u-ast01', '2026-08-25 01:00:00',
 NULL, NULL, NULL, '2026-08-25 01:10:00', 'Exam tray and CBCT room ready.'),
('cr-06', 'ap-02', 'ch-02', 'Ready', 'u-ast01', '2026-08-25 01:00:00',
 NULL, NULL, NULL, '2026-08-25 01:15:00', 'Records camera and study-model materials ready.');

-- -----------------------------------------------------------------------------
-- Handover tickets. ToChair is reception -> assistant; ToDesk is assistant ->
-- reception. h-08 is still pending, which is why v-06 is at checkout.
-- -----------------------------------------------------------------------------
INSERT INTO visit_handover
    (id, visit_id, kind, from_user_id, to_user_id, to_role, status, sent_at,
     accepted_by, accepted_at, declined_reason, actual_work_note, deferred_note,
     extra_work_note, next_visit_note, follow_up_note, open_task_owner_id,
     open_task_due_at) VALUES
('h-01', 'v-01', 'ToChair', 'u-rec01', 'u-ast01', NULL, 'Accepted',
 '2026-08-25 01:35:00', 'u-ast01', '2026-08-25 01:40:00', NULL,
 NULL, NULL, NULL, NULL, NULL, NULL, NULL),
('h-02', 'v-01', 'ToDesk', 'u-ast01', NULL, 'Receptionist', 'Accepted',
 '2026-08-25 02:50:00', 'u-rec01', '2026-08-25 03:00:00', NULL,
 'Full exam and CBCT; implant plan staged. Extraction deferred to 28 Aug.',
 'Implant discussion deferred until the socket heals.', NULL,
 'Review in 8 weeks before fixture placement.',
 'Call in two days for after-care.', NULL, NULL),
('h-03', 'v-02', 'ToChair', 'u-rec01', 'u-ast01', NULL, 'Accepted',
 '2026-08-25 01:45:00', 'u-ast01', '2026-08-25 01:50:00', NULL,
 NULL, NULL, NULL, NULL, NULL, NULL, NULL),
('h-04', 'v-02', 'ToDesk', 'u-ast01', NULL, 'Receptionist', 'Accepted',
 '2026-08-25 03:05:00', 'u-rec01', '2026-08-25 03:10:00', NULL,
 'Orthodontic records, photographs and study models.',
 NULL, NULL, 'Case review with Dr Quỳnh; the patient is considering the appliance course.',
 NULL, NULL, NULL),
('h-05', 'v-03', 'ToDesk', 'u-ast01', NULL, 'Receptionist', 'Accepted',
 '2026-09-01 09:30:00', 'u-rec01', '2026-09-01 09:35:00', NULL,
 'In-clinic whitening and scale and polish. Staff patient.',
 NULL, NULL, 'No recall needed; staff can book directly.', NULL, NULL, NULL),
('h-06', 'v-04', 'ToDesk', 'u-ast01', NULL, 'Receptionist', 'Accepted',
 '2026-09-02 07:35:00', 'u-rec01', '2026-09-02 07:40:00', NULL,
 'Full-mouth scale and polish; oral hygiene instruction given.',
 NULL, NULL, 'Recall in six months.', NULL, NULL, NULL),
('h-07', 'v-05', 'ToChair', 'u-rec01', 'u-ast01', NULL, 'Accepted',
 '2026-09-03 02:55:00', 'u-ast01', '2026-09-03 03:00:00', NULL,
 NULL, NULL, NULL, NULL, NULL, NULL, NULL),
('h-08', 'v-06', 'ToDesk', 'u-ast01', NULL, 'Receptionist', 'Pending',
 '2026-09-03 03:30:00', NULL, NULL, NULL,
 'MOD composite on 37 placed. Patient tolerated well.',
 NULL, NULL, 'Crown on 36 still planned; patient to confirm the date.',
 'Patient is still considering the crown quote.',
 'u-rec01', '2026-09-05 02:00:00'),
('h-09', 'v-07', 'ToChair', 'u-rec01', 'u-ast01', NULL, 'Accepted',
 '2026-08-28 07:05:00', 'u-ast01', '2026-08-28 07:10:00', NULL,
 NULL, NULL, NULL, NULL, NULL, NULL, NULL),
('h-10', 'v-07', 'ToDesk', 'u-ast01', NULL, 'Receptionist', 'Accepted',
 '2026-08-28 07:55:00', 'u-rec01', '2026-08-28 08:05:00', NULL,
 'Atraumatic extraction of 46; socket graft placed.',
 NULL, NULL, 'Review in 8 weeks before fixture placement.',
 'After-care call in two days.', 'u-ast01', '2026-08-30 03:00:00');

-- -----------------------------------------------------------------------------
-- A mid-visit staff change: the doctor handover on v-02, and a declined
-- attempt on v-06 where the original doctor stayed.
-- -----------------------------------------------------------------------------
INSERT INTO visit_staff_change
    (id, visit_id, role, from_staff_id, to_staff_id, reason,
     work_in_progress_note, pending_note, status, requested_by, requested_at,
     accepted_at, declined_reason) VALUES
('sc-01', 'v-02', 'Doctor', 'st-doc04', 'st-doc01',
 'Dr Quỳnh called to an emergency extraction; Dr Minh completed the treatment-plan discussion.',
 'Records and photographs complete; study models poured.',
 'Discuss appliance timeline and payment options.', 'Accepted', 'u-rec01',
 '2026-08-25 02:55:00', '2026-08-25 03:00:00', NULL),
('sc-02', 'v-06', 'Doctor', 'st-doc01', 'st-doc04',
 'Reception asked Dr Quỳnh to take the filling when Dr Minh was delayed.',
 'Filling not started; patient already in chair 3.',
 'Take over the MOD composite.', 'Declined', 'u-rec01',
 '2026-09-03 02:40:00', NULL,
 'Dr Quỳnh still with the ortho patient; Dr Minh completed the filling.');

-- -----------------------------------------------------------------------------
-- Follow-up work. Every task has an owner and a due time; a task without
-- either is a note, not a task.
-- -----------------------------------------------------------------------------
INSERT INTO follow_up_task
    (id, patient_id, visit_id, source, task_type, title, instructions, owner_id,
     due_at, status, created_by, created_at, completed_at, outcome,
     cancelled_reason) VALUES
('ft-01', 'pp-01', 'v-07', 'VisitClose', 'AfterCareCall',
 'After-care call after extraction',
 'Ask about pain, swelling and bleeding; confirm soft diet and analgesic schedule.',
 'u-ast01', '2026-08-30 03:00:00', 'Done', 'u-ast01', '2026-08-28 08:00:00',
 '2026-08-29 03:30:00',
 'Patient reports mild soreness, no swelling or bleeding. Advised soft diet; no review needed.',
 NULL),
('ft-02', 'pp-03', 'v-06', 'StillConsidering', 'NewTreatmentQuote',
 'Crown quote — tooth 36',
 'Send the crown quote and call to confirm the patient wants to book.',
 'u-rec01', '2026-09-07 02:00:00', 'Open', 'u-rec01', '2026-09-03 03:35:00',
 NULL, NULL, NULL),
('ft-03', 'pp-04', 'v-04', 'Handover', 'LabFollowUp',
 'Confirm hygiene recall materials',
 'Check the prophy paste order before the next recall list.',
 'u-rec01', '2026-09-04 02:00:00', 'InProgress', 'u-rec01', '2026-09-02 07:40:00',
 NULL, NULL, NULL),
('ft-04', 'pp-02', 'v-02', 'Handover', 'PaymentFollowUp',
 'Ortho appliance deposit follow-up',
 'Call about the deposit once the patient decides on the appliance course.',
 'u-rec01', '2026-09-06 02:00:00', 'Open', 'u-rec01', '2026-08-25 03:15:00',
 NULL, NULL, NULL);

-- -----------------------------------------------------------------------------
-- Attempts to reach the patient. A failed call is evidence, and the next
-- attempt time is how the queue knows when to try again.
-- -----------------------------------------------------------------------------
INSERT INTO contact_attempt
    (id, task_id, attempted_at, attempted_by, channel, outcome, note,
     next_attempt_at) VALUES
('ca-01', 'ft-01', '2026-08-29 03:30:00', 'u-ast01', 'Phone', 'Reached',
 'Mild soreness only; no swelling. Soft diet and analgesia confirmed.', NULL),
('ca-02', 'ft-02', '2026-09-04 02:00:00', 'u-rec01', 'Phone', 'NoAnswer',
 'No answer; left voicemail.', '2026-09-05 02:00:00'),
('ca-03', 'ft-02', '2026-09-05 02:00:00', 'u-rec01', 'Zalo', 'CallbackRequested',
 'Patient asked for a callback after 18:00.', '2026-09-06 02:00:00'),
('ca-04', 'ft-03', '2026-09-03 02:00:00', 'u-rec01', 'Phone', 'NoAnswer',
 NULL, '2026-09-04 02:00:00'),
('ca-05', 'ft-04', '2026-08-27 02:00:00', 'u-rec01', 'Phone', 'CallbackRequested',
 'Patient waiting on the appliance approval; call back next week.',
 '2026-09-03 02:00:00');

-- -----------------------------------------------------------------------------
-- The four at-chair choices: keep the plan, add now, another day, still
-- considering. Each carries the consent and quote its branch requires.
-- -----------------------------------------------------------------------------
INSERT INTO chair_choice
    (id, visit_id, procedure_id, choice, decided_by, decided_at,
     patient_consent, contact_agreed, quoted_amount_vnd, follow_up_task_id,
     note) VALUES
('cc-01', 'v-01', NULL, 'KeepPlan', 'u-doc01', '2026-08-25 02:40:00',
 1, 0, NULL, NULL,
 'Patient wants to proceed with the staged implant; extraction booked for 28 Aug.'),
('cc-02', 'v-02', 'pr-06', 'AddNow', 'u-doc04', '2026-08-25 03:00:00',
 1, 0, 55000000, NULL,
 'Patient is interested in the ceramic appliance course; wants a few days to decide.'),
('cc-03', 'v-01', 'pr-03', 'AnotherDay', 'u-doc01', '2026-08-25 02:45:00',
 1, 0, 25000000, NULL,
 'Patient wants the fixture placed after the socket heals; book in October.'),
('cc-04', 'v-06', 'pr-08', 'Considering', 'u-doc01', '2026-09-03 03:25:00',
 1, 1, NULL, 'ft-02',
 'Patient wants to think about the crown cost; agreed to a call this week.');

-- -----------------------------------------------------------------------------
-- Deposits. dep-01 is partly spent and partly refunded; dep-03 is still held
-- against the implant plan and has not been allocated.
-- -----------------------------------------------------------------------------
INSERT INTO deposit
    (id, patient_id, treatment_plan_id, direction, amount_vnd, method,
     received_at, received_by, refund_of_deposit_id, reason, reference_number,
     notes) VALUES
('dep-01', 'pp-03', 'tp-03', 'In', 1000000, 'Cash',
 '2026-09-01 03:00:00', 'u-rec01', NULL,
 'Deposit toward the root canal and crown.', NULL,
 'Patient paid ahead of the 3 Sep filling.'),
('dep-02', 'pp-03', 'tp-03', 'Out', 200000, 'Cash',
 '2026-09-04 03:00:00', 'u-rec01', 'dep-01',
 'Patient reduced the planned filling to one surface; partial refund.', NULL,
 'Balance remains on dep-01.'),
('dep-03', 'pp-01', 'tp-01', 'In', 5000000, 'BankTransfer',
 '2026-08-25 03:10:00', 'u-rec01', NULL,
 'Deposit toward the implant fixture and crown.', 'VCB-20260825-0310',
 'Held until the fixture is placed.');

-- Which invoice line the deposit paid for.
INSERT INTO deposit_allocation
    (id, deposit_id, invoice_line_id, amount_vnd, allocated_by, allocated_at, note) VALUES
('da-01', 'dep-01', 'il-08', 500000, 'u-rec01', '2026-09-03 03:40:00',
 'Applied to the composite filling balance.');

-- -----------------------------------------------------------------------------
-- Which invoice line each payment settled. This is what makes the pre-chair
-- and post-chair arithmetic answerable per item.
-- -----------------------------------------------------------------------------
INSERT INTO payment_allocation
    (id, payment_id, invoice_line_id, amount_vnd, allocated_by, allocated_at, note) VALUES
('pa-01', 'pay-01', 'il-01', 200000, 'u-rec01', '2026-08-25 02:55:00', NULL),
('pa-02', 'pay-02', 'il-02', 1200000, 'u-rec01', '2026-08-28 06:50:00', NULL),
('pa-03', 'pay-03', 'il-03', 200000, 'u-rec01', '2026-08-25 03:15:00', NULL),
('pa-04', 'pay-04', 'il-04', 500000, 'u-rec01', '2026-09-02 07:40:00', NULL),
('pa-05', 'pay-05', 'il-05', 2970000, 'u-rec01', '2026-09-01 09:45:00',
 'Whitening line, net of the XASH discount and VAT.'),
('pa-06', 'pay-05', 'il-06', 450000, 'u-rec01', '2026-09-01 09:45:00',
 'Scaling line, net of the pro-rata discount.'),
('pa-07', 'pay-07', 'il-08', 1000000, 'u-rec01', '2026-09-03 03:40:00',
 'Part payment; balance remains.');

-- -----------------------------------------------------------------------------
-- The clinical audit trail. A receptionist may enter a doctor's note, but the
-- record must still say who typed it and what changed.
-- -----------------------------------------------------------------------------
INSERT INTO clinical_entry_log
    (id, patient_id, entity_type, entity_id, action, recorded_by, recorded_at,
     summary, before_summary, after_summary, reason) VALUES
('cel-01', 'pp-04', 'ProcedureSession', 'ps-06', 'Created', 'u-rec01',
 '2026-09-02 07:35:00',
 'Receptionist transcribed Dr Quỳnh''s scale-and-polish note and OHI instruction.',
 NULL, 'Full-mouth scale and polish. OHI given.',
 'Doctor dictated; receptionist entered while the doctor prepared the next chair.'),
('cel-02', 'pp-01', 'ToothCondition', 'tc-02', 'Corrected', 'u-rec01',
 '2026-08-28 08:05:00',
 'Corrected the extraction note to include the socket graft.',
 'Extracted 2026-08-28, socket preserved for implant.',
 'Extracted 2026-08-28, socket preserved with graft for implant.',
 'Doctor corrected the graft detail after the procedure.'),
('cel-03', 'pp-03', 'ProcedureSession', 'ps-09', 'Created', 'u-rec01',
 '2026-09-03 03:35:00',
 'Receptionist entered the composite filling note from Dr Minh''s dictation.',
 NULL, 'MOD composite on 37. Shade A2.',
 'Doctor was changing gloves; receptionist transcribed.');

-- -----------------------------------------------------------------------------
-- Appointment changes. A reschedule and a cancellation release the old chair;
-- a late arrival is only promised a new time after a capacity check.
-- -----------------------------------------------------------------------------
INSERT INTO appointment_change
    (id, appointment_id, change_type, previous_scheduled_at, new_scheduled_at,
     previous_chair_id, new_chair_id, reason, chair_released, capacity_checked,
     capacity_checked_by, changed_by, changed_at, note) VALUES
('ac-01', 'ap-03', 'NoShow', '2026-08-20 10:00:00', NULL, 'ch-01', NULL,
 NULL, 0, NULL, NULL, 'u-rec01', '2026-08-20 03:30:00',
 'Provisional patient did not attend; no answer on the phone.'),
('ac-02', 'ap-08', 'Cancelled', '2026-08-28 11:00:00', NULL, 'ch-02', NULL,
 'Patient work commitment; called to cancel.', 1, NULL, NULL, 'u-rec01',
 '2026-08-27 03:00:00', 'Chair 2 released for the hygiene list.'),
('ac-03', 'ap-05', 'Rescheduled', '2026-09-04 08:30:00', '2026-09-03 08:30:00',
 'ch-03', 'ch-03', 'Doctor schedule change; patient agreed to move one day earlier.',
 1, NULL, NULL, 'u-rec01', '2026-08-28 02:25:00',
 'Surgical chair held for the new time.'),
('ac-04', 'ap-06', 'LateArrival', '2026-09-02 14:00:00', '2026-09-02 14:30:00',
 'ch-02', 'ch-02', 'Patient arrived five minutes late; chair 2 free until 15:00.',
 0, 1, 'u-rec01', 'u-rec01', '2026-09-02 07:05:00',
 'Capacity checked before promising the later start.'),
('ac-05', 'ap-07', 'ChairChanged', NULL, NULL, 'ch-02', 'ch-01',
 'Chair 2 needed for the hygiene list; consultation moved to chair 1.',
 1, NULL, NULL, 'u-rec01', '2026-09-02 09:00:00', NULL);

-- -----------------------------------------------------------------------------
-- The existing payments and sessions now carry their visit and timing. pay-02
-- was taken before the extraction; the rest were taken at the desk after the
-- chair, except the refund.
-- -----------------------------------------------------------------------------
UPDATE payment SET timing = 'PreChair',  visit_id = 'v-07', paid_at = '2026-08-28 06:50:00',
       notes = 'Extraction paid before the chair.' WHERE id = 'pay-02';
UPDATE payment SET timing = 'PostChair', visit_id = 'v-01' WHERE id = 'pay-01';
UPDATE payment SET timing = 'PostChair', visit_id = 'v-02',
       notes = 'Records settled after the consultation.' WHERE id = 'pay-03';
UPDATE payment SET timing = 'PostChair', visit_id = 'v-04' WHERE id = 'pay-04';
UPDATE payment SET timing = 'PostChair', visit_id = 'v-03' WHERE id = 'pay-05';
UPDATE payment SET timing = 'Other',     visit_id = NULL   WHERE id = 'pay-06';
UPDATE payment SET timing = 'PostChair', visit_id = 'v-06' WHERE id = 'pay-07';

UPDATE procedure_session SET visit_id = 'v-01' WHERE id = 'ps-01';
UPDATE procedure_session SET visit_id = 'v-07' WHERE id = 'ps-02';
UPDATE procedure_session SET visit_id = 'v-02' WHERE id = 'ps-04';
UPDATE procedure_session SET visit_id = 'v-04' WHERE id = 'ps-06';
UPDATE procedure_session SET visit_id = 'v-03' WHERE id IN ('ps-07','ps-08');
UPDATE procedure_session SET visit_id = 'v-06' WHERE id = 'ps-09';

-- The charge belongs to the visit that generated it. il-07 is the credit for
-- the failed extraction: a billing correction, so it keeps no visit.
UPDATE invoice_line SET visit_id = 'v-01' WHERE id = 'il-01';
UPDATE invoice_line SET visit_id = 'v-07' WHERE id = 'il-02';
UPDATE invoice_line SET visit_id = 'v-02' WHERE id = 'il-03';
UPDATE invoice_line SET visit_id = 'v-04' WHERE id = 'il-04';
UPDATE invoice_line SET visit_id = 'v-03' WHERE id IN ('il-05','il-06');
UPDATE invoice_line SET visit_id = 'v-06' WHERE id = 'il-08';

COMMIT;
