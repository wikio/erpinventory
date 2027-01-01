import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p: string) => readFileSync(p, 'utf8');

function makeSettingsHarness(settings: Record<string, unknown>) {
  const sandbox: Record<string, unknown> = {};
  sandbox.window = sandbox;
  sandbox.i18n = { currentLang: 'fr', t: (_k: string, f: string) => f || _k, formatCurrency: (v: number) => `${v}`, formatDate: (v: string) => String(v || '') };
  sandbox.SariUtils = { escapeHtml: (v: unknown) => String(v ?? '') };
  sandbox.app = { showToast: () => undefined };
  sandbox.sariDB = { getById: async () => null, getAll: async () => [], save: async () => undefined };
  sandbox.document = { getElementById: () => null, createElement: () => ({}) };
  sandbox.localStorage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  vm.createContext(sandbox);
  const code = read('js/modules/settings.js').replace(/export\s*\{[^}]*\};?\s*$/, '');
  vm.runInContext(code, sandbox);
  const mod = (sandbox as { SettingsModule: Record<string, unknown> }).SettingsModule as unknown as {
    state: { settings: Record<string, unknown> };
    processLogoColorData: (data: Uint8ClampedArray, s: string, t: number, r: string, a: number) => number;
    logoConfig: () => Record<string, Record<string, unknown>>;
    hexToRgb: (h: string) => { r: number; g: number; b: number };
  };
  mod.state.settings = settings;
  return mod;
}

describe('logo color replacement (pure pixel processing)', () => {
  it('replaces near-source pixels with transparent (alpha 0) within tolerance', () => {
    const mod = makeSettingsHarness({});
    const data = new Uint8ClampedArray([
      255, 255, 255, 255, // pure white -> replaced
      250, 248, 246, 255, // near white -> replaced (tolerance 28)
      200, 30, 30, 255, // red -> untouched
      10, 10, 10, 128 // near black, different source -> untouched
    ]);
    const count = mod.processLogoColorData(data, '#ffffff', 28, '#000000', 0);
    expect(count).toBe(2);
    expect([...data.slice(0, 4)]).toEqual([0, 0, 0, 0]);
    expect([...data.slice(8, 12)]).toEqual([200, 30, 30, 255]);
    expect([...data.slice(12, 16)]).toEqual([10, 10, 10, 128]);
  });

  it('replaces with a solid color at partial alpha', () => {
    const mod = makeSettingsHarness({});
    const data = new Uint8ClampedArray([255, 255, 255, 255]);
    const count = mod.processLogoColorData(data, '#ffffff', 0, '#009cc5', 0.5);
    expect(count).toBe(1);
    expect([...data]).toEqual([0, 156, 197, 128]);
  });

  it('parses short and long hex colors', () => {
    const mod = makeSettingsHarness({});
    expect(mod.hexToRgb('#fff')).toEqual({ r: 255, g: 255, b: 255 });
    expect(mod.hexToRgb('#009cc5')).toEqual({ r: 0, g: 156, b: 197 });
  });
});

describe('logo configuration defaults & wiring', () => {
  it('merges stored logoConfig over official defaults per context', () => {
    const mod = makeSettingsHarness({ logoConfig: { header: { width: 40 }, login: { placement: 'above' } } });
    const cfg = mod.logoConfig();
    expect(cfg.header.width).toBe(40);
    expect(cfg.header.height).toBe(28);
    expect(cfg.login.placement).toBe('above');
    expect(cfg.login.shape).toBe('none');
  });

  it('applyBranding sizes boxes from the config and places the login logo', () => {
    const app = read('js/app.js');
    expect(app).toContain('logoConfigOf(settings');
    expect(app).toContain("img.id==='sari-login-logo'");
    expect(app).toContain("loginInner.style.flexDirection");
    expect(app).toContain('faviconDataUrl');
    const index = read('index.html');
    expect(index).toContain('id="login-brand-inner"');
    expect(index).toContain('id="login-logo-box"');
    expect(index).toContain('id="header-logo-shell"');
  });

  it('settings tab exposes dimensions, background, ALPHA replacement and favicon generation', () => {
    const settings = read('js/modules/settings.js');
    for (const needle of ['logoConfigSections', 'saveLogoConfig', 'applyLogoColorReplace', 'restoreLogoOriginal', 'generateFavicon', 'downloadFavicon', 'buildIcoBlob', 'logo-login-placement', 'logo-repl-alpha']) {
      expect(settings).toContain(needle);
    }
  });
});

