-- Store allergen notation codes selected for each menu item.
SET @has_allergen_codes := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'menu_items'
    AND column_name = 'allergen_codes'
);
SET @sql := IF(@has_allergen_codes = 0,
  'ALTER TABLE menu_items ADD COLUMN allergen_codes VARCHAR(100) NULL',
  'SELECT 1');
PREPARE migration_stmt FROM @sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;
