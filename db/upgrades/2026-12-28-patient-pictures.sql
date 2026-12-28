-- Gives a database already in use the clinic's pictures: every one belongs to a
-- clinical record (Design/plan/decisions.md, 2026-12-28). A freshly built one has
-- the tables already.
--
-- Run it with db/upgrade.sh, never by itself: that stops at the first error. It
-- comes after 2026-12-28-clinical-records. Run again, it fails and changes nothing.
--
--   · patient_media is made anew, with what a picture needs. Until now no screen
--     and no route wrote to it: it holds four rows from the seed, which name files
--     that never existed. They go
--   · patient_media_tooth is new
--
-- Anything else in patient_media stops the script before the table goes.

BEGIN IMMEDIATE;

CREATE TEMP TABLE must_be_none (n INTEGER CHECK (n = 0));
INSERT INTO must_be_none SELECT count(*) FROM patient_media WHERE file_url NOT LIKE 's3://kpx/media/%' OR id NOT IN ('pm-01','pm-02','pm-03','pm-04');
INSERT INTO must_be_none SELECT count(*) FROM clinical_entry_log WHERE entity_type = 'PatientMedia';

DROP TABLE patient_media;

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

CREATE INDEX idx_media_patient     ON patient_media(patient_id);
CREATE INDEX idx_media_record      ON patient_media(clinical_record_id);
CREATE INDEX idx_media_procedure   ON patient_media(procedure_id);

INSERT INTO must_be_none SELECT count(*) FROM pragma_foreign_key_check;
DROP TABLE must_be_none;
COMMIT;
