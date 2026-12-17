-- =============================================================================
-- KPX — MODULE 12: Visit Operations
-- appointment_change · visit · visit_wait · chair_readiness · visit_handover
-- visit_staff_change · follow_up_task · contact_attempt · chair_choice
-- deposit · deposit_allocation · payment_allocation · clinical_entry_log
--
-- Source of truth: Design/core-entities/entities.md
-- Build order:     Design/plan/build-plan.md  (module 12 of 12; depends on 1–6)
--
-- Modules 10 and 11 are already spoken for: 10 is Booking Requests (Phase P),
-- 11 is the service/resource scheduling model. This module is the operating
-- layer the three published flow pages describe: the patient arrives, waits,
-- is handed to a chair, makes a choice at the chair, is handed back, pays, and
-- leaves with follow-up work owned by a named person.
--
-- What already existed and is NOT rebuilt here:
--   · appointment is the booked slot; procedure_session is the work done
--   · invoice, invoice_line and payment are the money records
--   · notification records what should be sent, not how it is delivered
--
-- What the baseline could not express:
--   · a walk-in has no appointment, so there was nowhere to put the visit
--   · a deposit is patient money held before it belongs to an invoice
--   · a payment was invoice-level, so "what did this item cost and what has
--     been paid against it" could not be answered
--   · chair readiness, the reception-to-chair handover, the end-of-visit
--     handover and a mid-visit staff change all had no record
--   · a "still considering" decision is not a procedure status and had no home
--   · a follow-up call, its attempts and its next attempt time had no home
--
-- Money stays integer đồng. Rates stay basis points. Event timestamps are UTC;
-- appointment times remain clinic wall time. No triggers: the API owns every
-- cross-row rule, and the rule catalogue is the specification.
-- =============================================================================

PRAGMA foreign_keys = ON;


-- -----------------------------------------------------------------------------
-- A booked appointment that moved, was cancelled, arrived late, or changed
-- chair. Append-only: rescheduling is history, not an edit to the slot.
-- -----------------------------------------------------------------------------
CREATE TABLE appointment_change (
    id                    TEXT PRIMARY KEY,
    appointment_id        TEXT NOT NULL REFERENCES appointment(id) ON DELETE CASCADE,
    change_type           TEXT NOT NULL CHECK (change_type IN (
                              'Rescheduled','Cancelled','LateArrival',
                              'ChairChanged','DurationChanged','NoShow')),
    previous_scheduled_at TEXT,
    new_scheduled_at      TEXT,
    previous_chair_id     TEXT REFERENCES chair(id),
    new_chair_id          TEXT REFERENCES chair(id),
    reason                TEXT,
    -- the old chair is released when a booking moves or dies. Recorded rather
    -- than inferred: the person doing it may not be the person who booked it.
    chair_released        INTEGER NOT NULL DEFAULT 0 CHECK (chair_released IN (0,1)),
    -- a late patient is promised a new time only after someone checked that the
    -- clinic can actually take them. The check is a human judgment, recorded.
    capacity_checked      INTEGER CHECK (capacity_checked IS NULL OR capacity_checked IN (0,1)),
    capacity_checked_by   TEXT REFERENCES app_user(id),
    changed_by            TEXT NOT NULL REFERENCES app_user(id),
    changed_at            TEXT NOT NULL DEFAULT (datetime('now')),
    note                  TEXT,

    CHECK (
        change_type <> 'Rescheduled'
        OR (previous_scheduled_at IS NOT NULL AND new_scheduled_at IS NOT NULL)),
    CHECK (
        change_type <> 'Cancelled' OR (reason IS NOT NULL AND length(trim(reason)) > 0)),
    CHECK (
        change_type NOT IN ('Rescheduled','Cancelled')
        OR previous_chair_id IS NULL
        OR chair_released = 1),
    CHECK (
        (capacity_checked = 1) = (capacity_checked_by IS NOT NULL)),
    CHECK (
        capacity_checked IS NOT NULL OR capacity_checked_by IS NULL),
    CHECK (
        change_type = 'LateArrival' OR capacity_checked IS NULL)
);


