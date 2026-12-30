-- Prices include VAT (Design/plan/decisions.md, 2026-12-28): brings a database
-- already in use there. A freshly built one is there already.
--
-- Run it with db/upgrade.sh, never by itself: that stops at the first error.
-- Run again, it fails and changes nothing.
--
--   · invoice and invoice_line are rebuilt with vat_included: SQLite cannot change
--     a CHECK in place
--   · an invoice that was issued keeps every figure on it, and says 0: its VAT was
--     added on top of the price
--   · a draft is nobody's invoice yet, so it follows the new rule: its prices stay
--     and the VAT is inside them. So is what its sessions are worth
--   · the price list and the price already bound to a planned service stay as they
--     are. 500.000 was 500.000 and VAT; it is now 500.000 in all
--
-- Foreign keys are off while the tables are swapped, or dropping the old ones
-- would take the payments and what was allocated. They are checked before
-- anything is committed. The old way of renaming a table leaves alone what
-- refers to it by name.

PRAGMA foreign_keys = OFF;
PRAGMA legacy_alter_table = ON;
BEGIN IMMEDIATE;

-- Anything but 0 stops the script here. Money is never taken on a draft.
CREATE TEMP TABLE must_be_none (n INTEGER CHECK (n = 0));
INSERT INTO must_be_none SELECT count(*) FROM pragma_table_info('invoice') WHERE name = 'vat_included';
INSERT INTO must_be_none SELECT count(*) FROM payment p JOIN invoice i ON i.id = p.invoice_id WHERE i.status = 'Draft';
INSERT INTO must_be_none SELECT count(*) FROM deposit_allocation a JOIN invoice_line l ON l.id = a.invoice_line_id JOIN invoice i ON i.id = l.invoice_id WHERE i.status = 'Draft';

CREATE TABLE invoice_new (
    id                   TEXT PRIMARY KEY,
    treatment_plan_id    TEXT NOT NULL REFERENCES treatment_plan(id),   -- deliberately not UNIQUE
    patient_id           TEXT NOT NULL REFERENCES patient_profile(id),
    -- Vietnamese legal numbering: taken on ISSUE, never while Draft, never reused
    invoice_serial       TEXT,                  -- ký hiệu hóa đơn
    invoice_number       TEXT,                  -- số hóa đơn
    tax_authority_code   TEXT,                  -- returned on e-invoice registration
    issued_at            TEXT,
    subtotal             NUMERIC NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
    discount_amount      NUMERIC NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
    vat_total            NUMERIC NOT NULL DEFAULT 0 CHECK (vat_total >= 0),
    total                NUMERIC NOT NULL DEFAULT 0,
    -- 1: the prices on it include VAT, so vat_total is the part of the total
    -- that is tax. 0: from before 2026-12-28, when VAT was added on top.
    vat_included         INTEGER NOT NULL DEFAULT 1 CHECK (vat_included IN (0,1)),
    status               TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN (
                             'Draft','Issued','PartiallyPaid','Paid','Overdue','Voided')),
    due_date             TEXT,
    -- at most ONE discount source: a voucher code OR an approved proposal
    promotion_id         TEXT REFERENCES promotion(id),
    promotion_code       TEXT,                  -- snapshot as redeemed
    discount_proposal_id TEXT REFERENCES discount_proposal(id),

    CONSTRAINT ck_inv_one_discount_source CHECK (
        promotion_id IS NULL OR discount_proposal_id IS NULL),
    -- A draft carries NO number; anything else carries a COMPLETE one. Stating
    -- this as an equality was a bug: it only forced the three to be NULL
    -- together, so an Issued invoice with issued_at but no number slipped past.
    CONSTRAINT ck_inv_number_only_when_issued CHECK (
        CASE WHEN status = 'Draft'
             THEN invoice_number IS NULL     AND invoice_serial IS NULL     AND issued_at IS NULL
             ELSE invoice_number IS NOT NULL AND invoice_serial IS NOT NULL AND issued_at IS NOT NULL
        END),
    CONSTRAINT ck_inv_total CHECK (
        total = subtotal - discount_amount + CASE vat_included WHEN 1 THEN 0 ELSE vat_total END)
);

