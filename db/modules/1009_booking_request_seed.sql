-- =============================================================================
-- KPX — MODULE 10 seed: booking requests
--
-- Four requests, one per case reception meets (checklist step P1):
--   breq-01  Pending, a stranger
--   breq-02  Booked — reception turned it into ap-04 (the Online consultation)
--   breq-03  Declined, with the reason given to the requester by phone
--   breq-04  Pending, and its phone already belongs to a patient (u-pat02):
--            the queue shows the match; reception decides, nothing auto-links
-- Times are UTC instants; preferred dates are clinic dates.
-- =============================================================================

PRAGMA foreign_keys = ON;

INSERT INTO booking_request
(id, reference_code, full_name, phone, email, preferred_date, preferred_period, service_category_id, note,
 status, appointment_id, decline_reason, handled_by, handled_at, submitted_at) VALUES
('breq-01', 'H7Q2M4KX', 'Đặng Thu Trang', '0987000111', 'trang.dang@gmail.com', '2026-09-08', 'Morning', 'sc-02',
 'First visit, would like a cleaning.', 'Pending', NULL, NULL, NULL, NULL, '2026-09-03 23:40:00'),
('breq-02', 'B3N8RT5W', 'Bùi Thị Hạnh', '0912000701', 'hanh.bui@gmail.com', '2026-09-05', 'Afternoon', 'sc-01',
 NULL, 'Booked', 'ap-04', NULL, 'u-rec01', '2026-08-26 13:20:00', '2026-08-26 13:05:00'),
('breq-03', 'V9C4LP2E', 'Lưu Quốc Bảo', '0938000222', NULL, '2026-09-02', 'Evening', NULL,
 'After work only.', 'Declined', NULL, 'We close at 19:00 on weekdays; offered Saturday morning by phone.',
 'u-rec01', '2026-09-01 02:30:00', '2026-08-31 14:15:00'),
('breq-04', 'M6D2YH9A', 'Lan Anh Nguyễn', '0912000201', NULL, '2026-09-10', 'Afternoon', 'sc-03',
 'A filling came loose.', 'Pending', NULL, NULL, NULL, NULL, '2026-09-04 01:10:00');
