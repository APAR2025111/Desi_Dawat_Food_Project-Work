-- Optional shop or supplier name for inventory traceability.
ALTER TABLE inventory_items ADD COLUMN store_name VARCHAR(200) NULL DEFAULT NULL;