describe('logo vector recoloring (solid / gradient / pattern)', () => {
  const makeMod = () => makeSettingsHarness({}) as unknown as {
    recolorLogoData: (data: Uint8ClampedArray, w: number, h: number, opts: Record<string, unknown>) => number;
  };

  it('fills every opaque pixel with a solid color, transparent stays transparent', () => {
    const mod = makeMod();
    const data = new Uint8ClampedArray([200, 30, 30, 255, 10, 20, 30, 0, 0, 0, 0, 200]);
    const count = mod.recolorLogoData(data, 3, 1, { mode: 'solid', solid: '#009cc5' });
    expect(count).toBe(2);
    expect([...data.slice(0, 4)]).toEqual([0, 156, 197, 255]);
    expect([...data.slice(4, 8)]).toEqual([10, 20, 30, 0]);
    expect([...data.slice(8, 12)]).toEqual([0, 156, 197, 200]);
  });

  it('interpolates a diagonal gradient from start to end color', () => {
    const mod = makeMod();
    const data = new Uint8ClampedArray([9, 9, 9, 255, 9, 9, 9, 255, 9, 9, 9, 255]);
    mod.recolorLogoData(data, 3, 1, { mode: 'gradient', gradFrom: '#000000', gradTo: '#ffffff' });
    expect(data[0]).toBe(0);
    expect(data[8]).toBeGreaterThan(data[4]);
    expect(data[8]).toBeLessThanOrEqual(255);
  });

  it('applies checker pattern with two colors', () => {
    const mod = makeMod();
    const data = new Uint8ClampedArray(16 * 4).fill(255);
    mod.recolorLogoData(data, 16, 4, { mode: 'pattern', pattern: 'checker', solid: '#009cc5', gradTo: '#ebb51a' });
    const px = (x: number, y: number) => [data[(y * 16 + x) * 4], data[(y * 16 + x) * 4 + 1], data[(y * 16 + x) * 4 + 2]];
    expect(px(0, 0)).toEqual([235, 181, 26]);
    expect(px(8, 0)).toEqual([0, 156, 197]);
    expect(px(0, 8 - 8)).toEqual(px(0, 0));
  });
});

describe('per-space logos and login logo animation wiring', () => {
  it('separate header/login/splash logos with fallbacks', () => {
    const app = read('js/app.js');
    expect(app).toContain('loginLogoValue');
    expect(app).toContain('splashLogoValue');
    expect(app).toContain("setProperty('width','fit-content','important')");
    expect(app).toContain('logo-anim-');
    const settings = read('js/modules/settings.js');
    expect(settings).toContain("this.logoUploader('loginLogo','logo-login-preview'");
    expect(settings).toContain("this.logoUploader('splashLogo','logo-splash-preview'");
    expect(settings).toContain('logo-repl-target');
    expect(settings).toContain('logo-recolor-mode');
  });

  it('new splash animations and exit transitions exist in markup and CSS', () => {
    const index = read('index.html');
    expect(index).toContain('data-splash-anim="dots"');
    expect(index).toContain('data-splash-anim="orbit"');
    const css = read('css/styles.css');
    expect(css).toContain('.sari-boot-orbit');
    expect(css).toContain('[data-splash-animation="grid-wave"]');
    expect(css).toContain('sari-boot-exit-flip');
    expect(css).toContain('sari-boot-exit-wipe');
    expect(css).toContain('#login-logo-box.logo-anim-fade-up');
  });
});

describe('per-space logo dimensions (header / login / splash)', () => {
  it('defaults include splash dimensions and merge stored values', () => {
    const mod = makeSettingsHarness({ logoConfig: { splash: { width: 140 } } }) as unknown as { logoConfig: () => Record<string, Record<string, unknown>> };
    const cfg = mod.logoConfig();
    expect(cfg.splash.width).toBe(140);
    expect(cfg.splash.height).toBe(96);
    expect(cfg.header.width).toBe(28);
    expect(cfg.login.width).toBe(64);
  });

  it('dimension fields live under each uploader and splash is saved/applied', () => {
    const settings = read('js/modules/settings.js');
    expect(settings).toContain("this.logoDimensionFields('header'");
    expect(settings).toContain("this.logoDimensionFields('login'");
    expect(settings).toContain("this.logoDimensionFields('splash'");
    expect(settings).toContain("readCtx('splash', cfg.splash)");
    const app = read('js/app.js');
    expect(app).toContain('lc.splash');
    expect(app).toContain('logoRadiusCss');
    const index = read('index.html');
    expect(index).toContain("(cached.logoConfig || {}).splash");
  });
});
