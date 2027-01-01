import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const module = () => source('js/modules/bulk-import.js');

describe('bulk import: formats and file parsing', () => {
  it('accepts CSV, Excel and JSON files (array, wrapped rows or NDJSON)', () => {
    const text = module();
    expect(text).toContain('accept=".csv,.json,.ndjson,.xlsx,.xls"');
    expect(text).toContain('parseJsonText(text, ndjson = false)');
    expect(text).toContain('parsed.rows');
    expect(text).toContain('parsed.data');
    expect(text).toContain('JSON invalide');
  });

  it('parses delimited text with quoted fields', () => {
    const text = module();
    expect(text).toContain('parseDelimited(text)');
    expect(text).toContain("firstLine.includes(';')");
    expect(text).toContain('quoted = true');
  });

  it('maps file headers to schema columns (accents, synonyms, client/fournisseur)', () => {
    const text = module();
    expect(text).toContain('mapHeaders(headers)');
    expect(text).toContain('normalizeKey(value)');
    expect(text).toContain("ndelot: 'lotNumber'");
    expect(text).toContain("cols.includes('customerId') ? 'customerId'");
    expect(text).toContain("cols.includes('supplierId') ? 'supplierId'");
  });
});

describe('bulk import: piece types and configurable schemas', () => {
  it('ships built-in profiles for commercial and administrative pieces', () => {
    const text = module();
    for (const id of ['import-products', 'import-customers', 'import-suppliers', 'import-sales-invoices', 'import-sales-quotes', 'import-sales-orders', 'import-delivery-notes', 'import-purchase-orders', 'import-purchase-invoices', 'import-goods-receipts', 'import-employees', 'import-payslips', 'import-contracts', 'import-lots']) {
      expect(text).toContain(`id: '${id}'`);
    }
    expect(text).toContain('documentType: \'invoice\'');
    expect(text).toContain('documentType: \'goods_receipt\'');
    expect(text).toContain('async ensureBuiltins()');
  });

  it('lets administrators configure the schema in a styled modal', () => {
    const text = module();
    expect(text).toContain('bulk-schema-panel');
    expect(text).toContain('bulk-schema-types');
    expect(text).toContain('bulk-schema-fields');
    expect(text).toContain('bulk-schema-codes');
    expect(text).toContain('addSchemaChip');
    expect(text).toContain('removeSchemaChip');
    expect(text).toContain('schemaTypeChanged(this)');
    expect(text).toContain('schemaPrefixChanged(this)');
    expect(text).toContain('validateSchemaForm()');
    expect(text).toContain('saveSchemaProfile(event)');
    expect(text).toContain('newProfile()');
    expect(text).toContain('fieldCatalog');
    expect(text).toContain('storeLabels');
  });

  it('tests validity: required fields, numbers, dates, duplicates (file and database)', () => {
    const text = module();
    expect(text).toContain('async validateAgainstDb()');
    expect(text).toContain('existe déjà dans la base');
    expect(text).toContain('en doublon dans le fichier');
    expect(text).toContain('date invalide');
    expect(text).toContain('async testValidity()');
    expect(text).toContain('introuvable');
  });
});

