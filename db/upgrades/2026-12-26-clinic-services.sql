-- Brings a database already in use to the clinic's own 294 services
-- (Design/plan/decisions.md, 2026-12-26). A freshly built one has them already.
-- It goes after 2026-12-26-tooth-conditions, whose list the services point at.
--
-- Run it with db/upgrade.sh, never by itself: that stops at the first error.
-- Run again, it fails on the first change and changes nothing.
--
--   · service_category is rebuilt: SQLite cannot drop a UNIQUE or change a CHECK
--     in place. Every row is copied as it stands
--   · treatment_procedure gains area and quantity; every item there is counts 1
--   · the 294 services are added
--
-- Foreign keys are off while the table is swapped, or dropping the old one would
-- take every material and price with it. The old way of renaming keeps SQLite
-- from checking the views in the moment there is no such table. Foreign keys are
-- checked before anything is committed.

PRAGMA foreign_keys = OFF;
PRAGMA legacy_alter_table = ON;
BEGIN IMMEDIATE;

ALTER TABLE treatment_procedure ADD COLUMN area TEXT CHECK (area IS NULL OR area IN (
                            'Upper','Lower','Sextant1','Sextant2','Sextant3','Sextant4','Sextant5','Sextant6'));
ALTER TABLE treatment_procedure ADD COLUMN quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0);

CREATE TABLE service_category_new (
    id                        TEXT PRIMARY KEY,
    -- the number the clinic knows it by, DV00049; NULL on KPX's own services
    code                      TEXT UNIQUE,
    -- not unique: DV00190 to DV00193 are four services with one name
    name                      TEXT NOT NULL,
    description               TEXT,                       -- patient-facing
    is_special                INTEGER NOT NULL DEFAULT 0 CHECK (is_special IN (0,1)),
    -- where the clinic's list files it
    service_group             TEXT CHECK (service_group IS NULL OR service_group IN (
                                  'Exam','Perio','Filling','Endodontic','Extraction','Child','Crown','Implant',
                                  'Denture','Orthodontic','Bite','Whitening','Imaging')),
    -- Bridge: several teeth, each an abutment or a pontic · Arch, Sextant, Area
    -- (either of the two): a place, no teeth · Quantity: pieces, no teeth
    tooth_scope               TEXT NOT NULL DEFAULT 'None' CHECK (tooth_scope IN (
                                  'None','SingleTooth','MultiTooth','Bridge','Quadrant','Arch','Sextant','Area','FullMouth','Quantity')),
    pricing_basis             TEXT NOT NULL DEFAULT 'PerProcedure' CHECK (pricing_basis IN (
                                  'PerProcedure','PerTooth','PerSurface','PerQuadrant','PerUnit')),
    vat_rate                  NUMERIC NOT NULL DEFAULT 0 CHECK (vat_rate BETWEEN 0 AND 100),
    requires_material_choice  INTEGER NOT NULL DEFAULT 0 CHECK (requires_material_choice IN (0,1)),
    -- null means any chair will do; set only where the work needs the equipment
    required_chair_type_id    TEXT REFERENCES chair_type(id),
    warranty_days             INTEGER CHECK (warranty_days IS NULL OR warranty_days > 0),
    -- what this service leaves on the chart once completed
    resulting_condition_type  TEXT REFERENCES condition_type(code),
    -- what it is usually for, in condition_type's words; the plan suggests by it
    usual_work                TEXT CHECK (usual_work IS NULL OR usual_work IN (
                                  'Filling','Cervical','Build','Endodontic','Extraction','Scaling','Curettage','Desensitise')),
    -- the cavity a filling is for (xoang I to V)
    cavity_class              TEXT CHECK (cavity_class IS NULL OR cavity_class IN ('I','II','III','IV','V')),
    -- the only teeth it makes sense on; NULL: any
    meant_for                 TEXT CHECK (meant_for IS NULL OR meant_for IN ('Milk','Wisdom','UpperWisdom','LowerWisdom')),
    is_active                 INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
    display_order             INTEGER NOT NULL DEFAULT 0,

    -- a service that touches no teeth cannot be priced per tooth or per surface
    CONSTRAINT ck_service_scope_vs_basis CHECK (
        tooth_scope <> 'None' OR pricing_basis IN ('PerProcedure','PerQuadrant')),
    CONSTRAINT ck_service_none_leaves_nothing CHECK (
        tooth_scope <> 'None' OR resulting_condition_type IS NULL)
);

INSERT INTO service_category_new (id, name, description, is_special, tooth_scope, pricing_basis, vat_rate, requires_material_choice, required_chair_type_id, warranty_days, resulting_condition_type, is_active, display_order)
SELECT id, name, description, is_special, tooth_scope, pricing_basis, vat_rate, requires_material_choice, required_chair_type_id, warranty_days, resulting_condition_type, is_active, display_order
FROM service_category;

-- Anything but 0 stops the script here, before the old table goes.
CREATE TEMP TABLE must_be_none (n INTEGER CHECK (n = 0));
INSERT INTO must_be_none SELECT (SELECT count(*) FROM service_category) - (SELECT count(*) FROM service_category_new);

DROP TABLE service_category;
ALTER TABLE service_category_new RENAME TO service_category;
CREATE INDEX idx_service_chairtype ON service_category(required_chair_type_id);

.read modules/0203_clinic_service.sql

INSERT INTO must_be_none SELECT count(*) FROM pragma_foreign_key_check;
COMMIT;
