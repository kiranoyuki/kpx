-- Lets the clinic write its own health questions, and lets a form be filled in again
-- (Design/plan/decisions.md, 2027-01-01). A freshly built one has it already.
--
-- Run it with db/upgrade.sh, never by itself: that stops at the first error.
-- One new, empty table and one new, empty column of health_survey. Forms already
-- signed stay as they are. Run again, it fails and changes nothing.

BEGIN IMMEDIATE;

.read modules/1402_health_questions_schema.sql

COMMIT;