-- -----------------------------------------------------------------------------
-- One attendance at the clinic. A booked visit points at its appointment; a
-- walk-in has none. This is the row the queue, the chair handover and the
-- end-of-visit reconciliation all hang from.
-- -----------------------------------------------------------------------------
CREATE TABLE visit (
    id                     TEXT PRIMARY KEY,
    person_id              TEXT NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    appointment_id         TEXT UNIQUE REFERENCES appointment(id) ON DELETE SET NULL,
    chair_id               TEXT REFERENCES chair(id),
    source                 TEXT NOT NULL CHECK (source IN ('Booked','WalkIn')),
    arrived_at             TEXT NOT NULL,
    reason                 TEXT NOT NULL,
    path                   TEXT CHECK (path IS NULL OR path IN (
                               'ExamOnly','TreatToday','Followup')),
    status                 TEXT NOT NULL DEFAULT 'Waiting' CHECK (status IN (
                               'Waiting','InConsult','ReadyForChair','InChair',
                               'Checkout','Closed','LeftWithoutBeingSeen')),
    waiting_area           TEXT,
    new_issue_reported     INTEGER NOT NULL DEFAULT 0 CHECK (new_issue_reported IN (0,1)),
    assessment_requested   INTEGER NOT NULL DEFAULT 0 CHECK (assessment_requested IN (0,1)),
    assessment_requested_at TEXT,
    left_chair_at          TEXT,
    opened_by              TEXT NOT NULL REFERENCES app_user(id),
    closed_at              TEXT,
    closed_by              TEXT REFERENCES app_user(id),
    notes                  TEXT,

    CHECK (
        (source = 'Booked') = (appointment_id IS NOT NULL)),
    CHECK (length(trim(reason)) > 0),
    CHECK (
        assessment_requested = 0 OR assessment_requested_at IS NOT NULL),
    CHECK (
        (status IN ('Closed','LeftWithoutBeingSeen')) =
        (closed_at IS NOT NULL AND closed_by IS NOT NULL)),
    CHECK (
        left_chair_at IS NULL OR status IN ('Checkout','Closed')),
    CHECK (
        status <> 'Closed' OR left_chair_at IS NOT NULL)
);

-- A person is on exactly one open queue at a time. Closed visits stay as
-- history, so a second visit later in the day is allowed.
CREATE UNIQUE INDEX uq_visit_open_person
    ON visit(person_id)
    WHERE status NOT IN ('Closed','LeftWithoutBeingSeen');


-- -----------------------------------------------------------------------------
-- Why a visit is waiting, who owns the fix, and when it is expected to clear.
-- The queue shows the oldest unresolved blocking wait. A visit may have more
-- than one open wait; only one of them needs to block the chair.
-- -----------------------------------------------------------------------------
CREATE TABLE visit_wait (
    id                TEXT PRIMARY KEY,
    visit_id          TEXT NOT NULL REFERENCES visit(id) ON DELETE CASCADE,
    reason            TEXT NOT NULL CHECK (reason IN (
                          'ChairNotReady','MissingSupplies','LabNotBack',
                          'PaymentPending','DoctorBusy','NewIssueAssessment','Other')),
    detail            TEXT,
    owner_id          TEXT NOT NULL REFERENCES app_user(id),
    started_at        TEXT NOT NULL DEFAULT (datetime('now')),
    expected_ready_at TEXT,
    blocks_chair      INTEGER NOT NULL DEFAULT 1 CHECK (blocks_chair IN (0,1)),
    resolved_at       TEXT,
    resolved_by       TEXT REFERENCES app_user(id),
    resolution_note   TEXT,

    CHECK (
        (resolved_at IS NULL) = (resolved_by IS NULL)),
    CHECK (
        resolved_at IS NULL OR (resolution_note IS NOT NULL AND length(trim(resolution_note)) > 0))
);


-- -----------------------------------------------------------------------------
-- The assistant's preparation check for a booked visit: is the room, the
-- instrument set, the materials, the equipment and the lab product ready?
-- One row per appointment; the assistant updates it as the check changes.
-- -----------------------------------------------------------------------------
CREATE TABLE chair_readiness (
    id                TEXT PRIMARY KEY,
    appointment_id    TEXT NOT NULL UNIQUE REFERENCES appointment(id) ON DELETE CASCADE,
    chair_id          TEXT NOT NULL REFERENCES chair(id),
    status            TEXT NOT NULL DEFAULT 'Preparing' CHECK (status IN (
                          'Preparing','Ready','Blocked')),
    checked_by        TEXT NOT NULL REFERENCES app_user(id),
    checked_at        TEXT NOT NULL DEFAULT (datetime('now')),
    blocker_reason    TEXT,
    blocker_owner_id  TEXT REFERENCES app_user(id),
    expected_ready_at TEXT,
    ready_at          TEXT,
    note              TEXT,

    CHECK (
        (status = 'Ready') = (ready_at IS NOT NULL)),
    CHECK (
        status <> 'Blocked'
        OR (blocker_reason IS NOT NULL AND length(trim(blocker_reason)) > 0
            AND blocker_owner_id IS NOT NULL)),
    CHECK (
        status = 'Blocked' OR blocker_reason IS NULL)
);


