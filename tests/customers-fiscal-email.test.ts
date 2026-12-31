import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyModule = any;

const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const stripExport = (path: string) => source(path).replace(/export\s*\{[^}]*\};?/g, '');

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
    var ReferenceCodeManager = { generate: async () => 'CLI-2026-0001' };
    var app = { showToast: () => {} };
    window.app = app;
    window.syncController = {
      calls: [],
      async enqueueMutation(store, op, payload) { this.calls.push({ store, op, payload }); }
    };
    var document = {
      getElementById(id) {
        if (id === 'cust-modal-container') return globalThis.__modalEl;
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
  vm.runInContext(stripExport('js/modules/customers.js'), context);
  const mod = context.CustomersModule;
  mod.state.customers = [];
  mod.state.clientTypes = [{ id: 'public_hospital', code: 'HOS', isActive: true, name: { fr: 'Hôpital Public' } }];
  mod.state.companyTypes = [];
  mod.state.countries = [{ iso3: 'DZA', iso2: 'DZ', isActive: true, name: { fr: 'Algérie' } }];
  mod.render = async () => {};
  return { context, mod, modalEl, registry };
}

const fillForm = (registry: Record<string, { value: string }>, values: Record<string, string>) => {
  const defaults: Record<string, string> = {
    'cust-type': 'public_hospital', 'cust-country': 'DZA', 'cust-company-type': '', 'cust-order': '2',
    'cust-name': 'Client Test', 'cust-wilaya': '16', 'cust-tax': 'NIF: ancien libre / RC: ',
    'cust-credit': '5000000', 'cust-payment': '60 jours', 'cust-contact': 'ancien champ libre', 'cust-notes': ''
  };
  for (const [id, value] of Object.entries({ ...defaults, ...values })) registry[id] = { value };
};

describe('customer fiscal section + email (like suppliers)', () => {
  it('shows the Fiscalité section (NIF / RC / article) and Email in the editor, legacy free-text tax field kept', async () => {
    const { mod, modalEl } = loadEnvironment();
    await mod.openModal(null);
    const html = modalEl.innerHTML;
    for (const id of ['cust-nif', 'cust-rc', 'cust-tax-article', 'cust-tax', 'cust-email'])
      expect(html, id).toContain(`id="${id}"`);
    for (const label of ['Fiscalité (NIF / RC / Article Imposition)', 'NIF', 'N° RC (registre de commerce)', "Article d'imposition", 'Précisions fiscales (texte libre)', 'Email'])
      expect(html, label).toContain(label);
  });

  it('saves the trimmed fiscal/email values (legacy taxId + contactInfo preserved)', async () => {
    const { context, mod, registry } = loadEnvironment();
    await mod.openModal(null);
    fillForm(registry, {
      'cust-nif': '  123456789012345  ',
      'cust-rc': '16/00-1234567B19',
      'cust-tax-article': 'Article 123',
      'cust-email': '  contact@client.dz  '
    });
    await mod.saveCustomer({ preventDefault() {} });
    const calls = context.window.syncController.calls;
    expect(calls).toHaveLength(1);
    expect(calls[0].payload).toMatchObject({
      nif: '123456789012345',
      tradeRegisterNumber: '16/00-1234567B19',
      taxArticle: 'Article 123',
      email: 'contact@client.dz',
      taxId: 'NIF: ancien libre / RC:',
      contactInfo: 'ancien champ libre'
    });
  });

  it('prefills existing fiscal/email values (HTML-escaped) when editing a customer', async () => {
    const { context, mod, modalEl } = loadEnvironment();
    context.sariDB.rows['customers:cust-9'] = {
      id: 'cust-9', name: 'Client Existant', type: 'public_hospital', country: 'Algérie', countryCode: 'DZA', wilaya: '16',
      nif: '987654321098765', tradeRegisterNumber: '16/00-7654321B19', taxArticle: 'Art. "77"',
      email: 'boss@client.dz', taxId: 'NIF: legacy', contactPerson: 'Mme X', phone: '0770 00 00 00', website: 'https://client.dz'
    };
    await mod.openModal('cust-9');
    const html = modalEl.innerHTML;
    expect(html).toContain('value="987654321098765"');
    expect(html).toContain('value="16/00-7654321B19"');
    expect(html).toContain('value="Art. &quot;77&quot;"');
    expect(html).toContain('value="boss@client.dz"');
    expect(html).toContain('value="NIF: legacy"');
  });

  it('displays structured fiscality + email in the list (fallback to legacy taxId) and searches them', () => {
    const customers = source('js/modules/customers.js');
    expect(customers).toContain('SariUtils.escapeHtml(c.nif)');
    expect(customers).toContain('SariUtils.escapeHtml(c.tradeRegisterNumber)');
    expect(customers).toContain('SariUtils.escapeHtml(c.taxArticle)');
    expect(customers).toContain("SariUtils.escapeHtml(c.taxId || 'NIF: Non renseigné')");
    expect(customers).toContain('SariUtils.escapeHtml(c.email)');
    expect(customers).toContain("'nif','tradeRegisterNumber','taxArticle'");
    expect(customers).toContain("'email','contactInfo'");
  });

  it('shows fiscality + email on the consultation sheet for customers AND suppliers (Partner360)', () => {
    const partner360 = source('js/partner-360.js');
    // Carte Fiscalité : NIF (ou ancien taxId) • RC • article d'imposition
    expect(partner360).toContain('partner.nif||partner.taxId');
    expect(partner360).toContain('partner.tradeRegisterNumber||partner.rcNumber');
    expect(partner360).toContain('partner.taxArticle');
    // Carte Contact : email parmi les lignes structurées
    expect(partner360).toContain('partner.email');
    expect(partner360).toContain('partner.contactPerson');
    // Les deux modules ouvrent la même fiche de consultation
    expect(source('js/modules/customers.js')).toContain("Partner360.open('customer',id)");
    expect(source('js/modules/suppliers.js')).toContain("Partner360.open('supplier',id)");
  });

  it('registers the free-text fiscal label translation (UI copy catalog v18)', () => {
    const context = vm.createContext({ console }) as AnyModule;
    context.window = context;
    vm.runInContext('var UICopy = { phrases: {} };', context);
    vm.runInContext(stripExport('js/module-translations.js'), context);
    expect(context.UICopy.phrases['Précisions fiscales (texte libre)']).toMatchObject({
      ar: 'معلومات جبائية أخرى (نص حر)', en: 'Other tax details (free text)'
    });
    expect(source('js/ui-copy.js')).toContain('uiCopyCatalogVersion===18');
  });

  it('persists fiscal/email to MySQL (migration 030, canonical schema, runtime auto-columns)', () => {
    expect(existsSync(join(process.cwd(), 'sql/migrations/030_customers_fiscal_email.sql'))).toBe(true);
    const migration = source('sql/migrations/030_customers_fiscal_email.sql');
    const schema = source('sql/schema.sql');
    for (const column of ['nif', 'trade_register_number', 'tax_article', 'email']) {
      expect(migration, column).toContain(`\`${column}\``);
      expect(schema, column).toContain(`\`customers\` ADD COLUMN IF NOT EXISTS \`${column}\``);
    }
    const external = source('external-db.js');
    expect(external).toContain('ensureMySqlCustomerFiscalEmailColumns');
    expect(external).toContain("storeName === 'customers'");
    expect(external).toContain("'trade_register_number'");
  });
});
