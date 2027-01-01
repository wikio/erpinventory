import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';

const read = (p: string) => readFileSync(p, 'utf8');

describe('document codes page: CSV export with details', () => {
  it('exports the filtered list with readable detail columns', () => {
    const settings = read('js/modules/settings.js');
    expect(settings).toContain('SettingsModule.exportDocumentCodesCsv()');
    expect(settings).toContain('Exporter CSV');
    expect(settings).toContain('exportDocumentCodesCsv()');
    expect(settings).toContain("'sari-codes-documents.csv'");
    for (const header of ['Désignation (FR)', 'Désignation (AR)', 'Désignation (EN)', 'Type de masque', 'Masque', 'Exemple', 'Réinitialisation', 'Chiffres min.', 'Sous-types', 'Actif']) {
      expect(settings).toContain(header);
    }
    // Export respects the on-screen search/filters and sorts by code.
    expect(settings).toContain('this.state.documentCodeMaskType');
    expect(settings).toContain('this.state.documentCodeReset');
    expect(settings).toContain("SariUtils.exportToCSV(rows, 'sari-codes-documents.csv')");
  });

  it('shows and edits trilingual designations', () => {
    const settings = read('js/modules/settings.js');
    expect(settings).toContain('def.designationI18n?.[i18n.currentLang]||def.designation');
    expect(settings).toContain("name:'designationAr'");
    expect(settings).toContain("name:'designationEn'");
    expect(settings).toContain('designationI18n:{fr:v.designation');
  });
});

describe('document codes: missing translations backfilled + MySQL column', () => {
  it('db seeds now carry fr/ar/en for every previously untranslated code', () => {
    const db = read('js/db.js');
    for (const snippet of [
      "CHA:{fr:'Charge / Dépense',ar:'عبء / مصروف'",
      "CON:{fr:'Consultation / Appel d’offres',ar:'استشارة / مناقصة'",
      "CLI:{fr:'Client',ar:'زبون',en:'Customer'}",
      "FOU:{fr:'Fournisseur',ar:'مورّد',en:'Supplier'}",
      "G50:{fr:'Déclaration G50',ar:'تصريح G50'",
      "TEM:{fr:'Modèle de document',ar:'نموذج مستند'",
      "STE:{fr:'Entrée de stock',ar:'إدخال المخزون'"
    ]) expect(db).toContain(snippet);
    // Backfill persists through save() (sync queue → MySQL), only when changed.
    expect(db).toContain("await this.save('documentCodes',definition)");
  });

  it('MySQL: schema, seed, migration 032 and sync mapping carry designation_i18n_json', () => {
    expect(read('sql/schema.sql')).toContain('`designation_i18n_json` JSON NULL');
    expect(read('sql/seed_data.sql')).toContain('`designation_i18n_json`');
    expect(read('sql/seed_data.sql')).toContain("JSON_OBJECT('fr','Facture vente','ar','فاتورة بيع','en','Sales invoice')");

    const migrationPath = 'sql/migrations/032_document_codes_designation_i18n.sql';
    expect(existsSync(migrationPath)).toBe(true);
    const migration = read(migrationPath);
    expect(migration).toContain('ADD COLUMN `designation_i18n_json` JSON NULL');
    expect(migration).toContain('استشارة / مناقصة');
    expect(migration).toContain("'CLI' THEN 'زبون'");

    const external = read('external-db.js');
    expect(external).toContain("designation_i18n_json: ['designationI18n']");
    expect(external).toContain('ensureMySqlDocumentCodesI18nColumn');
    expect(external).toContain("storeName === 'documentCodes'");
  });
});
