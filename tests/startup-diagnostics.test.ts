import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');

describe('authentication and workspace startup diagnostics', () => {
  it('starts the initial CAPTCHA before branding and session work can delay it', () => {
    const auth = source('js/auth.js');
    const captcha = auth.indexOf("this.refreshCaptcha('initial-load')");
    const branding = auth.indexOf('await this.loadLoginBranding()', captcha);
    expect(captcha).toBeGreaterThan(-1);
    expect(branding).toBeGreaterThan(captcha);
    expect(auth).toContain('[SARI Auth] CAPTCHA affiché');
  });

  it('bounds startup stages and records actionable browser diagnostics', () => {
    const app = source('js/app.js');
    expect(app).toContain('window.SariStartupDiagnostics');
    expect(app).toContain("error.code='STARTUP_TIMEOUT'");
    expect(app).toContain("this.startupStage('base-locale'");
    expect(app).toContain("this.startupStage('module-initial'");
    expect(app).toContain("this.hideBootLoader('workspace-error')");
  });

  it('logs authentication outcomes without logging passwords or CAPTCHA answers', () => {
    const server = source('server.js');
    expect(server).toContain("console.info('[Auth API] CAPTCHA généré'");
    expect(server).toContain("console.info('[Auth API] Connexion acceptée'");
    expect(server).not.toMatch(/console\.(?:info|log|warn|error)\([^\n]*(?:body\.password|body\.captchaAnswer)/);
  });
});
