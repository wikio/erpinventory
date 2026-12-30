-- 026: optional customer references — resolveMySqlForeignId returns NULL when
-- the referenced customer is not (yet) present in MySQL, which violated
-- orders.customer_id NOT NULL and poisoned the sync queue forever (orders
-- whose customer was created during an inactive-sync period, or legacy
-- customers lacking type/wilaya). The full records remain in payload_json;
-- only the normalized reporting columns become nullable. Existing foreign
-- keys still apply whenever a value is provided.
-- Fresh installs already declare these columns nullable in sql/schema.sql.

ALTER TABLE `orders` MODIFY COLUMN `customer_id` BIGINT UNSIGNED NULL;
ALTER TABLE `customers` MODIFY COLUMN `type` VARCHAR(64) NULL COMMENT 'public_hospital, private_clinic, pharmacy, government, wholesaler';
ALTER TABLE `customers` MODIFY COLUMN `wilaya` VARCHAR(10) NULL COMMENT 'Algerian Wilaya Code (01-58)';
