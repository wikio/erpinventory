import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const requireCjs = createRequire(import.meta.url);
const { AuthVault, hashPassword, verifyPassword } = requireCjs('../auth-vault.js') as {
  AuthVault: new (root: string, runtimeRoot?: string) => {
    data: { users: Array<Record<string, unknown>> };
    list: () => Array<{ username: string; id: string }>;
    find: (v: string) => (Record<string, unknown> & { salt: string; hash: string }) | undefined;
    verify: (u: string, p: string) => unknown;
    create: (i: Record<string, unknown>) => unknown;
    delete: (id: string) => unknown;
    persist: () => void;
  };
  hashPassword: (p: string) => { salt: string; hash: string };
  verifyPassword: (p: string, s: string, h: string) => { ok: boolean; legacy: boolean };
};
const { sanitizeHtml } = requireCjs('../email-template-service.js') as { sanitizeHtml: (h: string) => string };
const read = (p: string) => readFileSync(p, 'utf8');

function tempRoot(): string {
  return mkdtempSync(join(tmpdir(), 'sari-sec-'));
}

describe('security hardening fixes (audit 2026-12-26)', () => {
  it('first run generates an admin-only bootstrap with a random password (no demos, no published default)', () => {
    const root = tempRoot();
    try {
      const vault = new AuthVault(root);
      expect(vault.list().map(u => u.username)).toEqual(['admin']);
      const bootstrapPath = join(root, 'secure', 'auth-bootstrap.json');
      expect(existsSync(bootstrapPath)).toBe(true);
      const bootstrapRaw = readFileSync(bootstrapPath, 'utf8');
      const note = readFileSync(join(root, '.runtime', 'initial-admin-password.txt'), 'utf8');
      const password = note.match(/Mot de passe : (.+)/)![1].trim();
      expect(password.length).toBeGreaterThanOrEqual(20);
      expect(password).not.toBe('Sari@2026');
      expect(bootstrapRaw).not.toContain(password);
      expect(vault.verify('admin', password)).toBeTruthy();
      expect(vault.verify('admin', 'Sari@2026')).toBeNull();
      // A second construction reuses the generated bootstrap (no rotation).
      const again = new AuthVault(root);
      expect(again.verify('admin', password)).toBeTruthy();
    } finally { rmSync(root, { recursive: true, force: true }); }
  });

  it('deleted accounts are never resurrected from the bootstrap file', () => {
    const root = tempRoot();
    try {
      mkdirSync(join(root, 'secure'), { recursive: true });
      const users = [['usr-admin', 'admin', 'admin', false], ['usr-sales', 'sales', 'sales', true]]
        .map(([id, username, role, isDemo]) => ({ id, username, name: username, role, isDemo, ...hashPassword('Sari@2026') }));
      writeFileSync(join(root, 'secure', 'auth-bootstrap.json'), JSON.stringify({ users }, null, 2));
      const vault = new AuthVault(root);
      vault.delete('usr-sales');
      const reloaded = new AuthVault(root);
      expect(reloaded.list().map(u => u.username)).toEqual(['admin']);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });

  it('legacy scrypt hashes still verify and are transparently upgraded to the stronger cost', () => {
    const crypto = requireCjs('node:crypto') as typeof import('node:crypto');
    const root = tempRoot();
    try {
      mkdirSync(join(root, 'secure'), { recursive: true });
      writeFileSync(join(root, 'secure', 'auth-bootstrap.json'), JSON.stringify({ users: [{ id: 'usr-admin', username: 'admin', name: 'admin', role: 'admin', isDemo: false, ...hashPassword('AdminPass!2026') }] }, null, 2));
      const vault = new AuthVault(root);
      const salt = crypto.randomBytes(16).toString('hex');
      const legacyHash = crypto.scryptSync('LegacyPass!2026', salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
      vault.data.users.push({ id: 'usr-legacy', username: 'legacy', name: 'Legacy', role: 'readonly', isDemo: false, isActive: true, email: '', employeeId: '', permissionOverrides: [], salt, hash: legacyHash, createdAt: new Date().toISOString() } as unknown as Record<string, unknown>);
      vault.persist();
      const check = verifyPassword('LegacyPass!2026', salt, legacyHash);
      expect(check).toEqual({ ok: true, legacy: true });
      const reloaded = new AuthVault(root);
      expect(reloaded.verify('legacy', 'LegacyPass!2026')).toBeTruthy();
      const stored = reloaded.find('legacy')!;
      expect(verifyPassword('LegacyPass!2026', stored.salt, stored.hash)).toEqual({ ok: true, legacy: false });
      expect(reloaded.verify('legacy', 'wrong-password')).toBeNull();
    } finally { rmSync(root, { recursive: true, force: true }); }
  });

  it('server hardenings are wired (dist guard, hashed sessions, HSTS/proxy knobs, audit log, email gate)', () => {
    const server = read('server.js');
    expect(server).toContain("process.env.NODE_ENV === 'production'");
    expect(server).toContain('sessions.set(tokenHash(token)');
    expect(server).toContain("const key = rawToken ? tokenHash(rawToken) : '';");
    expect(server).toContain('SARI_TRUST_PROXY');
    expect(server).toContain('SARI_PUBLIC_URL');
    expect(server).toContain('SARI_COOKIE_SECURE');
    expect(server).toContain('Strict-Transport-Security');
    expect(server).toContain('function auditSecurity(');
    expect(server).toContain("auditSecurity('login.failure'");
    expect(server).toContain("auditSecurity('login.success'");
    expect(server).toContain("auditSecurity('admin.user.create'");
    expect(server).toContain('usernameAttempts');
    expect(server).toContain("auth.session.user?.role==='readonly'");
    expect(server).toContain('verifyPassword(String(password || \'\'), user.salt || \'\', user.hash || \'\')');
    // bootstrap no longer committed
    expect(read('.gitignore')).toContain('secure/auth-bootstrap.json');
  });

  it('service worker excludes admin/records API responses; logout purges the API cache', () => {
    const vite = read('vite.config.mts');
    expect(vite).toContain('admin\\/');
    expect(vite).toContain('db\\/records\\/');
    expect(read('js/auth.js')).toContain("key.startsWith('sari-api-')");
  });

  it('client sanitizer is DOMPurify-backed with a DOM fallback', () => {
    const rich = read('js/rich-editor.js');
    expect(rich).toContain("import DOMPurify from 'dompurify'");
    expect(rich).toContain('DOMPurify.sanitize');
  });

  it('server email sanitizer removes svg/math/forms, dangerous schemes and CSS url() payloads', () => {
    expect(sanitizeHtml('<p>ok</p><script>alert(1)</script>')).toBe('<p>ok</p>');
    expect(sanitizeHtml('<svg onload=alert(1)><circle/></svg><p>ok</p>')).toBe('<p>ok</p>');
    expect(sanitizeHtml('<img src="javascript:bad()">')).toContain('src="#"');
    expect(sanitizeHtml('<p style="background:url(javascript:x)">t</p>')).toBe('<p>t</p>');
    expect(sanitizeHtml('<button formaction="javascript:x">b</button>')).not.toContain('formaction');
    expect(sanitizeHtml('<div style="color:#0f172a"><h1>T</h1><p>{message}</p></div>')).toContain('<h1>T</h1>');
  });
});
