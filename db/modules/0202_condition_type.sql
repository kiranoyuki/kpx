-- =============================================================================
-- Module 2 · What can be recorded on a tooth
--
-- The clinic's own list, one row each: the 68 conditions of its previous program
-- (S1 to S4 are `tooth_condition.decay_level` on Caries, not rows of their own)
-- and what KPX already had besides. Adding one is adding a row.
--
-- Shown in Vietnamese only, by decision (Design/plan/decisions.md, 2026-12-26).
-- Reference data, so it is here with its table rather than in the seed: a
-- database already in use gets it from the same file (db/upgrades/).
-- =============================================================================

CREATE TABLE condition_type (
    code          TEXT PRIMARY KEY,
    name_vi       TEXT NOT NULL UNIQUE,
    -- the letters on the chart; NULL where an arrow says it
    badge         TEXT UNIQUE,
    chart_group   TEXT NOT NULL CHECK (chart_group IN ('Tooth','Surface','Other')),
    -- what it means for the tooth: to treat · to watch · already restored ·
    -- noted, nothing to do · no tooth there
    layer         TEXT NOT NULL CHECK (layer IN ('Care','Watch','Fixed','Note','Gone')),
    -- 1: recorded on surfaces; 0: on the tooth as a whole
    by_surface    INTEGER NOT NULL CHECK (by_surface IN (0,1)),
    -- how the chart draws it; NULL: the badge alone
    drawing       TEXT,
    -- the kind of work it usually needs; the plan suggests services by it
    usual_work    TEXT CHECK (usual_work IS NULL OR usual_work IN (
                      'Filling','Cervical','Build','Endodontic','Extraction','Scaling','Curettage','Desensitise')),
    -- other words staff search it by
    search_words  TEXT,
    display_order INTEGER NOT NULL UNIQUE,
    -- 0: still shown where it was recorded, no longer offered
    is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1))
);

