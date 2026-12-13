-- Only reminder/recovery metadata. No changes to existing orders or inventory.
CREATE TABLE IF NOT EXISTS customer_password_resets (
 token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 customer_id BIGINT UNSIGNED NOT NULL,
 expires_at DATETIME(3) NOT NULL,
 consumed_at DATETIME(3) NULL,
 INDEX idx_reset_customer (customer_id), INDEX idx_reset_expiry (expires_at)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS customer_session_security (
 customer_id BIGINT UNSIGNED PRIMARY KEY,
 password_tag CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS reminder_request_limits (
 limit_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 window_id BIGINT NOT NULL, attempts INT UNSIGNED NOT NULL,
 INDEX idx_reminder_limit_window (window_id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS reminder_nonces (
 nonce CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 expires_at DATETIME NOT NULL, INDEX idx_reminder_nonce_expiry (expires_at)
) ENGINE=InnoDB;
