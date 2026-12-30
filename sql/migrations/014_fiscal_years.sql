-- Fiscal years: logical separation of commercial/financial pieces by year.
-- One database; every piece carries fiscal_year_id + fiscal_year_code, and
-- orders/purchase documents carry a per-(type, fiscal year) fiscal_sequence.
-- The application (IndexedDB v22 / external sync payload_json) is authoritative;
-- these normalized columns mirror the same fields for SQL reporting.

CREATE TABLE IF NOT EXISTS `fiscal_years` (
  `id` VARCHAR(64) NOT NULL PRIMARY KEY,
  `code` VARCHAR(16) NOT NULL,
  `name` VARCHAR(128) NULL,
  `start_date` DATE NOT NULL,
  `end_date` DATE NOT NULL,
  `status` VARCHAR(24) NOT NULL DEFAULT 'open',
  `currency` VARCHAR(10) NOT NULL DEFAULT 'DZD',
  `previous_fiscal_year_id` VARCHAR(64) NULL,
  `opened_at` TIMESTAMP NULL,
  `opened_by` VARCHAR(64) NULL,
  `closed_at` TIMESTAMP NULL,
  `closed_by` VARCHAR(128) NULL,
  `reopen_reason` VARCHAR(512) NULL,
  `history_json` JSON NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_fiscal_year_code` (`code`),
  INDEX `idx_fiscal_year_range` (`start_date`, `end_date`),
  INDEX `idx_fiscal_year_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fiscal_year_reports` (
  `id` VARCHAR(191) NOT NULL PRIMARY KEY,
  `fiscal_year_id` VARCHAR(64) NOT NULL,
  `fiscal_year_code` VARCHAR(16) NOT NULL,
  `version` INT NOT NULL DEFAULT 1,
  `kind` VARCHAR(32) NOT NULL DEFAULT 'annual',
  `status_at_generation` VARCHAR(24) NULL,
  `generated_at` TIMESTAMP NULL,
  `generated_by` VARCHAR(128) NULL,
  `generated_by_id` VARCHAR(64) NULL,
  `summary_json` JSON NULL,
  `controls_json` JSON NULL,
  `carry_forward_json` JSON NULL,
  `bilan_tax_record_id` VARCHAR(191) NULL,
  `integrity_hash` VARCHAR(64) NULL,
  INDEX `idx_fiscal_report_year` (`fiscal_year_id`, `version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `orders` ADD COLUMN IF NOT EXISTS `fiscal_year_id` VARCHAR(64) NULL;
ALTER TABLE `orders` ADD COLUMN IF NOT EXISTS `fiscal_year_code` VARCHAR(16) NULL;
ALTER TABLE `orders` ADD COLUMN IF NOT EXISTS `fiscal_sequence` INT UNSIGNED NULL;
ALTER TABLE `purchase_documents` ADD COLUMN IF NOT EXISTS `fiscal_year_id` VARCHAR(64) NULL;
ALTER TABLE `purchase_documents` ADD COLUMN IF NOT EXISTS `fiscal_year_code` VARCHAR(16) NULL;
ALTER TABLE `purchase_documents` ADD COLUMN IF NOT EXISTS `fiscal_sequence` INT UNSIGNED NULL;
ALTER TABLE `stock_movements` ADD COLUMN IF NOT EXISTS `fiscal_year_id` VARCHAR(64) NULL;
ALTER TABLE `inventory_counts` ADD COLUMN IF NOT EXISTS `fiscal_year_id` VARCHAR(64) NULL;
ALTER TABLE `payment_transactions` ADD COLUMN IF NOT EXISTS `fiscal_year_id` VARCHAR(64) NULL;
ALTER TABLE `tax_records` ADD COLUMN IF NOT EXISTS `fiscal_year_id` VARCHAR(64) NULL;
ALTER TABLE `payslips` ADD COLUMN IF NOT EXISTS `fiscal_year_id` VARCHAR(64) NULL;
ALTER TABLE `g50_payments` ADD COLUMN IF NOT EXISTS `fiscal_year_id` VARCHAR(64) NULL;
ALTER TABLE `cnas_declarations` ADD COLUMN IF NOT EXISTS `fiscal_year_id` VARCHAR(64) NULL;
ALTER TABLE `casnos_declarations` ADD COLUMN IF NOT EXISTS `fiscal_year_id` VARCHAR(64) NULL;

SET @sari_idx_exists = (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND INDEX_NAME = 'idx_orders_fiscal_year');
SET @sari_idx_sql = IF(@sari_idx_exists = 0, 'CREATE INDEX `idx_orders_fiscal_year` ON `orders` (`fiscal_year_id`, `fiscal_sequence`)', 'SELECT 1');
PREPARE sari_idx_stmt FROM @sari_idx_sql;
EXECUTE sari_idx_stmt;
DEALLOCATE PREPARE sari_idx_stmt;
SET @sari_idx_exists = (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'purchase_documents' AND INDEX_NAME = 'idx_purchase_docs_fiscal_year');
SET @sari_idx_sql = IF(@sari_idx_exists = 0, 'CREATE INDEX `idx_purchase_docs_fiscal_year` ON `purchase_documents` (`fiscal_year_id`, `document_type`, `fiscal_sequence`)', 'SELECT 1');
PREPARE sari_idx_stmt FROM @sari_idx_sql;
EXECUTE sari_idx_stmt;
DEALLOCATE PREPARE sari_idx_stmt;
SET @sari_idx_exists = (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tax_records' AND INDEX_NAME = 'idx_tax_records_fiscal_year');
SET @sari_idx_sql = IF(@sari_idx_exists = 0, 'CREATE INDEX `idx_tax_records_fiscal_year` ON `tax_records` (`fiscal_year_id`, `type`)', 'SELECT 1');
PREPARE sari_idx_stmt FROM @sari_idx_sql;
EXECUTE sari_idx_stmt;
DEALLOCATE PREPARE sari_idx_stmt;
SET @sari_idx_exists = (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payslips' AND INDEX_NAME = 'idx_payslips_fiscal_year');
SET @sari_idx_sql = IF(@sari_idx_exists = 0, 'CREATE INDEX `idx_payslips_fiscal_year` ON `payslips` (`fiscal_year_id`, `period`)', 'SELECT 1');
PREPARE sari_idx_stmt FROM @sari_idx_sql;
EXECUTE sari_idx_stmt;
DEALLOCATE PREPARE sari_idx_stmt;
