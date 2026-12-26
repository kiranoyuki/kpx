-- Retires KPX's eight example services in a database already in use, and files
-- the consultation with the clinic's own services (Design/plan/decisions.md,
-- 2026-12-26). It goes after 2026-12-26-clinic-services, together with the app
-- that offers those: before it, nothing but the consultation could be chosen.
--
-- Run it with db/upgrade.sh, never by itself. Nothing is deleted: a plan that
-- has one of the eight keeps it, and its price.

BEGIN IMMEDIATE;

UPDATE service_category SET is_active = 0 WHERE id IN ('sc-02','sc-03','sc-04','sc-05','sc-06','sc-07','sc-08','sc-09');
UPDATE service_category SET service_group = 'Exam' WHERE id = 'sc-01';

COMMIT;
