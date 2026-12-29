-- 020: CNAS/CASNOS declaration history — every create/update/delete of a
-- declaration appends a dated snapshot (cnasDeclarationHistory /
-- casnosDeclarationHistory stores), so the history tabs keep ALL changes,
-- not only the latest version of each declaration.
-- For fresh installs the tables are already declared in sql/schema.sql;
-- this incremental migration covers databases created before declaration
-- history existed. Safe to re-run: tables are only created when missing.
-- declaration_uid stores the legacy (string) id of the declaration, like
-- cnas_payments / casnos_payments. snapshot_json holds the full record copy;
-- payload_json keeps the complete history entry for round-trip fidelity.

CREATE TABLE IF NOT EXISTS `cnas_declaration_history` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY, `legacy_uid` VARCHAR(255) UNIQUE,
  `reference_code` VARCHAR(150), `declaration_uid` VARCHAR(255) NOT NULL,
  `action` VARCHAR(32), `changed_at` DATETIME,
  `period` VARCHAR(30), `status` VARCHAR(32), `amount_due` DECIMAL(18,2) DEFAULT 0,
  `snapshot_json` JSON, `payload_json` JSON,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP, `updated_at` TIMESTAMP NULL,
  INDEX `idx_cnas_declaration_history` (`declaration_uid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `casnos_declaration_history` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY, `legacy_uid` VARCHAR(255) UNIQUE,
  `reference_code` VARCHAR(150), `declaration_uid` VARCHAR(255) NOT NULL,
  `action` VARCHAR(32), `changed_at` DATETIME,
  `period` VARCHAR(30), `status` VARCHAR(32), `amount_due` DECIMAL(18,2) DEFAULT 0,
  `snapshot_json` JSON, `payload_json` JSON,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP, `updated_at` TIMESTAMP NULL,
  INDEX `idx_casnos_declaration_history` (`declaration_uid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
