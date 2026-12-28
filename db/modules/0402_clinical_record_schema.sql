-- =============================================================================
-- KPX — MODULE 4b: the "Hồ sơ lâm sàng" itself
-- clinical_record
--
-- On its own, and before module 4's seed, because both a treatment plan and a
-- finding (module 5) belong to one, and because db/upgrades reads this file too.
-- =============================================================================

-- One look at a patient's whole mouth, and the plans made from it. A patient who
-- comes back after years gets a new one, which starts empty: nothing is copied.
-- The highest number is the one in use; those before it are only read, which is
-- the API's to refuse. One may hold no finding and no plan.
--
-- A row never changes once written, so it needs no history of its own.
CREATE TABLE clinical_record (
    id         TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL REFERENCES patient_profile(id) ON DELETE CASCADE,
    -- 1 for the patient's first
    number     INTEGER NOT NULL CHECK (number > 0),
    -- the doctor who examined, or made the plan it was opened for
    opened_by  TEXT NOT NULL REFERENCES app_user(id),
    opened_at  TEXT NOT NULL,

    UNIQUE (patient_id, number),
    -- what lets a finding and a plan prove that the record is their own patient's
    UNIQUE (id, patient_id)
);
