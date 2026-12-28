-- Lets the clinic keep its own price list ("Bảng giá", Design/plan/decisions.md,
-- 2026-12-28) on a database already in use. A freshly built one can already.
--
-- Run it with db/upgrade.sh, never by itself: that stops at the first error.
-- Run again, it fails on the first change and changes nothing.
--
--   · price_list notes when a price was typed in, so two can start on the same day
--     and the later one counts, and whether a row takes a coming price back. What
--     is on it stays as it is
--   · service_category says what patients see on their own site. Only Khám và tư
--     vấn, as now: until today that was every service with a price

BEGIN IMMEDIATE;

ALTER TABLE price_list ADD COLUMN set_at TEXT;
ALTER TABLE price_list ADD COLUMN taken_back INTEGER NOT NULL DEFAULT 0 CHECK (taken_back IN (0,1));
DROP INDEX uq_price_base;
DROP INDEX uq_price_material;
CREATE UNIQUE INDEX uq_price_base     ON price_list(service_category_id, effective_from, COALESCE(set_at, ''))
    WHERE material_option_id IS NULL;
CREATE UNIQUE INDEX uq_price_material ON price_list(service_category_id, material_option_id, effective_from, COALESCE(set_at, ''))
    WHERE material_option_id IS NOT NULL;

DROP VIEW v_current_price;
CREATE VIEW v_current_price AS
SELECT sc.id            AS service_category_id,
       sc.name          AS service,
       mo.id            AS material_option_id,
       COALESCE(mo.name, '— base —') AS material,
       sc.is_special,
       sc.vat_rate,
       p.unit_price,
       p.effective_from,
       CASE WHEN p.material_option_id IS NULL AND mo.id IS NOT NULL
            THEN 'fallback to base' ELSE 'own price' END AS price_source
FROM service_category sc
LEFT JOIN material_option mo ON mo.service_category_id = sc.id AND mo.is_active = 1
JOIN price_list p ON p.id = (
    SELECT id FROM price_list x
    WHERE x.service_category_id = sc.id
      AND (x.material_option_id IS mo.id OR x.material_option_id IS NULL)
      AND x.effective_from <= date('now')
      AND x.taken_back = 0
      AND NOT EXISTS (
          SELECT 1 FROM price_list b
          WHERE b.taken_back = 1 AND b.service_category_id = x.service_category_id
            AND b.material_option_id IS x.material_option_id
            AND b.effective_from = x.effective_from AND b.set_at > COALESCE(x.set_at, ''))
    ORDER BY (x.material_option_id IS NOT NULL) DESC, x.effective_from DESC, x.set_at DESC
    LIMIT 1);

ALTER TABLE service_category ADD COLUMN shown_to_patients INTEGER NOT NULL DEFAULT 0 CHECK (shown_to_patients IN (0,1));
UPDATE service_category SET shown_to_patients = 1 WHERE id = 'sc-01';

COMMIT;
