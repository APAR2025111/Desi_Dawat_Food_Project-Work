-- Immutable correction copies; original Stripe order and payment stay unchanged.
CREATE TABLE IF NOT EXISTS paid_receipt_corrections (
 correction_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 order_id BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 admin_name VARCHAR(120) NOT NULL,
 reason VARCHAR(1000) NOT NULL,
 original_snapshot LONGTEXT NOT NULL,
 corrected_snapshot LONGTEXT NOT NULL,
 original_amount DECIMAL(12,2) NOT NULL,
 net_paid_amount DECIMAL(12,2) NOT NULL,
 corrected_amount DECIMAL(12,2) NOT NULL,
 balance_due DECIMAL(12,2) NOT NULL,
 INDEX idx_correction_order (order_id, correction_id)
) ENGINE=InnoDB;
