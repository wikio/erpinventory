import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyModule = any;

const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const stripExport = (path: string) => source(path).replace(/export\s*\{[^}]*\};?/g, '');

const FIELDS = ['nif', 'tradeRegisterNumber', 'taxArticle', 'address', 'contactPerson', 'email', 'phone', 'website'] as const;

function loadEnvironment() {
  const modalEl = { innerHTML: '' };
  const registry: Record<string, { value: string }> = {};
  const context = vm.createContext({
    console,
    localStorage: { getItem: () => null, setItem: () => {} }
  }) as AnyModule;
  context.window = context;
  vm.runInContext(stripExport('js/config.js'), context);
  vm.runInContext(
    `
    var SariUtils = {
      escapeHtml: v => !v ? '' : String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;')
    };
    var i18n = { currentLang: 'fr', t: (k, f) => f || k };
    var auth = { can: () => true };
    var sariDB = {
      rows: {},
      async getById(store, id) { return this.rows[store + ':' + id] || null; }
    };
    window.sariDB = sariDB;
    var ManagedAutocomplete = { html: ({ id }) => '<input id="' + id + '">' };
    var ImageDropzone = { html: () => '', value: () => '' };
    var RichTextEditor = { html: () => '', value: () => '' };
    var ReferenceCodeManager = { generate: async () => 'FOU-2026-0001' };
    var app = { showToast: () => {} };
    window.app = app;
    window.syncController = {
      calls: [],
      async enqueueMutation(store, op, payload) { this.calls.push({ store, op, payload }); }
    };
    var document = {
      getElementById(id) {
        if (id === 'sup-modal-container') return globalThis.__modalEl;
        return globalThis.__registry[id] || { value: '' };
      }
    };
    globalThis.__modalEl = null;
    globalThis.__registry = {};
    `,
    context
  );
  context.__modalEl = modalEl;
  context.__registry = registry;
  vm.runInContext(stripExport('js/modules/suppliers.js'), context);
  const mod = context.SuppliersModule;
  mod.state.suppliers = [];
  mod.state.supplierTypes = [{ id: 'local', code: 'LOC', isActive: true, name: { fr: 'Local' } }];
  mod.state.companyTypes = [];
  mod.state.countries = [{ iso3: 'DZA', iso2: 'DZ', isActive: true, name: { fr: 'Algérie' } }];
  mod.render = async () => {};
  return { context, mod, modalEl, registry };
}

const fillForm = (registry: Record<string, { value: string }>, values: Record<string, string>) => {
  const defaults: Record<string, string> = {
    'sup-type': 'local', 'sup-country': 'DZA', 'sup-company-type': '', 'sup-order': '3',
    'sup-name': 'Fournisseur Test', 'sup-currency': 'DZD', 'sup-incoterm': 'EXW',
    'sup-cert': 'ISO 13485', 'sup-contact': 'ancien champ libre', 'sup-notes': ''
  };
  for (const [id, value] of Object.entries({ ...defaults, ...values })) registry[id] = { value };
};