-- -----------------------------------------------------------------------------
-- The two handover tickets the flows name explicitly:
--   ToChair  reception -> assistant  ("ghế sẵn sàng" / "đã nhận bệnh nhân")
--   ToDesk   assistant -> reception  (the one common end-of-visit ticket)
-- A ticket is Pending until the receiving side confirms. A declined ticket is
-- kept and a new one may be raised; it is never edited away.
-- -----------------------------------------------------------------------------
CREATE TABLE visit_handover (
    id                TEXT PRIMARY KEY,
    visit_id          TEXT NOT NULL REFERENCES visit(id) ON DELETE CASCADE,
    kind              TEXT NOT NULL CHECK (kind IN ('ToChair','ToDesk')),
    from_user_id      TEXT NOT NULL REFERENCES app_user(id),
    to_user_id        TEXT REFERENCES app_user(id),
    to_role           TEXT CHECK (to_role IS NULL OR to_role IN (
                          'Manager','Doctor','Receptionist','Accountant','Assistant','Patient')),
    status            TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN (
                          'Pending','Accepted','Declined','Cancelled')),
    sent_at           TEXT NOT NULL DEFAULT (datetime('now')),
    accepted_by       TEXT REFERENCES app_user(id),
    accepted_at       TEXT,
    declined_reason   TEXT,

    -- the ToDesk content: what was done, what was deferred, what was added,
    -- what happens next, and what still needs a person
    actual_work_note  TEXT,
    deferred_note     TEXT,
    extra_work_note   TEXT,
    next_visit_note   TEXT,
    follow_up_note    TEXT,
    open_task_owner_id TEXT REFERENCES app_user(id),
    open_task_due_at  TEXT,

    CHECK (
        (to_user_id IS NOT NULL) <> (to_role IS NOT NULL)),
    CHECK (
        (status = 'Accepted') = (accepted_at IS NOT NULL AND accepted_by IS NOT NULL)),
    CHECK (
        accepted_by IS NULL OR accepted_by <> from_user_id),
    CHECK (
        status <> 'Declined' OR (declined_reason IS NOT NULL AND length(trim(declined_reason)) > 0)),
    CHECK (
        status = 'Accepted' OR (accepted_at IS NULL AND accepted_by IS NULL)),
    CHECK (
        kind <> 'ToChair' OR to_role IS NULL OR to_role = 'Assistant'),
    CHECK (
        kind <> 'ToDesk' OR to_role IS NULL OR to_role = 'Receptionist'),
    CHECK (
        kind <> 'ToDesk' OR (actual_work_note IS NOT NULL AND length(trim(actual_work_note)) > 0)),
    CHECK (
        kind = 'ToDesk'
        OR (actual_work_note IS NULL AND deferred_note IS NULL AND extra_work_note IS NULL
            AND next_visit_note IS NULL AND follow_up_note IS NULL
            AND open_task_owner_id IS NULL AND open_task_due_at IS NULL)),
    CHECK (
        (open_task_owner_id IS NULL) = (open_task_due_at IS NULL))
);

CREATE UNIQUE INDEX uq_handover_pending
    ON visit_handover(visit_id, kind)
    WHERE status = 'Pending';


-- -----------------------------------------------------------------------------
-- A mid-visit change of the person responsible for the chair. The outgoing
-- person stays responsible until the incoming person accepts; the accepted row
-- is the evidence that the handover happened.
-- -----------------------------------------------------------------------------
CREATE TABLE visit_staff_change (
    id                    TEXT PRIMARY KEY,
    visit_id              TEXT NOT NULL REFERENCES visit(id) ON DELETE CASCADE,
    role                  TEXT NOT NULL CHECK (role IN ('Doctor','Assistant')),
    from_staff_id         TEXT NOT NULL REFERENCES staff_profile(id),
    to_staff_id           TEXT NOT NULL REFERENCES staff_profile(id),
    reason                TEXT NOT NULL,
    work_in_progress_note TEXT,
    pending_note          TEXT,
    status                TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN (
                              'Pending','Accepted','Declined','Cancelled')),
    requested_by          TEXT NOT NULL REFERENCES app_user(id),
    requested_at          TEXT NOT NULL DEFAULT (datetime('now')),
    accepted_at           TEXT,
    declined_reason       TEXT,

    CHECK (from_staff_id <> to_staff_id),
    CHECK (length(trim(reason)) > 0),
    CHECK (
        (status = 'Accepted') = (accepted_at IS NOT NULL)),
    CHECK (
        status <> 'Declined' OR (declined_reason IS NOT NULL AND length(trim(declined_reason)) > 0))
);

CREATE UNIQUE INDEX uq_staff_change_pending
    ON visit_staff_change(visit_id, role)
    WHERE status = 'Pending';


