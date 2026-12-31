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
    'cust-name': 'Client Test', 'cust-wilaya': '16',
    'cust-credit': '5000000', 'cust-payment': '60 jours', 'cust-contact': 'ancien champ libre', 'cust-notes': ''
  };
  for (const [id, value] of Object.entries({ ...defaults, ...values })) registry[id] = { value };
};

describe('customer fiscal section + email (like suppliers)', () => {
  it('shows the Fiscalité section (NIF / RC / article) and Email in the editor, WITHOUT the legacy free-text tax field', async () => {
    const { mod, modalEl } = loadEnvironment();
    await mod.openModal(null);
    const html = modalEl.innerHTML;
    for (const id of ['cust-nif', 'cust-rc', 'cust-tax-article', 'cust-email'])
      expect(html, id).toContain(`id="${id}"`);
    for (const label of ['Fiscalité (NIF / RC / Article Imposition)', 'NIF', 'N° RC (registre de commerce)', "Article d'imposition", 'Email'])
      expect(html, label).toContain(label);
    // Le champ fiscal libre a été retiré de l'édition client.
    expect(html).not.toContain('id="cust-tax"');
    expect(html).not.toContain('Précisions fiscales (texte libre)');
  });

  it('saves the trimmed fiscal/email values without the removed free-text tax field', async () => {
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
      contactInfo: 'ancien champ libre'
    });
    // Nouveau client : plus aucun taxId libre écrit.
    expect(calls[0].payload.taxId).toBeUndefined();
  });

  it('prefills existing fiscal/email values (HTML-escaped) when editing a customer; legacy taxId stays in storage untouched', async () => {
    const { context, mod, modalEl, registry } = loadEnvironment();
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
    expect(html).not.toContain('id="cust-tax"');
    // L'ancien taxId libre n'est plus éditable mais n'est pas effacé de l'enregistrement.
    fillForm(registry, {});
    await mod.saveCustomer({ preventDefault() {} });
    const calls = context.window.syncController.calls;
    expect(calls[0].payload).toMatchObject({ taxId: 'NIF: legacy' });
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

  it('no longer carries the removed free-text fiscal label (UI copy catalog v18)', () => {
    const context = vm.createContext({ console }) as AnyModule;
    context.window = context;
    vm.runInContext('var UICopy = { phrases: {} };', context);
    vm.runInContext(stripExport('js/module-translations.js'), context);
    expect(context.UICopy.phrases['Précisions fiscales (texte libre)']).toBeUndefined();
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

  it('updates both MySQL partners tables (consolidated idempotent 031 + canonical CREATE TABLEs)', () => {
    const suppliersCols = ['nif', 'trade_register_number', 'tax_article', 'address', 'contact_person', 'email', 'website', 'phone'];
    const customersCols = ['contact_person', 'phone', 'website', 'nif', 'trade_register_number', 'tax_article', 'email'];
    expect(existsSync(join(process.cwd(), 'sql/migrations/031_partners_fiscal_contact_columns.sql'))).toBe(true);
    const m031 = source('sql/migrations/031_partners_fiscal_contact_columns.sql');
    for (const column of suppliersCols)
      expect(m031, `suppliers.${column}`).toContain(`TABLE_NAME = 'suppliers' AND COLUMN_NAME = '${column}'`);
    for (const column of customersCols)
      expect(m031, `customers.${column}`).toContain(`TABLE_NAME = 'customers' AND COLUMN_NAME = '${column}'`);
    // Mamie : chaque ALTER est gardé (idempotent, MySQL 8 + MariaDB).
    expect(m031).toContain('information_schema.COLUMNS');
    expect(m031).toContain('PREPARE sari_col_stmt');
    // Les définitions canoniques portent directement les colonnes.
    const schema = source('sql/schema.sql');
    const createBlock = (table: string) => {
      const start = schema.indexOf(`CREATE TABLE \`${table}\``);
      expect(start, table).toBeGreaterThan(-1);
      return schema.slice(start, schema.indexOf(') ENGINE', start));
    };
    for (const column of suppliersCols)
      expect(createBlock('suppliers'), `suppliers.${column}`).toContain(`\`${column}\``);
    for (const column of customersCols)
      expect(createBlock('customers'), `customers.${column}`).toContain(`\`${column}\``);
  });
});
