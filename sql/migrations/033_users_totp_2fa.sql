-- 033: two-factor authentication (TOTP) columns for MySQL-backed users.
-- Applied automatically at runtime by ensureUsersTable() (external-db.js) and
-- declared here for fresh installs / manual review. Idempotent: each ADD COLUMN
-- is guarded by an information_schema lookup (MySQL 8 / MariaDB).

SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'totp_secret');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `users` ADD COLUMN `totp_secret` VARCHAR(64) NULL AFTER `activation_required`', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;

SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'totp_pending_secret');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `users` ADD COLUMN `totp_pending_secret` VARCHAR(64) NULL AFTER `totp_secret`', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;

SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'totp_enabled');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `users` ADD COLUMN `totp_enabled` BOOLEAN NOT NULL DEFAULT FALSE AFTER `totp_pending_secret`', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;

SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'totp_confirmed_at');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `users` ADD COLUMN `totp_confirmed_at` TIMESTAMP NULL AFTER `totp_enabled`', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;

SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'backup_code_hashes');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `users` ADD COLUMN `backup_code_hashes` JSON NULL AFTER `totp_confirmed_at`', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;
