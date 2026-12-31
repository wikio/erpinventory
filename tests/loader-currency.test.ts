import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyModule = any;

const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const stripExport = (path: string) => source(path).replace(/export\s*\{[^}]*\};?/g, '');

const ruleBodies = (css: string, selector: string) =>
  [...css.matchAll(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\{([^}]*)\\}`, 'g'))].map(m => m[1]);

describe('loading-module text (loader)', () => {
  it('uses a large, bright animated-gradient heading instead of the grey wordmark (global + critical CSS)', () => {
    const globalCss = source('css/styles.css');
    const critical = source('index.html');
    for (const [label, css, selector] of [
      ['global', globalCss, '.sari-grid-loader-wrap p'],
      ['critical', critical, '#sari-boot-loader .sari-grid-loader-wrap p']
    ] as const) {
      const body = ruleBodies(css, selector).join('\n');
      expect(body, label).toContain('background:linear-gradient(90deg,#fff');
      expect(body, label).toContain('-webkit-background-clip:text');
      expect(body, label).toContain('-webkit-text-fill-color:transparent');
      expect(body, label).toMatch(/animation:sariLoaderGradient/);
      expect(body, label).not.toContain('var(--color-text-muted)');
    }
    // Le conteneur n’est plus en « texte atténué » et la taille est nettement augmentée.
    const wrap = ruleBodies(globalCss, '.sari-grid-loader-wrap').join('\n');
    expect(wrap).not.toContain('var(--color-text-muted)');
    expect(wrap).toContain('color:#fff');
    expect(wrap).toMatch(/font-size:clamp\(1\.15rem/);
    // Grille plus présente (cellules plus grandes, dégradé, pulse plus marqué).
    expect(ruleBodies(globalCss, '.sari-grid-loader span').join('\n')).toContain('linear-gradient(145deg,#ffd34d,#ebb51a)');
    expect(globalCss).toContain('@keyframes sariLoaderGradient{to{background-position:220% center}}');
    expect(critical).toContain('@keyframes sariLoaderGradientCritical{to{background-position:220% center}}');
    expect(critical).not.toContain('45%{opacity:1;transform:scale(1)}}');
    // Accessibilité : en mode « réduire les animations », texte plein blanc lisible.
    expect(globalCss).toContain('.sari-grid-loader-wrap p{-webkit-text-fill-color:#fff;color:#fff;animation:none}');
    expect(critical).toContain('#sari-boot-loader .sari-grid-loader-wrap p{-webkit-text-fill-color:#fff;color:#fff;animation:none}');
    // Le loader de navigation réutilise le même markup (texte dans un <p>).
    expect(source('js/app.js')).toContain('<p>${SariUtils.escapeHtml(message)}…</p>');
  });
});

describe('localized currency labels (purchase documents + editors)', () => {
  function loadI18n() {
    const context = vm.createContext({
      console,
      localStorage: { getItem: () => 'fr', setItem: () => {} },
      document: { documentElement: { setAttribute: () => {} }, querySelectorAll: () => [] }
    }) as AnyModule;
    context.window = context;
    vm.runInContext(stripExport('js/config.js'), context);
    vm.runInContext(stripExport('js/i18n.js'), context);
    return context;
  }

  it('formats DZD in the interface language (ar د.ج. / fr DA / en DZD) and keeps amounts localized', () => {
    const ctx = loadI18n();
    const read = (lang: string) => vm.runInContext(
      `(()=>{i18n.currentLang='${lang}';return {
        symbol:i18n.currencySymbol('DZD'), label:i18n.currencyLabel('DZD'),
        formatted:i18n.formatCurrency(3332,'DZD'), eur:i18n.formatCurrency(12.5,'EUR'),
        eurLabel:i18n.currencyLabel('EUR'), unknown:i18n.currencyLabel('XYZ')
      }})()`, ctx);
    expect(read('ar')).toMatchObject({ symbol: 'د.ج.', formatted: '3.332 د.ج.', eurLabel: '€ — يورو (EUR)' });
    expect(read('fr')).toMatchObject({ symbol: 'DA', eurLabel: '€ — Euro (EUR)' });
    expect(read('fr').formatted).toContain('DA');
    expect(read('en')).toMatchObject({ symbol: 'DZD', formatted: '3,332 DZD' });
    expect(read('ar').label).toContain('دينار جزائري');
    expect(read('ar').label).toContain('(DZD)');
    // Code inconnu : on ne casse rien, on affiche le code.
    expect(read('ar').unknown).toBe('XYZ (XYZ)');
  });

  it('renders the purchase print/preview totals through the localized formatter (no raw DZD code)', () => {
    const purchases = source('js/modules/purchases.js');
    expect(purchases).toContain(`${"${i18n.t('ttc','TTC')} ${formatMoney(d.total)}"}`);
    expect(purchases).toContain(`${"${i18n.formatCurrency(total,d.currency||'DZD')}"}`);
    expect(purchases).toContain(`${"${i18n.currencySymbol(d.currency||'DZD')}"}`);
    expect(purchases).not.toContain(`${"${d.total} ${d.currency}"}`);
    expect(purchases).not.toContain(`${"${total.toFixed(2)} ${d.currency}"}`);
    // data-currency garde le code ISO (machine), inchangé.
    expect(purchases).toContain('data-currency="${d.currency}"');
  });

  it('uses localized option labels in the purchase editor select while storing ISO codes', () => {
    const purchases = source('js/modules/purchases.js');
    expect(purchases).toContain('currencyOptions(selected=');
    expect(purchases).toContain('<option value="${code}"');
    expect(purchases).toContain('${i18n.currencyLabel(code)}');
    expect(purchases).toContain("${this.currencyOptions(d.currency||'DZD')}");
    // La sauvegarde lit toujours la valeur ISO du select.
    expect(purchases).toContain("d.currency=document.getElementById('pdoc-currency').value");
    expect(purchases).not.toContain("<option ${x===d.currency?'selected':''}>${x}</option>");
    // Même libellé dans le sélecteur de devise des ventes (valeur inchangée).
    const sales = source('js/modules/sales.js');
    expect(sales).toContain('<option value="${c}"');
    expect(sales).toContain('${i18n.currencyLabel(c)}');
  });
});
