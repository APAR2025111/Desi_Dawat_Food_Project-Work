-- Allow Stripe Checkout orders while preserving existing payment methods.
-- This is a widening change: existing values remain valid and no rows are removed.
ALTER TABLE customer_orders
  MODIFY COLUMN payment_method VARCHAR(50) NOT NULL;
