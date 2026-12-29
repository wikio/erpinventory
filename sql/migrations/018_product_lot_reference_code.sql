-- 018: Product lots — ERP reference code (LOT type) on existing databases.
-- For fresh installs the column is already declared in sql/schema.sql (`product_lots` table);
-- this incremental migration covers databases created before LOT reference codes.
-- The reference itself is generated from the configurable LOT mask
-- (Paramètres → Types de documents & numérotation, ex. SARI-LOT{YY}-{SEQ}).
-- Safe to re-run: the column is only added when missing.

ALTER TABLE `product_lots` ADD COLUMN IF NOT EXISTS `reference_code` VARCHAR(150) NULL UNIQUE AFTER `id`;
