import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { AuthVault, hashPassword } = require('../auth-vault.js');
const roots: string[] = [];

function createRoot() {
  const root = mkdtempSync(join(tmpdir(), 'sari-userlink-'));
  roots.push(root);
  mkdirSync(join(root, 'secure'), { recursive: true });
  writeFileSync(join(root, 'secure', 'auth-bootstrap.json'), JSON.stringify({
    users: [{ id: 'usr-admin', username: 'admin', name: 'Administrateur', role: 'admin', isDemo: false, ...hashPassword('Sari@2026') }]
  }, null, 2));
  return root;
}
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })));

const source = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

describe('user account <-> employee link (server side)', () => {
  it('bootstraps the primary administrator WITHOUT any linked employee', () => {
    const vault = new AuthVault(createRoot());
    const admin = vault.list().find((u: any) => u.username === 'admin');
    expect(admin).toBeTruthy();
    expect(admin.employeeId).toBe('');
  });

  it('persists and clears the employeeId link on the account', () => {
    const root = createRoot();
    const vault = new AuthVault(root);
    vault.update('usr-admin', { employeeId: 'emp-admin' });
    expect(vault.list().find((u: any) => u.id === 'usr-admin').employeeId).toBe('emp-admin');
    // survives a reload from disk (auth-vault.json)
    const reloaded = new AuthVault(root);
    expect(reloaded.list().find((u: any) => u.id === 'usr-admin').employeeId).toBe('emp-admin');
    // explicit unlink
    reloaded.update('usr-admin', { employeeId: '' });
    expect(new AuthVault(root).list().find((u: any) => u.id === 'usr-admin').employeeId).toBe('');
  });
});

describe('user account <-> employee link (client resolution)', () => {
  it('resolves the current employee from the server link first, then the mirror', () => {
    for (const rel of ['js/modules/portal.js', 'js/modules/leaves.js', 'js/modules/payslips.js']) {
      const text = source(rel);
      const authoritative = text.search(/currentUser\??\.employeeId/);
      const mirror = text.search(/employee\.userId\s*===/);
      expect(authoritative, rel).toBeGreaterThanOrEqual(0);
      expect(mirror, rel).toBeGreaterThan(authoritative);
    }
  });

  it('uses one linkedEmployee() helper in cards, list and detail views', () => {
    const users = source('js/modules/users.js');
    expect(users).toContain('linkedEmployee(user) {');
    expect(users.split('this.linkedEmployee(user)').length - 1).toBe(3);
    // the only direct id lookup left is inside the helper itself
    expect(users.split('item.id===user.employeeId').length - 1).toBe(1);
  });

  it('keeps both sides in sync when the account form is saved', () => {
    const users = source('js/modules/users.js');
    // clears the mirror on previously linked employees, then sets it on the new one
    expect(users).toContain("item.userId===result.user.id&&item.id!==values.employeeId");
    expect(users).toContain("employee.userId=''");
    expect(users).toContain('employee.userId=result.user.id');
    // the form offers an explicit "none" choice for unlinking
    expect(users).toContain("label:this.t('none','Aucun')");
    expect(users).toContain("name:'employeeId'");
  });

  it('documents the demo seed pairing behind the admin/Amel association', () => {
    const db = source('js/db.js');
    expect(db).toContain("id: 'emp-admin', userId: 'usr-admin', firstName: 'Amel', lastName: 'Bensaïd'");
    expect(db).toContain("id: 'emp-stock', userId: 'usr-stock'");
    expect(db).toContain("id: 'emp-sales', userId: 'usr-sales'");
  });
});
