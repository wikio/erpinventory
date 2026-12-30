-- 027: optional product on sales order lines — when the referenced product
-- cannot be resolved in MySQL (deleted from the catalog, legacy seed order,
-- or not yet backfilled), syncOrderItems now keeps the line with
-- product_id NULL (name/qty/prices are denormalized, full record remains in
-- orders.payload_json) instead of rolling back the whole order and leaving
-- its queue items failing forever ("Order item product not found").
-- The FK still applies whenever a product_id is provided.
-- Fresh installs already declare the column nullable in sql/schema.sql.

ALTER TABLE `order_items` MODIFY COLUMN `product_id` BIGINT UNSIGNED NULL;
