import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(p, 'utf8');
const { TRANSLATIONS } = (await import('../js/config.js')) as unknown as {
  TRANSLATIONS: Record<string, Record<string, string>>;
};

const KEYS = [
  'permissionModule_auditLogs', 'permissionModule_fiscalYears',
  'bulkImportHeading', 'bulkImportSubtitle',
  'reportsSynthesisTitle', 'profitMarginNote', 'netMarginEstimated',
  'taxDeclarationsTitle', 'taxDeclarationsSubtitle', 'taxStatementsOther',
  'employeeEditTitle', 'employeeNewTitle',
  'suppliersSubtitle', 'supplierCostComparatorTitle'
];

describe('previously missing titles translated (fr/ar/en)', () => {
  it('all requested keys exist in the three packs and differ from French', () => {
    for (const key of KEYS) {
      for (const lang of ['fr', 'ar', 'en'] as const) {
        expect(TRANSLATIONS[lang][key], `${lang}.${key}`).toBeTruthy();
      }
      expect(TRANSLATIONS.ar[key]).not.toBe(TRANSLATIONS.fr[key]);
      expect(TRANSLATIONS.en[key]).not.toBe(TRANSLATIONS.fr[key]);
    }
    // User-specified Arabic wordings
    expect(TRANSLATIONS.ar.permissionModule_auditLogs).toBe('سجل الأنشطة والتدقيق');
    expect(TRANSLATIONS.ar.permissionModule_fiscalYears).toBe('السنوات المالية والإقفالات');
    expect(TRANSLATIONS.ar.bulkImportHeading).toBe('Excel / CSV وشبكة عبر الإنترنت');
    expect(TRANSLATIONS.ar.taxStatementsOther).toBe('التصريحات والالتزامات الجبائية');
    expect(TRANSLATIONS.ar.permissionModule_ged).toBe('إدارة الوثائق');
    const counts = ['fr', 'ar', 'en'].map((l) => Object.keys(TRANSLATIONS[l]).length);
    expect(counts[0]).toBe(counts[1]);
    expect(counts[1]).toBe(counts[2]);
  });

  it('screens now render these titles through i18n.t', () => {
    expect(read('js/modules/bulk-import.js')).toContain("i18n.t('bulkImportHeading'");
    expect(read('js/modules/bulk-import.js')).not.toContain('<h2 class="text-2xl font-extrabold mt-2">Excel / CSV & grille en ligne</h2>');
    const reports = read('js/modules/reports.js');
    expect(reports).toContain("i18n.t('profitMarginNote'");
    expect(reports).toContain("i18n.t('reportsSynthesisTitle'");
    const taxes = read('js/modules/taxes.js');
    expect(taxes).toContain("i18n.t('taxDeclarationsTitle'");
    expect(taxes).toContain("i18n.t('taxStatementsOther','Bilans & autres')");
    expect(read('js/modules/hr.js')).toContain("i18n.t(id?'employeeEditTitle':'employeeNewTitle'");
    const suppliers = read('js/modules/suppliers.js');
    expect(suppliers).toContain("i18n.t('suppliersSubtitle'");
    expect(suppliers).toContain("i18n.t('supplierCostComparatorTitle'");
  });

  it('stale French-valued DB overrides are purged so bundled packs win', () => {
    const i18nJs = read('js/i18n.js');
    expect(i18nJs).toContain('const bundled = { fr:');
    expect(i18nJs).toContain('staleUi.push');
    expect(i18nJs).toContain("`ui:${key}:${lang}`");
    expect(i18nJs).toContain('Purge des traductions DB non traduites');
    expect(read('js/ui-copy.js')).toContain('uiCopyCatalogVersion===19');
  });
});
