-- 015: comptes de connexion dans la table MySQL `users`
-- La table `users` (schema.sql + legacy_uid de 002) reçoit les colonnes
-- complémentaires alignées sur le coffre auth-vault.json (sel scrypt,
-- courriel, démo, permissions…) afin que le serveur puisse vérifier les
-- connexions directement dans MySQL. Le serveur applique automatiquement
-- ces ALTER au démarrage quand la base externe MySQL est active ; ce
-- fichier sert de référence (et pour les environnements MariaDB/MySQL
-- administrés manuellement).

ALTER TABLE `users` ADD COLUMN IF NOT EXISTS `legacy_uid` VARCHAR(255) NULL UNIQUE AFTER `id`;
ALTER TABLE `users` ADD COLUMN IF NOT EXISTS `password_salt` VARCHAR(64) NULL AFTER `password_hash`;
ALTER TABLE `users` ADD COLUMN IF NOT EXISTS `email` VARCHAR(255) NULL AFTER `display_name`;
ALTER TABLE `users` ADD COLUMN IF NOT EXISTS `description` TEXT NULL AFTER `email`;
ALTER TABLE `users` ADD COLUMN IF NOT EXISTS `employee_id` VARCHAR(255) NULL AFTER `role`;
ALTER TABLE `users` ADD COLUMN IF NOT EXISTS `permission_overrides` JSON NULL AFTER `employee_id`;
ALTER TABLE `users` ADD COLUMN IF NOT EXISTS `is_demo` BOOLEAN NOT NULL DEFAULT FALSE AFTER `is_active`;
ALTER TABLE `users` ADD COLUMN IF NOT EXISTS `activation_required` BOOLEAN NOT NULL DEFAULT FALSE AFTER `is_demo`;
