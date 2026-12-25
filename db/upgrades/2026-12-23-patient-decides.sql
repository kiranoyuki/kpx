-- One-time data fix for a database that was in use before the approval step was
-- dropped (Design/plan/decisions.md, 2026-12-23). A freshly built one does not
-- need it. No table changes; run again, it finds nothing left to do.
--
-- Run it with db/upgrade.sh, never by itself: that stops at the first error.
--
--   · the patient already agreed to an item  → the plan is Active
--   · otherwise, still in PendingApproval    → back to Draft
--
-- Each move adds a plan_decision row in the manager's name, dated now, because
-- that is who made it and when. No row is removed or rewritten.

PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;

CREATE TEMP TABLE plan_move AS
SELECT tp.id AS plan_id, 'pd-' || lower(hex(randomblob(16))) AS decision_id, tp.status AS was,
       CASE WHEN EXISTS (SELECT 1 FROM treatment_procedure pr
                         JOIN procedure_decision d ON d.procedure_id = pr.id
                         WHERE pr.treatment_plan_id = tp.id AND d.to_status = 'Accepted')
            THEN 'Active' ELSE 'Draft' END AS becomes,
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AS at,
       (SELECT id FROM app_user WHERE role = 'Manager' ORDER BY created_at, id LIMIT 1) AS by_id
FROM treatment_plan tp
WHERE tp.status IN ('Draft', 'PendingApproval');
DELETE FROM plan_move WHERE was = becomes;

INSERT INTO plan_decision (id, treatment_plan_id, from_status, to_status, decided_by, decided_at, reason)
SELECT decision_id, plan_id, was, becomes, by_id, at,
       CASE becomes WHEN 'Active' THEN 'Bệnh nhân đã đồng ý từ trước; bỏ bước duyệt kế hoạch.' ELSE 'Bỏ bước duyệt kế hoạch.' END
FROM plan_move;

-- Only what has its history row moves.
DELETE FROM plan_move WHERE decision_id NOT IN (SELECT id FROM plan_decision);

UPDATE treatment_plan
SET status = (SELECT becomes FROM plan_move WHERE plan_id = treatment_plan.id),
    updated_at = (SELECT at FROM plan_move WHERE plan_id = treatment_plan.id)
WHERE id IN (SELECT plan_id FROM plan_move);

-- What the approval step left waiting on plans now under way.
UPDATE special_procedure_proposal
SET status = 'Approved',
    reviewed_by = (SELECT by_id FROM plan_move WHERE plan_id = treatment_plan_id),
    reviewed_at = (SELECT at FROM plan_move WHERE plan_id = treatment_plan_id)
WHERE status = 'Pending' AND treatment_plan_id IN (SELECT plan_id FROM plan_move WHERE becomes = 'Active');

DROP TABLE plan_move;
COMMIT;