INSERT INTO condition_type (code, name_vi, badge, chart_group, layer, by_surface, drawing, usual_work, search_words, display_order, is_active) VALUES
('DriftedDistal', 'Di xa', NULL, 'Tooth', 'Note', 0, 'ArrowDistal', NULL, NULL, 1, 1),
('DriftedMesial', 'Di gần', NULL, 'Tooth', 'Note', 0, 'ArrowMesial', NULL, NULL, 2, 1),
('TiltedBuccal', 'Lệch ngoài', NULL, 'Tooth', 'Note', 0, 'ArrowBuccal', NULL, NULL, 3, 1),
('TiltedLingual', 'Lệch trong', NULL, 'Tooth', 'Note', 0, 'ArrowLingual', NULL, NULL, 4, 1),
('Crown', 'Mão răng', 'M', 'Tooth', 'Fixed', 0, 'Crown', NULL, NULL, 5, 1),
('Veneer', 'Veneer', 'VE', 'Tooth', 'Fixed', 0, 'Crown', NULL, 'verneer mặt dán sứ', 6, 1),
('RootCanalElsewhere', 'Nội nha PK khác', 'NNK', 'Tooth', 'Fixed', 0, 'Canal', NULL, NULL, 7, 1),
('RootCanalHere', 'Nội nha PK', 'NN', 'Tooth', 'Fixed', 0, 'Canal', NULL, NULL, 8, 1),
('Fracture', 'Gãy răng', 'GR', 'Tooth', 'Care', 0, 'Crack', 'Build', 'fract', 9, 1),
('Crack', 'Nứt răng', 'NR', 'Tooth', 'Care', 0, 'Split', NULL, 'cracked', 10, 1),
('Impacted', 'Răng ngầm', 'RN', 'Tooth', 'Care', 0, NULL, 'Extraction', 'mọc ngầm', 11, 1),
('Extracted', 'Răng đã nhổ', 'ĐN', 'Tooth', 'Gone', 0, 'Cross', NULL, NULL, 12, 1),
('CervicalWear', 'Mòn cổ răng', 'MCR', 'Tooth', 'Care', 0, 'Neck', 'Cervical', NULL, 13, 1),
('Infection', 'Nhiễm trùng', 'NT', 'Tooth', 'Care', 0, 'Apex', 'Endodontic', NULL, 14, 1),
('PostElsewhere', 'Chốt PK khác', 'CHK', 'Tooth', 'Fixed', 0, 'Post', NULL, NULL, 15, 1),
('PostHere', 'Chốt PK', 'CH', 'Tooth', 'Fixed', 0, 'Post', NULL, NULL, 16, 1),
('ToothWear', 'Mòn răng', 'MR', 'Tooth', 'Care', 0, 'Neck', 'Cervical', NULL, 17, 1),
('Bridge', 'Cầu răng', 'CR', 'Tooth', 'Fixed', 0, 'Bridge', NULL, NULL, 18, 1),
('RetainedRoot', 'Còn chân răng', 'CCR', 'Tooth', 'Care', 0, 'Root', 'Extraction', NULL, 19, 1),
('CervicalFillingElsewhere', 'Miếng trám cổ răng PK khác', 'TCK', 'Tooth', 'Fixed', 0, 'Neck', NULL, NULL, 20, 1),
('CervicalFillingDecayed', 'Miếng trám cổ răng sâu tái phát', 'TCS', 'Tooth', 'Care', 0, 'Neck', 'Cervical', NULL, 21, 1),
('Spaced', 'Răng thưa', 'RT', 'Tooth', 'Note', 0, 'GapOne', NULL, NULL, 22, 1),
('WornToPulp', 'Mòn 1 phần thân răng lộ tủy', 'LT', 'Tooth', 'Care', 0, 'Wear', 'Endodontic', NULL, 23, 1),
('CervicalAbrasion', 'MCR (mòn cổ răng)', 'MC', 'Tooth', 'Care', 0, 'Neck', 'Cervical', NULL, 24, 1),
('NeedsScaling', 'Cạo vôi răng', 'CVR', 'Tooth', 'Care', 0, 'Calculus', 'Scaling', NULL, 25, 1),
('Pulpitis', 'Viêm tủy răng', 'VT', 'Tooth', 'Care', 0, 'Canal', 'Endodontic', NULL, 26, 1),
('PorcelainCrown', 'Mão sứ', 'RS', 'Tooth', 'Fixed', 0, 'Crown', NULL, NULL, 27, 1),
('Crowded', 'Răng mọc chen chúc', 'CC', 'Tooth', 'Note', 0, NULL, NULL, NULL, 28, 1),
('NeedsExtraction', 'Răng cần nhổ', 'CN', 'Tooth', 'Care', 0, 'Slash', 'Extraction', NULL, 29, 1),
('Diastema', 'Thưa kẽ răng', 'TKR', 'Tooth', 'Note', 0, 'GapBoth', NULL, NULL, 30, 1),
('RootOnly', 'Chân răng', 'CHR', 'Tooth', 'Care', 0, 'Root', 'Extraction', NULL, 31, 1),
('Calculus', 'Vôi răng', 'VR', 'Tooth', 'Care', 0, 'Calculus', 'Scaling', NULL, 32, 1),
('Plaque', 'Mảng bám răng', 'MB', 'Tooth', 'Care', 0, 'Calculus', 'Scaling', NULL, 33, 1),
('Unerupted', 'Răng chưa mọc', 'CM', 'Tooth', 'Gone', 0, NULL, NULL, NULL, 34, 1),
('EruptionBlocked', 'Răng mọc kẹt', 'MK', 'Tooth', 'Care', 0, NULL, NULL, NULL, 35, 1),
('Erupting', 'Đang mọc', 'ĐM', 'Tooth', 'Note', 0, NULL, NULL, NULL, 36, 1),
('AccessoryCusp', 'Có núm phụ', 'NP', 'Tooth', 'Note', 0, 'Cusp', NULL, NULL, 37, 1),
('GumRecession', 'Tụt nướu', 'TN', 'Tooth', 'Care', 0, 'Gum', NULL, NULL, 38, 1),
('PeriodontalPocket', 'Túi nha chu', 'TNC', 'Tooth', 'Care', 0, 'Pocket', 'Curettage', NULL, 39, 1),
('Attention', 'Lưu ý', '!', 'Tooth', 'Watch', 0, NULL, NULL, 'attention', 40, 1),
('Eugenol', 'Eugenat', 'EU', 'Tooth', 'Fixed', 0, NULL, NULL, NULL, 41, 1),
('GlassIonomer', 'GIC', 'GIC', 'Tooth', 'Fixed', 0, NULL, NULL, NULL, 42, 1),
('Composite', 'Composite', 'CO', 'Tooth', 'Fixed', 0, NULL, NULL, NULL, 43, 1),
('Amalgam', 'Amalgam', 'A', 'Tooth', 'Fixed', 0, NULL, NULL, 'amalgram', 44, 1),
('Moved', 'Di chuyển', 'DC', 'Tooth', 'Note', 0, NULL, NULL, 'drifting', 45, 1),
('Implant', 'Implant', 'IM', 'Tooth', 'Fixed', 0, 'Screw', NULL, NULL, 46, 1),
('Missing', 'Mất răng', 'MẤT', 'Tooth', 'Gone', 0, 'Cross', NULL, 'missing', 47, 1),
('Supernumerary', 'Răng dư', 'RD', 'Tooth', 'Care', 0, NULL, 'Extraction', 'răng thừa', 48, 1),
('Facing', 'Mặt dán', 'MD', 'Tooth', 'Fixed', 0, 'Crown', NULL, 'facet', 49, 1),
('RotatedMesial', 'Xoay gần', NULL, 'Tooth', 'Note', 0, 'TurnMesial', NULL, NULL, 50, 1),
('RotatedDistal', 'Xoay xa', NULL, 'Tooth', 'Note', 0, 'TurnDistal', NULL, NULL, 51, 1),
('CongenitallyMissing', 'Thiếu răng', 'TR', 'Tooth', 'Gone', 0, NULL, NULL, NULL, 52, 1),
('Mobility', 'Lung lay', 'LL', 'Tooth', 'Care', 0, NULL, NULL, NULL, 53, 1),
('Malformed', 'Răng khiếm khuyết hoặc dị dạng', 'DD', 'Tooth', 'Note', 0, 'Ring', NULL, 'defect', 54, 1),
('Restored', 'Đã phục hồi', 'PH', 'Tooth', 'Fixed', 0, 'Ring', NULL, 'restored', 55, 1),
('Caries', 'Răng sâu', 'S', 'Surface', 'Care', 1, NULL, 'Filling', 'decay sâu răng', 56, 1),
('Chipped', 'Mẻ răng', 'ME', 'Surface', 'Care', 1, NULL, 'Filling', 'chipped', 57, 1),
('SecondaryCaries', 'Sâu thứ phát dưới miếng trám', 'STP', 'Surface', 'Care', 1, NULL, 'Filling', 'under co', 58, 1),
('FillingBroken', 'Mẻ, sút miếng trám', 'SMT', 'Surface', 'Care', 1, NULL, 'Filling', 'over co', 59, 1),
('FillingOverhang', 'Miếng trám bị thừa', 'TT', 'Surface', 'Care', 1, NULL, NULL, 'overhang', 60, 1),
('FilledElsewhere', 'Đã trám ở PK khác', 'TK', 'Surface', 'Fixed', 1, NULL, NULL, NULL, 61, 1),
('FilledHere', 'Đã trám ở PK', 'TP', 'Surface', 'Fixed', 1, NULL, NULL, NULL, 62, 1),
('Attrition', 'Mòn mặt nhai', 'MN', 'Surface', 'Care', 1, NULL, 'Filling', 'mòn do nhai', 63, 1),
('Fistula', 'Có lỗ dò', 'LD', 'Surface', 'Care', 1, NULL, NULL, 'có lổ dò', 64, 1),
('Abscess', 'Áp-xe', 'AX', 'Other', 'Care', 0, 'Apex', 'Endodontic', NULL, 65, 1),
('Sensitivity', 'Ê buốt', 'EB', 'Other', 'Care', 0, NULL, 'Desensitise', NULL, 66, 1),
('Discolouration', 'Đổi màu', 'ĐMU', 'Other', 'Care', 0, NULL, NULL, NULL, 67, 1),
('Erosion', 'Mòn hoá học', 'MH', 'Other', 'Care', 1, NULL, 'Filling', NULL, 68, 1),
('Abrasion', 'Mòn cơ học', 'MCO', 'Other', 'Care', 1, NULL, 'Filling', NULL, 69, 1),
('BridgeAbutment', 'Trụ cầu răng', 'TRC', 'Other', 'Fixed', 0, 'Crown', NULL, NULL, 70, 1),
('BridgePontic', 'Nhịp cầu răng', 'NHC', 'Other', 'Fixed', 0, 'Bridge', NULL, NULL, 71, 1),
('Denture', 'Hàm giả tháo lắp', 'HG', 'Other', 'Fixed', 0, NULL, NULL, NULL, 72, 1),
('Filling', 'Miếng trám', 'MT', 'Other', 'Fixed', 1, NULL, NULL, NULL, 73, 0),
('RootCanalTreated', 'Đã điều trị tuỷ', 'ĐT', 'Other', 'Fixed', 0, 'Canal', NULL, NULL, 74, 0);
