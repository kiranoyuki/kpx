-- =============================================================================
-- KPX — MODULE 13: Manager bookkeeping
-- plan_decision · appointment_procedure · attribution_correction
-- Ruling:  Design/plan/decisions.md, 2026-12-22 — the manager is the only
--          staff login; a role says who did the work, never who may record it.
--
-- One person types everything, so three facts that used to be readable from
-- the login or from another screen need a home of their own:
--   · who moved a treatment plan from one status to the next, and when
--   · which procedure an appointment was booked for
--   · that the wrong person was written down, without editing the entry
-- All three are append-only. No triggers: the API owns every cross-row rule.
-- =============================================================================

PRAGMA foreign_keys = ON;


-- The plan's own history. treatment_plan.status is a cache of this log's head,
-- the same way treatment_procedure.status caches procedure_decision (rule 7).
CREATE TABLE plan_decision (
    id                TEXT PRIMARY KEY,
    treatment_plan_id TEXT NOT NULL REFERENCES treatment_plan(id) ON DELETE CASCADE,
    from_status       TEXT CHECK (from_status IS NULL OR from_status IN (
                          'Draft','PendingApproval','Active','Completed','Cancelled')),
    to_status         TEXT NOT NULL CHECK (to_status IN (
                          'Draft','PendingApproval','Active','Completed','Cancelled')),
    decided_by        TEXT NOT NULL REFERENCES app_user(id),
    decided_at        TEXT NOT NULL,
    reason            TEXT,

    CONSTRAINT ck_plan_decision_reason CHECK (
        to_status <> 'Cancelled' OR (reason IS NOT NULL AND length(trim(reason)) > 0))
);


-- What an appointment was booked to do. An appointment for a check-up has no
-- row here; a procedure worked over several visits has one row per booking.
CREATE TABLE appointment_procedure (
    appointment_id TEXT PRIMARY KEY REFERENCES appointment(id) ON DELETE CASCADE,
    procedure_id   TEXT NOT NULL REFERENCES treatment_procedure(id) ON DELETE CASCADE
);


-- The wrong name was written on an entry. The entry keeps what it said; the
-- newest correction says who it was. entry_kind names the table and column
-- the name sits in, so one table serves every kind of entry.
CREATE TABLE attribution_correction (
    id           TEXT PRIMARY KEY,
    entry_kind   TEXT NOT NULL CHECK (entry_kind IN (
                     'Plan','Procedure','Session','SessionAssistant','Payment','Deposit','DepositUse',
                     'Appointment','AppointmentChange','CheckIn','Handover','CheckOut',
                     'Stock','Contact')),
    entry_id     TEXT NOT NULL,
    was_by       TEXT REFERENCES app_user(id),       -- NULL: nobody was written down
    now_by       TEXT NOT NULL REFERENCES app_user(id),
    reason       TEXT,
    corrected_by TEXT NOT NULL REFERENCES app_user(id),
    corrected_at TEXT NOT NULL,

    CONSTRAINT ck_attribution_changes_person CHECK (was_by IS NULL OR was_by <> now_by)
);


CREATE INDEX idx_plan_decision_plan   ON plan_decision(treatment_plan_id, decided_at);
CREATE INDEX idx_appt_procedure       ON appointment_procedure(procedure_id);
CREATE INDEX idx_attribution_entry    ON attribution_correction(entry_kind, entry_id, corrected_at);


-- -----------------------------------------------------------------------------
-- VIEWS
-- -----------------------------------------------------------------------------

-- The newest correction of each entry: who it really was.
CREATE VIEW v_attribution AS
SELECT c.entry_kind, c.entry_id, c.now_by, c.was_by, c.reason, c.corrected_at
FROM attribution_correction c
WHERE c.rowid = (
    SELECT x.rowid FROM attribution_correction x
    WHERE x.entry_kind = c.entry_kind AND x.entry_id = c.entry_id
    ORDER BY x.corrected_at DESC, x.rowid DESC LIMIT 1);


