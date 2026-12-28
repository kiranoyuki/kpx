-- Gives a database already in use its clinical records: "Hồ sơ lâm sàng", of which
-- a patient can have several (Design/plan/decisions.md, 2026-12-28). A freshly
-- built one has them already.
--
-- Run it with db/upgrade.sh, never by itself: that stops at the first error.
-- Run again, it fails on the first line and changes nothing.
--
--   · clinical_record is new. Every patient with a finding or a plan gets one,
--     dated by the earliest of them, by whoever recorded it or leads that plan
--   · treatment_plan and tooth_condition are rebuilt with the record they belong
--     to: SQLite cannot add a required column in place. Every row is copied as it
--     stands
--   · v_tooth_chart draws the record in use only
--
-- Foreign keys are off while the tables are swapped, or dropping the old ones
-- would take the plans' items and clear every link to a condition. They are
-- checked before anything is committed. The old way of renaming a table leaves
-- alone what refers to it by name.

PRAGMA foreign_keys = OFF;
PRAGMA legacy_alter_table = ON;
BEGIN IMMEDIATE;

.read modules/0402_clinical_record_schema.sql

-- julianday, because a time is written both as 2026-08-25 02:20:00 and as
-- 2026-12-28T02:20:00.000Z.
INSERT INTO clinical_record (id, patient_id, number, opened_by, opened_at)
SELECT 'cr-' || patient_id, patient_id, 1, by_user, at FROM (
    SELECT patient_id, by_user, at, row_number() OVER (PARTITION BY patient_id ORDER BY julianday(at), kind, id) AS place FROM (
        SELECT patient_id, observed_by AS by_user, observed_at AS at, 1 AS kind, id FROM tooth_condition
        UNION ALL
        SELECT tp.patient_id, sp.user_id, tp.created_at, 2, tp.id FROM treatment_plan tp JOIN staff_profile sp ON sp.id = tp.doctor_id))
WHERE place = 1;

CREATE TABLE treatment_plan_new (
    id                 TEXT PRIMARY KEY,
    patient_id         TEXT NOT NULL REFERENCES patient_profile(id) ON DELETE CASCADE,
    -- the record in use when it was made (0402); it stays with that one
    clinical_record_id TEXT NOT NULL,
    -- the doctor RESPONSIBLE for the case. Ownership only: this earns nothing.
    -- Commission follows whoever actually worked each session.
    doctor_id          TEXT NOT NULL REFERENCES staff_profile(id),
    title              TEXT NOT NULL,
    -- Draft: the patient has agreed to nothing yet; shown as "Chờ BN đồng ý".
    -- PendingApproval: from the approval step dropped on 2026-12-23. Nothing
    -- writes it now; old plan_decision rows still name it.
    status             TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN (
                           'Draft','PendingApproval','Active','Completed','Cancelled')),
    is_special         INTEGER NOT NULL DEFAULT 0 CHECK (is_special IN (0,1)),
    payment_mode       TEXT NOT NULL DEFAULT 'PerSession'
                           CHECK (payment_mode IN ('Upfront','PerSession')),
    start_date         TEXT,
    estimated_end_date TEXT,
    notes              TEXT,
    created_at         TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at         TEXT NOT NULL DEFAULT (datetime('now')),

    FOREIGN KEY (clinical_record_id, patient_id) REFERENCES clinical_record(id, patient_id),
    CONSTRAINT ck_plan_dates CHECK (
        estimated_end_date IS NULL OR start_date IS NULL OR estimated_end_date >= start_date)
);

INSERT INTO treatment_plan_new (clinical_record_id, id, patient_id, doctor_id, title, status, is_special, payment_mode, start_date, estimated_end_date, notes, created_at, updated_at)
SELECT (SELECT r.id FROM clinical_record r WHERE r.patient_id = was.patient_id), id, patient_id, doctor_id, title, status, is_special, payment_mode, start_date, estimated_end_date, notes, created_at, updated_at
FROM treatment_plan was;

