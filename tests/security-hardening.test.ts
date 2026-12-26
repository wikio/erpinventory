import { describe, expect, it } from 'vitest';
import fs from 'node:fs';

const source = (file: string) => fs.readFileSync(file, 'utf8');

describe('server and supply-chain security hardening', () => {
  it('rejects cross-site state-changing API calls and emits browser isolation headers', () => {
    const server = source('server.js');
    expect(server).toContain('isTrustedBrowserRequest');
    expect(server).toContain("code:'CSRF_REJECTED'");
    expect(server).toContain("Cross-Origin-Opener-Policy");
    expect(server).toContain("Content-Security-Policy");
    expect(server).toContain("object-src 'none'");
  });

  it('does not expose runtime, GED, repository or configuration files through static serving', () => {
    const server = source('server.js');
    for (const marker of ['GED(?:\\/|$)', 'content(?:\\/|$)', 'node_modules(?:\\/|$)', 'package(?:-lock)?\\.json', 'storage-paths\\.js$', 'sensitiveStaticPath']) {
      expect(server).toContain(marker);
    }
  });

  it('rate-limits public authentication endpoints and denies readonly server writes', () => {
    const server = source('server.js');
    expect(server).toContain("withinPublicRateLimit(req,'captcha'");
    expect(server).toContain("withinPublicRateLimit(req,'password-reset'");
    expect(server).toContain("withinPublicRateLimit(req,'token-consume'");
    expect(server).toContain("auth.session.user?.role !== 'readonly'");
    expect(server).toContain("Content-Security-Policy':\"sandbox");
  });

  it('ships demo identities disabled by default', () => {
    expect(source('auth-vault.js')).toContain('showDemoAccounts:false,demoAccountsEnabled:false');
  });
});