-- The clinic's one ledger: every entry that names who did something, whichever
-- table it lives in. Facts only, one row each; the reader words them.
--   by_id      who the entry names first, as written (v_attribution corrects it)
--   helper_id  the second person on it; helper_kind is what a correction calls them
-- A step another entry already tells is left out: booking an item is the
-- Appointment row, finishing it is the Session row.
CREATE VIEW v_ledger AS
SELECT 'Plan' AS kind, d.id AS entry_id, datetime(d.decided_at) AS at,
       pp.user_id AS patient_user_id, d.treatment_plan_id AS plan_id, NULL AS procedure_id,
       d.to_status AS event, d.from_status AS from_event,
       tp.title AS subject, NULL AS subject_text, NULL AS detail, NULL AS number, NULL AS total, NULL AS amount_vnd,
       NULL AS note, d.reason AS reason, NULL AS risk_explained,
       d.decided_by AS by_id, NULL AS helper_id, NULL AS helper_kind
FROM plan_decision d
JOIN treatment_plan tp   ON tp.id = d.treatment_plan_id
JOIN patient_profile pp  ON pp.id = tp.patient_id

UNION ALL
SELECT 'Procedure', d.id, datetime(d.decided_at), pp.user_id, pr.treatment_plan_id, pr.id,
       d.to_status, d.from_status, sc.name, sc.description, mo.name, NULL, NULL, NULL,
       d.note, d.reason, d.risk_explained, d.decided_by, NULL, NULL
FROM procedure_decision d
JOIN treatment_procedure pr ON pr.id = d.procedure_id
JOIN service_category sc    ON sc.id = pr.service_category_id
LEFT JOIN material_option mo ON mo.id = pr.material_option_id
JOIN treatment_plan tp      ON tp.id = pr.treatment_plan_id
JOIN patient_profile pp     ON pp.id = tp.patient_id
WHERE NOT (d.to_status = 'Scheduled'
           AND EXISTS (SELECT 1 FROM appointment_procedure ap WHERE ap.procedure_id = pr.id))
  -- Started without a booking: the step through Scheduled is the chain's, not something anyone did.
  AND NOT (d.to_status = 'Scheduled'
           AND EXISTS (SELECT 1 FROM procedure_decision n WHERE n.procedure_id = pr.id AND n.from_status = 'Scheduled'
                       AND n.to_status = 'InProgress' AND n.decided_at = d.decided_at))
  AND NOT (d.from_status = 'Scheduled' AND d.to_status = 'Accepted'
           AND EXISTS (SELECT 1 FROM appointment_procedure ap WHERE ap.procedure_id = pr.id))
  AND NOT (d.to_status = 'Completed'
           AND EXISTS (SELECT 1 FROM procedure_session s WHERE s.procedure_id = pr.id AND s.status = 'Completed'))

UNION ALL
SELECT 'Session', s.id, datetime(s.completed_at), pp.user_id, pr.treatment_plan_id, pr.id,
       s.status, NULL, sc.name, sc.description, mo.name, s.session_number, pr.planned_sessions, NULL,
       s.progress_note, NULL, NULL, sd.user_id, sa.user_id, 'SessionAssistant'
FROM procedure_session s
JOIN treatment_procedure pr ON pr.id = s.procedure_id
JOIN service_category sc    ON sc.id = pr.service_category_id
LEFT JOIN material_option mo ON mo.id = pr.material_option_id
JOIN treatment_plan tp      ON tp.id = pr.treatment_plan_id
JOIN patient_profile pp     ON pp.id = tp.patient_id
JOIN staff_profile sd       ON sd.id = s.performed_by
LEFT JOIN staff_profile sa  ON sa.id = s.assistant_id
WHERE s.completed_at IS NOT NULL

UNION ALL
SELECT 'Payment', p.id, datetime(p.paid_at), pp.user_id, i.treatment_plan_id, NULL,
       p.direction, NULL, tp.title, NULL, p.method, NULL, NULL, p.amount,
       p.notes, NULL, NULL, p.received_by, NULL, NULL
FROM payment p
JOIN invoice i          ON i.id = p.invoice_id
JOIN treatment_plan tp  ON tp.id = i.treatment_plan_id
JOIN patient_profile pp ON pp.id = i.patient_id

UNION ALL
SELECT 'Deposit', d.id, datetime(d.received_at), pp.user_id, d.treatment_plan_id, NULL,
       d.direction, NULL, NULL, NULL, d.method, NULL, NULL, d.amount_vnd,
       d.notes, d.reason, NULL, d.received_by, NULL, NULL
FROM deposit d
JOIN patient_profile pp ON pp.id = d.patient_id

