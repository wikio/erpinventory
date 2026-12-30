-- 023: CNAS payment code + name — cnas_payments gains a `reference_code`
-- column holding the unique payment code built from its declaration
-- (CNP document-code mask {DECLARATIONREF}-P{SEQ}, e.g. SARI-CNS26-00007-P00012
-- for payment sequence 00012 of declaration SARI-CNS26-00007) and a `name`
-- column for the optional free payment label ("1er trimestre", "Régularisation"...).
-- For fresh installs the columns are already declared in sql/schema.sql;
-- this incremental migration covers databases created before they existed.
-- No data backfill is needed here: the application fills reference_code
-- automatically (existing payments are recoded at startup from their
-- internal numeric id) and the MySQL synchronization writes both columns.

ALTER TABLE `cnas_payments` ADD COLUMN IF NOT EXISTS `reference_code` VARCHAR(150) NULL;
ALTER TABLE `cnas_payments` ADD COLUMN IF NOT EXISTS `name` VARCHAR(255) NULL;
SET @sari_idx_exists = (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cnas_payments' AND INDEX_NAME = 'idx_cnas_payment_code');
SET @sari_idx_sql = IF(@sari_idx_exists = 0, 'CREATE INDEX `idx_cnas_payment_code` ON `cnas_payments` (`reference_code`)', 'SELECT 1');
PREPARE sari_idx_stmt FROM @sari_idx_sql;
EXECUTE sari_idx_stmt;
DEALLOCATE PREPARE sari_idx_stmt;