-- -----------------------------------------------------------------------------
-- Work that must be done after the patient leaves, or after a "still
-- considering" conversation. The owner and the due time are not optional:
-- a task without either is a note, not a task.
-- -----------------------------------------------------------------------------
CREATE TABLE follow_up_task (
    id                TEXT PRIMARY KEY,
    patient_id        TEXT NOT NULL REFERENCES patient_profile(id) ON DELETE CASCADE,
    visit_id          TEXT REFERENCES visit(id) ON DELETE SET NULL,
    source            TEXT NOT NULL CHECK (source IN (
                          'VisitClose','Handover','StillConsidering','Manual')),
    task_type         TEXT NOT NULL CHECK (task_type IN (
                          'AfterCareCall','LabFollowUp','PaymentFollowUp',
                          'UnconfirmedTransfer','NewTreatmentQuote','Other')),
    title             TEXT NOT NULL,
    instructions      TEXT,
    owner_id          TEXT NOT NULL REFERENCES app_user(id),
    due_at            TEXT NOT NULL,
    status            TEXT NOT NULL DEFAULT 'Open' CHECK (status IN (
                          'Open','InProgress','Done','Cancelled')),
    created_by        TEXT NOT NULL REFERENCES app_user(id),
    created_at        TEXT NOT NULL DEFAULT (datetime('now')),
    completed_at      TEXT,
    outcome           TEXT,
    cancelled_reason  TEXT,

    CHECK (length(trim(title)) > 0),
    CHECK (
        (status = 'Done') = (completed_at IS NOT NULL)),
    CHECK (
        status <> 'Done' OR (outcome IS NOT NULL AND length(trim(outcome)) > 0)),
    CHECK (
        status <> 'Cancelled' OR (cancelled_reason IS NOT NULL AND length(trim(cancelled_reason)) > 0)),
    CHECK (
        source <> 'StillConsidering' OR visit_id IS NOT NULL)
);


-- -----------------------------------------------------------------------------
-- One attempt to reach the patient. Append-only: a failed call is evidence,
-- and the next attempt time is how the queue knows when to try again.
-- -----------------------------------------------------------------------------
CREATE TABLE contact_attempt (
    id              TEXT PRIMARY KEY,
    task_id         TEXT NOT NULL REFERENCES follow_up_task(id) ON DELETE CASCADE,
    attempted_at    TEXT NOT NULL DEFAULT (datetime('now')),
    attempted_by    TEXT NOT NULL REFERENCES app_user(id),
    channel         TEXT NOT NULL CHECK (channel IN (
                        'Phone','SMS','Zalo','Email','InPerson','Other')),
    outcome         TEXT NOT NULL CHECK (outcome IN (
                        'Reached','NoAnswer','WrongNumber','CallbackRequested','Declined','Other')),
    note            TEXT,
    next_attempt_at TEXT,

    CHECK (
        outcome <> 'Reached' OR (note IS NOT NULL AND length(trim(note)) > 0)),
    CHECK (
        outcome NOT IN ('NoAnswer','WrongNumber','CallbackRequested')
        OR next_attempt_at IS NOT NULL),
    CHECK (
        next_attempt_at IS NULL OR next_attempt_at > attempted_at)
);


-- -----------------------------------------------------------------------------
-- The patient's choice at the chair. The four choices are deliberately one
-- entity with four values, not four tables: they are alternatives at the same
-- moment, and the record must show which one the patient made.
-- -----------------------------------------------------------------------------
CREATE TABLE chair_choice (
    id                TEXT PRIMARY KEY,
    visit_id          TEXT NOT NULL REFERENCES visit(id) ON DELETE CASCADE,
    procedure_id      TEXT REFERENCES treatment_procedure(id) ON DELETE SET NULL,
    choice            TEXT NOT NULL CHECK (choice IN (
                          'KeepPlan','AddNow','AnotherDay','Considering')),
    decided_by        TEXT NOT NULL REFERENCES app_user(id),
    decided_at        TEXT NOT NULL DEFAULT (datetime('now')),
    patient_consent   INTEGER NOT NULL DEFAULT 0 CHECK (patient_consent IN (0,1)),
    contact_agreed    INTEGER NOT NULL DEFAULT 0 CHECK (contact_agreed IN (0,1)),
    quoted_amount_vnd INTEGER CHECK (quoted_amount_vnd IS NULL OR quoted_amount_vnd >= 0),
    follow_up_task_id TEXT REFERENCES follow_up_task(id) ON DELETE SET NULL,
    note              TEXT,

    CHECK (
        choice <> 'KeepPlan' OR (note IS NOT NULL AND length(trim(note)) > 0)),
    CHECK (
        choice <> 'AddNow'
        OR (procedure_id IS NOT NULL AND patient_consent = 1 AND quoted_amount_vnd IS NOT NULL)),
    CHECK (
        choice <> 'AnotherDay'
        OR (procedure_id IS NOT NULL AND patient_consent = 1
            AND quoted_amount_vnd IS NOT NULL
            AND note IS NOT NULL AND length(trim(note)) > 0)),
    CHECK (
        choice <> 'Considering' OR (note IS NOT NULL AND length(trim(note)) > 0)),
    CHECK (
        choice <> 'Considering' OR follow_up_task_id IS NULL OR contact_agreed = 1),
    CHECK (
        choice IN ('Considering','AnotherDay') OR follow_up_task_id IS NULL),
    CHECK (
        choice IN ('AddNow','AnotherDay') OR quoted_amount_vnd IS NULL)
);


