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

  it('seeds no demo business data anymore (fresh base = configuration only)', () => {
    const db = source('js/db.js');
    // former demo records must not be seeded any more
    expect(db).not.toContain('seedDemoData');
    expect(db).not.toContain('seedMultiPageInvoice');
    expect(db).not.toContain('seedPaymentTransactions');
    expect(db).not.toContain("id: 'emp-admin', userId: 'usr-admin'");
    expect(db).not.toContain('Amel');
    expect(db).not.toContain("id: 'prod-001',");
    expect(db).not.toContain("id:'pdoc-demo-quote'");
    // configuration seeds are kept so a fresh base is immediately valid
    expect(db).toContain('seedConfigurationData');
    expect(db).toContain('seedEnterpriseData');
    expect(db).toContain("id:'app-settings',language:'fr',theme:'light',currency:'DZD'");
    // the settings UI no longer offers to reload a demo dataset
    expect(source('js/modules/settings.js')).not.toContain('resetDemoData');
    expect(source('js/modules/settings.js')).not.toContain('seedDemoData');
  });

  it('purges former demo identifiers once on existing bases', () => {
    const db = source('js/db.js');
    expect(db).toContain('async cleanupDemoData()');
    expect(db).toContain("localStorage.getItem('sari_demo_purged_v3')");
    // deletions also propagate to the external (MySQL) database by legacy id
    expect(db).toContain("'/api/db/delete-record'");
    expect(db).toContain('recordId:id');
    expect(db).toContain("await this.cleanupDemoData();");
    for (const id of ['emp-admin', 'prod-001', 'wh-alger', 'ctt-emp-admin', 'order-multipage-sample', 'pdoc-demo-quote']) {
      expect(db).toContain(`'${id}'`);
    }
  });
});

describe('employee link choice modal (update account vs create account)', () => {
  it('asks update/create/keep when the employee details differ from the account', () => {
    const users = source('js/modules/users.js');
    expect(users).toContain('askEmployeeLinkChoice(employee,info)');
    expect(users).toContain('resolveLinkChoice(choice)');
    expect(users).toContain("choice==='update'");
    expect(users).toContain("choice==='create'");
    expect(users).toContain('askEmployeeLinkChoice(linkedEmployeeForLink,{suggestedName,suggestedEmail})');
    // employee identity is derived from the employee record
    expect(users).toContain("linkedEmployeeForLink.firstName||''");
    expect(users).toContain('linkedEmployeeForLink.email');
    // 'create' unlinks the current account then opens a prefilled new-account form
    expect(users).toContain("values.employeeId='';createAccountForEmployee=linkedEmployeeForLink");
    expect(users).toContain("async editUser(id='',preset=null)");
    expect(users).toContain('employeeId:employee.id,username:usernameBase');
    // an account may also stay unlinked ("Aucun" choice)
    expect(users).toContain("label:this.t('none','Aucun')");
  });

  it('translates the link-choice modal in French, Arabic and English', () => {
    const config = source('js/config.js');
    for (const key of ['userLinkChoiceTitle', 'userLinkChoiceHelp', 'userLinkUpdateAccount', 'userLinkCreateAccount', 'userLinkKeep']) {
      expect(config.split(`${key}:`).length - 1).toBeGreaterThanOrEqual(3);
    }
    expect(source('css/styles.css')).toContain('.user-link-choice-panel');
    expect(source('css/styles.css')).toContain('.user-link-choice-option');
  });
});
