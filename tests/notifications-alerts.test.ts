import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p: string) => readFileSync(p, 'utf8');

function iso(daysFromToday: number) {
  const d = new Date(); d.setDate(d.getDate() + daysFromToday);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function makeHarness(config: Record<string, unknown>) {
  const stores = new Map<string, Array<Record<string, unknown>>>();
  const seed = (name: string, rows: Array<Record<string, unknown>>) => stores.set(name, rows);
  seed('settings', [{ id: 'notification-alert-config', ...config }, { id: 'app-settings' }]);
  seed('notifications', []);
  seed('orders', [
    { id: 'ord-overdue', documentType: 'invoice', status: 'confirmed', referenceCode: 'FAV-2026-001', customerId: 'cust-1', documentDate: iso(-40), paymentTerms: '30 Jours', total: 120000, currency: 'DZD' },
    { id: 'ord-paid', documentType: 'invoice', status: 'paid', referenceCode: 'FAV-2026-002', documentDate: iso(-40), paymentTerms: '30 Jours', total: 5000 }
  ]);
  seed('purchaseDocuments', [
    { id: 'pur-soon', documentType: 'purchase_invoice', status: 'confirmed', referenceCode: 'FAC-2026-009', supplierId: 'sup-1', documentDate: iso(-26), paymentTerms: '30 Jours', total: 80000, currency: 'DZD' }
  ]);
  seed('customers', [{ id: 'cust-1', name: 'Clinique El Azhar' }]);
  seed('suppliers', [{ id: 'sup-1', name: 'BioMed SARL' }]);
  for (const name of ['tenders', 'productLots', 'products', 'taxRecords', 'cnasDeclarations', 'cnasPayments', 'casnosDeclarations', 'casnosPayments', 'companyMinutes', 'socialAccounts']) seed(name, []);
  const sandbox: Record<string, unknown> = {};
  sandbox.window = sandbox;
  sandbox.i18n = { currentLang: 'fr', t: (_k: string, f: string) => f || _k, formatCurrency: (v: number) => `${v} DZD`, formatDate: (v: string) => String(v || '').slice(0, 10) };
  sandbox.SariUtils = { escapeHtml: (v: unknown) => String(v ?? '') };
  sandbox.auth = { currentUser: { id: 'u1' }, can: () => true };
  sandbox.sariDB = {
    getAll: async (store: string) => [...(stores.get(store) || [])],
    getById: async (store: string, id: string) => (stores.get(store) || []).find((r) => r.id === id) || null,
    save: async (store: string, rec: Record<string, unknown>) => {
      const rows = stores.get(store) || []; const idx = rows.findIndex((r) => r.id === rec.id);
      if (idx >= 0) rows[idx] = rec; else rows.push(rec); stores.set(store, rows); return rec;
    }
  };
  sandbox.crypto = crypto;
  vm.createContext(sandbox);
  const code = read('js/modules/notifications.js').replace(/export\s*\{\s*\};?\s*$/, '');
  vm.runInContext(code, sandbox);
  return { module: (sandbox as { NotificationsModule: never }).NotificationsModule as unknown as { generateAlerts: () => Promise<number>; state: { notifications: never[] }; titleOf: (n: Record<string, unknown>) => string }, stores };
}

describe('notification alert engine', () => {
  it('creates customer/supplier due alerts and deduplicates by alertKey', async () => {
    const { module: mod, stores } = makeHarness({ taxRegime: 'reel', leadDays: { fiscal: 25 } });
    const first = await mod.generateAlerts();
    expect(first).toBeGreaterThanOrEqual(3);
    const notifs = stores.get('notifications') || [];
    expect(notifs.some((n) => n.type === 'invoice_overdue' && n.documentId === 'ord-overdue')).toBe(true);
    expect(notifs.some((n) => n.type === 'supplier_due' && n.documentId === 'pur-soon')).toBe(true);
    expect(notifs.some((n) => String(n.alertKey).startsWith('fiscal:g50:'))).toBe(true);
    expect(notifs.some((n) => n.documentId === 'ord-paid')).toBe(false);
    const second = await mod.generateAlerts();
    expect(second).toBe(0);
  });

  it('forfaitaire regime skips G50 and emits IFU deadlines instead', async () => {
    const { module: mod, stores } = makeHarness({ taxRegime: 'forfaitaire', leadDays: { fiscal: 400 } });
    await mod.generateAlerts();
    const keys = (stores.get('notifications') || []).map((n) => String(n.alertKey));
    expect(keys.some((k) => k.startsWith('fiscal:g50'))).toBe(false);
    expect(keys.some((k) => k.startsWith('fiscal:ifu-g12:'))).toBe(true);
  });

  it('translates legacy seed notifications by id fallback', () => {
    const { module: mod } = makeHarness({});
    (mod as unknown as { state: { notifications: never[] } }).state.notifications = [];
    const titleOf = (mod as unknown as { titleOf: (n: Record<string, unknown>) => string }).titleOf;
    expect(titleOf({ id: 'notif-01', title: 'Alerte Péremption Proche - Consommables' })).toContain('Péremption');
  });
});

describe('notification center UI + fiscal regime wiring', () => {
  it('fixes the search submit alignment (fit-content wrapper)', () => {
    const source = read('js/modules/notifications.js');
    expect(source).toContain('notif-search-wrap');
    expect(read('css/styles.css')).toContain('.notif-search-wrap{height:fit-content}');
  });

  it('ships the alert configuration panel with official DZ dates', () => {
    const source = read('js/modules/notifications.js');
    expect(source).toContain('configHtml()');
    expect(source).toContain("g50Day: 20");
    expect(source).toContain("bilan: '04-30'");
    expect(source).toContain("das: '01-31'");
    expect(source).toContain("base: '03-01'");
    expect(source).toContain("payment: '06-30'");
    expect(source).toContain("ag: '06-30'");
    expect(source).toContain('generateAlerts');
  });

  it('adds the tax regime select in the Taxes module and persists it', () => {
    const taxes = read('js/modules/taxes.js');
    expect(taxes).toContain('setTaxRegime');
    expect(taxes).toContain('taxRegime');
    expect(taxes).toContain('forfaitaire');
  });

  it('no demo notifications are seeded (fresh base starts empty)', () => {
    const db = read('js/db.js');
    expect(db).not.toContain("titleI18n: { fr: 'Alerte Péremption Proche - Consommables', ar:");
    expect(db).not.toContain("messageI18n: { fr: 'Le navire [SHIP-2026-002]");
    // former demo notification identifiers are only purged, never seeded
    expect(db).toContain("'notif-01','notif-02','notif-03'");
  });
});