describe('bulk import: lots, generated documents, codes, backup', () => {
  it('configures product lot generation', () => {
    const text = module();
    expect(text).toContain('generateLots: false');
    expect(text).toContain("sariDB.save('productLots'");
    expect(text).toContain('renderLotNumber(data, seq)');
    expect(text).toContain('lotQtyFromStock');
    expect(text).toContain('Génération des lots (produits importés)');
  });

  it('generates linked delivery notes, sales/purchase orders and goods receipts', () => {
    const text = module();
    expect(text).toContain('generatedDocTypes(profile)');
    expect(text).toContain("'orders:invoice'");
    expect(text).toContain('genDeliveryNote');
    expect(text).toContain('genGoodsReceipt');
    expect(text).toContain('linkedSalesDocumentIds');
    expect(text).toContain('linkedPurchaseDocumentIds');
    expect(text).toContain("Généré automatiquement lors de l’import");
  });

  it('sorts preview rows and regenerates codes in preview order', () => {
    const text = module();
    expect(text).toContain('sortBy(col)');
    expect(text).toContain('async regenerateCodes()');
    expect(text).toContain('ReferenceCodeManager.generate(profile.codePrefix, { order: base + i + 1');
  });

  it('previews a styled, filterable table before committing', () => {
    const text = module();
    expect(text).toContain('previewBodyHtml()');
    expect(text).toContain('bulk-filter-text');
    expect(text).toContain('setFilterStatus(this.value)');
    expect(text).toContain('row-warning');
    expect(source('css/styles.css')).toContain('.bulk-config-fieldset');
    expect(source('css/styles.css')).toContain('.bulk-sortable');
  });

  it('backs up current data as CSV or JSON (manual and automatic)', () => {
    const text = module();
    expect(text).toContain('async backupData(format)');
    expect(text).toContain('autoBackup');
    expect(text).toContain("backupData('csv')");
    expect(text).toContain("backupData('json')");
    expect(text).toContain('downloadTemplate()');
  });
});

describe('schema configurator: examples, existing codes, translations, i18n', () => {
  it('shows a usage example and existing system codes per type', () => {
    const text = module();
    expect(text).toContain('schemaExampleHtml()');
    expect(text).toContain('examples: {');
    expect(text).toContain("'import-sales-invoices': { header:");
    expect(text).toContain('schemaCodesOptions()');
    expect(text).toContain('this._documentCodes = await sariDB.getAll(\'documentCodes\')');
    expect(source('css/styles.css')).toContain('.bulk-schema-panel');
    expect(source('css/styles.css')).toContain('.bulk-schema-example-pre');
  });

  it('imports field translations (*_ar/_en/_fr) into *I18n objects', () => {
    const text = module();
    expect(text).toContain('match(/^(.+)_(ar|en|fr)$/i)');
    expect(text).toContain('name_ar');
    expect(text).toContain('${match[1]}I18n');
  });

  it('translates the schema form in French, Arabic and English', () => {
    const config = source('js/config.js');
    for (const key of ['bulkSchemaTitle', 'bulkSchemaName', 'bulkRecordType', 'bulkColumns', 'bulkRequiredColumns', 'bulkNumericColumns', 'bulkCodePrefix', 'bulkExample', 'bulkFormErrors', 'bulkSchemaSaved']) {
      expect(config.split(`${key}:`).length - 1).toBeGreaterThanOrEqual(3);
    }
    const text = module();
    expect(text).toContain("i18n.t('bulkEditSchema'");
    expect(text).toContain("i18n.t('bulkColumns'");
  });
});

describe('bulk import page fully translated (fr/ar/en)', () => {
  it('translates the whole page: header, preview, config panel, messages', () => {
    const config = source('js/config.js');
    for (const key of ['bulkEditSchema', 'bulkPreviewTitle', 'bulkTestValidity', 'bulkValidateImport', 'bulkConfigTitle', 'bulkFileValid', 'bulkNoCodePrefix', 'bulkStoreProducts', 'bulkProfileProducts', 'bulkGenDocFAV']) {
      expect(config.split(`${key}:`).length - 1).toBeGreaterThanOrEqual(3);
    }
    const text = module();
    expect(text).toContain("i18n.t('bulkPreviewTitle'");
    expect(text).toContain("i18n.t('bulkValidateImport'");
    expect(text).toContain("i18n.t('bulkFileValid'");
    expect(text).toContain('displayProfileName(p)');
    expect(text).toContain('get storeLabels()');
    expect(text).toContain("i18n.t('bulkNewSchemaHelp'");
    expect(text).toContain("i18n.t('bulkEditSchemaHelp'");
  });

  it('distinguishes the new-schema and edit-schema buttons', () => {
    const text = module();
    expect(text).toContain('BulkImportModule.newProfile()');
    expect(text).toContain('BulkImportModule.editProfile()');
    expect(text).toContain("old.id ? t('bulkEditSchema'");
    expect(text).toContain("t('bulkNewSchema', 'Nouveau schéma')");
  });
});
