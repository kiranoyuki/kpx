-- =============================================================================
-- KPX — MODULE 5: Clinical Record
-- surface_combination · health_record · tooth_condition
-- procedure_tooth · patient_media · patient_media_tooth · procedure_session
--
-- Source of truth: Design/core-entities/entities.md
-- Build order:     Design/plan/build-plan.md  (module 5 of 9; depends on 1–4)
--
-- The odontogram and the record of work actually done.
-- =============================================================================

PRAGMA foreign_keys = ON;


-- -----------------------------------------------------------------------------
-- Every canonical surface subset, per tooth type. 62 rows, generated.
--
-- Surfaces are written in canonical order M · O/I · D · B · L, so a three-surface
-- filling is always 'MOD' and never 'DOM' — one spelling per set, so it can be
-- compared and counted. Validating that in a trigger means walking the string
-- and checking both membership and order, which is easy to get subtly wrong.
-- A lookup table makes it exact: the surfaces are valid iff the row exists.
-- -----------------------------------------------------------------------------
CREATE TABLE surface_combination (
    valid_surfaces TEXT NOT NULL CHECK (valid_surfaces IN ('MIDBL','MODBL')),
    combo          TEXT NOT NULL,
    PRIMARY KEY (valid_surfaces, combo)
);

INSERT INTO surface_combination (valid_surfaces, combo) VALUES
('MIDBL','M'),
('MIDBL','I'),
('MIDBL','D'),
('MIDBL','B'),
('MIDBL','L'),
('MIDBL','MI'),
('MIDBL','MD'),
('MIDBL','MB'),
('MIDBL','ML'),
('MIDBL','ID'),
('MIDBL','IB'),
('MIDBL','IL'),
('MIDBL','DB'),
('MIDBL','DL'),
('MIDBL','BL'),
('MIDBL','MID'),
('MIDBL','MIB'),
('MIDBL','MIL'),
('MIDBL','MDB'),
('MIDBL','MDL'),
('MIDBL','MBL'),
('MIDBL','IDB'),
('MIDBL','IDL'),
('MIDBL','IBL'),
('MIDBL','DBL'),
('MIDBL','MIDB'),
('MIDBL','MIDL'),
('MIDBL','MIBL'),
('MIDBL','MDBL'),
('MIDBL','IDBL'),
('MIDBL','MIDBL'),
('MODBL','M'),
('MODBL','O'),
('MODBL','D'),
('MODBL','B'),
('MODBL','L'),
('MODBL','MO'),
('MODBL','MD'),
('MODBL','MB'),
('MODBL','ML'),
('MODBL','OD'),
('MODBL','OB'),
('MODBL','OL'),
('MODBL','DB'),
('MODBL','DL'),
('MODBL','BL'),
('MODBL','MOD'),
('MODBL','MOB'),
('MODBL','MOL'),
('MODBL','MDB'),
('MODBL','MDL'),
('MODBL','MBL'),
('MODBL','ODB'),
('MODBL','ODL'),
('MODBL','OBL'),
('MODBL','DBL'),
('MODBL','MODB'),
('MODBL','MODL'),
('MODBL','MOBL'),
('MODBL','MDBL'),
('MODBL','ODBL'),
('MODBL','MODBL');


-- Medical history and baseline health. One per patient.
CREATE TABLE health_record (
    id                  TEXT PRIMARY KEY,
    patient_id          TEXT NOT NULL UNIQUE REFERENCES patient_profile(id) ON DELETE CASCADE,
    blood_type          TEXT,
    allergies           TEXT,
    current_medications TEXT,
    medical_conditions  TEXT,
    dental_history      TEXT,
    last_updated_by     TEXT REFERENCES app_user(id),
    last_updated_at     TEXT
);


