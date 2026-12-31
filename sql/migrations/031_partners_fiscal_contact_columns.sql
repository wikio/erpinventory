-- 031: consolidated fiscal/contact columns for suppliers AND customers --
-- Brings both partner tables up to date with the structured fiscal profile
-- (NIF, trade register number "RC", tax article) and contact block
-- (address, contact person, email, website, phone): suppliers 028 +
-- customers 029/030 in a single idempotent pass. Every statement is
-- guarded by an information_schema.COLUMNS lookup, so the script is safe
-- to run whether or not migrations 028-030 (or the trailing ALTERs of
-- sql/schema.sql) were already applied, on MySQL 8 and MariaDB alike.
-- The application synchronization also creates these columns automatically
-- when missing (ensureMySqlSupplierFiscalContactColumns /
-- ensureMySqlCustomerContactColumns / ensureMySqlCustomerFiscalEmailColumns).
-- Fresh installs declare the same columns in the CREATE TABLE definitions
-- of sql/schema.sql. Legacy free-text columns (contact_info, tax_id) are
-- preserved untouched.

-- suppliers
SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'suppliers' AND COLUMN_NAME = 'nif');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `suppliers` ADD COLUMN `nif` VARCHAR(30) NULL', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;
SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'suppliers' AND COLUMN_NAME = 'trade_register_number');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `suppliers` ADD COLUMN `trade_register_number` VARCHAR(60) NULL', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;
SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'suppliers' AND COLUMN_NAME = 'tax_article');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `suppliers` ADD COLUMN `tax_article` VARCHAR(80) NULL', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;
SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'suppliers' AND COLUMN_NAME = 'address');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `suppliers` ADD COLUMN `address` VARCHAR(255) NULL', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;
SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'suppliers' AND COLUMN_NAME = 'contact_person');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `suppliers` ADD COLUMN `contact_person` VARCHAR(150) NULL', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;
SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'suppliers' AND COLUMN_NAME = 'email');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `suppliers` ADD COLUMN `email` VARCHAR(255) NULL', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;
SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'suppliers' AND COLUMN_NAME = 'website');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `suppliers` ADD COLUMN `website` VARCHAR(255) NULL', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;
SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'suppliers' AND COLUMN_NAME = 'phone');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `suppliers` ADD COLUMN `phone` VARCHAR(60) NULL', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;

-- customers
SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'customers' AND COLUMN_NAME = 'contact_person');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `customers` ADD COLUMN `contact_person` VARCHAR(150) NULL', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;
SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'customers' AND COLUMN_NAME = 'phone');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `customers` ADD COLUMN `phone` VARCHAR(60) NULL', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;
SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'customers' AND COLUMN_NAME = 'website');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `customers` ADD COLUMN `website` VARCHAR(255) NULL', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;
SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'customers' AND COLUMN_NAME = 'nif');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `customers` ADD COLUMN `nif` VARCHAR(30) NULL', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;
SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'customers' AND COLUMN_NAME = 'trade_register_number');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `customers` ADD COLUMN `trade_register_number` VARCHAR(60) NULL', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;
SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'customers' AND COLUMN_NAME = 'tax_article');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `customers` ADD COLUMN `tax_article` VARCHAR(80) NULL', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;
SET @sari_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'customers' AND COLUMN_NAME = 'email');
SET @sari_col_sql = IF(@sari_col_exists = 0, 'ALTER TABLE `customers` ADD COLUMN `email` VARCHAR(255) NULL', 'SELECT 1');
PREPARE sari_col_stmt FROM @sari_col_sql;
EXECUTE sari_col_stmt;
DEALLOCATE PREPARE sari_col_stmt;
