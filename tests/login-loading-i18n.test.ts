import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const { TRANSLATIONS } = (await import('../js/config.js')) as unknown as {
  TRANSLATIONS: Record<string, Record<string, string>>;
};
const read = (p: string) => readFileSync(p, 'utf8');

const LOGIN_KEYS = [
  'loginWelcome', 'loginWelcomeSubtitle', 'loginUsernamePlaceholder', 'loginPasswordVisibility',
  'loginCaptchaLegend', 'loginCaptchaRefreshTitle', 'loginCaptchaRefreshAria', 'loginCaptchaPlaceholder',
  'loginSubmit', 'loginSubmitting', 'forgotPassword', 'loginSecurityNote', 'loginCountryBadge',
  'loginFillAllFields', 'loginFailed', 'loginCaptchaLoadError', 'captchaQuestionLabel',
  'loginServerUnreachable', 'loginInitFailed', 'unknownErrorWord', 'loginFinalizeFailed',
  'passwordResetRequestTitle', 'loginUsernameOrEmail', 'passwordResetRequestMessage',
  'sendResetRequest', 'passwordResetSaved', 'passwordResetFailed',
  'activateAccount', 'resetPasswordTitle', 'newPassword', 'confirmPassword', 'saveWord',
  'tokenLinkInvalid', 'tokenPasswordsInvalid', 'tokenPasswordSaved', 'tokenLinkInvalidShort'
];

describe('login & loading page translations', () => {
  it('every login key exists in fr/ar/en (and differs from French in ar/en)', () => {
    for (const key of LOGIN_KEYS) {
      for (const lang of ['fr', 'ar', 'en'] as const) {
        expect(TRANSLATIONS[lang][key], `${lang}.${key}`).toBeTruthy();
      }
      expect(TRANSLATIONS.ar[key]).not.toBe(TRANSLATIONS.fr[key]);
      expect(TRANSLATIONS.en[key]).not.toBe(TRANSLATIONS.fr[key]);
    }
    const counts = ['fr', 'ar', 'en'].map((l) => Object.keys(TRANSLATIONS[l]).length);
    expect(counts[0]).toBe(counts[1]);
    expect(counts[1]).toBe(counts[2]);
  });

  it('static login gate texts are keyed for translateDOM (text, placeholder, title, aria-label)', () => {
    const index = read('index.html');
    for (const snippet of [
      'data-i18n="loginWelcome"', 'data-i18n="loginWelcomeSubtitle"', 'data-i18n="username"',
      'data-i18n="password"', 'data-i18n-placeholder="loginUsernamePlaceholder"',
      'data-i18n-aria-label="loginPasswordVisibility"', 'data-i18n="loginCaptchaLegend"',
      'data-i18n-title="loginCaptchaRefreshTitle"', 'data-i18n-aria-label="loginCaptchaRefreshAria"',
      'data-i18n-placeholder="loginCaptchaPlaceholder"', 'data-i18n="loginSubmit"',
      'data-i18n="forgotPassword"', 'data-i18n="loginSecurityNote"', 'data-i18n="loginCountryBadge"'
    ]) expect(index).toContain(snippet);
    // Splash typography: site fonts only — no Arial/Times fallback for Arabic.
    const css = read('css/styles.css');
    expect(css).not.toContain('.sari-boot-title{position:absolute;top:20%;left:0;right:0;text-align:center;font-family:Arial,sans-serif');
    expect(index).not.toContain('.sari-boot-title{position:absolute;top:20%;left:0;right:0;text-align:center;font-family:Arial,sans-serif');
    expect(index).not.toContain('.sari-grid-loader-wrap{position:relative;z-index:1;display:grid;justify-items:center;gap:1rem;font-family:Arial,sans-serif');
    for (const source of [index, css]) {
      expect(source).toContain('IBM Plex Sans Arabic');
      expect(source).toContain('html[lang="ar"] #sari-boot-loader .sari-boot-title');
    }
    expect(index).toContain("bootLangEarly === 'ar' ? 'rtl' : 'ltr'");
    // Splash first-paint default + failsafe follow the stored language.
    expect(index).toContain('جارٍ فتح فضائك');
    expect(index).toContain('يستغرق التحميل وقتاً أطول من المعتاد');
    expect(index.match(/sari_language/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it('translations are applied before the auth gate is shown', () => {
    const appJs = read('js/app.js');
    const applyAt = appJs.indexOf('window.i18n?.applyLanguage?.(window.i18n.currentLang)');
    const authAt = appJs.indexOf('const authenticated = await window.auth.init()');
    expect(applyAt).toBeGreaterThan(-1);
    expect(authAt).toBeGreaterThan(-1);
    expect(applyAt).toBeLessThan(authAt);
    expect(appJs).toContain('window.i18n?.init?.()?.catch?.(() => undefined)');
    const i18nJs = read('js/i18n.js');
    expect(i18nJs).toContain('[data-i18n-aria-label]');
  });

  it('auth login-flow messages go through i18n.t', () => {
    const auth = read('js/auth.js');
    for (const snippet of [
      "i18n.t('loginSubmit'", "i18n.t('loginSubmitting'", "i18n.t('loginFillAllFields'",
      "i18n.t('loginFailed'", "i18n.t('loginCaptchaLoadError'", "i18n.t('captchaQuestionLabel'",
      "i18n.t('passwordResetRequestTitle'", "i18n.t('loginServerUnreachable'"
    ]) expect(auth).toContain(snippet);
  });
});
