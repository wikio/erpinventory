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

ALTER TABLE `casnos_payments` ADD COLUMN `reference_code` VARCHAR(150) NULL;
ALTER TABLE `casnos_payments` ADD COLUMN `name` VARCHAR(255) NULL;
CREATE INDEX `idx_casnos_payment_code` ON `casnos_payments` (`reference_code`);
