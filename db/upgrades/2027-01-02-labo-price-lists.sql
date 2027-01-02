-- Gives each labo a price list, and a service on a "phiếu labo" several items
-- (Design/plan/decisions.md, 2027-01-02). A freshly built one has it already.
--
-- Run it with db/upgrade.sh, never by itself: that stops at the first error.
-- Run again, it fails and changes nothing.
--
--   · lab_product is new, and empty: the clinic types its lists itself
--   · a labo can be taken off the list (lab.removed_at); all of them are still on it
--   · what was asked for a service is its first line, with no item named
--   · lab_order_event takes a change of the items as well, and v_ledger reads it
--
-- The labo tables are made anew by the module itself, with the same rows in the
-- same order: nothing already recorded changes.

BEGIN IMMEDIATE;

CREATE TEMP TABLE must_be_none (n INTEGER CHECK (n = 0));
-- A second run would take the items off every order, so it stops here.
INSERT INTO must_be_none SELECT count(*) FROM sqlite_master WHERE name = 'lab_product';

CREATE TEMP TABLE was_lab   AS SELECT * FROM lab             ORDER BY rowid;
CREATE TEMP TABLE was_order AS SELECT * FROM lab_order       ORDER BY rowid;
CREATE TEMP TABLE was_item  AS SELECT * FROM lab_order_item  ORDER BY rowid;
CREATE TEMP TABLE was_trip  AS SELECT * FROM lab_trip        ORDER BY rowid;
CREATE TEMP TABLE was_price AS SELECT lab_trip_id, procedure_id, price_vnd, units FROM lab_trip_price ORDER BY rowid;
CREATE TEMP TABLE was_event AS SELECT * FROM lab_order_event ORDER BY rowid;

DROP VIEW v_ledger;
DROP TABLE lab_order_event;
DROP TABLE lab_trip_price;
DROP TABLE lab_trip;
DROP TABLE lab_order_item;
DROP TABLE lab_order;
DROP TABLE lab;

.read modules/1501_lab_orders_schema.sql
.read modules/1502_ledger_view.sql

INSERT INTO lab (id, name, phone, added_by, added_at) SELECT id, name, phone, added_by, added_at FROM was_lab ORDER BY rowid;
INSERT INTO lab_order (id, treatment_plan_id, lab_id, shade, fitted_on, cancelled_at, cancel_reason)
SELECT id, treatment_plan_id, lab_id, shade, fitted_on, cancelled_at, cancel_reason FROM was_order ORDER BY rowid;
INSERT INTO lab_order_item (lab_order_id, procedure_id) SELECT lab_order_id, procedure_id FROM was_item ORDER BY rowid;
INSERT INTO lab_trip (id, lab_order_id, number, reason, instructions, sent_on, due_on, returned_on)
SELECT id, lab_order_id, number, reason, instructions, sent_on, due_on, returned_on FROM was_trip ORDER BY rowid;
INSERT INTO lab_trip_price (lab_trip_id, procedure_id, position, price_vnd, units) SELECT lab_trip_id, procedure_id, 1, price_vnd, units FROM was_price ORDER BY rowid;
-- In the order they were written: of two lines of one second the later row is the later one.
INSERT INTO lab_order_event (id, lab_order_id, event, trip_number, lab_id, was, now, done_by, recorded_by, recorded_at, procedure_id)
SELECT id, lab_order_id, event, trip_number, lab_id, was, now, done_by, recorded_by, recorded_at, procedure_id FROM was_event ORDER BY rowid;

INSERT INTO must_be_none SELECT (SELECT count(*) FROM was_lab)   - (SELECT count(*) FROM lab);
INSERT INTO must_be_none SELECT (SELECT count(*) FROM was_order) - (SELECT count(*) FROM lab_order);
INSERT INTO must_be_none SELECT (SELECT count(*) FROM was_item)  - (SELECT count(*) FROM lab_order_item);
INSERT INTO must_be_none SELECT (SELECT count(*) FROM was_trip)  - (SELECT count(*) FROM lab_trip);
INSERT INTO must_be_none SELECT (SELECT count(*) FROM was_price) - (SELECT count(*) FROM lab_trip_price);
INSERT INTO must_be_none SELECT (SELECT count(*) FROM was_event) - (SELECT count(*) FROM lab_order_event);
INSERT INTO must_be_none SELECT count(*) FROM pragma_foreign_key_check;
COMMIT;
