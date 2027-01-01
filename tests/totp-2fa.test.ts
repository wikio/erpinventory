import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const requireCjs = createRequire(import.meta.url);
const totp = requireCjs('../totp.js') as {
  base32Encode: (b: Buffer) => string;
  base32Decode: (s: string) => Buffer;
  generateSecret: () => string;
  hotp: (secret: string, counter: number, digits?: number) => string;
  totp: (secret: string, timeMs?: number, digits?: number) => string;
  verifyTotp: (secret: string, code: string, timeMs?: number, windowSteps?: number) => boolean;
  otpauthUrl: (o: { issuer?: string; account?: string; secret: string }) => string;
  normalizeBackupCode: (c: string) => string;
  backupCodeHash: (c: string) => string;
  generateBackupCodes: (n?: number, len?: number) => string[];
};
const { AuthVault, hashPassword } = requireCjs('../auth-vault.js') as {
  AuthVault: new (root: string, runtimeRoot?: string) => {
    data: { users: Array<Record<string, unknown>> };
    list: () => Array<Record<string, unknown>>;
    find: (v: string) => (Record<string, unknown> & { salt: string; hash: string }) | undefined;
    updateTotp: (id: string, fields: Record<string, unknown>) => Record<string, unknown>;
  };
  hashPassword: (p: string) => { salt: string; hash: string };
};
const read = (p: string) => readFileSync(p, 'utf8');

const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // base32 of "12345678901234567890"

function vaultWithAdmin() {
  const root = mkdtempSync(join(tmpdir(), 'sari-2fa-'));
  mkdirSync(join(root, 'secure'), { recursive: true });
  writeFileSync(join(root, 'secure', 'auth-bootstrap.json'), JSON.stringify({
    users: [{ id: 'usr-admin', username: 'admin', name: 'Admin', role: 'admin', isDemo: false, ...hashPassword('AdminPass!2026x') }],
  }));
  return { root, vault: new AuthVault(root) };
}