describe('supplier fiscal + contact fields (form & save)', () => {
  it('shows Fiscalité (NIF / RC / article d’imposition) and structured Coordonnées in the editor', async () => {
    const { mod, modalEl } = loadEnvironment();
    await mod.openModal(null);
    const html = modalEl.innerHTML;
    for (const id of ['sup-nif', 'sup-rc', 'sup-tax-article', 'sup-address', 'sup-contact-person', 'sup-email', 'sup-phone', 'sup-website'])
      expect(html, id).toContain(`id="${id}"`);
    for (const label of ['Fiscalité (NIF / RC / Article Imposition)', 'NIF', 'N° RC (registre de commerce)', "Article d'imposition", 'Coordonnées', 'Adresse', 'Personne de contact', 'Téléphone', 'Email', 'Site web', 'Autres coordonnées (texte libre)'])
      expect(html, label).toContain(label);
    // L’ancien champ libre reste présent (rétrocompatibilité des données existantes).
    expect(html).toContain('id="sup-contact"');
  });

  it('saves the trimmed fiscal/contact values through the sync mutation (legacy contactInfo preserved)', async () => {
    const { context, mod, registry } = loadEnvironment();
    await mod.openModal(null);
    fillForm(registry, {
      'sup-nif': '  123456789012345  ',
      'sup-rc': '16/00-1234567B19',
      'sup-tax-article': 'Article 123',
      'sup-address': '12 rue des Frères, Alger',
      'sup-contact-person': 'Mme Amina K.',
      'sup-email': 'contact@fournisseur.dz',
      'sup-phone': '0550 12 34 56',
      'sup-website': 'https://www.fournisseur.dz'
    });
    await mod.saveSupplier({ preventDefault() {} });
    const calls = context.window.syncController.calls;
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ store: 'suppliers', op: 'save' });
    expect(calls[0].payload).toMatchObject({
      nif: '123456789012345',
      tradeRegisterNumber: '16/00-1234567B19',
      taxArticle: 'Article 123',
      address: '12 rue des Frères, Alger',
      contactPerson: 'Mme Amina K.',
      email: 'contact@fournisseur.dz',
      phone: '0550 12 34 56',
      website: 'https://www.fournisseur.dz',
      contactInfo: 'ancien champ libre'
    });
  });

  it('prefills existing values (HTML-escaped) when editing a supplier', async () => {
    const { context, mod, modalEl } = loadEnvironment();
    context.sariDB.rows['suppliers:sup-1'] = {
      id: 'sup-1', name: 'Fournisseur Existant', country: 'Algérie', countryCode: 'DZA', type: 'local',
      nif: '987654321098765', tradeRegisterNumber: '16/00-7654321B19', taxArticle: 'Art. 77',
      address: 'Zone industrielle, Blida', contactPerson: 'M. "Boss" Karim', email: 'boss@fournisseur.dz',
      phone: '0661 00 00 00', website: 'https://old.dz', contactInfo: 'legacy'
    };
    await mod.openModal('sup-1');
    const html = modalEl.innerHTML;
    expect(html).toContain('value="987654321098765"');
    expect(html).toContain('value="16/00-7654321B19"');
    expect(html).toContain('value="Art. 77"');
    expect(html).toContain('value="Zone industrielle, Blida"');
    expect(html).toContain('value="M. &quot;Boss&quot; Karim"');
    expect(html).toContain('value="boss@fournisseur.dz"');
    expect(html).not.toContain('value="M. "Boss" Karim"');
  });

  it('renders the structured contact block in the list with fallback to the legacy free-text field', () => {
    const suppliers = source('js/modules/suppliers.js');
    expect(suppliers).toContain('SariUtils.escapeHtml(s.contactPerson)');
    expect(suppliers).toContain('SariUtils.escapeHtml(s.phone)');
    expect(suppliers).toContain('SariUtils.escapeHtml(s.email)');
    expect(suppliers).toContain('!s.contactPerson&&!s.phone&&!s.email&&!s.website');
    expect(suppliers).toContain("'nif','tradeRegisterNumber','taxArticle','address','contactPerson','email','phone','website'");
  });
});

describe('supplier fiscal/contact — detail view, translations & MySQL sync', () => {
  it('shows NIF / RC / article, address and structured contact on the 360° partner sheet', () => {
    const partner360 = source('js/partner-360.js');
    expect(partner360).toContain('partner.nif||partner.taxId');
    expect(partner360).toContain('partner.tradeRegisterNumber||partner.rcNumber');
    expect(partner360).toContain('partner.taxArticle');
    expect(partner360).toContain('partner.contactPerson');
    expect(partner360).toContain('partner.address');
    expect(partner360).toContain('partner.email');
    expect(partner360).toContain('partner.website');
  });

  it('registers Arabic/English phrases for the new labels (UI copy catalog v19)', () => {
    const context = vm.createContext({ console }) as AnyModule;
    context.window = context;
    vm.runInContext('var UICopy = { phrases: {} };', context);
    vm.runInContext(stripExport('js/module-translations.js'), context);
    const phrases = context.UICopy.phrases;
    for (const label of ['Adresse', 'Téléphone', 'Email', 'Site web', 'Personne de contact', 'Coordonnées', 'N° RC (registre de commerce)', "Article d'imposition", 'Autres coordonnées (texte libre)']) {
      expect(phrases[label]?.ar, label).toBeTruthy();
      expect(phrases[label]?.en, label).toBeTruthy();
    }
    expect(phrases['Adresse']).toMatchObject({ ar: 'العنوان', en: 'Address' });
    expect(phrases['Site web']).toMatchObject({ ar: 'الموقع الإلكتروني', en: 'Website' });
    expect(source('js/ui-copy.js')).toContain('uiCopyCatalogVersion===19');
  });

  it('persists the new fields to MySQL (migration 028, canonical schema, runtime auto-columns)', () => {
    expect(existsSync(join(process.cwd(), 'sql/migrations/028_supplier_fiscal_contact.sql'))).toBe(true);
    const migration = source('sql/migrations/028_supplier_fiscal_contact.sql');
    const schema = source('sql/schema.sql');
    const columns: Array<[string, string]> = [
      ['nif', 'nif'], ['trade_register_number', 'tradeRegisterNumber'], ['tax_article', 'taxArticle'],
      ['address', 'address'], ['contact_person', 'contactPerson'], ['email', 'email'],
      ['website', 'website'], ['phone', 'phone']
    ];
    for (const [column] of columns) {
      expect(migration, column).toContain(`\`${column}\``);
      expect(schema, column).toContain(`\`${column}\``);
    }
    const external = source('external-db.js');
    expect(external).toContain('ensureMySqlSupplierFiscalContactColumns');
    expect(external).toContain("storeName === 'suppliers'");
    expect(external).toContain("'trade_register_number'");
    expect(external).toContain('mysql.suppliers.column_added');
    // Les noms camelCase locaux correspondent aux colonnes snake_case (mapping générique).
    for (const [, field] of columns) expect(FIELDS).toContain(field);
  });
});
