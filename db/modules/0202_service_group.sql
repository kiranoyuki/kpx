-- =============================================================================
-- Module 2 · The groups the clinic files its services in
--
-- The first thirteen are its own list's. Quản lý adds, renames and takes off
-- groups on "Bảng giá" (Design/plan/decisions.md, 2026-12-28), so nothing may
-- lean on a group's name. A new one goes last.
--
-- Shown in Vietnamese only, like the services. Reference data, so it is here with
-- its table rather than in the seed: a database already in use gets it from the
-- same file (db/upgrades/).
-- =============================================================================

CREATE TABLE service_group (
    id             TEXT PRIMARY KEY,
    name           TEXT NOT NULL,
    display_order  INTEGER NOT NULL,
    -- 0: taken off the list. It was empty then
    is_active      INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1))
);

INSERT INTO service_group (id, name, display_order) VALUES
('Exam',        'Khám', 1),
('Perio',       'Vôi răng, nha chu', 2),
('Filling',     'Trám, phục hồi thân răng', 3),
('Endodontic',  'Nội nha', 4),
('Extraction',  'Nhổ răng', 5),
('Child',       'Răng trẻ em', 6),
('Crown',       'Mão, cầu, cùi giả, veneer', 7),
('Implant',     'Implant', 8),
('Denture',     'Hàm giả tháo lắp', 9),
('Orthodontic', 'Chỉnh nha', 10),
('Bite',        'Khớp cắn, máng nhai', 11),
('Whitening',   'Tẩy trắng', 12),
('Imaging',     'X-quang, mẫu hàm', 13);
