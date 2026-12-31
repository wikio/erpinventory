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
    'cust-name': 'Client Test', 'cust-wilaya': '16', 'cust-tax': 'NIF: 000 / RC: 16/00',
    'cust-credit': '5000000', 'cust-payment': '60 jours', 'cust-contact': 'ancien champ libre', 'cust-notes': ''
  };
  for (const [id, value] of Object.entries({ ...defaults, ...values })) registry[id] = { value };
};

describe('customer contact fields (contact person / phone / website)', () => {
  it('shows a structured Coordonnées section in the editor while keeping the legacy free-text field', async () => {
    const { mod, modalEl } = loadEnvironment();
    await mod.openModal(null);
    const html = modalEl.innerHTML;
    for (const id of ['cust-contact-person', 'cust-phone', 'cust-website', 'cust-contact'])
      expect(html, id).toContain(`id="${id}"`);
    for (const label of ['Coordonnées', 'Personne de contact', 'Téléphone', 'Site web', 'Autres coordonnées (texte libre)'])
      expect(html, label).toContain(label);
  });

  it('saves the trimmed contact values through the sync mutation (legacy contactInfo preserved)', async () => {
    const { context, mod, registry } = loadEnvironment();
    await mod.openModal(null);
    fillForm(registry, {
      'cust-contact-person': '  Dr. Sara M.  ',
      'cust-phone': '0770 11 22 33',
      'cust-website': 'https://chu.dz'
    });
    await mod.saveCustomer({ preventDefault() {} });
    const calls = context.window.syncController.calls;
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ store: 'customers', op: 'save' });
    expect(calls[0].payload).toMatchObject({
      contactPerson: 'Dr. Sara M.',
      phone: '0770 11 22 33',
      website: 'https://chu.dz',
      contactInfo: 'ancien champ libre'
    });
  });

  it('prefills existing values (HTML-escaped) when editing a customer', async () => {
    const { context, mod, modalEl } = loadEnvironment();
    context.sariDB.rows['customers:cust-1'] = {
      id: 'cust-1', name: 'Client Existant', type: 'public_hospital', country: 'Algérie', countryCode: 'DZA', wilaya: '16',
      contactPerson: 'Dr. "Chef" Omar', phone: '0661 22 33 44', website: 'https://client.dz', contactInfo: 'legacy'
    };
    await mod.openModal('cust-1');
    const html = modalEl.innerHTML;
    expect(html).toContain('value="Dr. &quot;Chef&quot; Omar"');
    expect(html).toContain('value="0661 22 33 44"');
    expect(html).toContain('value="https://client.dz"');
    expect(html).not.toContain('value="Dr. "Chef" Omar"');
  });

  it('renders the structured contact block in the list with fallback to the legacy field, and searches the new fields', () => {
    const customers = source('js/modules/customers.js');
    expect(customers).toContain('SariUtils.escapeHtml(c.contactPerson)');
    expect(customers).toContain('SariUtils.escapeHtml(c.phone)');
    expect(customers).toContain('SariUtils.escapeHtml(c.website)');
    expect(customers).toContain('!c.contactPerson&&!c.phone&&!c.website');
    expect(customers).toContain("'contactPerson','phone','website','email','contactInfo'");
  });

  it('reuses the supplier labels translations and the generic 360° contact card', () => {
    const context = vm.createContext({ console }) as AnyModule;
    context.window = context;
    vm.runInContext('var UICopy = { phrases: {} };', context);
    vm.runInContext(stripExport('js/module-translations.js'), context);
    for (const label of ['Personne de contact', 'Téléphone', 'Site web', 'Coordonnées', 'Autres coordonnées (texte libre)']) {
      expect(context.UICopy.phrases[label]?.ar, label).toBeTruthy();
      expect(context.UICopy.phrases[label]?.en, label).toBeTruthy();
    }
    const partner360 = source('js/partner-360.js');
    expect(partner360).toContain('partner.contactPerson');
    expect(partner360).toContain('partner.phone');
    expect(partner360).toContain('partner.website');
  });

  it('persists the new fields to MySQL (migration 029, canonical schema, runtime auto-columns)', () => {
    expect(existsSync(join(process.cwd(), 'sql/migrations/029_customers_contact_fields.sql'))).toBe(true);
    const migration = source('sql/migrations/029_customers_contact_fields.sql');
    const schema = source('sql/schema.sql');
    for (const column of ['contact_person', 'phone', 'website']) {
      expect(migration, column).toContain(`\`${column}\``);
      expect(schema, column).toContain(`\`customers\` ADD COLUMN IF NOT EXISTS \`${column}\``);
    }
    const external = source('external-db.js');
    expect(external).toContain('ensureMySqlCustomerContactColumns');
    expect(external).toContain("storeName === 'customers'");
    expect(external).toContain('mysql.customers.column_added');
  });
});
