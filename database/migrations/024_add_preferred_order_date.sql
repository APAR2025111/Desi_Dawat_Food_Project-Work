-- Store the requested pickup or delivery date separately from the time.
SET @has_preferred_date := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'customer_orders'
    AND column_name = 'preferred_date'
);
SET @sql := IF(@has_preferred_date = 0,
  'ALTER TABLE customer_orders ADD COLUMN preferred_date DATE NULL AFTER delivery_address',
  'SELECT 1');
PREPARE migration_stmt FROM @sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;
