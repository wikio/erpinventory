import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p: string) => readFileSync(p, 'utf8');

function makeHarness(inputs: Record<string, { value?: string; checked?: boolean }>, settings: Record<string, unknown> = {}) {
  const saved: Array<Record<string, unknown>> = [];
  const sandbox: Record<string, unknown> = {};
  sandbox.window = sandbox;
  sandbox.i18n = { currentLang: 'fr', t: (_k: string, f: string) => f || _k, formatCurrency: (v: number) => `${v}`, formatDate: (v: string) => String(v || '') };
  sandbox.SariUtils = { escapeHtml: (v: unknown) => String(v ?? '') };
  const appStub = { showToast: () => undefined, applyBranding: () => undefined };
  sandbox.app = appStub;
  sandbox.sariDB = { getById: async () => null, getAll: async () => [], save: async (_store: string, rec: Record<string, unknown>) => { saved.push(rec); } };
  sandbox.document = { getElementById: (id: string) => (id in inputs ? inputs[id] : null), createElement: () => ({}) };
  sandbox.localStorage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  vm.createContext(sandbox);
  const code = read('js/modules/settings.js').replace(/export\s*\{[^}]*\};?\s*$/, '');
  vm.runInContext(code, sandbox);
  const mod = (sandbox as { SettingsModule: Record<string, unknown> }).SettingsModule as unknown as {
    state: { settings: Record<string, unknown> };
    render: () => Promise<void>;
    saveLoginConfig: () => Promise<void>;
    saveSplashConfig: () => Promise<void>;
  };
  mod.state.settings = settings;
  mod.render = async () => undefined;
  return { mod, saved };
}

describe('login page alignment/visibility configuration', () => {
  it('persists logo alignment, country and name visibility, name alignment', async () => {
    const { mod, saved } = makeHarness({
      'logo-login-align': { value: 'center' },
      'logo-login-name-align': { value: 'end' },
      'logo-login-show-country': { checked: false },
      'logo-login-show-name': { checked: true },
      'logo-login-show-subtitle': { checked: false }
    });
    await mod.saveLoginConfig();
    expect(saved.length).toBe(1);
    expect(saved[0].loginConfig).toEqual({ logoAlign: 'center', nameAlign: 'end', showCountry: false, showCompanyName: true, showCompanySubtitle: false, logoAnimation: 'none' });
  });
});

describe('splash (loading page) configuration', () => {
  it('persists texts, animation, transition and clamped duration', async () => {
    const { mod, saved } = makeHarness({
      'splash-title': { value: '  Ma Société  ' },
      'splash-subtitle': { value: 'Bienvenue…' },
      'splash-show-logo': { checked: false },
      'splash-animation': { value: 'spinner' },
      'splash-transition': { value: 'zoom' },
      'splash-duration': { value: '900' }
    });
    await mod.saveSplashConfig();
    expect(saved[0].splashConfig).toEqual({ showLogo: false, title: 'Ma Société', subtitle: 'Bienvenue…', animation: 'spinner', transition: 'zoom', durationMs: 900 });
  });

  it('wiring: inline first-paint script, loader variants, exit transitions, applyBranding', () => {
    const index = read('index.html');
    expect(index).toContain('data-sari-boot-title');
    expect(index).toContain('data-splash-anim="spinner"');
    expect(index).toContain('data-splash-anim="bars"');
    expect(index).toContain('window.__sariSplash');
    expect(index).toContain('id="login-country-badge"');
    expect(index).toContain('id="login-brand-outer"');
    const app = read('js/app.js');
    expect(app).toContain('loginConfigOf(settings');
    expect(app).toContain('splashConfigOf(settings');
    expect(app).toContain('sari-boot-exit-zoom');
    const css = read('css/styles.css');
    expect(css).toContain('#sari-boot-loader:before{content:none!important}');
    expect(css).toContain('.sari-boot-spinner');
    expect(css).toContain('[data-splash-animation="pulse-logo"]');
  });
});
