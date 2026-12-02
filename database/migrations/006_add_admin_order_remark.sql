-- Add a separate editable admin remark that appears on receipts and reports.
SET @has_admin_remark := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'customer_orders'
    AND column_name = 'admin_remark'
);
SET @sql := IF(@has_admin_remark = 0,
  'ALTER TABLE customer_orders ADD COLUMN admin_remark TEXT NULL',
  'SELECT 1');
PREPARE migration_stmt FROM @sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;
