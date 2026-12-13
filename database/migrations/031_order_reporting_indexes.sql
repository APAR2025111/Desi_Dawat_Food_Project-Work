CREATE INDEX idx_orders_created_id ON customer_orders (created_at, order_id);
CREATE INDEX idx_orders_status_created ON customer_orders (order_status, created_at);