describe('TOTP (RFC 4226 / 6238 vectors)', () => {
  it('matches the RFC 4226 HOTP test vectors', () => {
    const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
    expected.forEach((code, counter) => expect(totp.hotp(RFC_SECRET, counter)).toBe(code));
  });

  it('matches the RFC 6238 SHA-1 TOTP test vectors (8 digits) and truncates to 6', () => {
    // RFC 6238 Appendix B timestamps (SHA-1, 8 digits), cross-checked against
    // an independent Python hmac implementation of the same pseudocode.
    const vectors: Array<[number, string]> = [
      [59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'],
      [1234567890, '89005924'], [2000000000, '69279037'], [20000000000, '65353130'],
    ];
    for (const [seconds, full] of vectors) {
      expect(totp.totp(RFC_SECRET, seconds * 1000, 8)).toBe(full);
    }
    expect(totp.totp(RFC_SECRET, 59_000)).toBe(totp.totp(RFC_SECRET, 59_000, 8).slice(-6));
  });

  it('verifies codes inside the ±1 step window and rejects older ones', () => {
    const now = 1_700_000_000_000;
    expect(totp.verifyTotp(RFC_SECRET, totp.totp(RFC_SECRET, now), now)).toBe(true);
    expect(totp.verifyTotp(RFC_SECRET, totp.totp(RFC_SECRET, now - 30_000), now)).toBe(true);
    expect(totp.verifyTotp(RFC_SECRET, totp.totp(RFC_SECRET, now + 30_000), now)).toBe(true);
    expect(totp.verifyTotp(RFC_SECRET, totp.totp(RFC_SECRET, now - 60_000), now)).toBe(false);
    expect(totp.verifyTotp(RFC_SECRET, '000000', now)).toBe(totp.totp(RFC_SECRET, now) === '000000');
    expect(totp.verifyTotp(RFC_SECRET, '12345', now)).toBe(false);
    expect(totp.verifyTotp('', totp.totp(RFC_SECRET, now), now)).toBe(false);
  });

  it('generates round-trippable secrets and well-formed otpauth URLs', () => {
    const secret = totp.generateSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(totp.base32Decode(secret).length).toBe(20);
    expect(totp.base32Encode(Buffer.from('12345678901234567890', 'ascii'))).toBe(RFC_SECRET);
    const url = totp.otpauthUrl({ account: 'admin', secret });
    expect(url).toContain('otpauth://totp/');
    expect(url).toContain(`secret=${secret}`);
    expect(url).toContain('issuer=SARI%20ERP');
  });

  it('generates unambiguous backup codes whose hashes ignore case and dashes', () => {
    const codes = totp.generateBackupCodes(10);
    expect(codes).toHaveLength(10);
    for (const code of codes) expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(new Set(codes).size).toBe(10);
    expect(totp.backupCodeHash('abcd-2345')).toBe(totp.backupCodeHash('ABCD2345'));
    expect(totp.normalizeBackupCode('ab cd-23')).toBe('ABCD23');
  });
});

describe('vault 2FA storage', () => {
  it('stores TOTP fields but never exposes secrets through public views', () => {
    const { root, vault } = vaultWithAdmin();
    try {
      const pub = vault.updateTotp('usr-admin', {
        totpPendingSecret: RFC_SECRET, totpSecret: RFC_SECRET, totpEnabled: true,
        totpConfirmedAt: new Date().toISOString(), backupCodeHashes: ['hash-a', 'hash-b'],
      }) as Record<string, unknown>;
      expect(pub.twoFactorEnabled).toBe(true);
      expect(pub).not.toHaveProperty('totpSecret');
      expect(pub).not.toHaveProperty('totpPendingSecret');
      expect(pub).not.toHaveProperty('backupCodeHashes');
      expect(vault.list()[0]).not.toHaveProperty('totpSecret');
      // persisted on disk for restart survival
      const onDisk = JSON.parse(read(join(root, '.runtime', 'auth-vault.json')));
      expect(onDisk.users[0].totpSecret).toBe(RFC_SECRET);
      expect(onDisk.users[0].backupCodeHashes).toEqual(['hash-a', 'hash-b']);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });

  it('clears every TOTP field back to a disabled account', () => {
    const { root, vault } = vaultWithAdmin();
    try {
      vault.updateTotp('usr-admin', { totpSecret: RFC_SECRET, totpEnabled: true, backupCodeHashes: ['h'] });
      const pub = vault.updateTotp('usr-admin', {
        totpSecret: null, totpPendingSecret: null, totpEnabled: false, totpConfirmedAt: null, backupCodeHashes: null,
      }) as Record<string, unknown>;
      expect(pub.twoFactorEnabled).toBe(false);
      const raw = vault.find('usr-admin')!;
      expect(raw.totpSecret).toBeUndefined();
      expect(raw.backupCodeHashes).toBeUndefined();
      expect(raw.totpEnabled).toBe(false);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });

  it('rejects TOTP updates for unknown users', () => {
    const { root, vault } = vaultWithAdmin();
    try {
      expect(() => vault.updateTotp('usr-nobody', { totpEnabled: true })).toThrow();
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
});

describe('server wiring (source contracts)', () => {
  const server = read('server.js');

  it('gates the session behind a hashed, expiring challenge after password success', () => {
    expect(server).toContain("pathname === '/api/auth/login/verify-2fa'");
    expect(server).toContain('twoFactorChallenges.set(hashChallengeToken(challengeToken)');
    expect(server).toContain('twoFactorRequired: true');
    expect(server).toContain('TWO_FACTOR_MAX_ATTEMPTS = 5');
    expect(server).toContain('login.two_factor_challenge');
    expect(server).toContain('login.two_factor_success');
    expect(server).toContain('login.two_factor_locked');
  });

  it('never persists TOTP secrets into the session store', () => {
    expect(server).toContain('function sessionUserCopy(user)');
    expect(server).toContain('sessions.set(tokenHash(token), { user: sessionUserCopy(user)');
  });

  it('consumes backup codes exactly once and audits every transition', () => {
    expect(server).toContain("check.via === 'backup'");
    expect(server).toContain("auditSecurity('two_factor.enabled'");
    expect(server).toContain("auditSecurity('two_factor.disabled'");
    expect(server).toContain("auditSecurity('two_factor.setup_started'");
    expect(server).toContain("auditSecurity('two_factor.backup_codes_regenerated'");
  });

  it('requires step-up password verification for setup, disable and regeneration', () => {
    for (const route of ['/api/auth/2fa/setup', '/api/auth/2fa/disable', '/api/auth/2fa/backup-codes/regenerate']) {
      expect(server).toContain(`pathname === '${route}'`);
    }
    expect(server).toContain('storeVerifyPassword(current');
    expect(server).toContain('CURRENT_PASSWORD_INCORRECT');
  });

  it('keeps the login lockout untouched when a 2FA challenge is issued', () => {
    const loginBlock = server.slice(server.indexOf("pathname === '/api/auth/login'"), server.indexOf("pathname === '/api/auth/logout'"));
    expect(loginBlock).toContain('loginAttempts.delete(attemptKey)');
    expect(loginBlock).toContain('if (totpEnabledFor(user))');
  });
});

describe('client wiring (source contracts)', () => {
  const authJs = read('js/auth.js');
  const indexHtml = read('index.html');

  it('adds a second login step driven by the challenge token', () => {
    expect(indexHtml).toContain('id="two-factor-form"');
    expect(indexHtml).toContain('onsubmit="auth.verifyTwoFactor(event)"');
    expect(indexHtml).toContain('autocomplete="one-time-code"');
    expect(authJs).toContain('data.twoFactorRequired');
    expect(authJs).toContain('this.challengeToken = data.challengeToken');
    expect(authJs).toContain("'/api/auth/login/verify-2fa'");
    expect(authJs).toContain('cancelTwoFactor()');
  });

  it('returns to the password step when the challenge expires or locks', () => {
    expect(authJs).toContain("'TWO_FACTOR_EXPIRED'");
    expect(authJs).toContain("'TWO_FACTOR_LOCKED'");
    expect(authJs).toContain("document.getElementById('login-form')?.classList.remove('hidden')");
  });

  it('exposes setup (QR + secret), disable and backup-code regeneration from the profile', () => {
    expect(authJs).toContain('twoFactorProfileTitle');
    expect(authJs).toContain("'/api/auth/2fa/setup'");
    expect(authJs).toContain("'/api/auth/2fa/confirm'");
    expect(authJs).toContain("'/api/auth/2fa/disable'");
    expect(authJs).toContain("'/api/auth/2fa/backup-codes/regenerate'");
    expect(authJs).toContain('setup.qrDataUrl');
    expect(authJs).toContain('showTwoFactorBackupCodes');
    expect(authJs).toContain('twoFactorEnabled = true');
    expect(authJs).toContain('twoFactorEnabled = false');
  });

  it('escapes user-facing values rendered into the 2FA modals', () => {
    expect(authJs).toContain('SariUtils.escapeHtml(setup.secret');
    expect(authJs).toContain('SariUtils.escapeHtml(code)');
  });
});

describe('MySQL users table carries the TOTP columns', () => {
  const ext = read('external-db.js');

  it('maps the columns to vault fields and back', () => {
    for (const col of ['totp_secret', 'totp_pending_secret', 'totp_enabled', 'totp_confirmed_at', 'backup_code_hashes']) {
      expect(ext).toContain(col);
    }
    expect(ext).toContain('totpSecret: row.totp_secret');
    expect(ext).toContain("put('totp_secret', fields.totpSecret || null)");
    expect(ext).toContain("put('backup_code_hashes'");
  });

  it('auto-migrates existing tables through additions + requiredColumns', () => {
    expect(ext).toContain("'`totp_secret` VARCHAR(64) NULL AFTER `activation_required`'");
    expect(ext).toContain("'totp_secret', 'totp_pending_secret', 'totp_enabled', 'totp_confirmed_at', 'backup_code_hashes'");
  });

  it('ships the numbered migration and declares the columns in the fresh schema', () => {
    expect(existsSync('sql/migrations/033_users_totp_2fa.sql')).toBe(true);
    expect(read('sql/schema.sql')).toContain('`totp_secret` VARCHAR(64) NULL');
    expect(read('sql/schema.sql')).toContain('`backup_code_hashes` JSON NULL');
  });
});
describe('admin 2FA reset for other accounts (source contracts)', () => {
  const server = read('server.js');
  const usersJs = read('js/modules/users.js');

  it('exposes a POST reset-2fa action under the admin users routes', () => {
    expect(server).toContain("action==='reset-2fa'");
    const routeBlock = server.slice(server.indexOf("action==='reset-2fa'"), server.indexOf("action==='reset-2fa'") + 1400);
    const blockStart = server.lastIndexOf("pathname.startsWith('/api/admin/users/')", server.indexOf("action==='reset-2fa'"));
    expect(server.slice(blockStart, blockStart + 300)).toContain('requireAdmin(req)'); // enclosing block guard
    expect(routeBlock).toContain('storeUpdateTotp(target,{totpSecret:null,totpPendingSecret:null,totpEnabled:false,totpConfirmedAt:null,backupCodeHashes:null}');
    expect(routeBlock).toContain('revokeUserSessions(target.id)');
    expect(routeBlock).toContain("auditSecurity('two_factor.admin_reset'");
  });

  it('refuses to reset the connected administrator account through this endpoint', () => {
    const routeBlock = server.slice(server.indexOf("action==='reset-2fa'"), server.indexOf("action==='reset-2fa'") + 1400);
    expect(routeBlock).toContain('target.id===administrator.session.user.id');
    expect(routeBlock).toContain("'TWO_FACTOR_RESET_SELF'");
  });

  it('requires the administrator current password as step-up authentication', () => {
    const routeBlock = server.slice(server.indexOf("action==='reset-2fa'"), server.indexOf("action==='reset-2fa'") + 1400);
    expect(routeBlock).toContain('storeVerifyPassword(adminUser');
    expect(routeBlock).toContain("'CURRENT_PASSWORD_INCORRECT'");
    expect(routeBlock).toContain("'TWO_FACTOR_NOT_ENABLED'");
  });

  it('shows the reset button only for other accounts that have 2FA enabled', () => {
    expect(usersJs).toContain('UsersModule.resetTwoFactor');
    expect(usersJs).toContain("user.twoFactorEnabled&&window.auth?.currentUser&&user.id!==window.auth.currentUser.id");
    expect(usersJs).toContain('/reset-2fa');
    expect(usersJs).toContain('twoFactorEnabled=false');
  });
});
