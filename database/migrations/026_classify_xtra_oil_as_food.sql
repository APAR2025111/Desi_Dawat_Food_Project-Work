-- Xtra Oil is a kitchen food ingredient and belongs under Food Items.
UPDATE inventory_items
SET category = 'food'
WHERE LOWER(TRIM(item_name)) = 'xtra oil'
  AND category <> 'food';
