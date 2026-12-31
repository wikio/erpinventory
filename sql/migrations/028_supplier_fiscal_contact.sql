-- 028: supplier fiscal profile + structured contact details — the suppliers
-- table gains dedicated columns for the fiscal identifiers (NIF, trade
-- register number "RC", tax article) and the structured contact block
-- (address, contact person, email, website, phone) previously kept in the
-- single free-text contact_info column. The legacy column is preserved and
-- the full record remains in payload_json; the application synchronization
-- (generic snake_case <-> camelCase mapping) writes these columns, and the
-- server also creates them automatically when missing
-- (ensureMySqlSupplierFiscalContactColumns) so sync works even before this
-- migration is applied. Fresh installs declare the same columns in
-- sql/schema.sql.
-- No data backfill is needed: existing suppliers keep their free-text
-- contact_info and can be completed progressively in the supplier form.

ALTER TABLE `suppliers` ADD COLUMN IF NOT EXISTS `nif` VARCHAR(30) NULL;
ALTER TABLE `suppliers` ADD COLUMN IF NOT EXISTS `trade_register_number` VARCHAR(60) NULL;
ALTER TABLE `suppliers` ADD COLUMN IF NOT EXISTS `tax_article` VARCHAR(80) NULL;
ALTER TABLE `suppliers` ADD COLUMN IF NOT EXISTS `address` VARCHAR(255) NULL;
ALTER TABLE `suppliers` ADD COLUMN IF NOT EXISTS `contact_person` VARCHAR(150) NULL;
ALTER TABLE `suppliers` ADD COLUMN IF NOT EXISTS `email` VARCHAR(255) NULL;
ALTER TABLE `suppliers` ADD COLUMN IF NOT EXISTS `website` VARCHAR(255) NULL;
ALTER TABLE `suppliers` ADD COLUMN IF NOT EXISTS `phone` VARCHAR(60) NULL;