CREATE TABLE invoice_line_new (
    id               TEXT PRIMARY KEY,
    invoice_id       TEXT NOT NULL REFERENCES invoice(id) ON DELETE CASCADE,
    -- exactly one source: a completed session (PerSession) or a whole
    -- accepted procedure (Upfront)
    session_id       TEXT REFERENCES procedure_session(id),
    procedure_id     TEXT REFERENCES treatment_procedure(id),
    -- every descriptive field is a SNAPSHOT: clinical records get amended, and
    -- a bill already issued must not move when a tooth number is corrected
    description      TEXT NOT NULL,
    tooth_codes      TEXT,
    surfaces         TEXT,
    unit_price       NUMERIC NOT NULL,
    quantity         NUMERIC NOT NULL DEFAULT 1 CHECK (quantity > 0),
    discount_amount  NUMERIC NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
    vat_rate         NUMERIC NOT NULL DEFAULT 0 CHECK (vat_rate BETWEEN 0 AND 100),
    vat_amount       NUMERIC NOT NULL DEFAULT 0,
    -- the invoice's, on every line of it: 1 when vat_amount is inside the price
    vat_included     INTEGER NOT NULL DEFAULT 1 CHECK (vat_included IN (0,1)),
    line_total       NUMERIC NOT NULL,
    credits_line_id  TEXT REFERENCES invoice_line(id),
    issued_at        TEXT NOT NULL DEFAULT (datetime('now')),
    visit_id         TEXT REFERENCES visit(id),

    CONSTRAINT ck_line_one_source CHECK (
        (session_id IS NULL) <> (procedure_id IS NULL)),
    -- VAT is charged on the DISCOUNTED amount, never on the gross. Charging it
    -- before the discount overcharges the patient and misstates the tax.
    CONSTRAINT ck_line_vat_after_discount CHECK (
        vat_amount = CAST(ROUND((line_total - discount_amount) * vat_rate
                                / CASE vat_included WHEN 1 THEN 100.0 + vat_rate ELSE 100.0 END) AS INTEGER)),
    CONSTRAINT ck_line_discount_within CHECK (
        line_total < 0 OR discount_amount <= line_total),
    -- a line must agree with its own arithmetic. Without this, unit_price 100
    -- at quantity 3 could be billed as anything at all.
    CONSTRAINT ck_line_total_is_price_times_qty CHECK (
        line_total = CASE WHEN credits_line_id IS NULL
                          THEN unit_price * quantity
                          ELSE -(unit_price * quantity) END)
);

INSERT INTO invoice_line_new (id, invoice_id, session_id, procedure_id, description, tooth_codes, surfaces, unit_price, quantity, discount_amount, vat_rate, line_total, credits_line_id, issued_at, visit_id, vat_included, vat_amount)
SELECT l.id, l.invoice_id, l.session_id, l.procedure_id, l.description, l.tooth_codes, l.surfaces, l.unit_price, l.quantity, l.discount_amount, l.vat_rate, l.line_total, l.credits_line_id, l.issued_at, l.visit_id,
       i.status = 'Draft',
       CASE i.status WHEN 'Draft' THEN CAST(ROUND((l.line_total - l.discount_amount) * l.vat_rate / (100.0 + l.vat_rate)) AS INTEGER) ELSE l.vat_amount END
FROM invoice_line l JOIN invoice i ON i.id = l.invoice_id;

INSERT INTO invoice_new (id, treatment_plan_id, patient_id, invoice_serial, invoice_number, tax_authority_code, issued_at, subtotal, discount_amount, status, due_date, promotion_id, promotion_code, discount_proposal_id, vat_included, vat_total, total)
SELECT id, treatment_plan_id, patient_id, invoice_serial, invoice_number, tax_authority_code, issued_at, subtotal, discount_amount, status, due_date, promotion_id, promotion_code, discount_proposal_id,
       status = 'Draft',
       CASE status WHEN 'Draft' THEN (SELECT COALESCE(SUM(l.vat_amount), 0) FROM invoice_line_new l WHERE l.invoice_id = i.id) ELSE vat_total END,
       CASE status WHEN 'Draft' THEN subtotal - discount_amount ELSE total END
FROM invoice i;

INSERT INTO must_be_none SELECT (SELECT count(*) FROM invoice) - (SELECT count(*) FROM invoice_new);
INSERT INTO must_be_none SELECT (SELECT count(*) FROM invoice_line) - (SELECT count(*) FROM invoice_line_new);

