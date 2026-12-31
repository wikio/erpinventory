-- 029: customer structured contact details — the customers table gains
-- dedicated columns for the contact person, phone number and website,
-- previously kept in the single free-text contact_info column ("Coordonnées
-- / Adresse Complète"). The legacy column is preserved and the full record
-- remains in payload_json; the application synchronization (generic
-- snake_case <-> camelCase mapping) writes these columns, and the server
-- also creates them automatically when missing
-- (ensureMySqlCustomerContactColumns) so sync works even before this
-- migration is applied. Fresh installs declare the same columns in
-- sql/schema.sql.
-- No data backfill is needed: existing customers keep their free-text
-- contact_info and can be completed progressively in the customer form.

ALTER TABLE `customers` ADD COLUMN IF NOT EXISTS `contact_person` VARCHAR(150) NULL;
ALTER TABLE `customers` ADD COLUMN IF NOT EXISTS `phone` VARCHAR(60) NULL;
ALTER TABLE `customers` ADD COLUMN IF NOT EXISTS `website` VARCHAR(255) NULL;