-- -----------------------------------------------------------------------------
-- Patient money held before it belongs to a particular invoice line. A deposit
-- is not a payment: it is a balance the clinic owes the patient until it is
-- allocated. A refund is a new Out row pointing back at the original In row.
-- -----------------------------------------------------------------------------
CREATE TABLE deposit (
    id                  TEXT PRIMARY KEY,
    patient_id          TEXT NOT NULL REFERENCES patient_profile(id) ON DELETE CASCADE,
    treatment_plan_id   TEXT REFERENCES treatment_plan(id) ON DELETE SET NULL,
    direction           TEXT NOT NULL DEFAULT 'In' CHECK (direction IN ('In','Out')),
    amount_vnd          INTEGER NOT NULL CHECK (amount_vnd > 0),
    method              TEXT NOT NULL CHECK (method IN ('Cash','BankTransfer','Card','Other')),
    received_at         TEXT NOT NULL DEFAULT (datetime('now')),
    received_by         TEXT NOT NULL REFERENCES app_user(id),
    refund_of_deposit_id TEXT REFERENCES deposit(id),
    reason              TEXT,
    reference_number    TEXT,
    notes               TEXT,

    CHECK (
        direction <> 'Out' OR (refund_of_deposit_id IS NOT NULL
                               AND reason IS NOT NULL AND length(trim(reason)) > 0)),
    CHECK (
        direction <> 'In' OR refund_of_deposit_id IS NULL)
);


-- -----------------------------------------------------------------------------
-- Which invoice line a deposit pays for. Append-only; the sum per deposit is
-- checked against the deposit balance by the API.
-- -----------------------------------------------------------------------------
CREATE TABLE deposit_allocation (
    id              TEXT PRIMARY KEY,
    deposit_id      TEXT NOT NULL REFERENCES deposit(id) ON DELETE CASCADE,
    invoice_line_id TEXT NOT NULL REFERENCES invoice_line(id) ON DELETE CASCADE,
    amount_vnd      INTEGER NOT NULL CHECK (amount_vnd > 0),
    allocated_by    TEXT NOT NULL REFERENCES app_user(id),
    allocated_at    TEXT NOT NULL DEFAULT (datetime('now')),
    note            TEXT
);


-- -----------------------------------------------------------------------------
-- Which invoice line a payment pays for. The invoice says how much was
-- received; this says which item it settled, which is what the pre-chair and
-- post-chair arithmetic needs.
-- -----------------------------------------------------------------------------
CREATE TABLE payment_allocation (
    id              TEXT PRIMARY KEY,
    payment_id      TEXT NOT NULL REFERENCES payment(id) ON DELETE CASCADE,
    invoice_line_id TEXT NOT NULL REFERENCES invoice_line(id) ON DELETE CASCADE,
    amount_vnd      INTEGER NOT NULL CHECK (amount_vnd > 0),
    allocated_by    TEXT NOT NULL REFERENCES app_user(id),
    allocated_at    TEXT NOT NULL DEFAULT (datetime('now')),
    note            TEXT
);


-- -----------------------------------------------------------------------------
-- Who logged or changed clinical data, and what they said they changed. The
-- API owns the write; this table is the trail that lets a receptionist enter a
-- doctor's note without the record losing who typed it.
-- -----------------------------------------------------------------------------
CREATE TABLE clinical_entry_log (
    id             TEXT PRIMARY KEY,
    patient_id     TEXT NOT NULL REFERENCES patient_profile(id) ON DELETE CASCADE,
    entity_type    TEXT NOT NULL CHECK (entity_type IN (
                       'HealthRecord','ToothCondition','ProcedureSession','PatientMedia')),
    entity_id      TEXT NOT NULL,
    action         TEXT NOT NULL CHECK (action IN (
                       'Created','Updated','EnteredInError','Corrected')),
    recorded_by    TEXT NOT NULL REFERENCES app_user(id),
    recorded_at    TEXT NOT NULL DEFAULT (datetime('now')),
    summary        TEXT NOT NULL,
    before_summary TEXT,
    after_summary  TEXT,
    reason         TEXT,

    CHECK (length(trim(summary)) > 0),
    CHECK (
        action <> 'Corrected' OR (reason IS NOT NULL AND length(trim(reason)) > 0))
);


-- =============================================================================
-- ALTERS
--
-- SQLite cannot add a foreign key to an existing table, but ADD COLUMN may
-- carry one. These three columns are the only changes to modules 5 and 6.
-- =============================================================================

