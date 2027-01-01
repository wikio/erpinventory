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
      'splash-show-title': { checked: false },
      'splash-show-subtitle': { checked: false },
      'splash-animation': { value: 'spinner' },
      'splash-transition': { value: 'zoom' },
      'splash-duration': { value: '900' },
      'splash-title-size': { value: '72' },
      'splash-text-size': { value: '20' }
    });
    await mod.saveSplashConfig();
    expect(saved[0].splashConfig).toEqual({ showLogo: false, showTitle: false, showSubtitle: false, title: 'Ma Société', subtitle: 'Bienvenue…', animation: 'spinner', transition: 'zoom', durationMs: 900, titleSize: 72, textSize: 20 });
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
    expect(app).toContain('showTitle:true,showSubtitle:true');
    expect(app).toContain("const titleMarkup=sp.showTitle===false?'':`");
    expect(app).toContain("const messageMarkup=sp.showSubtitle===false?'':`");
    expect(app).toContain("bootTitle.style.setProperty('display','none','important')");
    expect(app).toContain("bootMessage.style.setProperty('display','none','important')");
    const settingsSrc = read('js/modules/settings.js');
    expect(settingsSrc).toContain("check('splash-show-title'");
    expect(settingsSrc).toContain("check('splash-show-subtitle'");
    expect(settingsSrc).toContain("showTitle: chk('splash-show-title', cur.showTitle !== false)");
    expect(settingsSrc).toContain("showSubtitle: chk('splash-show-subtitle', cur.showSubtitle !== false)");
    expect(index).toContain('sp.showTitle === false');
    expect(index).toContain('sp.showSubtitle === false');
    expect(app).toContain('sari-boot-exit-zoom');
    const css = read('css/styles.css');
    expect(css).toContain('#sari-boot-loader:before{content:none!important}');
    expect(css).toContain('.sari-boot-spinner');
    expect(css).toContain('[data-splash-animation="pulse-logo"]');
    // Regression: the loader must never render a second name from a :before
    // pseudo-element alongside the configured DOM title at first paint.
    expect(index).not.toContain("#sari-boot-loader:before{content:'SARI'");
    expect(index).toContain('#sari-boot-loader .sari-boot-title{position:absolute');
    expect(css).not.toContain(".sari-boot-loader:before{content:'SARI'");
  });
});
describe('forced logo dimensions (CSS !important conflict removed)', () => {
  it('topbar logo shell/img/svg no longer impose !important sizes', () => {
    const css = read('css/styles.css');
    expect(css).not.toContain('width:1.9rem!important');
    expect(css).not.toContain('width:2.5rem!important');
    expect(css).not.toContain('width:1.25rem!important');
  });

  it('applyBranding and first-paint script force configured sizes with !important', () => {
    const app = read('js/app.js');
    expect(app).toContain("setProperty('width',`${w}px`,'important')");
    expect(app).toContain("setProperty('font-size',`${sp.titleSize}px`,'important')");
    const index = read('index.html');
    expect(index).toContain("setProperty('width', Math.max(8, Number(scfg.width) || 96) + 'px', 'important')");
    expect(index).toContain("Number(sp.titleSize)");
  });
});
