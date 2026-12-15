-- Food items are kept either in the fridge (below 8 C) or in the freezer (below -16 C).
-- Idempotent: safe to run more than once. Existing food items become fridge items; packing items stay NULL.
SET @has_storage_zone := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'inventory_items' AND column_name = 'storage_zone'
);
SET @add_storage_zone := IF(
  @has_storage_zone = 0,
  "ALTER TABLE inventory_items ADD COLUMN storage_zone ENUM('fridge','freezer') NULL DEFAULT NULL AFTER category",
  'SELECT 1'
);
PREPARE add_storage_zone_stmt FROM @add_storage_zone;
EXECUTE add_storage_zone_stmt;
DEALLOCATE PREPARE add_storage_zone_stmt;

UPDATE inventory_items SET storage_zone = 'fridge' WHERE category = 'food' AND storage_zone IS NULL;
