-- 024: free line designation (HTML) — the normalized line tables gain a
-- `designation_html` column carrying the optional per-line custom
-- designation (item.customDesignationHtml) that replaces the product name
-- on printed documents/PDFs and consultation views.
-- Sales/purchase document headers already sync the full items via
-- items_json where applicable; order_items / purchase_document_items are
-- the normalized reporting copies written by the MySQL synchronization
-- (syncOrderItems / syncPurchaseItems), so the column must exist there too.
-- For fresh installs the column is already declared in sql/schema.sql
-- (order_items) or created by migration 002 then altered here
-- (purchase_document_items). Existing rows simply keep NULL (= product
-- name) until the document is saved again.

ALTER TABLE `order_items` ADD COLUMN IF NOT EXISTS `designation_html` MEDIUMTEXT NULL;
ALTER TABLE `purchase_document_items` ADD COLUMN IF NOT EXISTS `designation_html` MEDIUMTEXT NULL;