-- When the money was taken: before the chair or after the work. The default
-- keeps every pre-flow payment valid; the API sets it explicitly on new ones.
ALTER TABLE payment ADD COLUMN timing TEXT NOT NULL DEFAULT 'Other'
    CHECK (timing IN ('PreChair','PostChair','Other'));

-- The visit a payment belongs to. A refund has none.
ALTER TABLE payment ADD COLUMN visit_id TEXT REFERENCES visit(id);

-- A walk-in has no appointment, so a session needs a second way to say which
-- visit it happened at. A booked session may carry both; they must agree.
ALTER TABLE procedure_session ADD COLUMN visit_id TEXT REFERENCES visit(id);

-- The visit a charge belongs to. A session-linked line can be derived from its
-- session, but an Upfront line bills the PROCEDURE and has no session. Without
-- this column the desk cannot answer "what did this visit cost" for an upfront
-- case. A credit line may leave it NULL: it corrects a bill, it is not a visit.
ALTER TABLE invoice_line ADD COLUMN visit_id TEXT REFERENCES visit(id);


-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX idx_change_appointment ON appointment_change(appointment_id, changed_at);
CREATE INDEX idx_visit_person        ON visit(person_id, status);
CREATE INDEX idx_visit_appointment   ON visit(appointment_id);
CREATE INDEX idx_visit_chair_status  ON visit(chair_id, status);
CREATE INDEX idx_visit_status_arrive ON visit(status, arrived_at);
CREATE INDEX idx_wait_visit          ON visit_wait(visit_id, resolved_at);
CREATE INDEX idx_wait_owner          ON visit_wait(owner_id, resolved_at);
CREATE INDEX idx_ready_appointment   ON chair_readiness(appointment_id);
CREATE INDEX idx_ready_status        ON chair_readiness(status);
CREATE INDEX idx_handover_visit      ON visit_handover(visit_id, kind, status);
CREATE INDEX idx_handover_recipient  ON visit_handover(to_user_id, status);
CREATE INDEX idx_staff_change_visit  ON visit_staff_change(visit_id, role, status);
CREATE INDEX idx_staff_change_to     ON visit_staff_change(to_staff_id, status);
CREATE INDEX idx_task_patient        ON follow_up_task(patient_id, status);
CREATE INDEX idx_task_owner          ON follow_up_task(owner_id, status);
CREATE INDEX idx_task_due            ON follow_up_task(due_at, status);
CREATE INDEX idx_attempt_task        ON contact_attempt(task_id, attempted_at);
CREATE INDEX idx_choice_visit        ON chair_choice(visit_id, decided_at);
CREATE INDEX idx_choice_procedure    ON chair_choice(procedure_id);
CREATE INDEX idx_deposit_patient     ON deposit(patient_id, received_at);
CREATE INDEX idx_deposit_refund      ON deposit(refund_of_deposit_id);
CREATE INDEX idx_dep_alloc_deposit   ON deposit_allocation(deposit_id);
CREATE INDEX idx_dep_alloc_line      ON deposit_allocation(invoice_line_id);
CREATE INDEX idx_pay_alloc_payment   ON payment_allocation(payment_id);
CREATE INDEX idx_pay_alloc_line      ON payment_allocation(invoice_line_id);
CREATE INDEX idx_clinical_log_patient ON clinical_entry_log(patient_id, recorded_at);
CREATE INDEX idx_clinical_log_entity  ON clinical_entry_log(entity_type, entity_id);
CREATE INDEX idx_line_visit           ON invoice_line(visit_id);


-- =============================================================================
-- VIEWS
-- =============================================================================

-- Who is in the queue, in arrival order, and what is blocking them. Closed and
-- left-without-being-seen visits are history and do not appear.
CREATE VIEW v_visit_queue AS
SELECT v.id AS visit_id,
       u.full_name AS patient,
       u.phone,
       v.source,
       v.arrived_at,
       v.status,
       v.path,
       v.waiting_area,
       a.id AS appointment_id,
       a.scheduled_at,
       c.code AS chair,
       (SELECT w.reason FROM visit_wait w
         WHERE w.visit_id = v.id AND w.resolved_at IS NULL AND w.blocks_chair = 1
         ORDER BY w.started_at, w.id LIMIT 1) AS blocking_reason,
       (SELECT ou.full_name FROM visit_wait w
          JOIN app_user ou ON ou.id = w.owner_id
         WHERE w.visit_id = v.id AND w.resolved_at IS NULL AND w.blocks_chair = 1
         ORDER BY w.started_at, w.id LIMIT 1) AS blocking_owner,
       (SELECT w.expected_ready_at FROM visit_wait w
         WHERE w.visit_id = v.id AND w.resolved_at IS NULL AND w.blocks_chair = 1
         ORDER BY w.started_at, w.id LIMIT 1) AS expected_ready_at,
       (SELECT COUNT(*) FROM visit v2
         WHERE v2.status NOT IN ('Closed','LeftWithoutBeingSeen')
           AND (v2.arrived_at < v.arrived_at
                OR (v2.arrived_at = v.arrived_at AND v2.id < v.id))) + 1 AS queue_position
