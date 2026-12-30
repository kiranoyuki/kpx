-- Gives a database already in use the labo's tables and their lines in "Sổ ghi
-- nhận" (Design/plan/decisions.md, 2026-12-30). A freshly built one has them already.
--
-- Run it with db/upgrade.sh, never by itself: that stops at the first error.
-- Run again, it fails and changes nothing.
--
--   · lab, lab_order, lab_order_item, lab_trip, lab_trip_price and lab_order_event are new, and empty
--   · attribution_correction takes a correction of a labo line as well. The table
--     is made anew with the same rows
--   · v_ledger reads the labo's lines too
--
-- Nothing already recorded changes.

BEGIN IMMEDIATE;

CREATE TEMP TABLE must_be_none (n INTEGER CHECK (n = 0));

DROP VIEW v_ledger;
DROP VIEW v_attribution;
CREATE TEMP TABLE was AS SELECT * FROM attribution_correction;
DROP TABLE attribution_correction;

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
-- In the order they were written: of two corrections of one second the later row counts.
INSERT INTO attribution_correction (id, entry_kind, entry_id, was_by, now_by, reason, corrected_by, corrected_at)
SELECT id, entry_kind, entry_id, was_by, now_by, reason, corrected_by, corrected_at FROM was ORDER BY rowid;
CREATE INDEX idx_attribution_entry    ON attribution_correction(entry_kind, entry_id, corrected_at);
INSERT INTO must_be_none SELECT (SELECT count(*) FROM was) - (SELECT count(*) FROM attribution_correction);
DROP TABLE was;

-- The newest correction of each entry: who it really was.
CREATE VIEW v_attribution AS
SELECT c.entry_kind, c.entry_id, c.now_by, c.was_by, c.reason, c.corrected_at
FROM attribution_correction c
WHERE c.rowid = (
    SELECT x.rowid FROM attribution_correction x
    WHERE x.entry_kind = c.entry_kind AND x.entry_id = c.entry_id
    ORDER BY x.corrected_at DESC, x.rowid DESC LIMIT 1);

.read modules/1501_lab_orders_schema.sql
.read modules/1502_ledger_view.sql

INSERT INTO must_be_none SELECT count(*) FROM pragma_foreign_key_check;
DROP TABLE must_be_none;
COMMIT;
