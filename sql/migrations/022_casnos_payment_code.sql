-- 022: CASNOS payment code + name — casnos_payments gains a `reference_code`
-- column holding the unique payment code built from its declaration
-- (CSP document-code mask {DECLARATIONREF}-P{SEQ}, e.g. SARI-CSN26-00007-P00012
-- for payment sequence 00012 of declaration SARI-CSN26-00007) and a `name`
-- column for the optional free payment label ("Acompte T1", "Solde annuel"...).
-- For fresh installs the columns are already declared in sql/schema.sql;
-- this incremental migration covers databases created before they existed.
-- No data backfill is needed here: the application fills reference_code
-- automatically (existing payments are recoded at startup from their
-- internal numeric id) and the MySQL synchronization writes both columns.

ALTER TABLE `casnos_payments` ADD COLUMN IF NOT EXISTS `reference_code` VARCHAR(150) NULL;
ALTER TABLE `casnos_payments` ADD COLUMN IF NOT EXISTS `name` VARCHAR(255) NULL;
SET @sari_idx_exists = (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'casnos_payments' AND INDEX_NAME = 'idx_casnos_payment_code');
SET @sari_idx_sql = IF(@sari_idx_exists = 0, 'CREATE INDEX `idx_casnos_payment_code` ON `casnos_payments` (`reference_code`)', 'SELECT 1');
PREPARE sari_idx_stmt FROM @sari_idx_sql;
EXECUTE sari_idx_stmt;
DEALLOCATE PREPARE sari_idx_stmt;
