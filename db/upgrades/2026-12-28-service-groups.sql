-- Lets the clinic add and change its own services and their groups
-- (Design/plan/decisions.md, 2026-12-28) on a database already in use. A freshly
-- built one can already. It goes after 2026-12-28-price-list.
--
-- Run it with db/upgrade.sh, never by itself: that stops at the first error.
-- Run again, it fails on the first change and changes nothing.
--
--   · the groups become rows of their own, with the names the app showed. Every
--     service stays in the one it is in
--   · service_category says who added a service, and service_change keeps what was
--     changed on one, or on a group
--
-- The list of groups was a CHECK on the column, which SQLite only lets go of with
-- the column itself: hence the second one that takes its place.

BEGIN IMMEDIATE;

.read modules/0202_service_group.sql

ALTER TABLE service_category ADD COLUMN filed_in TEXT REFERENCES service_group(id);
UPDATE service_category SET filed_in = service_group;
ALTER TABLE service_category DROP COLUMN service_group;
ALTER TABLE service_category RENAME COLUMN filed_in TO service_group;
ALTER TABLE service_category ADD COLUMN added_by TEXT REFERENCES app_user(id);
ALTER TABLE service_category ADD COLUMN added_at TEXT;

CREATE TABLE service_change (
    id                   TEXT PRIMARY KEY,
    service_category_id  TEXT REFERENCES service_category(id),
    service_group_id     TEXT REFERENCES service_group(id),
    field                TEXT NOT NULL CHECK (field IN ('Name','Code','Group','ToothScope','Leaves','Special','Active')),
    was                  TEXT,
    now                  TEXT CHECK (now IS NOT was),
    changed_by           TEXT NOT NULL REFERENCES app_user(id),
    changed_at           TEXT NOT NULL,
    CHECK ((service_category_id IS NULL) <> (service_group_id IS NULL))
);
CREATE INDEX idx_service_change ON service_change(service_category_id, changed_at);

COMMIT;
