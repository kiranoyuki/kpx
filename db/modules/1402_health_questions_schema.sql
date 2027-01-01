-- =============================================================================
-- KPX — MODULE 14: The clinic's own questions ("Câu hỏi tiền sử")
-- health_question_set, and what a form added to the record
--
-- Source of truth: Design/plan/decisions.md, 2027-01-01
-- Build order:     after 1401; db/upgrades/2027-01-01-health-questions.sql runs it too
--
-- Version 1 is the clinic's paper form and stays in the API
-- (modules/health-survey/domain/questions.ts). Each time somebody presses
-- "Áp dụng cho phiếu mới" the whole list is a new version here, and forms opened
-- from then on ask it. health_survey.questions_version says which one a form
-- asks. A version is never changed or removed: signed forms are read with it.
-- =============================================================================

PRAGMA foreign_keys = ON;


CREATE TABLE health_question_set (
    version INTEGER PRIMARY KEY CHECK (version > 1),
    -- the pages with their questions, in Vietnamese and English (QuestionSet in the API)
    pages   TEXT NOT NULL CHECK (json_valid(pages)),
    made_by TEXT NOT NULL REFERENCES app_user(id),
    made_at TEXT NOT NULL
);

-- What signing put into health_record, by question, so the next form can take it
-- out again and leave what staff wrote. NULL: not signed, or signed before this was kept.
ALTER TABLE health_survey ADD COLUMN record_added TEXT CHECK (record_added IS NULL OR json_valid(record_added));