UNION ALL
SELECT 'DepositUse', da.id, datetime(da.allocated_at), pp.user_id, i.treatment_plan_id, NULL,
       'Applied', NULL, tp.title, NULL, NULL, NULL, NULL, da.amount_vnd,
       da.note, NULL, NULL, da.allocated_by, NULL, NULL
FROM deposit_allocation da
JOIN invoice_line il    ON il.id = da.invoice_line_id
JOIN invoice i          ON i.id = il.invoice_id
JOIN treatment_plan tp  ON tp.id = i.treatment_plan_id
JOIN patient_profile pp ON pp.id = i.patient_id

UNION ALL
SELECT 'Appointment', a.id, datetime(a.created_at), a.person_id, pr.treatment_plan_id, pr.id,
       'Booked', NULL, COALESCE(sc.name, a.notes), sc.description, a.scheduled_at, NULL, NULL, NULL,
       CASE WHEN sc.id IS NULL THEN NULL ELSE a.notes END, NULL, NULL, a.created_by, NULL, NULL
FROM appointment a
LEFT JOIN appointment_procedure ap ON ap.appointment_id = a.id
LEFT JOIN treatment_procedure pr   ON pr.id = ap.procedure_id
LEFT JOIN service_category sc      ON sc.id = pr.service_category_id
WHERE a.created_by IS NOT NULL

UNION ALL
SELECT 'AppointmentChange', c.id, datetime(c.changed_at), a.person_id, pr.treatment_plan_id, pr.id,
       c.change_type, NULL, COALESCE(sc.name, a.notes), sc.description, COALESCE(c.new_scheduled_at, c.previous_scheduled_at),
       NULL, NULL, NULL, c.note, c.reason, NULL, c.changed_by, NULL, NULL
FROM appointment_change c
JOIN appointment a                 ON a.id = c.appointment_id
LEFT JOIN appointment_procedure ap ON ap.appointment_id = a.id
LEFT JOIN treatment_procedure pr   ON pr.id = ap.procedure_id
LEFT JOIN service_category sc      ON sc.id = pr.service_category_id

UNION ALL
SELECT 'CheckIn', v.id, datetime(v.arrived_at), v.person_id, NULL, NULL,
       v.source, NULL, v.reason, NULL, NULL, NULL, NULL, NULL,
       v.notes, NULL, NULL, v.opened_by, NULL, NULL
FROM visit v

UNION ALL
-- Into the chair: whoever seated the patient. To the desk: whoever sent them.
SELECT 'Handover', h.id, datetime(COALESCE(h.accepted_at, h.sent_at)), v.person_id, NULL, NULL,
       h.kind, NULL, v.reason, NULL, CASE WHEN h.kind = 'ToChair' THEN c.code END, NULL, NULL, NULL,
       h.actual_work_note, NULL, NULL,
       CASE WHEN h.kind = 'ToChair' THEN h.accepted_by ELSE h.from_user_id END,
       CASE WHEN h.kind = 'ToChair' THEN h.to_user_id END, NULL
FROM visit_handover h
JOIN visit v      ON v.id = h.visit_id
LEFT JOIN chair c ON c.id = v.chair_id
WHERE h.status = 'Accepted'

UNION ALL
SELECT 'CheckOut', v.id, datetime(v.closed_at), v.person_id, NULL, NULL,
       'Closed', NULL, v.reason, NULL, NULL, NULL, NULL, NULL,
       NULL, NULL, NULL, v.closed_by, NULL, NULL
FROM visit v
WHERE v.closed_by IS NOT NULL

UNION ALL
SELECT 'Stock', l.id, datetime(l.logged_at), NULL, NULL, l.related_procedure_id,
       l.change_type, NULL, i.name, NULL, i.unit, l.quantity_delta, l.quantity_after, NULL,
       l.notes, NULL, NULL, l.logged_by, NULL, NULL
FROM inventory_log l
JOIN inventory_item i ON i.id = l.inventory_item_id

UNION ALL
SELECT 'Contact', a.id, datetime(a.attempted_at), pp.user_id, NULL, NULL,
       a.outcome, NULL, t.title, NULL, a.channel, NULL, NULL, NULL,
       a.note, NULL, NULL, a.attempted_by, NULL, NULL
FROM contact_attempt a
JOIN follow_up_task t   ON t.id = a.task_id
JOIN patient_profile pp ON pp.id = t.patient_id;
