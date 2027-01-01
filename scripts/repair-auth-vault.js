'use strict';
/**
 * Vérifie et répare la base des comptes utilisateurs (auth-vault.json).
 *
 * Usage (depuis la racine du projet) :
 *   node scripts/repair-auth-vault.js
 *
 * Le script :
 *   1. affiche les comptes actuellement présents dans la base locale
 *      (identifiant, nom, rôle, démo ou non, actif ou non — aucun mot de
 *      passe n'est affiché ni modifié) ;
 *   2. sauvegarde l'ancien fichier (auth-vault.json.bak-<date>) ;
 *   3. restaure les comptes d'amorçage manquants (administrateur et comptes
 *      éventuels définis dans le fichier d'amorçage). Depuis l'audit de
 *      sécurité (C2), le démarrage du serveur ne ressuscite plus jamais un
 *      compte supprimé : seul cet outil manuel, lancé par un administrateur
 *      local, réinsère les comptes d'amorçage manquants.
 *
 * Les comptes créés manuellement puis réellement absents du fichier ne
 * peuvent pas être ressuscités (leurs mots de passe sont inconnus) : il
 * suffit de les recréer ensuite via « Nouveau compte ». Supprimer un compte dans
 * l'application est définitif et survit aux redémarrages du serveur.
 */
const fs = require('fs');
const path = require('path');
const { AuthVault } = require('../auth-vault');
const { resolveRuntimeFile } = require('../storage-paths');

const root = path.join(__dirname, '..');
// Même chargement d'environnement que server.js (voir scripts/manage-users.js).
try { require('../load-env').loadLocalEnvironment(root); } catch (error) { console.warn(`Environnement local non chargé (${error.message}) — valeurs par défaut utilisées.`); }
function runtimeRoot() {
  if (process.env.SARI_RUNTIME_DIR) return path.resolve(process.env.SARI_RUNTIME_DIR);
  if (process.env.SARI_DATA_ROOT) return path.join(path.resolve(process.env.SARI_DATA_ROOT), 'runtime');
  return path.join(root, '.runtime');
}
const dir = runtimeRoot();
const file = resolveRuntimeFile(root, dir, 'SARI_AUTH_VAULT_FILE', 'auth-vault.json');

function describe(users) {
  if (!users.length) return '  (aucun compte)';
  return users
    .map((u) => `  - ${u.username} (${u.name || '-'}) — rôle : ${u.role || '-'}${u.isDemo ? ' — DÉMO' : ''} — ${u.isActive === false ? 'INACTIF' : 'actif'}`)
    .join('\n');
}

let before = [];
if (fs.existsSync(file)) {
  const backup = `${file}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  try {
    fs.copyFileSync(file, backup);
    console.log(`Sauvegarde de l'ancienne base : ${backup}`);
  } catch (error) {
    console.warn(`Sauvegarde impossible (${error.message}), la réparation continue.`);
  }
  try {
    const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
    before = Array.isArray(stored.users) ? stored.users : [];
  } catch (error) {
    console.log(`Base des comptes illisible : ${file} (${error.message})`);
  }
} else {
  console.log(`Base des comptes absente : ${file} — elle sera recréée depuis les comptes d'amorçage.`);
}
console.log(`\nComptes présents AVANT réparation (${before.length}) :\n${describe(before)}`);

const vault = new AuthVault(root, dir);
// Audit C2 : le serveur ne fusionne PLUS les comptes d'amorçage au démarrage
// (un compte supprimé reste supprimé). Cet outil de réparation est le seul
// endroit où la restauration explicite a lieu, à la demande d'un admin local.
const knownIds = new Set(vault.data.users.map((u) => u.id));
const knownNames = new Set(vault.data.users.map((u) => String(u.username || '').toLowerCase()));
for (const candidate of vault.bootstrapUsers()) {
  if (!knownIds.has(candidate.id) && !knownNames.has(String(candidate.username || '').toLowerCase())) {
    vault.data.users.push(candidate);
  }
}
const after = vault.list();
// Réécrit explicitement la base réparée : indispensable quand le fichier était
// illisible, car le coffre refuse alors volontairement de l'écraser tout seul.
vault.persist();
const restored = after.filter((u) => !before.some((b) => b.id === u.id));
console.log(`\nComptes APRÈS réparation (${after.length}) :\n${describe(after)}`);
if (restored.length) console.log(`\nComptes restaurés : ${restored.map((u) => u.username).join(', ')}`);
else console.log('\nAucun compte manquant : la base était déjà complète.');
console.log('\nRedémarrez le serveur (ou rechargez la page Comptes utilisateurs) pour voir les comptes restaurés.');
