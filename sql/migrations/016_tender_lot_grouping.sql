-- 016: regroupement des consultations par appel d'offre (lots)
-- Chaque consultation (ligne de `tenders`) représente un lot d'un appel d'offre
-- parent identifié par `tender_code` + `issuing_organization`. Le serveur ajoute
-- aussi ces colonnes automatiquement lors d'une migration MySQL de `tenders`
-- (ensureMySqlTenderLotColumns) : ce fichier sert pour les bases existantes
-- administrées via `npm run db:migrate` (ou directement dans HeidiSQL).
-- Les valeurs sont alimentées quand chaque consultation est enregistrée dans
-- l'application (Code AO parent / N° du lot / Intitulé du lot du formulaire).

ALTER TABLE `tenders` ADD COLUMN IF NOT EXISTS `tender_code` VARCHAR(100) NULL COMMENT 'Parent tender code shared by all lots of the same consultation' AFTER `issuing_organization`;
ALTER TABLE `tenders` ADD COLUMN IF NOT EXISTS `lot_number` VARCHAR(50) NULL COMMENT 'Lot number within the parent tender' AFTER `tender_code`;
ALTER TABLE `tenders` ADD COLUMN IF NOT EXISTS `lot_label` VARCHAR(255) NULL COMMENT 'Human-readable lot label' AFTER `lot_number`;

SET @sari_idx_exists = (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tenders' AND INDEX_NAME = 'idx_tender_parent_group');
SET @sari_idx_sql = IF(@sari_idx_exists = 0, 'CREATE INDEX `idx_tender_parent_group` ON `tenders` (`tender_code`, `issuing_organization`)', 'SELECT 1');
PREPARE sari_idx_stmt FROM @sari_idx_sql;
EXECUTE sari_idx_stmt;
DEALLOCATE PREPARE sari_idx_stmt;
SET @sari_idx_exists = (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tenders' AND INDEX_NAME = 'idx_tender_lot');
SET @sari_idx_sql = IF(@sari_idx_exists = 0, 'CREATE INDEX `idx_tender_lot` ON `tenders` (`tender_code`, `lot_number`)', 'SELECT 1');
PREPARE sari_idx_stmt FROM @sari_idx_sql;
EXECUTE sari_idx_stmt;
DEALLOCATE PREPARE sari_idx_stmt;
