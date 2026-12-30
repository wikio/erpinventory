-- 021: Shareholder function/role — the shareholders table gains a `function`
-- column (configurable shareholderFunction list: president, general manager,
-- administrator, associate, director, secretary, treasurer, representative),
-- used by the company-minutes shareholder registry and by the CASNOS
-- shareholder manager and declaration editor.
-- For fresh installs the column is already declared in sql/schema.sql;
-- this incremental migration covers databases created before it existed.

ALTER TABLE `shareholders` ADD COLUMN IF NOT EXISTS `function` VARCHAR(100);
