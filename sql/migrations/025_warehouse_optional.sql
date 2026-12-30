-- 025: warehouse optional on products/orders — the product form allows an
-- empty warehouse, but the canonical schema declared warehouse_id NOT NULL,
-- so the MySQL sync rejected those records ("Column 'warehouse_id' cannot
-- be null") and they never left IndexedDB. The columns become nullable;
-- existing foreign keys still apply whenever a value is provided.
-- Fresh installs already declare them nullable in sql/schema.sql.

ALTER TABLE `products` MODIFY COLUMN `warehouse_id` BIGINT UNSIGNED NULL;
ALTER TABLE `orders` MODIFY COLUMN `warehouse_id` BIGINT UNSIGNED NULL;
