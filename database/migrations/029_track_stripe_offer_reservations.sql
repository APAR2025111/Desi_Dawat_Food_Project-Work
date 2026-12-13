-- Record exactly which offer belongs to each pending Stripe checkout.
-- Historical offer ownership is deliberately not inferred from discount amounts.
CREATE TABLE stripe_offer_reservations (
  order_id INT NOT NULL PRIMARY KEY,
  customer_id BIGINT UNSIGNED NOT NULL,
  offer_type ENUM('signup','birthday','surprise') NOT NULL,
  birthday_offer_year SMALLINT UNSIGNED NULL,
  previous_birthday_offer_year SMALLINT UNSIGNED NULL,
  reward_id BIGINT UNSIGNED NULL,
  reserved_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  released_at DATETIME NULL,
  CONSTRAINT fk_stripe_offer_order FOREIGN KEY (order_id) REFERENCES customer_orders(order_id) ON DELETE CASCADE,
  CONSTRAINT fk_stripe_offer_customer FOREIGN KEY (customer_id) REFERENCES customers(customer_id) ON DELETE CASCADE,
  CONSTRAINT fk_stripe_offer_reward FOREIGN KEY (reward_id) REFERENCES customer_surprise_rewards(reward_id) ON DELETE SET NULL
);