-- A clinical finding on one tooth. The Active rows of a patient's record in use
-- ARE their odontogram.
CREATE TABLE tooth_condition (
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


-- Which teeth and surfaces a procedure addresses.
CREATE TABLE procedure_tooth (
    id                     TEXT PRIMARY KEY,
    procedure_id           TEXT NOT NULL REFERENCES treatment_procedure(id) ON DELETE CASCADE,
    tooth_code             TEXT NOT NULL REFERENCES tooth(code),
    surfaces               TEXT,
    role                   TEXT CHECK (role IS NULL OR role IN ('Primary','Abutment','Pontic')),
    note                   TEXT,
    UNIQUE (procedure_id, tooth_code)
);


-- And WHY: the findings on that tooth the doctor chose the work for. Only the
-- doctor says so, and it may be none. Many-to-many both ways: a root canal and a
-- crown can be for the same caries, one crown for the crack and the wear of one
-- tooth, and one scaling for the calculus of twenty teeth.
CREATE TABLE procedure_tooth_condition (
    procedure_tooth_id TEXT NOT NULL REFERENCES procedure_tooth(id) ON DELETE CASCADE,
    condition_id       TEXT NOT NULL REFERENCES tooth_condition(id) ON DELETE CASCADE,
    PRIMARY KEY (procedure_tooth_id, condition_id)
);


-- A picture of the patient's mouth: a photo, or an X-ray saved as a picture. The
-- file is kept outside the database (deploy/README.md). What is said of it is
-- never rewritten: a correction is a new row with the same file.
CREATE TABLE patient_media (
    id           TEXT PRIMARY KEY,
    patient_id   TEXT NOT NULL REFERENCES patient_profile(id) ON DELETE CASCADE,
    -- the look at the mouth it is part of (0402)
    clinical_record_id TEXT NOT NULL,
    type         TEXT NOT NULL CHECK (type IN ('Xray','Photograph','Other')),
    stage        TEXT CHECK (stage IS NULL OR stage IN ('Before','During','After')),
    notes        TEXT,
    -- a day at the clinic, YYYY-MM-DD
    taken_at     TEXT NOT NULL,
    taken_by     TEXT NOT NULL REFERENCES app_user(id),
    uploaded_by  TEXT NOT NULL REFERENCES app_user(id),
    uploaded_at  TEXT NOT NULL,
    -- the file's name in the folder of pictures, which is the API's to know
    file_url     TEXT NOT NULL,
    -- what it was called where it came from, and its size
    file_name    TEXT NOT NULL,
    file_bytes   INTEGER NOT NULL CHECK (file_bytes > 0),
    -- Replaced: corrected by a later row, which names it in replaces_id
    status       TEXT NOT NULL DEFAULT 'Active'
                     CHECK (status IN ('Active','EnteredInError','Replaced')),
    replaces_id  TEXT UNIQUE REFERENCES patient_media(id),
    -- nothing writes it: a picture belongs to its record, not to a service
    procedure_id TEXT REFERENCES treatment_procedure(id) ON DELETE SET NULL,

    FOREIGN KEY (clinical_record_id, patient_id) REFERENCES clinical_record(id, patient_id)
);


-- The teeth a picture shows. None: the whole mouth.
CREATE TABLE patient_media_tooth (
    media_id   TEXT NOT NULL REFERENCES patient_media(id) ON DELETE CASCADE,
    tooth_code TEXT NOT NULL REFERENCES tooth(code),
    PRIMARY KEY (media_id, tooth_code)
);


-- One visit's work on a procedure — and the unit the clinic is paid at.
-- Every procedure has at least one, so the billing rule has no special cases:
-- one completed session, one invoice line.
CREATE TABLE procedure_session (
    id              TEXT PRIMARY KEY,
    procedure_id    TEXT NOT NULL REFERENCES treatment_procedure(id) ON DELETE CASCADE,
    session_number  INTEGER NOT NULL CHECK (session_number > 0),
    appointment_id  TEXT REFERENCES appointment(id) ON DELETE SET NULL,
    status          TEXT NOT NULL DEFAULT 'Scheduled'
                        CHECK (status IN ('Scheduled','Completed','Cancelled')),
    -- staff sit HERE, not on the procedure: three visits may be worked by
    -- different doctors and different assistants, and commission follows
    -- whoever was actually there
    performed_by    TEXT NOT NULL REFERENCES staff_profile(id),
    assistant_id    TEXT REFERENCES staff_profile(id),
    -- NULL until the procedure is priced. unit_price binds when a procedure is
    -- first invoiced (module 6), so a session completing before that has no
    -- amount yet — module 6 fills it as the invoice line is created.
    billable_amount NUMERIC CHECK (billable_amount IS NULL OR billable_amount >= 0),
    completed_at    TEXT,
    progress_note   TEXT,
    vitals          TEXT CHECK (vitals IS NULL OR json_valid(vitals)),
    next_step_note  TEXT,

    UNIQUE (procedure_id, session_number),
    CONSTRAINT ck_session_completed_has_time CHECK (
        (status = 'Completed') = (completed_at IS NOT NULL))
);


CREATE INDEX idx_cond_patient      ON tooth_condition(patient_id, status);
CREATE INDEX idx_cond_record       ON tooth_condition(clinical_record_id);
CREATE INDEX idx_cond_tooth        ON tooth_condition(tooth_code);
CREATE INDEX idx_cond_observed     ON tooth_condition(observed_during_procedure_id);
CREATE INDEX idx_ptooth_procedure  ON procedure_tooth(procedure_id);
CREATE INDEX idx_ptooth_tooth      ON procedure_tooth(tooth_code);
CREATE INDEX idx_ptcond_condition  ON procedure_tooth_condition(condition_id);
CREATE INDEX idx_media_patient     ON patient_media(patient_id);
CREATE INDEX idx_media_record      ON patient_media(clinical_record_id);
CREATE INDEX idx_media_procedure   ON patient_media(procedure_id);
CREATE INDEX idx_session_procedure ON procedure_session(procedure_id, session_number);
CREATE INDEX idx_session_appt      ON procedure_session(appointment_id);
CREATE INDEX idx_session_performer ON procedure_session(performed_by);
CREATE INDEX idx_session_status    ON procedure_session(status);

-- =============================================================================
-- VIEWS
-- =============================================================================

-- THE ODONTOGRAM, from the record in use. The chart draws three layers, and only
-- two of them are the patient's actual dental health — planned work is an overlay
-- for the doctor to read, never a fact about the tooth.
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

-- A finding and every procedure addressing it. Many-to-many in both directions.
CREATE VIEW v_finding_treatment AS
SELECT u.full_name AS patient, c.id AS condition_id, c.tooth_code AS tooth,
       c.condition_type, COALESCE(c.surfaces,'whole tooth') AS surfaces, c.status AS finding_status,
       COUNT(pt.id) AS addressed_by_n,
       GROUP_CONCAT(sc.name || ' (' || pr.status || ')', ' + ') AS procedures
FROM tooth_condition c
JOIN patient_profile pp ON pp.id = c.patient_id
JOIN app_user u         ON u.id = pp.user_id
LEFT JOIN procedure_tooth_condition ptc ON ptc.condition_id = c.id
LEFT JOIN procedure_tooth pt      ON pt.id = ptc.procedure_tooth_id
LEFT JOIN treatment_procedure pr  ON pr.id = pt.procedure_id
LEFT JOIN service_category sc     ON sc.id = pr.service_category_id
WHERE c.status NOT IN ('EnteredInError','Replaced')
GROUP BY c.id
ORDER BY addressed_by_n DESC, u.full_name, c.tooth_code;

-- What happened at each visit, and who did it.
CREATE VIEW v_session_log AS
SELECT pu.full_name AS patient, sc.name AS service, s.session_number AS n,
       pr.planned_sessions AS of_n, s.status,
       du.full_name AS performed_by, COALESCE(au.full_name,'—') AS assistant,
       COALESCE(a.scheduled_at,'—') AS visit, s.completed_at,
       COALESCE(CAST(s.billable_amount AS TEXT),'not yet priced') AS billable
FROM procedure_session s
JOIN treatment_procedure pr ON pr.id = s.procedure_id
JOIN treatment_plan tp      ON tp.id = pr.treatment_plan_id
JOIN patient_profile pp     ON pp.id = tp.patient_id
JOIN app_user pu            ON pu.id = pp.user_id
JOIN service_category sc    ON sc.id = pr.service_category_id
JOIN staff_profile sd       ON sd.id = s.performed_by
JOIN app_user du            ON du.id = sd.user_id
LEFT JOIN staff_profile sa  ON sa.id = s.assistant_id
LEFT JOIN app_user au       ON au.id = sa.user_id
LEFT JOIN appointment a     ON a.id = s.appointment_id
ORDER BY pu.full_name, sc.name, s.session_number;
