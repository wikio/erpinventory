import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');

describe('session restore without a login flash (refresh / reopen / server restart)', () => {
  it('decides gate visibility from the session hint before any awaited startup work', () => {
    const auth = source('js/auth.js');
    const hint = auth.indexOf('const sessionHint = !hasActionToken && this.hasSessionHint();');
    expect(hint).toBeGreaterThan(-1);
    expect(hint).toBeLessThan(auth.indexOf('await this.loadLoginBranding()'));
    // The hint survives new tabs / PWA relaunches (localStorage), unlike the
    // former sessionStorage-only flag that forced the login form on refresh.
    expect(auth).toContain("localStorage.getItem('sari_authenticated_hint')");
    expect(auth).toContain("localStorage.setItem('sari_authenticated_hint'");
    expect(auth).toContain('clearSessionHint()');
    // Session verification starts before branding/settings are awaited.
    expect(auth.indexOf('const sessionPromise = this.fetchSessionUser();')).toBeLessThan(auth.indexOf('await this.loadLoginBranding()'));
  });

  it('verifies /api/auth/me with a timeout and retries only network failures', () => {
    const auth = source('js/auth.js');
    expect(auth).toContain('fetchWithTimeout');
    expect(auth).toContain('async fetchSessionUser()');
    expect(auth).toContain('session.networkError');
    expect(auth).toContain("this.fetchWithTimeout('/api/auth/captcha'");
    expect(auth).toContain("this.fetchWithTimeout('/api/auth/public-settings'");
  });

  it('hides the gate before first paint and self-heals failed bundle/CSS loads', () => {
    const html = source('index.html');
    expect(html).toContain('sari-session-hint');
    expect(html).toContain('html.sari-session-hint #sari-auth-gate');
    expect(html).toContain('__sariBootWatchdog');
    expect(html).toContain('sari_boot_retry_at');
    const app = source('js/app.js');
    expect(app).toContain('window.__sariBooted = true');
    const workspace = app.indexOf("showBootLoader('workspace-initialization')");
    expect(app.indexOf('window.auth?.hideLogin()', workspace)).toBeGreaterThan(workspace);
  });

  it('never renders demo accounts on the login page (normal username/password only)', () => {
    const html = source('index.html');
    const auth = source('js/auth.js');
    const vault = source('auth-vault.js');
    const users = source('js/modules/users.js');
    expect(html).not.toContain('auth-demo-accounts');
    expect(html).not.toContain('useDemoAccount');
    expect(auth).not.toContain('useDemoAccount');
    // A cached legacy page is cleaned up defensively at startup.
    expect(auth).toContain("document.getElementById('auth-demo-accounts')?.remove()");
    // The vault forces the display flag off whatever was stored/requested.
    expect(vault).toContain('showDemoAccounts=false');
    expect(users).not.toContain("updateAuthSetting('showDemoAccounts'");
  });

  it('persists sessions server-side so a restart does not log users out', () => {
    const server = source('server.js');
    expect(server).toContain("'sessions.json'");
    expect(server).toContain('function persistSessions()');
    expect(server).toContain('authVault.find(userId)');
    // Every mutation site persists: login, logout, revocation, expiry cleanup.
    expect(server.match(/persistSessions\(\)/g)?.length).toBeGreaterThanOrEqual(6);
  });
});