FROM visit v
JOIN app_user u       ON u.id = v.person_id
LEFT JOIN appointment a ON a.id = v.appointment_id
LEFT JOIN chair c     ON c.id = v.chair_id
WHERE v.status NOT IN ('Closed','LeftWithoutBeingSeen')
ORDER BY v.arrived_at, v.id;

-- The assistant's readiness board, one row per booked appointment.
CREATE VIEW v_chair_readiness AS
SELECT cr.id AS readiness_id,
       a.id AS appointment_id,
       u.full_name AS patient,
       c.code AS chair,
       a.scheduled_at,
       cr.status,
       cb.full_name AS checked_by,
       cr.checked_at,
       cr.blocker_reason,
       bo.full_name AS blocker_owner,
       cr.expected_ready_at,
       cr.ready_at
FROM chair_readiness cr
JOIN appointment a   ON a.id = cr.appointment_id
JOIN app_user u      ON u.id = a.person_id
JOIN chair c         ON c.id = cr.chair_id
JOIN app_user cb     ON cb.id = cr.checked_by
LEFT JOIN app_user bo ON bo.id = cr.blocker_owner_id
ORDER BY a.scheduled_at;

-- The handover board: what is waiting to be accepted, and what was handed back.
CREATE VIEW v_visit_handover AS
SELECT h.id AS handover_id,
       h.visit_id,
       u.full_name AS patient,
       h.kind,
       fu.full_name AS from_user,
       COALESCE(tu.full_name, h.to_role) AS to_whom,
       h.status,
       h.sent_at,
       h.accepted_at,
       ab.full_name AS accepted_by,
       h.actual_work_note,
       h.deferred_note,
       h.extra_work_note,
       h.next_visit_note,
       h.follow_up_note,
       h.open_task_due_at
FROM visit_handover h
JOIN visit v         ON v.id = h.visit_id
JOIN app_user u      ON u.id = v.person_id
JOIN app_user fu     ON fu.id = h.from_user_id
LEFT JOIN app_user tu ON tu.id = h.to_user_id
LEFT JOIN app_user ab ON ab.id = h.accepted_by
ORDER BY h.sent_at DESC;

-- What the chair did, what the patient chose, and what it cost. This is the
-- reconciliation view the desk reads before the patient leaves.
CREATE VIEW v_visit_reconciliation AS
SELECT v.id AS visit_id,
       u.full_name AS patient,
       v.status,
       v.arrived_at,
       v.left_chair_at,
       COALESCE(SUM(l.line_total - l.discount_amount + l.vat_amount), 0) AS charged_vnd,
       COALESCE((SELECT SUM(pa.amount_vnd)
                   FROM payment_allocation pa
                   JOIN invoice_line l2 ON l2.id = pa.invoice_line_id
                  WHERE l2.visit_id = v.id), 0) AS paid_vnd,
       COALESCE((SELECT SUM(da.amount_vnd)
                   FROM deposit_allocation da
                   JOIN invoice_line l3 ON l3.id = da.invoice_line_id
                  WHERE l3.visit_id = v.id), 0) AS deposit_applied_vnd
FROM visit v
JOIN app_user u ON u.id = v.person_id
LEFT JOIN invoice_line l ON l.visit_id = v.id
GROUP BY v.id;

-- The same arithmetic with the balance already worked out.
CREATE VIEW v_visit_balance AS
SELECT r.*,
       r.charged_vnd - r.paid_vnd - r.deposit_applied_vnd AS balance_vnd
FROM v_visit_reconciliation r;

-- The patient's four choices, with the service and the money quoted.
CREATE VIEW v_chair_choice AS
SELECT cc.id AS choice_id,
       cc.visit_id,
       u.full_name AS patient,
       cc.choice,
       sc.name AS service,
       cc.quoted_amount_vnd,
       cc.patient_consent,
       cc.contact_agreed,
       rec.full_name AS recorded_by,
       cc.decided_at,
       cc.note
FROM chair_choice cc
JOIN visit v       ON v.id = cc.visit_id
JOIN app_user u    ON u.id = v.person_id
LEFT JOIN treatment_procedure pr ON pr.id = cc.procedure_id
LEFT JOIN service_category sc    ON sc.id = pr.service_category_id
JOIN app_user rec  ON rec.id = cc.decided_by
ORDER BY cc.decided_at;