CREATE TABLE tooth_condition_new (
    id             TEXT PRIMARY KEY,
    patient_id     TEXT NOT NULL REFERENCES patient_profile(id) ON DELETE CASCADE,
    -- the look at the mouth it is part of (0402)
    clinical_record_id TEXT NOT NULL,
    tooth_code     TEXT NOT NULL REFERENCES tooth(code),
    -- canonical-ordered subset of that tooth's valid_surfaces; NULL for
    -- whole-tooth findings
    surfaces       TEXT,
    -- what can be recorded, and whether it takes surfaces, is condition_type's
    -- to say; the API checks the second
    condition_type TEXT NOT NULL REFERENCES condition_type(code),
    -- Replaced: corrected by a later row, which names it in replaces_id
    status         TEXT NOT NULL DEFAULT 'Active'
                       CHECK (status IN ('Active','Monitoring','Resolved','EnteredInError','Replaced')),
    -- S1 to S4, on decay only
    decay_level    INTEGER CHECK (decay_level IS NULL OR decay_level BETWEEN 1 AND 4),
    -- the clinic's "Phân loại"
    grade          INTEGER CHECK (grade IS NULL OR grade BETWEEN 0 AND 4),
    -- what grade took the place of on 2026-12-26: kept where written, never new
    severity       TEXT CHECK (severity IS NULL OR severity IN ('Mild','Moderate','Severe')),
    note           TEXT,
    -- the visit these findings were charted at, usually a Consultation. This is
    -- what groups a whole exam without needing an examination entity.
    observed_during_procedure_id TEXT REFERENCES treatment_procedure(id) ON DELETE SET NULL,
    observed_by    TEXT NOT NULL REFERENCES app_user(id),
    observed_at    TEXT NOT NULL DEFAULT (datetime('now')),
    resolved_at    TEXT,
    -- the row this one corrects; that one is kept as it was, marked Replaced
    replaces_id    TEXT UNIQUE REFERENCES tooth_condition(id),

    FOREIGN KEY (clinical_record_id, patient_id) REFERENCES clinical_record(id, patient_id),
    CONSTRAINT ck_cond_resolved_has_date CHECK (
        (status = 'Resolved') = (resolved_at IS NOT NULL)),
    CONSTRAINT ck_cond_decay_level CHECK (
        decay_level IS NULL OR condition_type = 'Caries')
);

INSERT INTO tooth_condition_new (clinical_record_id, id, patient_id, tooth_code, surfaces, condition_type, status, decay_level, grade, severity, note, observed_during_procedure_id, observed_by, observed_at, resolved_at, replaces_id)
SELECT (SELECT r.id FROM clinical_record r WHERE r.patient_id = was.patient_id), id, patient_id, tooth_code, surfaces, condition_type, status, decay_level, grade, severity, note, observed_during_procedure_id, observed_by, observed_at, resolved_at, replaces_id
FROM tooth_condition was;

-- Anything but 0 stops the script here, before the old tables go.
CREATE TEMP TABLE must_be_none (n INTEGER CHECK (n = 0));
INSERT INTO must_be_none SELECT (SELECT count(*) FROM treatment_plan) - (SELECT count(*) FROM treatment_plan_new);
INSERT INTO must_be_none SELECT (SELECT count(*) FROM tooth_condition) - (SELECT count(*) FROM tooth_condition_new);

DROP TABLE treatment_plan;
ALTER TABLE treatment_plan_new RENAME TO treatment_plan;
CREATE INDEX idx_plan_patient        ON treatment_plan(patient_id);
CREATE INDEX idx_plan_record         ON treatment_plan(clinical_record_id);
CREATE INDEX idx_plan_doctor         ON treatment_plan(doctor_id);
CREATE INDEX idx_plan_status         ON treatment_plan(status);

DROP TABLE tooth_condition;
ALTER TABLE tooth_condition_new RENAME TO tooth_condition;
CREATE INDEX idx_cond_patient      ON tooth_condition(patient_id, status);
CREATE INDEX idx_cond_record       ON tooth_condition(clinical_record_id);
CREATE INDEX idx_cond_tooth        ON tooth_condition(tooth_code);
CREATE INDEX idx_cond_observed     ON tooth_condition(observed_during_procedure_id);

DROP VIEW v_tooth_chart;
CREATE VIEW v_tooth_chart AS
-- layer 1 + 2: existing state and findings to treat
SELECT u.full_name AS patient, c.patient_id, t.code AS tooth, t.name AS tooth_name,
       CASE ct.layer WHEN 'Fixed' THEN 'existing' ELSE 'finding' END AS layer,
       c.condition_type, COALESCE(c.surfaces,'whole tooth') AS surfaces,
       COALESCE(c.severity,'') AS severity, c.status, c.observed_at AS as_of
FROM tooth_condition c
JOIN condition_type ct  ON ct.code = c.condition_type
JOIN tooth t            ON t.code = c.tooth_code
JOIN patient_profile pp ON pp.id = c.patient_id
JOIN app_user u         ON u.id = pp.user_id
WHERE c.status IN ('Active','Monitoring')
  AND c.clinical_record_id = (SELECT id FROM clinical_record WHERE patient_id = c.patient_id ORDER BY number DESC LIMIT 1)
UNION ALL
-- layer 3: planned work. NOT the record — it is drawn, not charted.
SELECT u.full_name, tp.patient_id, t.code, t.name,
       'planned', sc.name, COALESCE(pt.surfaces,'whole tooth'), '',
       pr.status, NULL
FROM procedure_tooth pt
JOIN treatment_procedure pr ON pr.id = pt.procedure_id
JOIN treatment_plan tp      ON tp.id = pr.treatment_plan_id
JOIN patient_profile pp     ON pp.id = tp.patient_id
JOIN app_user u             ON u.id = pp.user_id
JOIN tooth t                ON t.code = pt.tooth_code
JOIN service_category sc    ON sc.id = pr.service_category_id
WHERE pr.status IN ('Proposed','Accepted','Scheduled')
ORDER BY patient, tooth, layer;

INSERT INTO must_be_none SELECT count(*) FROM pragma_foreign_key_check;
DROP TABLE must_be_none;
COMMIT;
