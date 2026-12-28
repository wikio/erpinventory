-- 017: Import/Export — per-shipment tasklist + dated workflow history (existing databases).
-- For fresh installs these columns are already declared in sql/schema.sql (`shipments` table);
-- this incremental migration covers databases created before tasklist/workflow support.
-- Safe to re-run: columns are only added when missing.
--
-- tasks_json            : [{ id, title, notes, date, done, createdAt, updatedAt }]
-- workflow_history_json : [{ id, at, kind, label, detail }]

ALTER TABLE `shipments` ADD COLUMN IF NOT EXISTS `tasks_json` JSON NULL COMMENT 'Tasklist per shipment (title, notes, date, done state)' AFTER `documents_json`;
ALTER TABLE `shipments` ADD COLUMN IF NOT EXISTS `workflow_history_json` JSON NULL COMMENT 'Dated workflow history (creation, status/type changes, task actions)' AFTER `tasks_json`;
