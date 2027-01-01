import { describe, expect, it } from 'vitest';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const read = (p: string) => readFileSync(p, 'utf8');
const requireCjs = createRequire(import.meta.url);

type EmailTemplateServiceCtor = new (root: string, runtimeRoot: string) => {
  file: string;
  list: () => Array<{ id: string; html: Record<string, string> }>;
  find: (id: string) => { html: Record<string, string> } | undefined;
  normalize: (input: Record<string, unknown>, existing: Record<string, unknown>) => { html: Record<string, string> };
};
const { EmailTemplateService } = requireCjs('../email-template-service.js') as { EmailTemplateService: EmailTemplateServiceCtor };

describe('fiscal select / JOB code / mail fonts / product title', () => {
  it('fiscal years selects display localized names for auto-generated French names', () => {
    const mod = read('js/modules/fiscal-years.js');
    expect(mod).toContain('yearDisplayName(year)');
    expect(mod).toContain("name.match(/^Exercice(?:\\s+fiscal)?\\s+(\\d{4})$/i)");
    expect(mod).toContain('this.yearDisplayName(year)');
    expect(mod).not.toContain('year.name || `Exercice ${year.code}`');
    expect(mod).toContain(`placeholder="\${i18n.t('fiscalYear', 'Exercice')} 2026"`);
    expect(mod).not.toContain('placeholder="Exercice fiscal 2026"');
  });

  it('JOB document code has trilingual designation and is backfilled locally', () => {
    const db = read('js/db.js');
    expect(db).toContain("JOB:{fr:'Offre d’emploi',ar:'عرض عمل',en:'Job posting'}");
    // backfill path: labels are merged into existing codes, designation set to French when missing
    expect(db).toContain('if(labels[definition.code])');
    expect(db).toContain('if(!hadFrench)definition.designation=labels[definition.code].fr');
    // MySQL seed/migration already carry the same trilingual JOB designation
    expect(read('sql/seed_data.sql')).toContain("'JOB','Offre d’emploi',JSON_OBJECT('fr','Offre d’emploi','ar','عرض عمل','en','Job posting')");
    expect(read('sql/migrations/032_document_codes_designation_i18n.sql')).toContain("WHEN 'JOB' THEN 'Offre d’emploi'");
  });

  it('email templates use chosen site fonts (Plus Jakarta Sans / IBM Plex Sans Arabic)', () => {
    const root = mkdtempSync(join(tmpdir(), 'sari-mail-'));
    const runtime = mkdtempSync(join(tmpdir(), 'sari-mailrt-'));
    const svc = new EmailTemplateService(root, runtime);
    const [first] = svc.list();
    expect(first.html.fr).toContain('Plus Jakarta Sans');
    expect(first.html.fr).not.toMatch(/font-family:Arial/);
    expect(first.html.ar).toMatch(/font-family:'IBM Plex Sans Arabic'/);
    // font-less custom templates get wrapped with the chosen font on save
    const saved = svc.normalize({ type: 'custom', name: 'X', subject: 'Y', html: { fr: '<p>Bonjour</p>', ar: '<p>مرحبا</p>', en: '<p>Hello</p>' } }, {});
    expect(saved.html.fr.startsWith('<div style="font-family:')).toBe(true);
    expect(saved.html.ar.indexOf('IBM Plex Sans Arabic')).toBeLessThan(saved.html.ar.indexOf('Plus Jakarta Sans'));
    // legacy stored templates (Arial/Times) are migrated at load and persisted
    writeFileSync(svc.file, JSON.stringify({
      version: 1,
      templates: [{
        id: 'legacy', type: 'custom', isDefault: false,
        name: { fr: 'L', ar: 'L', en: 'L' }, subject: { fr: 'S', ar: 'S', en: 'S' },
        html: {
          fr: '<div style="font-family:Times New Roman,serif"><p>Legacy</p></div>',
          ar: '<div style="font-family:Arial"><p>قديم</p></div>',
          en: '<p>NoFont</p>'
        }, createdAt: '', updatedAt: ''
      }],
      history: []
    }, null, 2));
    const reloaded = new EmailTemplateService(root, runtime);
    const legacy = reloaded.find('legacy')!;
    expect(legacy.html.fr).toContain('Plus Jakarta Sans');
    expect(legacy.html.fr).not.toContain('Times');
    expect(legacy.html.ar).toContain('IBM Plex Sans Arabic');
    expect(legacy.html.en).toBe('<p>NoFont</p>');
    // preview in the users page is wrapped in the site font stack
    expect(read('js/modules/users.js')).toContain(`font-family:'Plus Jakarta Sans','IBM Plex Sans Arabic',Arial,sans-serif`);
  });

  it('product edit sheet title is « Modifier le Produit » (not Médical)', () => {
    const inventory = read('js/modules/inventory.js');
    expect(inventory).toContain("${productId ? 'Modifier le Produit' : 'Nouveau Produit Médical & Consommable'}");
    expect(inventory).not.toContain('Modifier le Produit Médical');
    const moduleTranslations = read('js/module-translations.js');
    expect(moduleTranslations).not.toContain('Modifier le Produit Médical');
    expect(moduleTranslations).toContain("['Modifier le Produit','تعديل المنتج','Edit Product']");
    expect(read('js/ui-copy.js')).toContain('uiCopyCatalogVersion===21');
  });
});
