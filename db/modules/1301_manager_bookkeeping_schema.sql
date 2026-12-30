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
-- The ledger that reads them, v_ledger, is in 1502: it reads later modules too.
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
                     'Stock','Contact','Lab')),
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
