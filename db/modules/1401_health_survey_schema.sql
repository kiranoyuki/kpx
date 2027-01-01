-- =============================================================================
-- KPX — MODULE 14: The patient's own health survey ("Khai tiền sử")
-- health_survey
--
-- Source of truth: Design/plan/decisions.md, 2026-12-27
-- Build order:     after modules 1 and 5; nothing reads from it but the API
--
-- What the patient answered, in the clinic's paper form: 21 medical and 23
-- dental questions, then a signature. health_record stays the clinic's own
-- short history; signing copies the allergies, medicines and conditions there.
--
-- questions_version says which questions were asked: 1 is the paper form, in the
-- API (modules/health-survey/domain/questions.ts), and later ones are the clinic's
-- own (module 1402). Answers are kept by code, never by wording, so another
-- language changes nothing stored.
--
-- A signed row is never changed, except to say who went through it with the
-- patient. Filling the form in again is a new row.
-- =============================================================================

PRAGMA foreign_keys = ON;


CREATE TABLE health_survey (
    id                TEXT PRIMARY KEY,
    patient_id        TEXT NOT NULL REFERENCES patient_profile(id) ON DELETE CASCADE,
    -- what the QR code carries: random, for this form only
    code              TEXT NOT NULL UNIQUE,
    questions_version INTEGER NOT NULL,
    -- {"m7": {"choice": "Yes", "options": [], "detail": "…"}}, kept as the patient goes
    answers           TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(answers)),
    -- what the patient says is wrong in their name, birth date or phone
    details_note      TEXT,

    opened_by         TEXT NOT NULL REFERENCES app_user(id),
    opened_at         TEXT NOT NULL,
    -- the end of the clinic day it was opened on
    expires_at        TEXT NOT NULL,

    signer            TEXT CHECK (signer IS NULL OR signer IN ('Patient','Guardian')),
    signer_name       TEXT,
    -- a PNG, as a data: address
    signature         TEXT,
    signed_at         TEXT,
    -- the wording that was on the screen when they signed
    language          TEXT CHECK (language IS NULL OR language IN ('vi','en')),

    -- the doctor who went through it with the patient
    reviewed_by       TEXT REFERENCES app_user(id),
    reviewed_at       TEXT,

    CHECK ((signed_at IS NULL) = (signature IS NULL) AND (signed_at IS NULL) = (signer IS NULL) AND (signed_at IS NULL) = (language IS NULL)),
    CHECK (signer IS NOT 'Guardian' OR length(trim(coalesce(signer_name, ''))) > 0),
    CHECK ((reviewed_by IS NULL) = (reviewed_at IS NULL)),
    CHECK (reviewed_at IS NULL OR signed_at IS NOT NULL)
);

-- the latest form of a patient
CREATE INDEX idx_hsurvey_patient ON health_survey(patient_id, opened_at);
