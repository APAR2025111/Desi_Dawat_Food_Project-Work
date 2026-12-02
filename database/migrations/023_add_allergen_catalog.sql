CREATE TABLE IF NOT EXISTS menu_allergens (
  code VARCHAR(4) NOT NULL PRIMARY KEY,
  name_fi VARCHAR(255) NOT NULL,
  name_en VARCHAR(255) NOT NULL,
  symbol_path VARCHAR(255) NOT NULL,
  display_order TINYINT UNSIGNED NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO menu_allergens (code, name_fi, name_en, symbol_path, display_order) VALUES
  ('A1', 'Gluteenia sisältävät viljat', 'Cereals containing gluten', '/images/allergen-icons/A1-gluten-cereals.png', 1),
  ('A2', 'Maapähkinät ja maapähkinätuotteet', 'Peanuts and peanut products', '/images/allergen-icons/A2-peanuts.png', 2),
  ('A3', 'Soijapavut ja soijapaputuotteet', 'Soybeans and soybean products', '/images/allergen-icons/A3-soybeans.png', 3),
  ('A4', 'Maito ja maitotuotteet (laktoosi mukaan lukien)', 'Milk and milk products (including lactose)', '/images/allergen-icons/A4-milk.png', 4),
  ('A5', 'Pähkinät ja pähkinätuotteet', 'Nuts and nut products', '/images/allergen-icons/A5-nuts.png', 5),
  ('A6', 'Sinappi ja sinappituotteet', 'Mustard and mustard products', '/images/allergen-icons/A6-mustard.png', 6),
  ('A7', 'Selleri ja sellerituotteet', 'Celery and celery products', '/images/allergen-icons/A7-celery.png', 7),
  ('A8', 'Seesaminsiemenet ja seesaminsiementuotteet', 'Sesame seeds and sesame seed products', '/images/allergen-icons/A8-sesame.png', 8),
  ('A9', 'Rikkidioksidi ja sulfiitit (yli 10 mg/kg tai 10 mg/l kokonaisrikkidioksidina)', 'Sulphur dioxide and sulphites (above 10 mg/kg or 10 mg/l as total sulphur dioxide)', '/images/allergen-icons/A9-sulphites.png', 9),
  ('A10', 'Lupiinit ja lupiinituotteet', 'Lupin and lupin products', '/images/allergen-icons/A10-lupin.png', 10)
ON DUPLICATE KEY UPDATE
  name_fi = VALUES(name_fi),
  name_en = VALUES(name_en),
  symbol_path = VALUES(symbol_path),
  display_order = VALUES(display_order);
