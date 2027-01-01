import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');

describe('legitimate accounts can never stay lost from the local vault', () => {
  it('never resurrects bootstrap accounts on load (audit C2); only the repair script restores them explicitly', () => {
    const vault = source('auth-vault.js');
    // Load must NOT merge bootstrap accounts back in (a deleted account stays deleted).
    expect(vault).not.toContain('mergeBootstrapUsers');
    expect(vault).toContain('loadOrCreateBootstrap');
    // A damaged/emptied stored users array can no longer replace the bootstrap accounts.
    expect(vault).not.toContain('...stored,settings:{...defaults.settings,...(stored.settings||{})}};}catch(_){const value=this.defaults();this.persist(value);return value;}');
    // The explicit, manual repair path is the only place that restores them.
    const repair = source('scripts/repair-auth-vault.js');
    expect(repair).toContain('vault.bootstrapUsers()');
    expect(repair).toContain('knownIds');
  });

  it('never overwrites an unreadable vault file with defaults (transient lock/AV-safe)', () => {
    const vault = source('auth-vault.js');
    expect(vault).toContain("error.code==='ENOENT'");
    expect(vault).toContain('sans écraser le fichier');
    // Only a genuinely missing file is created from the bootstrap accounts.
    expect(vault).toContain("if(error&&error.code==='ENOENT'){this.persist(defaults);return defaults;}");
  });

  it('detects external vault repairs by content hash, not mtime', () => {
    const vault = source('auth-vault.js');
    expect(vault).toContain('contentHash(raw)');
    // Windows/antivirus transient locks (EPERM on rename-over) are retried,
    // then fall back to a direct write instead of failing the operation.
    expect(vault).toContain("'EPERM','EBUSY','EACCES'");
    expect(vault).toContain('Atomics.wait');
    expect(vault).toContain('if(hash===this.fileHash)return false;');
    const server = source('server.js');
    const listHandler = server.indexOf("pathname === '/api/admin/users' && req.method === 'GET'");
    expect(server.indexOf('await storeListUsers()', listHandler)).toBeGreaterThan(listHandler);
  });

  it('ships a repair script that reports accounts without ever printing passwords', () => {
    const script = source('scripts/repair-auth-vault.js');
    expect(script).toContain('auth-vault.json.bak-');
    expect(script).toContain('new AuthVault(root, dir)');
    expect(script).not.toMatch(/console\.log\([^)]*\b(?:hash|salt|password)\b/);
  });

  it('ships a permanent account manager (create/reset/activate) usable without logging in', () => {
    const script = source('scripts/manage-users.js');
    expect(script).toContain("cmd === 'create'");
    expect(script).toContain("cmd === 'reset-password'");
    expect(script).toContain('vault.create({ username, name, role, password: secret, isActive: true })');
    expect(script).toContain('vault.update(user.id, { password: secret })');
    expect(script).toContain('Connexion possible immédiatement');
    expect(script).toContain('10 caractères minimum');
    expect(script).not.toMatch(/console\.(?:log|error|warn)\([^)]*\bsecret\b/);
    // The script resolves the SAME vault as server.js (shared .env loading),
    // and its masked prompt survives terminals without raw mode (Windows).
    expect(script).toContain("require('../load-env').loadLocalEnvironment(root)");
    expect(script).toContain('rawOk');
    expect(source('scripts/repair-auth-vault.js')).toContain("require('../load-env').loadLocalEnvironment(root)");
  });

  it('can test credentials directly against the vault and the server logs its vault path', () => {
    const script = source('scripts/manage-users.js');
    expect(script).toContain("cmd === 'check'");
    expect(script).toContain('verifyPassword(String(secret), found.salt || \'\', found.hash || \'\')');
    expect(script).toContain("cmd === 'enable-demos'");
    expect(script).toContain("cmd === 'reset-demos'");
    expect(script).toContain('Le mot de passe est CORRECT');
    // Same misleading 'credentials-invalid' log line can mean a disabled demo
    // account or an inactive account — check explains which one it is.
    expect(script).toContain('sans le navigateur');
    const server = source('server.js');
    expect(server).toContain('[Auth] Base des comptes :');
    expect(server).toContain('authVault.file');
    expect(script).toContain("resolveRuntimeFile(root, dir, 'SARI_AUTH_VAULT_FILE'");
  });
  it('stores accounts in the MySQL users table when the external database is active', () => {
    const db = source('external-db.js');
    expect(db).toContain('async ensureUsersTable()');
    expect(db).toContain('async findMysqlUser(value)');
    expect(db).toContain('async insertMysqlUser(user)');
    expect(db).toContain('async updateMysqlUser(value, fields = {})');
    expect(db).toContain('mysqlUserRowToVaultUser');
    const server = source('server.js');
    expect(server).toContain('async function storeVerify(username, password)');
    expect(server).toContain('await storeVerify(username');
    expect(server).toContain('Connexions MySQL actives');
    const script = source('scripts/manage-users.js');
    expect(script).toContain("rawArgs.includes('--mysql')");
    expect(script).toContain("cmd === 'import-vault'");
    expect(source('sql/migrations/015_mysql_users_auth.sql')).toContain('password_salt');
    // A pre-existing users table without the auth columns (or rows written
    // shifted by one column) is completed and repaired from the vault.
    expect(db).toContain('Colonnes manquantes dans la table users');
    expect(db).toContain('async importVaultUsers(vaultUsers = [])');
    expect(db).toContain('findShiftedMysqlUser');
    // The import scans EVERY row: a correct row must not hide a shifted
    // duplicate (the live « 8 déjà correct(s) » but shifted rows visible bug).
    expect(db).toContain('async listMysqlUserRows()');
    expect(db).toContain('shiftedMysqlUserScore');
    expect(db).toContain('duplicatesRemoved');
    expect(db).toContain('async deleteMysqlUserById(mysqlId)');
    expect(script).toContain('Base MySQL ciblée');
    // A phpMyAdmin table still at 9 columns cannot be the targeted one: the
    // CLI prints the pool's real DATABASE() plus column/row counts.
    expect(db).toContain('async mysqlUsersTableInfo()');
    expect(db).toContain('SELECT DATABASE() AS databaseName');
    expect(db).toContain("database: process.env.SARI_DB_NAME || c.database");
    expect(script).toContain('base réelle du pool');
    expect(script).toContain('mysqlManager.importVaultUsers(vault.data.users)');
    // The generic IndexedDB sync must never write the auth-owned users table.
    expect(db).toContain('Synchronisation générique ignorée pour la table users');
  });

});
