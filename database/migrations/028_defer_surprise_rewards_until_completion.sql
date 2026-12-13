-- Prevent repeated completion transitions from advancing the reward cycle twice.
ALTER TABLE customer_orders ADD COLUMN surprise_reward_processed_at DATETIME NULL DEFAULT NULL;

-- Preserve historical rewards and avoid retroactive grants to completed orders.
UPDATE customer_orders AS o
LEFT JOIN customer_surprise_rewards AS r ON r.qualifying_order_id = o.order_id
SET o.surprise_reward_processed_at = COALESCE(r.created_at, o.created_at)
WHERE o.order_status = 'completed' OR r.reward_id IS NOT NULL;
