-- Track Stripe Checkout state and identify each session for signed webhooks.
-- Existing orders keep their current payment_status and have no Stripe session.
SET @has_payment_status := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'customer_orders'
    AND column_name = 'payment_status'
);
SET @sql := IF(@has_payment_status = 0,
  'ALTER TABLE customer_orders ADD COLUMN payment_status ENUM(''pending'',''paid'',''failed'',''expired'') NOT NULL DEFAULT ''pending'' AFTER total_amount',
  'ALTER TABLE customer_orders MODIFY COLUMN payment_status ENUM(''pending'',''paid'',''failed'',''expired'') NOT NULL DEFAULT ''pending''');
PREPARE migration_stmt FROM @sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @has_stripe_session := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'customer_orders'
    AND column_name = 'stripe_checkout_session_id'
);
SET @sql := IF(@has_stripe_session = 0,
  'ALTER TABLE customer_orders ADD COLUMN stripe_checkout_session_id VARCHAR(255) NULL AFTER payment_status',
  'SELECT 1');
PREPARE migration_stmt FROM @sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @has_stripe_index := (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'customer_orders'
    AND index_name = 'uq_customer_orders_stripe_session'
);
SET @sql := IF(@has_stripe_index = 0,
  'CREATE UNIQUE INDEX uq_customer_orders_stripe_session ON customer_orders (stripe_checkout_session_id)',
  'SELECT 1');
PREPARE migration_stmt FROM @sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;
