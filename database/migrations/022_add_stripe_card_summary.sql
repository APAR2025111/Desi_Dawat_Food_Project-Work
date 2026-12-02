-- Store only the card brand and last four digits for paid Stripe orders.
-- These values are provided by Stripe and do not include card numbers or CVCs.
SET @has_stripe_card_brand := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'customer_orders'
    AND column_name = 'stripe_card_brand'
);
SET @sql := IF(@has_stripe_card_brand = 0,
  'ALTER TABLE customer_orders ADD COLUMN stripe_card_brand VARCHAR(32) NULL AFTER stripe_checkout_session_id',
  'SELECT 1');
PREPARE migration_stmt FROM @sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @has_stripe_card_last4 := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'customer_orders'
    AND column_name = 'stripe_card_last4'
);
SET @sql := IF(@has_stripe_card_last4 = 0,
  'ALTER TABLE customer_orders ADD COLUMN stripe_card_last4 CHAR(4) NULL AFTER stripe_card_brand',
  'SELECT 1');
PREPARE migration_stmt FROM @sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;