-- What the work on a draft is worth, without the VAT in its price. A whole
-- service is spread over its planned sessions, what is left over on the last.
CREATE TEMP TABLE worth AS
SELECT session_id, procedure_id, line_total - CAST(ROUND(line_total * vat_rate / (100.0 + vat_rate)) AS INTEGER) AS vnd
FROM invoice_line_new WHERE vat_included = 1 AND credits_line_id IS NULL;
UPDATE procedure_session SET billable_amount = (SELECT vnd FROM worth w WHERE w.session_id = procedure_session.id)
WHERE billable_amount IS NOT NULL AND id IN (SELECT session_id FROM worth);
UPDATE procedure_session SET billable_amount = (
    SELECT CASE WHEN procedure_session.session_number < pr.planned_sessions THEN w.vnd / pr.planned_sessions
                ELSE w.vnd - (w.vnd / pr.planned_sessions) * (pr.planned_sessions - 1) END
    FROM worth w JOIN treatment_procedure pr ON pr.id = w.procedure_id WHERE pr.id = procedure_session.procedure_id)
WHERE billable_amount IS NOT NULL AND procedure_id IN (SELECT procedure_id FROM worth);
DROP TABLE worth;

DROP TABLE invoice_line;
DROP TABLE invoice;
ALTER TABLE invoice_new RENAME TO invoice;
ALTER TABLE invoice_line_new RENAME TO invoice_line;
CREATE UNIQUE INDEX uq_invoice_number ON invoice(invoice_serial, invoice_number)
    WHERE invoice_number IS NOT NULL;
CREATE UNIQUE INDEX uq_line_session ON invoice_line(session_id) WHERE session_id IS NOT NULL;
CREATE INDEX idx_invoice_plan      ON invoice(treatment_plan_id);
CREATE INDEX idx_invoice_patient   ON invoice(patient_id);
CREATE INDEX idx_invoice_status    ON invoice(status);
CREATE INDEX idx_line_invoice      ON invoice_line(invoice_id);
CREATE INDEX idx_line_procedure    ON invoice_line(procedure_id);
CREATE INDEX idx_line_visit        ON invoice_line(visit_id);

DROP VIEW v_invoice_detail;
CREATE VIEW v_invoice_detail AS
SELECT i.id AS invoice_id, u.full_name AS patient,
       l.description, COALESCE(l.tooth_codes,'—') AS teeth, COALESCE(l.surfaces,'—') AS surfaces,
       l.unit_price, l.quantity, l.line_total AS gross,
       l.discount_amount AS discount, (l.line_total - l.discount_amount) AS net,
       l.vat_rate || '%' AS vat_rate, l.vat_amount AS vat,
       (l.line_total - l.discount_amount + CASE l.vat_included WHEN 1 THEN 0 ELSE l.vat_amount END) AS line_charge,
       CASE WHEN l.credits_line_id IS NOT NULL THEN 'credit' ELSE '' END AS kind
FROM invoice_line l
JOIN invoice i           ON i.id = l.invoice_id
JOIN patient_profile pp  ON pp.id = i.patient_id
JOIN app_user u          ON u.id = pp.user_id
ORDER BY i.id, l.issued_at, l.id;

DROP VIEW v_vat_check;
CREATE VIEW v_vat_check AS
SELECT i.id AS invoice_id,
       SUM(l.line_total)                                       AS gross,
       SUM(l.discount_amount)                                  AS discount,
       SUM(l.vat_amount)                                       AS vat_charged,
       SUM(CAST(ROUND(l.line_total * l.vat_rate / CASE l.vat_included WHEN 1 THEN 100.0 + l.vat_rate ELSE 100.0 END) AS INTEGER)) AS vat_if_charged_on_gross,
       SUM(CAST(ROUND(l.line_total * l.vat_rate / CASE l.vat_included WHEN 1 THEN 100.0 + l.vat_rate ELSE 100.0 END) AS INTEGER)) - SUM(l.vat_amount) AS overcharge_avoided
FROM invoice_line l JOIN invoice i ON i.id = l.invoice_id
GROUP BY i.id HAVING SUM(l.discount_amount) > 0;

DROP VIEW v_visit_reconciliation;
CREATE VIEW v_visit_reconciliation AS
SELECT v.id AS visit_id,
       u.full_name AS patient,
       v.status,
       v.arrived_at,
       v.left_chair_at,
       COALESCE(SUM(l.line_total - l.discount_amount + CASE l.vat_included WHEN 1 THEN 0 ELSE l.vat_amount END), 0) AS charged_vnd,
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

INSERT INTO must_be_none SELECT count(*) FROM pragma_foreign_key_check;
DROP TABLE must_be_none;
COMMIT;