-- The follow-up queue: open work, its owner, the last attempt and the next one.
CREATE VIEW v_follow_up_queue AS
SELECT ft.id AS task_id,
       u.full_name AS patient,
       ft.task_type,
       ft.title,
       ow.full_name AS owner,
       ft.due_at,
       ft.status,
       (SELECT MAX(ca.attempted_at) FROM contact_attempt ca
         WHERE ca.task_id = ft.id) AS last_attempt_at,
       (SELECT ca.next_attempt_at FROM contact_attempt ca
         WHERE ca.task_id = ft.id
         ORDER BY ca.attempted_at DESC, ca.id DESC LIMIT 1) AS next_attempt_at,
       CASE WHEN ft.status IN ('Open','InProgress') AND ft.due_at < datetime('now')
            THEN 1 ELSE 0 END AS overdue
FROM follow_up_task ft
JOIN patient_profile pp ON pp.id = ft.patient_id
JOIN app_user u         ON u.id = pp.user_id
JOIN app_user ow        ON ow.id = ft.owner_id
ORDER BY overdue DESC, ft.due_at, ft.id;

-- Deposit money in, what has been allocated, what has been refunded, what is
-- still held. Only the In rows are balances; Out rows are refunds.
CREATE VIEW v_deposit_balance AS
SELECT d.id AS deposit_id,
       u.full_name AS patient,
       tp.title AS plan,
       d.amount_vnd,
       COALESCE((SELECT SUM(da.amount_vnd) FROM deposit_allocation da
                  WHERE da.deposit_id = d.id), 0) AS allocated_vnd,
       COALESCE((SELECT SUM(r.amount_vnd) FROM deposit r
                  WHERE r.refund_of_deposit_id = d.id), 0) AS refunded_vnd,
       d.amount_vnd
         - COALESCE((SELECT SUM(da.amount_vnd) FROM deposit_allocation da
                      WHERE da.deposit_id = d.id), 0)
         - COALESCE((SELECT SUM(r.amount_vnd) FROM deposit r
                      WHERE r.refund_of_deposit_id = d.id), 0) AS remaining_vnd
FROM deposit d
JOIN patient_profile pp ON pp.id = d.patient_id
JOIN app_user u         ON u.id = pp.user_id
LEFT JOIN treatment_plan tp ON tp.id = d.treatment_plan_id
WHERE d.direction = 'In'
ORDER BY d.received_at DESC;

-- The audit trail for clinical data entered by someone who is not the
-- clinician. The patient is on the row, so the trail is readable without
-- resolving the polymorphic entity first.
CREATE VIEW v_clinical_entry_trail AS
SELECT cel.id,
       u.full_name AS patient,
       cel.entity_type,
       cel.entity_id,
       cel.action,
       rec.full_name AS recorded_by,
       cel.recorded_at,
       cel.summary,
       cel.reason
FROM clinical_entry_log cel
JOIN patient_profile pp ON pp.id = cel.patient_id
JOIN app_user u         ON u.id = pp.user_id
JOIN app_user rec       ON rec.id = cel.recorded_by
ORDER BY cel.recorded_at DESC;

-- The invoice balance now counts allocated deposits as funding. A deposit is
-- not a payment, but once allocated it reduces what the patient owes exactly
-- like one. This replaces the module 6 view rather than leaving two answers.
DROP VIEW v_invoice_balance;

CREATE VIEW v_invoice_balance AS
SELECT i.id AS invoice_id,
       COALESCE(i.invoice_serial || '-' || i.invoice_number, '(draft)') AS legal_number,
       u.full_name AS patient, tp.title AS plan,
       i.subtotal, i.discount_amount AS discount, i.vat_total AS vat, i.total,
       COALESCE(SUM(CASE WHEN p.direction='In'  THEN p.amount END),0) AS received,
       COALESCE(SUM(CASE WHEN p.direction='Out' THEN p.amount END),0) AS refunded,
       COALESCE((SELECT SUM(da.amount_vnd)
                   FROM deposit_allocation da
                   JOIN invoice_line l ON l.id = da.invoice_line_id
                  WHERE l.invoice_id = i.id),0) AS deposit_applied,
       i.total
         - COALESCE(SUM(CASE WHEN p.direction='In' THEN p.amount ELSE -p.amount END),0)
         - COALESCE((SELECT SUM(da.amount_vnd)
                       FROM deposit_allocation da
                       JOIN invoice_line l ON l.id = da.invoice_line_id
                      WHERE l.invoice_id = i.id),0) AS balance_due,
       i.status
FROM invoice i
JOIN patient_profile pp ON pp.id = i.patient_id
JOIN app_user u         ON u.id = pp.user_id
JOIN treatment_plan tp  ON tp.id = i.treatment_plan_id
LEFT JOIN payment p     ON p.invoice_id = i.id
GROUP BY i.id;
