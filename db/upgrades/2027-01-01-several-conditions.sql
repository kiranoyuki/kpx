-- Lets one service be for several conditions of the same tooth, in a database
-- already in use (Design/plan/decisions.md, 2027-01-01). A freshly built one has
-- it from modules/0501_clinical_record_schema.sql.
--
-- Run it with db/upgrade.sh, never by itself: that stops at the first error.
-- Run again, it fails and changes nothing. It comes after
-- 2027-01-01-no-suggested-services and goes together with the release: the app
-- before it reads the column this takes away.
--
--   · procedure_tooth_condition is new: a service on a tooth, and what it is for
--   · what each service was for is moved there from procedure_tooth, which loses
--     addresses_condition_id. One that was for no condition stays for none.
--
--   · a condition is marked Resolved when all that was planned for it is done. The
--     app shows these as treated already; only the older ones were still open.
--     One with a service still to do, or one the patient declined, stays open.
--
-- Services, teeth and prices stay as they are.

BEGIN IMMEDIATE;

CREATE TABLE procedure_tooth_condition (
    procedure_tooth_id TEXT NOT NULL REFERENCES procedure_tooth(id) ON DELETE CASCADE,
    condition_id       TEXT NOT NULL REFERENCES tooth_condition(id) ON DELETE CASCADE,
    PRIMARY KEY (procedure_tooth_id, condition_id)
);
INSERT INTO procedure_tooth_condition (procedure_tooth_id, condition_id)
SELECT id, addresses_condition_id FROM procedure_tooth WHERE addresses_condition_id IS NOT NULL;

DROP VIEW v_finding_treatment;
DROP INDEX idx_ptooth_condition;
ALTER TABLE procedure_tooth DROP COLUMN addresses_condition_id;
CREATE INDEX idx_ptcond_condition  ON procedure_tooth_condition(condition_id);

CREATE TEMP VIEW planned_for AS
SELECT ptc.condition_id, pr.id AS procedure_id, pr.status, tp.status AS plan_status
FROM procedure_tooth_condition ptc
JOIN procedure_tooth pt     ON pt.id = ptc.procedure_tooth_id
JOIN treatment_procedure pr ON pr.id = pt.procedure_id
JOIN treatment_plan tp      ON tp.id = pr.treatment_plan_id;

UPDATE tooth_condition
SET status = 'Resolved',
    resolved_at = COALESCE((SELECT MAX(s.completed_at) FROM planned_for p JOIN procedure_session s ON s.procedure_id = p.procedure_id
                            WHERE p.condition_id = tooth_condition.id AND p.status = 'Completed'), observed_at)
WHERE status IN ('Active','Monitoring')
  AND condition_type IN (SELECT code FROM condition_type WHERE layer <> 'Fixed')
  AND EXISTS (SELECT 1 FROM planned_for p WHERE p.condition_id = tooth_condition.id AND p.status = 'Completed' AND p.plan_status <> 'Cancelled')
  AND NOT EXISTS (SELECT 1 FROM planned_for p WHERE p.condition_id = tooth_condition.id AND p.plan_status IN ('Draft','PendingApproval','Active')
                  AND p.status IN ('Proposed','Accepted','Scheduled','InProgress','Declined'));
DROP VIEW planned_for;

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

COMMIT;
