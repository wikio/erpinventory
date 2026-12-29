-- 019: Company types — configurable company/legal types list (companyTypes store).
-- For fresh installs the table is already declared in sql/schema.sql (`company_types`);
-- this incremental migration covers databases created before company types existed.
-- The store is synced to this table by external-db.js (STORE_TABLES.companyTypes);
-- the reference_code of product lots lives on product_lots (migration 018).
-- Safe to re-run: the table is only created when missing.

CREATE TABLE IF NOT EXISTS `company_types` (`id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, `code` VARCHAR(10), `name_json` JSON NOT NULL, `is_active` BOOLEAN DEFAULT TRUE);
