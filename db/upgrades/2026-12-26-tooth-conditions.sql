-- Brings a database already in use to the clinic's own condition list
-- (Design/plan/decisions.md, 2026-12-26). A freshly built one has it already.
--
-- Run it with db/upgrade.sh, never by itself: that stops at the first error.
-- Run again, it fails on the first line and changes nothing.
--
--   · condition_type is new, with its rows
--   · tooth_condition is rebuilt: SQLite cannot change a CHECK in place. Every
--     row is copied as it stands; the new columns start empty
--
-- Foreign keys are off while the table is swapped, or dropping the old one
-- would clear every plan item's link to the condition it treats. They are
-- checked before anything is committed.

PRAGMA foreign_keys = OFF;
BEGIN IMMEDIATE;

.read modules/0202_condition_type.sql

DROP VIEW v_tooth_chart;
DROP VIEW v_finding_treatment;

CREATE TABLE tooth_condition_new (
    id             TEXT PRIMARY KEY,
    patient_id     TEXT NOT NULL REFERENCES patient_profile(id) ON DELETE CASCADE,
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

    CONSTRAINT ck_cond_resolved_has_date CHECK (
        (status = 'Resolved') = (resolved_at IS NOT NULL)),
    CONSTRAINT ck_cond_decay_level CHECK (
        decay_level IS NULL OR condition_type = 'Caries')
);

INSERT INTO tooth_condition_new (id, patient_id, tooth_code, surfaces, condition_type, status, severity, note, observed_during_procedure_id, observed_by, observed_at, resolved_at)
SELECT id, patient_id, tooth_code, surfaces, condition_type, status, severity, note, observed_during_procedure_id, observed_by, observed_at, resolved_at
FROM tooth_condition;

-- Anything but 0 stops the script here, before the old table goes.
CREATE TEMP TABLE must_be_none (n INTEGER CHECK (n = 0));
INSERT INTO must_be_none SELECT (SELECT count(*) FROM tooth_condition) - (SELECT count(*) FROM tooth_condition_new);

DROP TABLE tooth_condition;
ALTER TABLE tooth_condition_new RENAME TO tooth_condition;

CREATE INDEX idx_cond_patient      ON tooth_condition(patient_id, status);
CREATE INDEX idx_cond_tooth        ON tooth_condition(tooth_code);
CREATE INDEX idx_cond_observed     ON tooth_condition(observed_during_procedure_id);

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

CREATE VIEW v_finding_treatment AS
SELECT u.full_name AS patient, c.id AS condition_id, c.tooth_code AS tooth,
       c.condition_type, COALESCE(c.surfaces,'whole tooth') AS surfaces, c.status AS finding_status,
       COUNT(pt.id) AS addressed_by_n,
       GROUP_CONCAT(sc.name || ' (' || pr.status || ')', ' + ') AS procedures
FROM tooth_condition c
JOIN patient_profile pp ON pp.id = c.patient_id
JOIN app_user u         ON u.id = pp.user_id
LEFT JOIN procedure_tooth pt      ON pt.addresses_condition_id = c.id
LEFT JOIN treatment_procedure pr  ON pr.id = pt.procedure_id
LEFT JOIN service_category sc     ON sc.id = pr.service_category_id
WHERE c.status NOT IN ('EnteredInError','Replaced')
GROUP BY c.id
ORDER BY addressed_by_n DESC, u.full_name, c.tooth_code;

INSERT INTO must_be_none SELECT count(*) FROM pragma_foreign_key_check;
DROP TABLE must_be_none;
COMMIT;
