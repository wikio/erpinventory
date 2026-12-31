-- 030: customer fiscal profile + email — mirroring the supplier fiscal
-- fields (028), the customers table gains dedicated columns for the fiscal
-- identifiers (NIF, trade register number "RC", tax article) and the email
-- address, previously kept in the single free-text tax_id / contact_info
-- columns. The legacy columns are preserved and the full record remains in
-- payload_json; the application synchronization (generic snake_case <->
-- camelCase mapping) writes these columns, and the server also creates
-- them automatically when missing (ensureMySqlCustomerFiscalEmailColumns)
-- so sync works even before this migration is applied. Fresh installs
-- declare the same columns in sql/schema.sql.
-- No data backfill is needed: existing customers keep their free-text
-- tax_id / contact_info and can be completed progressively in the form.

ALTER TABLE `customers` ADD COLUMN IF NOT EXISTS `nif` VARCHAR(30) NULL;
ALTER TABLE `customers` ADD COLUMN IF NOT EXISTS `trade_register_number` VARCHAR(60) NULL;
ALTER TABLE `customers` ADD COLUMN IF NOT EXISTS `tax_article` VARCHAR(80) NULL;
ALTER TABLE `customers` ADD COLUMN IF NOT EXISTS `email` VARCHAR(255) NULL;
