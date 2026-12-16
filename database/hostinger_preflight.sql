-- Read-only schema preflight for a staging copy of Desi Dawat's MySQL database.
-- Select the target database before running this file. It does not change data.
-- Opening-hours and discount columns introduced by migration 001 may appear
-- as MISSING before that migration is applied to staging.
-- About Us tables introduced by migration 003 may also appear as MISSING.
-- Apply migrations in numeric order only after reviewing each MISSING item.

SELECT DATABASE() AS selected_database;

SELECT required.table_name, required.column_name,
       CASE WHEN actual.column_name IS NULL THEN 'MISSING' ELSE 'OK' END AS status
FROM (
    SELECT 'menu_items' AS table_name, 'item_id' AS column_name UNION ALL
    SELECT 'menu_items', 'main_category' UNION ALL
    SELECT 'menu_items', 'subcategory' UNION ALL
    SELECT 'menu_items', 'item_name' UNION ALL
    SELECT 'menu_items', 'quantity_serving' UNION ALL
    SELECT 'menu_items', 'price_eur' UNION ALL
    SELECT 'menu_items', 'short_information' UNION ALL
    SELECT 'menu_items', 'image_url' UNION ALL
    SELECT 'menu_items', 'is_available' UNION ALL
    SELECT 'menu_items', 'display_code' UNION ALL
    SELECT 'menu_items', 'allergen_codes' UNION ALL
    SELECT 'opening_hours', 'day_key' UNION ALL
    SELECT 'opening_hours', 'day_order' UNION ALL
    SELECT 'opening_hours', 'day_fi' UNION ALL
    SELECT 'opening_hours', 'day_en' UNION ALL
    SELECT 'opening_hours', 'open_time' UNION ALL
    SELECT 'opening_hours', 'close_time' UNION ALL
    SELECT 'opening_hours', 'is_closed' UNION ALL
    SELECT 'opening_hours', 'morning_open' UNION ALL
    SELECT 'opening_hours', 'morning_close' UNION ALL
    SELECT 'opening_hours', 'morning_closed' UNION ALL
    SELECT 'opening_hours', 'evening_open' UNION ALL
    SELECT 'opening_hours', 'evening_close' UNION ALL
    SELECT 'opening_hours', 'evening_closed' UNION ALL
    SELECT 'customer_orders', 'order_id' UNION ALL
    SELECT 'customer_orders', 'customer_name' UNION ALL
    SELECT 'customer_orders', 'customer_phone' UNION ALL
    SELECT 'customer_orders', 'customer_id' UNION ALL
    SELECT 'customer_orders', 'order_type' UNION ALL
    SELECT 'customer_orders', 'payment_method' UNION ALL
    SELECT 'customer_orders', 'stripe_card_brand' UNION ALL
    SELECT 'customer_orders', 'stripe_card_last4' UNION ALL
    SELECT 'customer_orders', 'delivery_address' UNION ALL
    SELECT 'customer_orders', 'preferred_date' UNION ALL
    SELECT 'customer_orders', 'surprise_reward_processed_at' UNION ALL
    SELECT 'customer_orders', 'preferred_time' UNION ALL
    SELECT 'customer_orders', 'customer_notes' UNION ALL
    SELECT 'customer_orders', 'delivery_charge' UNION ALL
    SELECT 'customer_orders', 'discount_percent' UNION ALL
    SELECT 'customer_orders', 'discount_amount' UNION ALL
    SELECT 'customer_orders', 'admin_remark' UNION ALL
    SELECT 'customer_orders', 'delivery_distance_km' UNION ALL
    SELECT 'customer_orders', 'total_amount' UNION ALL
    SELECT 'customer_orders', 'payment_status' UNION ALL
    SELECT 'customer_orders', 'stripe_checkout_session_id' UNION ALL
    SELECT 'customer_orders', 'stripe_payment_intent_id' UNION ALL
    SELECT 'customer_orders', 'refunded_amount' UNION ALL
    SELECT 'customer_orders', 'stripe_card_brand' UNION ALL
    SELECT 'customer_orders', 'stripe_card_last4' UNION ALL
    SELECT 'customer_orders', 'order_status' UNION ALL
    SELECT 'customer_orders', 'created_at' UNION ALL
    SELECT 'stripe_checkout_idempotency', 'idempotency_key' UNION ALL
    SELECT 'stripe_checkout_idempotency', 'request_hash' UNION ALL
    SELECT 'stripe_checkout_idempotency', 'response_json' UNION ALL
    SELECT 'stripe_checkout_idempotency', 'created_at' UNION ALL
    SELECT 'stripe_charge_refunds', 'stripe_payment_intent_id' UNION ALL
    SELECT 'stripe_charge_refunds', 'refunded_amount' UNION ALL
    SELECT 'stripe_charge_refunds', 'charge_amount' UNION ALL
    SELECT 'stripe_charge_refunds', 'updated_at' UNION ALL
    SELECT 'customer_order_items', 'order_item_id' UNION ALL
    SELECT 'customer_order_items', 'order_id' UNION ALL
    SELECT 'customer_order_items', 'item_id' UNION ALL
    SELECT 'customer_order_items', 'item_name' UNION ALL
    SELECT 'customer_order_items', 'quantity' UNION ALL
    SELECT 'customer_order_items', 'unit_price' UNION ALL
    SELECT 'customer_order_items', 'line_total' UNION ALL
    SELECT 'inventory_items', 'item_id' UNION ALL
    SELECT 'inventory_items', 'category' UNION ALL
    SELECT 'inventory_items', 'item_name' UNION ALL
    SELECT 'inventory_items', 'item_name_hindi' UNION ALL
    SELECT 'inventory_items', 'item_name_finnish' UNION ALL
    SELECT 'inventory_items', 'rack_number' UNION ALL
    SELECT 'inventory_items', 'item_size' UNION ALL
    SELECT 'inventory_items', 'quantity' UNION ALL
    SELECT 'inventory_items', 'unit' UNION ALL
    SELECT 'inventory_items', 'availability' UNION ALL
    SELECT 'inventory_items', 'expiry_date' UNION ALL
    SELECT 'inventory_items', 'expiry_note' UNION ALL
    SELECT 'inventory_items', 'notes' UNION ALL
    SELECT 'inventory_items', 'store_name' UNION ALL
    SELECT 'inventory_items', 'expiry_batches' UNION ALL
    SELECT 'inventory_items', 'storage_zone' UNION ALL
    SELECT 'about_page_content', 'content_id' UNION ALL
    SELECT 'about_page_content', 'title' UNION ALL
    SELECT 'about_page_content', 'description' UNION ALL
    SELECT 'about_page_media', 'media_id' UNION ALL
    SELECT 'about_page_media', 'media_url' UNION ALL
    SELECT 'about_page_media', 'media_type' UNION ALL
    SELECT 'about_page_media', 'alt_text' UNION ALL
    SELECT 'about_page_media', 'sort_order' UNION ALL
    SELECT 'customers', 'customer_id' UNION ALL
    SELECT 'customers', 'customer_name' UNION ALL
    SELECT 'customers', 'customer_phone' UNION ALL
    SELECT 'customers', 'phone_normalized' UNION ALL
    SELECT 'customers', 'email' UNION ALL
    SELECT 'customers', 'login_email' UNION ALL
    SELECT 'customers', 'password_hash' UNION ALL
    SELECT 'customers', 'is_registered' UNION ALL
    SELECT 'customers', 'signup_offer_used_at' UNION ALL
    SELECT 'customers', 'date_of_birth' UNION ALL
    SELECT 'customers', 'birthday_offer_used_year' UNION ALL
    SELECT 'customers', 'delivery_address' UNION ALL
    SELECT 'customers', 'is_archived' UNION ALL
    SELECT 'business_documents', 'document_id' UNION ALL
    SELECT 'business_documents', 'title' UNION ALL
    SELECT 'business_documents', 'document_type' UNION ALL
    SELECT 'business_documents', 'storage_key' UNION ALL
    SELECT 'business_documents', 'mime_type' UNION ALL
    SELECT 'business_documents', 'source' UNION ALL
    SELECT 'business_documents', 'content_text' UNION ALL
    SELECT 'menu_allergens', 'code' UNION ALL
    SELECT 'menu_allergens', 'name_fi' UNION ALL
    SELECT 'menu_allergens', 'name_en' UNION ALL
    SELECT 'menu_allergens', 'symbol_path' UNION ALL
    SELECT 'menu_allergens', 'display_order' UNION ALL
    SELECT 'surprise_reward_state', 'state_id' UNION ALL
    SELECT 'surprise_reward_state', 'qualifying_order_count' UNION ALL
    SELECT 'surprise_reward_settings', 'settings_id' UNION ALL
    SELECT 'surprise_reward_settings', 'validity_days' UNION ALL
    SELECT 'surprise_reward_settings', 'cycle_config' UNION ALL
    SELECT 'surprise_reward_addon_items', 'item_id' UNION ALL
    SELECT 'customer_surprise_rewards', 'reward_id' UNION ALL
    SELECT 'customer_surprise_rewards', 'customer_id' UNION ALL
    SELECT 'customer_surprise_rewards', 'qualifying_order_id' UNION ALL
    SELECT 'customer_surprise_rewards', 'sequence_position' UNION ALL
    SELECT 'customer_surprise_rewards', 'reward_type' UNION ALL
    SELECT 'customer_surprise_rewards', 'reward_value' UNION ALL
    SELECT 'customer_surprise_rewards', 'addon_item_id' UNION ALL
    SELECT 'customer_surprise_rewards', 'redemption_order_id' UNION ALL
    SELECT 'customer_surprise_rewards', 'expires_at' UNION ALL
    SELECT 'customer_surprise_rewards', 'redeemed_at' UNION ALL
    SELECT 'stripe_offer_reservations', 'order_id' UNION ALL
    SELECT 'stripe_offer_reservations', 'customer_id' UNION ALL
    SELECT 'stripe_offer_reservations', 'offer_type' UNION ALL
    SELECT 'stripe_offer_reservations', 'birthday_offer_year' UNION ALL
    SELECT 'stripe_offer_reservations', 'previous_birthday_offer_year' UNION ALL
    SELECT 'stripe_offer_reservations', 'reward_id' UNION ALL
    SELECT 'stripe_offer_reservations', 'reserved_at' UNION ALL
    SELECT 'stripe_offer_reservations', 'released_at'
) AS required
LEFT JOIN information_schema.columns AS actual
  ON actual.table_schema = DATABASE()
 AND actual.table_name = required.table_name
 AND actual.column_name = required.column_name
