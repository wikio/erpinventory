-- 034: columns written as NULL by the external sync when the source value is
-- empty or unresolved must accept NULL (see sync-diagnostics.log analysis:
-- settings.bank_rib, shipments.supplier_id, bank_accounts.bank_id and
-- product_lots.product_id repeatedly failed with "Column ... cannot be null").
-- The full record stays available in payload_json; foreign keys are still
-- enforced whenever a value is present.
ALTER TABLE `app_settings` MODIFY `bank_rib` VARCHAR(200) NULL DEFAULT 'BNA Agence 001 - RIB 00100161609876543209';
ALTER TABLE `shipments` MODIFY `supplier_id` BIGINT UNSIGNED NULL;
ALTER TABLE `bank_accounts` MODIFY `bank_id` BIGINT UNSIGNED NULL;
ALTER TABLE `product_lots` MODIFY `product_id` BIGINT UNSIGNED NULL;
