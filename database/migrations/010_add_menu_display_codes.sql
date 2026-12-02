-- Add stable, editable customer-facing codes to menu items.
SET @has_display_code := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'menu_items'
    AND column_name = 'display_code'
);
SET @sql := IF(@has_display_code = 0,
  'ALTER TABLE menu_items ADD COLUMN display_code VARCHAR(24) NULL AFTER item_id',
  'SELECT 1');
PREPARE migration_stmt FROM @sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

-- Retain the printed numbers from the existing Desi Dawat menu card.
UPDATE menu_items
SET display_code = CASE LOWER(TRIM(item_name))
  WHEN 'chole' THEN '1'
  WHEN 'rajma' THEN '2'
  WHEN 'dal makhani' THEN '3'
  WHEN 'butter paneer masala' THEN '4'
  WHEN 'kadhai paneer' THEN '5'
  WHEN 'mutter paneer' THEN '6'
  WHEN 'paneer tikka masala' THEN '7'
  WHEN 'palak paneer' THEN '8'
  WHEN 'kaju paneer' THEN '9'
  WHEN 'desi dawat lobio-e-khas' THEN '10'
  WHEN 'puri (5pcs)' THEN '11'
  WHEN 'tofu paratha (2pcs)' THEN '12'
  WHEN 'paneer paratha (2pcs)' THEN '13'
  WHEN 'basmati jeera rice' THEN '14'
  WHEN 'dahi vada (6pcs)' THEN '15'
  WHEN 'diet soft drinks (coke/pepsi/jaffa)' THEN '16'
  WHEN 'full vegetable raita' THEN '17'
  WHEN 'regular curry + puri (5pcs) + basmati jeera rice' THEN '18'
  WHEN 'regular curry meal for one' THEN '19'
  WHEN 'paneer curry meal for one' THEN '20'
  WHEN 'signature curry meal for one' THEN '21'
  WHEN 'paneer curry meal for two' THEN '22'
  WHEN 'signature curry meal for two' THEN '23'
  ELSE display_code
END;

-- Randomly assign unique numbers from 24 upward to items not numbered on the printed menu.
-- Start after the highest existing numeric code so a partial rerun cannot collide.
SET @next_menu_item_number := (
  SELECT COALESCE(MAX(CAST(display_code AS UNSIGNED)), 23)
  FROM menu_items
  WHERE display_code REGEXP '^[0-9]+$'
);

WITH pending_codes AS (
  SELECT item_id, ROW_NUMBER() OVER (ORDER BY RAND()) AS random_number
  FROM menu_items
  WHERE display_code IS NULL OR display_code = ''
)
UPDATE menu_items AS target
JOIN pending_codes ON pending_codes.item_id = target.item_id
SET target.display_code = CAST(@next_menu_item_number + pending_codes.random_number AS CHAR);

ALTER TABLE menu_items MODIFY COLUMN display_code VARCHAR(24) NOT NULL;

SET @has_display_code_unique_key := (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'menu_items'
    AND index_name = 'uq_menu_items_display_code'
);
SET @sql := IF(@has_display_code_unique_key = 0,
  'ALTER TABLE menu_items ADD UNIQUE KEY uq_menu_items_display_code (display_code)',
  'SELECT 1');
PREPARE migration_stmt FROM @sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;