ORDER BY required.table_name, required.column_name;

-- Critical unique indexes / foreign keys used by customer and payment flows.
SELECT required.table_name, required.index_name,
       CASE WHEN actual.index_name IS NULL THEN 'MISSING' ELSE 'OK' END AS status
FROM (
    SELECT 'customers' AS table_name, 'uq_customers_phone_normalized' AS index_name UNION ALL
    SELECT 'customers', 'uq_customers_login_email' UNION ALL
    SELECT 'menu_items', 'uq_menu_items_display_code' UNION ALL
    SELECT 'customer_orders', 'idx_customer_orders_customer_id' UNION ALL
    SELECT 'customer_orders', 'uq_customer_orders_stripe_session' UNION ALL
    SELECT 'customer_orders', 'uq_customer_orders_stripe_payment_intent'
) AS required
LEFT JOIN information_schema.statistics AS actual
  ON actual.table_schema = DATABASE()
 AND actual.table_name = required.table_name
 AND actual.index_name = required.index_name
GROUP BY required.table_name, required.index_name, actual.index_name
ORDER BY required.table_name, required.index_name;

-- Stripe lifecycle tables introduced by migration 025.
SELECT required.table_name,
       CASE WHEN actual.table_name IS NULL THEN 'MISSING' ELSE 'OK' END AS status
FROM (
    SELECT 'stripe_checkout_idempotency' AS table_name UNION ALL
    SELECT 'stripe_charge_refunds'
) AS required
LEFT JOIN information_schema.tables AS actual
  ON actual.table_schema = DATABASE()
 AND actual.table_name = required.table_name
ORDER BY required.table_name;
