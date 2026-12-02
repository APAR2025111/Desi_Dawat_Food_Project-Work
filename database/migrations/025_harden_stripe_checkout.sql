-- Record Stripe checkout retries and reflect refunds reported by Stripe.
CREATE TABLE IF NOT EXISTS stripe_checkout_idempotency (
  idempotency_key CHAR(36) NOT NULL PRIMARY KEY,
  request_hash CHAR(64) NOT NULL,
  response_json JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS stripe_charge_refunds (
  stripe_payment_intent_id VARCHAR(255) NOT NULL PRIMARY KEY,
  refunded_amount DECIMAL(10,2) NOT NULL,
  charge_amount DECIMAL(10,2) NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

ALTER TABLE customer_orders
  MODIFY COLUMN payment_status ENUM('pending','paid','failed','expired','partially_refunded','refunded') NOT NULL DEFAULT 'pending';

SET @has_stripe_payment_intent := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'customer_orders'
    AND column_name = 'stripe_payment_intent_id'
);
SET @sql := IF(@has_stripe_payment_intent = 0,
  'ALTER TABLE customer_orders ADD COLUMN stripe_payment_intent_id VARCHAR(255) NULL AFTER stripe_checkout_session_id',
  'SELECT 1');
PREPARE migration_stmt FROM @sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @has_refunded_amount := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'customer_orders'
    AND column_name = 'refunded_amount'
);
SET @sql := IF(@has_refunded_amount = 0,
  'ALTER TABLE customer_orders ADD COLUMN refunded_amount DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER stripe_payment_intent_id',
  'SELECT 1');
PREPARE migration_stmt FROM @sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @has_stripe_payment_intent_index := (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'customer_orders'
    AND index_name = 'uq_customer_orders_stripe_payment_intent'
);
SET @sql := IF(@has_stripe_payment_intent_index = 0,
  'CREATE UNIQUE INDEX uq_customer_orders_stripe_payment_intent ON customer_orders (stripe_payment_intent_id)',
  'SELECT 1');
PREPARE migration_stmt FROM @sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;
