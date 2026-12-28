-- Adds the patient's health survey to a database already in use
-- (Design/plan/decisions.md, 2026-12-27). A freshly built one has it already.
--
-- Run it with db/upgrade.sh, never by itself: that stops at the first error.
-- One new table; nothing that was there is touched. Run again, it fails on the
-- table already there and changes nothing.

BEGIN IMMEDIATE;

.read modules/1401_health_survey_schema.sql

COMMIT;
