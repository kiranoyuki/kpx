-- Takes what KPX thought each service was for out of a database already in use:
-- only the doctor says what a service is for (Design/plan/decisions.md,
-- 2027-01-01). A freshly built one never had it.
--
-- Run it with db/upgrade.sh, never by itself: that stops at the first error.
-- Run again, it fails and changes nothing. The app before this one reads these
-- columns, so it goes together with the release.
--
--   · condition_type loses usual_work
--   · service_category loses usual_work and cavity_class
--
-- Conditions, services, prices, plans and records stay as they are.

BEGIN IMMEDIATE;

ALTER TABLE condition_type DROP COLUMN usual_work;
ALTER TABLE service_category DROP COLUMN usual_work;
ALTER TABLE service_category DROP COLUMN cavity_class;

COMMIT;
