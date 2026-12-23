-- =============================================================================
-- KPX — MODULE 13 seed: the seeded plans' histories and what was booked for what
--
-- The dates are the ones the plans and their proposals already carry (0409).
-- =============================================================================

PRAGMA foreign_keys = ON;

BEGIN TRANSACTION;

INSERT INTO plan_decision (id, treatment_plan_id, from_status, to_status, decided_by, decided_at, reason) VALUES
('pd-01', 'tp-01', NULL,              'Draft',           'u-doc01', '2026-08-25 02:40:00', NULL),
('pd-02', 'tp-01', 'Draft',           'PendingApproval', 'u-doc01', '2026-08-25 02:50:00', NULL),
('pd-03', 'tp-01', 'PendingApproval', 'Active',          'u-mgr01', '2026-08-25 04:00:00', NULL),
('pd-04', 'tp-02', NULL,              'Draft',           'u-doc04', '2026-08-25 03:00:00', NULL),
('pd-05', 'tp-02', 'Draft',           'Active',          'u-pat02', '2026-08-25 03:10:00', NULL),
('pd-06', 'tp-03', NULL,              'Draft',           'u-doc01', '2026-08-28 02:30:00', NULL),
('pd-07', 'tp-03', 'Draft',           'Active',          'u-doc01', '2026-08-28 02:32:00', NULL),
('pd-08', 'tp-04', NULL,              'Draft',           'u-doc04', '2026-08-30 04:00:00', NULL),
('pd-09', 'tp-04', 'Draft',           'Active',          'u-doc04', '2026-08-30 04:02:00', NULL),
('pd-10', 'tp-04', 'Active',          'Completed',       'u-doc04', '2026-09-02 07:40:00', NULL),
('pd-11', 'tp-05', NULL,              'Draft',           'u-doc04', '2026-08-31 10:00:00', NULL),
('pd-12', 'tp-05', 'Draft',           'Active',          'u-doc04', '2026-08-31 10:05:00', NULL),
('pd-13', 'tp-05', 'Active',          'Completed',       'u-doc04', '2026-09-01 09:30:00', NULL);

-- Only the pairing the seed states outright: ap-01 is the visit where the
-- implant consultation (pr-01) was delivered, ap-02 the orthodontic one.
INSERT INTO appointment_procedure (appointment_id, procedure_id) VALUES
('ap-01', 'pr-01'),
('ap-02', 'pr-05');

COMMIT;
