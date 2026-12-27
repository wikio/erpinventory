'use strict';
/**
 * Gestion définitive des comptes utilisateurs dans la base locale
 * (.runtime/auth-vault.json), sans avoir besoin d'être connecté.
 *
 * Usage (depuis la racine du projet) :
 *   node scripts/manage-users.js list
 *   node scripts/manage-users.js create <identifiant> [mot de passe] [rôle] [nom affiché]
 *   node scripts/manage-users.js reset-password <identifiant> [nouveau mot de passe]
 *   node scripts/manage-users.js activate <identifiant>
 *   node scripts/manage-users.js deactivate <identifiant>
 *
 * Rôles connus : admin, inventory, import_export, tenders, sales, readonly.
 * Sans le mot de passe en argument, il est demandé de façon masquée.
 * Les comptes créés ici sont permanents (ils ne dépendent pas du réglage
 * « comptes démo ») et utilisables immédiatement : le serveur relit la base
 * à chaque connexion, aucun redémarrage n'est requis. Une sauvegarde
 * horodatée (.bak) est écrite avant chaque modification. Aucun mot de
 * passe n'est jamais affiché.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');
const { AuthVault } = require('../auth-vault');
const { resolveRuntimeFile } = require('../storage-paths');

const root = path.join(__dirname, '..');
// Même chargement d'environnement que server.js : si .env définit
// SARI_RUNTIME_DIR/SARI_DATA_ROOT, le script modifie la MÊME base que le serveur.
try { require('../load-env').loadLocalEnvironment(root); } catch (error) { console.warn(`Environnement local non chargé (${error.message}) — valeurs par défaut utilisées.`); }
const KNOWN_ROLES = ['admin', 'inventory', 'import_export', 'tenders', 'sales', 'readonly'];

function runtimeRoot() {
  if (process.env.SARI_RUNTIME_DIR) return path.resolve(process.env.SARI_RUNTIME_DIR);
  if (process.env.SARI_DATA_ROOT) return path.join(path.resolve(process.env.SARI_DATA_ROOT), 'runtime');
  return path.join(root, '.runtime');
}
const dir = runtimeRoot();
const file = resolveRuntimeFile(root, dir, 'SARI_AUTH_VAULT_FILE', 'auth-vault.json');

let mysqlManager = null;
async function backup() {
  if (mysqlManager) {
    const users = await mysqlManager.listMysqlUsers();
    const target = path.join(path.dirname(file), `users-mysql-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    fs.writeFileSync(target, JSON.stringify(users, null, 2), { mode: 0o600 });
    console.log(`Sauvegarde MySQL exportée : ${target}`);
    return;
  }
  if (!fs.existsSync(file)) return;
  const target = `${file}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  fs.copyFileSync(file, target);
  console.log(`Sauvegarde : ${target}`);
}

function describe(users) {
  if (!users.length) return '  (aucun compte)';
  return users
    .map((u) => `  - ${u.username} (${u.name || '-'}) — rôle : ${u.role || '-'}${u.isDemo ? ' — DÉMO' : ' — PERMANENT'} — ${u.isActive === false ? 'INACTIF' : 'actif'}`)
    .join('\n');
}

let stdinLinesPromise = null;
function readLineFromPipe() {
  if (!stdinLinesPromise) {
    stdinLinesPromise = (async () => {
      const lines = [];
      const rl = readline.createInterface({ input: process.stdin });
      for await (const line of rl) lines.push(line);
      return lines;
    })();
  }
  return stdinLinesPromise.then((lines) => lines.shift() || '');
}

function askHidden(question) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      process.stdout.write(question);
      readLineFromPipe().then((answer) => { process.stdout.write('\n'); resolve(answer); });
      return;
    }
    process.stdout.write(question);
    const stdin = process.stdin;
    let value = '';
    const cleanup = () => { stdin.removeListener('data', onData); try { stdin.setRawMode(false); } catch (_) {} stdin.pause(); process.stdout.write('\n'); };
    const onData = (buf) => {
      for (const ch of buf.toString()) {
        if (ch === '\r' || ch === '\n') { cleanup(); resolve(value); return; }
        if (ch === '\x03') { cleanup(); process.exit(130); }
        if (ch === '\x7f' || ch === '\b') value = value.slice(0, -1);
        else if (ch >= ' ') value += ch;
      }
    };
    let rawOk = false;
    try { stdin.setRawMode(true); rawOk = true; } catch (_) { rawOk = false; }
    if (!rawOk) {
      // Terminal sans mode brut (certaines consoles Windows) : saisie classique.
      const rl = readline.createInterface({ input: stdin, output: process.stdout });
      rl.question(question, (answer) => { rl.close(); resolve(answer || ''); });
      return;
    }
    stdin.resume();
    stdin.on('data', onData);
  });
}

async function askPasswordTwice(firstLabel) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const first = await askHidden(firstLabel);
    if (first.length < 10) { console.error('Mot de passe trop court : 10 caractères minimum.'); continue; }
    const second = await askHidden('Confirmation : ');
    if (first === second) return first;
    console.error('Les deux mots de passe ne correspondent pas, recommencez.');
  }
  throw new Error('Abandon : mots de passe non confirmés.');
}

function usage() {
  console.log([
    'Utilisation :',
    '  node scripts/manage-users.js list',
    '  node scripts/manage-users.js create <identifiant> [mot de passe] [rôle] [nom affiché]',
    '                              (variante : create <identifiant> --role=ROLE --name="Nom affiché")',
    '  node scripts/manage-users.js reset-password <identifiant> [nouveau mot de passe]',
    '  node scripts/manage-users.js activate <identifiant>',
    '  node scripts/manage-users.js deactivate <identifiant>',
    '  node scripts/manage-users.js check <identifiant> [mot de passe]   (teste la connexion sans le navigateur)',
    '  node scripts/manage-users.js enable-demos | disable-demos        (autorise ou refuse les comptes démo)',
    '  node scripts/manage-users.js reset-demos [mot de passe]            (nouveau mot de passe pour TOUS les comptes démo)',
    '  node scripts/manage-users.js --mysql list|create|reset-password|check|activate|deactivate|reset-demos',
    '  node scripts/manage-users.js --mysql import-vault   (copie/répare les comptes du coffre fichier vers MySQL)',
    `Rôles connus : ${KNOWN_ROLES.join(', ')}`,
  ].join('\n'));
}

async function main() {
  const rawArgs = process.argv.slice(2);
  const mysqlMode = rawArgs.includes('--mysql');
  const [cmd, ...args] = rawArgs.filter((arg) => arg !== '--mysql');
  if (!cmd || !['list', 'create', 'reset-password', 'reset', 'activate', 'deactivate', 'check', 'enable-demos', 'disable-demos', 'reset-demos', 'import-vault'].includes(cmd)) { usage(); process.exit(cmd ? 2 : 0); }
  const vault = new AuthVault(root, dir);
  console.log(`Base des comptes : ${file}`);
  if (mysqlMode) {
    try {
      const { ExternalDatabaseManager } = require('../external-db');
      mysqlManager = new ExternalDatabaseManager(root, dir);
      const cfg = mysqlManager.publicConfig();
      if (!cfg.active) { console.error('Base externe MySQL inactive : définissez SARI_DB_ACTIVE=true dans .env (avec SARI_DB_HOST/NAME/USER/PASSWORD au besoin), puis réessayez.'); process.exit(1); }
      if (cfg.type !== 'mysql') { console.error(`Base externe de type « ${cfg.type} » : les comptes MySQL requièrent SARI_DB_TYPE=mysql.`); process.exit(1); }
      await mysqlManager.ensureUsersTable();
      const tableInfo = await mysqlManager.mysqlUsersTableInfo();
      console.log(`Mode MySQL : ${cfg.host}:${cfg.port}/${cfg.database} (table users) — base réelle du pool : ${tableInfo.database || cfg.database}, colonnes users : ${tableInfo.columnCount}, lignes : ${tableInfo.rowCount}`);
    } catch (error) { console.error(`Connexion MySQL impossible : ${error.message}`); process.exit(1); }
  }
  const backendFind = async (value) => mysqlMode ? mysqlManager.findMysqlUser(value) : vault.find(value);
  const backendList = async () => mysqlMode ? mysqlManager.listMysqlUsers() : vault.data.users;

  if (cmd === 'list') {
    if (!mysqlMode) vault.reloadIfChanged();
    const users = mysqlMode ? await mysqlManager.listMysqlUsers() : vault.list();
    console.log(`Comptes : ${users.length}\n${describe(users)}`);
    return;
  }

  if (cmd === 'create') {
    const [username, ...rest] = args;
    if (!username) { console.error('Identifiant manquant.'); usage(); process.exit(2); }
    // Options --role=… / --name=… acceptées partout : évite le piège classique
    // où le rôle, passé en 2e position, est pris pour le mot de passe.
    let flagRole = '', flagName = '';
    const positional = [];
    for (const token of rest) {
      if (token.startsWith('--role=')) flagRole = token.slice('--role='.length);
      else if (token.startsWith('--name=')) flagName = token.slice('--name='.length);
      else positional.push(token);
    }
    const [inlinePassword, inlineRole, ...nameParts] = positional;
    if (await backendFind(username)) { console.error(`Le compte « ${username} » existe déjà. Pour changer son mot de passe : ${mysqlMode ? '--mysql ' : ''}reset-password ${username}`); process.exit(1); }
    const secret = inlinePassword || await askPasswordTwice(`Mot de passe pour « ${username} » (10 caractères min) : `);
    if (secret.length < 10) { console.error('Mot de passe trop court : 10 caractères minimum.'); process.exit(1); }
    const role = (flagRole || inlineRole || 'readonly').trim().toLowerCase();
    if (!KNOWN_ROLES.includes(role)) console.warn(`Attention : rôle « ${role} » hors liste connue (${KNOWN_ROLES.join(', ')}), il sera enregistré tel quel.`);
    const name = (flagName || nameParts.join(' ')).trim() || username;
    await backup();
    const created = mysqlMode
      ? await mysqlManager.insertMysqlUser({ username, name, role, password: secret, isActive: true })
      : vault.create({ username, name, role, password: secret, isActive: true });
    const createdUser = created.user || created;
    console.log(`Compte permanent créé : ${createdUser.username} (${createdUser.name}) — rôle : ${createdUser.role} — actif. Connexion possible immédiatement, sans redémarrage.`);
    return;
  }
  if (cmd === 'reset-password' || cmd === 'reset') {
    const [username, inlinePassword] = args;
    if (!username) { console.error('Identifiant manquant.'); usage(); process.exit(2); }
    const user = await backendFind(username);
    if (!user) { console.error(`Compte « ${username} » introuvable. Comptes existants :\n${describe(await backendList())}`); process.exit(1); }
    const secret = inlinePassword || await askPasswordTwice(`Nouveau mot de passe pour « ${user.username} » (10 caractères min) : `);
    if (secret.length < 10) { console.error('Mot de passe trop court : 10 caractères minimum.'); process.exit(1); }
    await backup();
    const wasInactive = user.isActive === false;
    if (mysqlMode) {
      await mysqlManager.updateMysqlUser(user.id, { password: secret, activationRequired: false, ...(wasInactive ? { isActive: true } : {}) });
    } else {
      user.activationRequired = false;
      if (wasInactive) user.isActive = true;
      vault.update(user.id, { password: secret });
    }
    console.log(`Mot de passe réinitialisé pour « ${user.username} »${wasInactive ? ' (compte réactivé)' : ''}. Connexion possible immédiatement, sans redémarrage du serveur.`);
    return;
  }
  if (cmd === 'check') {
    const [username, inlinePassword] = args;
    if (!username) { console.error('Identifiant manquant.'); usage(); process.exit(2); }
    const secret = inlinePassword || await askHidden(`Mot de passe pour « ${username} » : `);
    vault.reloadIfChanged();
    const found = await backendFind(username);
    if (!found) { console.log(`REFUS : compte « ${username} » introuvable dans ${file}`); process.exit(1); }
    // Compare the password directly (like the server) so the verdict can tell
    // apart "wrong password" from "right password but refused by a setting".
    let passwordOk = false;
    try {
      const candidate = crypto.scryptSync(String(secret), found.salt, 64);
      const expected = Buffer.from(found.hash || '', 'hex');
      passwordOk = candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
    } catch (_) { passwordOk = false; }
    const reasons = [];
    if (!passwordOk) reasons.push('mot de passe incorrect');
    if (found.isActive === false) reasons.push('compte INACTIF');
    const demoDisabled = Boolean(found.isDemo && !vault.settings().demoAccountsEnabled);
    if (demoDisabled) reasons.push('compte DÉMO alors que les comptes démo sont désactivés dans les réglages');
    if (!reasons.length) {
      console.log(`OK : connexion acceptée pour « ${found.username} » (rôle ${found.role}).`);
      process.exit(0);
    }
    console.log(`REFUS : ${reasons.join(' ; ')}.`);
    if (passwordOk) console.log('Le mot de passe est CORRECT : le refus vient du réglage ci-dessus, pas du mot de passe.');
    if (demoDisabled) console.log('Pour utiliser les comptes démo : node scripts\\manage-users.js enable-demos');
    process.exit(1);
  }

  if (cmd === 'reset-demos') {
    const [inlinePassword] = args;
    const secret = inlinePassword || await askPasswordTwice('Nouveau mot de passe pour TOUS les comptes démo (10 caractères min) : ');
    if (secret.length < 10) { console.error('Mot de passe trop court : 10 caractères minimum.'); process.exit(1); }
    if (!mysqlMode) vault.reloadIfChanged();
    const demos = (await backendList()).filter((user) => user.isDemo);
    if (!demos.length) { console.log('Aucun compte démo dans la base.'); process.exit(1); }
    await backup();
    for (const demo of demos) {
      if (mysqlMode) {
        await mysqlManager.updateMysqlUser(demo.id, { password: secret, activationRequired: false, isActive: true });
      } else {
        demo.activationRequired = false;
        if (demo.isActive === false) demo.isActive = true;
        vault.update(demo.id, { password: secret });
      }
    }
    console.log(`Mot de passe réinitialisé pour ${demos.length} compte(s) démo : ${demos.map((user) => user.username).join(', ')}. Connexion possible immédiatement.`);
    return;
  }

  if (cmd === 'enable-demos' || cmd === 'disable-demos') {
    await backup();
    if (cmd === 'enable-demos') vault.settings({ demoAccountsEnabled: true, showDemoAccounts: false });
    else vault.settings({ demoAccountsEnabled: false, showDemoAccounts: false });
    console.log(cmd === 'enable-demos'
      ? 'Comptes démo ACTIVÉS (connexion autorisée par saisie manuelle ; aucun compte démo n\'est affiché sur la page de connexion).'
      : 'Comptes démo DÉSACTIVÉS (les comptes démo ne peuvent plus se connecter ; les comptes permanents ne sont pas concernés).');
    return;
  }
  if (cmd === 'import-vault') {
    if (!mysqlMode) { console.error('import-vault requiert --mysql : node scripts\\manage-users.js --mysql import-vault'); process.exit(2); }
    vault.reloadIfChanged();
    await backup();
    const stats = await mysqlManager.importVaultUsers(vault.data.users);
    const cfg = mysqlManager.publicConfig();
    const tableInfo = await mysqlManager.mysqlUsersTableInfo();
    const targetDatabase = tableInfo.database || cfg.database;
    const after = await mysqlManager.listMysqlUsers();
    const byUsername = new Map(after.map((user) => [String(user.username || '').toLowerCase(), user]));
    const nonConforming = vault.data.users.filter((account) => {
      const found = byUsername.get(String(account.username || '').toLowerCase());
      return !found || found.hash !== (account.hash || '') || found.salt !== (account.salt || '') || String(found.role || '').toLowerCase() !== String(account.role || 'readonly').toLowerCase();
    });
    console.log(`Base MySQL ciblée : ${cfg.host}:${cfg.port}/${targetDatabase} (table users, ${tableInfo.columnCount} colonnes, ${tableInfo.rowCount} lignes) — vérification : ${vault.data.users.length - nonConforming.length}/${vault.data.users.length} comptes du coffre présents et cohérents.`);
    if (nonConforming.length) {
      console.error(`Comptes non conformes dans ${targetDatabase} : ${nonConforming.map((user) => user.username).join(', ')}. Vérifiez que phpMyAdmin affiche bien la base « ${targetDatabase} » sur ${cfg.host}:${cfg.port}.`);
      process.exit(1);
    }
    console.log(`Import terminé : ${stats.imported} créé(s), ${stats.repaired} réparé(s), ${stats.skipped} déjà correct(s)${stats.duplicatesRemoved ? `, ${stats.duplicatesRemoved} doublon(s) décalé(s) supprimé(s)` : ''}. Mots de passe inchangés : les comptes importés/réparés peuvent se connecter immédiatement.`);
    return;
  }
  // activate / deactivate
  const [username] = args;
  if (!username) { console.error('Identifiant manquant.'); usage(); process.exit(2); }
  const user = await backendFind(username);
  if (!user) { console.error(`Compte « ${username} » introuvable. Comptes existants :\n${describe(await backendList())}`); process.exit(1); }
  await backup();
  if (mysqlMode) await mysqlManager.updateMysqlUser(user.id, { isActive: cmd === 'activate' });
  else vault.update(user.id, { isActive: cmd === 'activate' });
  console.log(`Compte « ${user.username} » ${cmd === 'activate' ? 'activé' : 'désactivé'}.`);
}

main().catch((error) => { console.error(`Erreur : ${error?.message || error}`); process.exit(1); });
