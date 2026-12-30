import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');
const settingsSource = source('js/modules/settings.js');
const purchasesSource = source('js/modules/purchases.js');
const salesSource = source('js/modules/sales.js');
const inventorySource = source('js/modules/inventory.js');
const opsSource = source('js/modules/inventory-ops.js');
const stylesSource = source('css/styles.css');
const referenceCodesSource = source('js/reference-codes.js');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyModule = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRecord = Record<string, any>;

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const escapeHtml = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#039;');

/** Loads js/reference-codes.js (for {PRODID} rendering). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function loadReferenceCodes(): AnyModule {
  const code = referenceCodesSource.replace(/export\s*\{\s*\};?\s*$/, '') + '\nreturn ReferenceCodeManager;';
  const factory = new Function('window', 'sariDB', code) as (...args: unknown[]) => AnyModule;
  return factory({}, { getById: async () => null, save: async () => undefined });
}

/** Loads settings.js (ProcessConfig + SettingsModule) with an in-memory sariDB. */
function loadSettings() {
  const code = settingsSource.replace(/export\s*\{\s*\};?\s*$/, '') + '\nreturn { ProcessConfig, SettingsModule };';
  const stores = new Map<string, AnyRecord[]>();
  stores.set('settings', [{ id: 'app-settings' }]);
  stores.set('products', [{ id: 'prod-1', sku: 'PPE-MSK-050', referenceCode: 'SARI-PRO01-00042', warehouseId: 'wh-1', stock: 10, numericId: 42 }]);
  stores.set('productLots', [
    { id: 'lot-1', productId: 'prod-1', lotNumber: 'LOT-OLD-1', warehouseId: 'wh-1', quantity: 5, status: 'active', expirationDate: '2026-01-01' },
    { id: 'lot-2', productId: 'prod-1', lotNumber: 'LOT-OLD-2', warehouseId: 'wh-1', quantity: 100, status: 'active', expirationDate: '2027-06-01' }
  ]);
  stores.set('stockMovements', []);
  stores.set('notifications', []);
  stores.set('purchaseDocuments', []);
  stores.set('orders', []);
  const sariDB = {
    getById: async (store: string, id: string) => clone(stores.get(store)?.find(row => row.id === id) ?? null),
    getAll: async (store: string) => clone(stores.get(store) || []),
    save: async (store: string, row: AnyRecord) => {
      const rows = stores.get(store) || [];
      const index = rows.findIndex(item => item.id === row.id);
      if (index >= 0) rows[index] = clone(row); else rows.push(clone(row));
      stores.set(store, rows);
      return clone(row);
    }
  };
  const factory = new Function(
    'window', 'document', 'i18n', 'SariUtils', 'auth', 'app', 'sariDB', 'localStorage', code
  ) as (...args: unknown[]) => AnyModule;
  const loaded: AnyModule = factory(
    { auth: { currentUser: { id: 'user-1', name: 'Testeur' } } },
    { getElementById: () => null },
    { currentLang: 'fr', t: (key: string, fallback = '') => fallback || key },
    { escapeHtml },
    { can: () => true, currentRole: 'admin', currentUser: { id: 'user-1', name: 'Testeur' } },
    { showToast: () => undefined },
    sariDB,
    { getItem: () => null, setItem: () => undefined }
  );
  return { ...loaded, stores, sariDB };
}

/** Loads InventoryOpsModule with minimal stubs to exercise lot filters functionally. */
function loadInventoryOps() {
  const code = opsSource.replace(/export\s*\{\s*\};?\s*$/, '') + '\nreturn InventoryOpsModule;';
  const products = [
    { id: 'prod-1', name: 'Masque IIR', sku: 'PPE-MSK-050', referenceCode: 'SARI-PRO01-00042' },
    { id: 'prod-2', name: 'Gants nitrile', sku: 'PPE-GNT-100', referenceCode: 'SARI-PRO01-00043' }
  ];
  const warehouses = [
    { id: 'wh-1', name: 'Dépôt Alger', code: 'ALG' },
    { id: 'wh-2', name: 'Dépôt Sud', code: 'SUD' }
  ];
  const factory = new Function(
    'window', 'document', 'i18n', 'SariUtils', 'TableSort', 'DialogManager', 'auth', 'app', 'sariDB', 'ManagedAutocomplete', code
  ) as (...args: unknown[]) => AnyModule;
  const mod: AnyModule = factory(
    {}, {}, { currentLang: 'fr', t: (key: string, fallback = '') => fallback || key },
    { escapeHtml }, {}, {}, { can: () => true }, {}, {}, {}
  );
  mod.state.products = products;
  mod.state.warehouses = warehouses;
  mod.state.lots = [
    { id: 'lot-1', productId: 'prod-1', warehouseId: 'wh-1', lotNumber: 'L1', status: 'active' },
    { id: 'lot-2', productId: 'prod-2', warehouseId: 'wh-2', lotNumber: 'L2', status: 'active' },
    { id: 'lot-3', productId: 'prod-1', warehouseId: 'wh-2', lotNumber: 'L3', status: 'active' }
  ];
  Object.assign(mod.state, {
    lotProduct: 'all', lotProductQuery: '', lotWarehouse: 'all', lotWarehouseQuery: '',
    lotStatus: 'all', lotNumber: '', lotMfgFrom: '', lotMfgTo: '', lotExpFrom: '', lotExpTo: ''
  });
  return { mod, products, warehouses };
}

describe('{PRODID} token — lot code bound to the immutable product id', () => {
  it('renders the padded immutable product id', () => {
    const manager = loadReferenceCodes();
    const def = { code: 'LOT', mask: 'SARI-LOT-{PRODID}-{SEQ}', sequenceMinDigits: 5, subTypeOptions: [] };
    expect(manager.render(def, 7, { productNumericId: 42 })).toBe('SARI-LOT-00042-00007');
    expect(manager.render(def, 7, { productNumericId: '7' })).toBe('SARI-LOT-00007-00007');
    expect(manager.render(def, 7, {})).toBe('SARI-LOT-NA-00007');
  });
});

describe('ProcessConfig defaults + persistence', () => {
  it('orders the commercial steps logically by default', async () => {
    const { ProcessConfig } = loadSettings();
    const config = ProcessConfig.normalize({});
    const keys = config.steps.map((step: AnyRecord) => step.key);
    expect(keys.indexOf('purchase_reception')).toBeLessThan(keys.indexOf('purchase_invoice'));
    expect(keys.indexOf('sales_order')).toBeLessThan(keys.indexOf('sales_delivery'));
    expect(keys.indexOf('sales_delivery')).toBeLessThan(keys.indexOf('sales_invoice'));
    expect(config.stockOnReception).toBe('auto');
    expect(config.lotAllocationOnSale).toBe('none');
  });

  it('round-trips a custom step order through settings', async () => {
    const { ProcessConfig } = loadSettings();
    const custom = ProcessConfig.defaults();
    custom.steps = [...custom.steps].reverse();
    await ProcessConfig.save(custom);
    const loaded = await ProcessConfig.get();
    expect(loaded.steps[0].key).toBe('payment');
    expect(loaded.steps.at(-1).key).toBe('purchase_quote');
  });
});

describe('ProcessConfig notifications', () => {
  it('creates internal and queued external notifications when enabled on the step', async () => {
    const { ProcessConfig, stores } = loadSettings();
    const config = ProcessConfig.defaults();
    const step = config.steps.find((item: AnyRecord) => item.key === 'purchase_reception');
    step.notifyInternal = true;
    step.notifyExternal = true;
    step.externalChannel = 'webhook';
    step.externalRecipients = 'https://hooks.example.test/erp';
    await ProcessConfig.save(config);

    await ProcessConfig.notify('purchase_reception', { title: 'Réception validée', message: 'REC-1 entrée en stock', referenceCode: 'REC-1' });

    const notifications = stores.get('notifications') || [];
    expect(notifications).toHaveLength(2);
    expect(notifications.find((item: AnyRecord) => item.channel === 'internal')).toBeTruthy();
    const external = notifications.find((item: AnyRecord) => item.channel === 'external');
    expect(external?.externalChannel).toBe('webhook');
    expect(external?.recipients).toBe('https://hooks.example.test/erp');
    expect(['sent', 'failed']).toContain(external?.status);
  });

  it('stays silent when notifications are disabled', async () => {
    const { ProcessConfig, stores } = loadSettings();
    await ProcessConfig.notify('purchase_reception', { title: 'Silencieux' });
    expect(stores.get('notifications')).toHaveLength(0);
  });
});

describe('ProcessConfig reception stock automation', () => {
  it('creates the absent lot, applies the entry movement once (idempotent)', async () => {
    const { ProcessConfig, stores } = loadSettings();
    const doc = {
      id: 'rec-1', documentType: 'goods_receipt', referenceCode: 'SARI-REC26-00001', documentDate: '2026-02-01',
      items: [{ productId: 'prod-1', qty: 10, lotNumber: 'LOT-FOUR-9' }]
    };
    const ids = await ProcessConfig.applyReceptionStock(doc);
    expect(ids).toHaveLength(1);
    const lots = stores.get('productLots') || [];
    const created = lots.find((item: AnyRecord) => item.lotNumber === 'LOT-FOUR-9');
    expect(created).toBeTruthy();
    expect(created.quantity).toBe(10);
    expect(stores.get('products')?.[0].stock).toBe(20);
    const movements = stores.get('stockMovements') || [];
    expect(movements[0]).toMatchObject({ type: 'in', quantity: 10, delta: 10, lotId: created.id, sourceType: 'purchaseDocument', sourceId: 'rec-1' });

    const again = await ProcessConfig.applyReceptionStock(stores.get('purchaseDocuments')?.[0] || doc);
    expect(again).toEqual(ids);
    expect(stores.get('products')?.[0].stock).toBe(20);
  });

  it('skips lot-less lines when reception requires a lot', async () => {
    const { ProcessConfig, stores } = loadSettings();
    const config = ProcessConfig.defaults();
    config.receptionRequiresLot = true;
    await ProcessConfig.save(config);
    const doc = { id: 'rec-2', documentType: 'goods_receipt', items: [{ productId: 'prod-1', qty: 4 }] };
    expect(await ProcessConfig.applyReceptionStock(doc)).toEqual([]);
    expect(stores.get('products')?.[0].stock).toBe(10);
  });

  it('creates the purchase invoice automatically when the step is configured so', async () => {
    const { ProcessConfig, stores } = loadSettings();
    const config = ProcessConfig.defaults();
    config.steps.find((item: AnyRecord) => item.key === 'purchase_invoice').mode = 'auto-create-if-absent';
    await ProcessConfig.save(config);
    const reception = { id: 'rec-3', documentType: 'goods_receipt', referenceCode: 'REC-3', supplierId: 'sup-1', currency: 'USD', items: [{ productId: 'prod-1', qty: 2 }] };
    const created = await ProcessConfig.maybeAutoCreateInvoice(reception, config);
    expect(created).toMatchObject({ documentType: 'purchase_invoice', status: 'draft', sourceDocumentId: 'rec-3' });
    const again = await ProcessConfig.maybeAutoCreateInvoice(reception, config);
    expect(again.id).toBe(created.id);
    expect((stores.get('purchaseDocuments') || []).filter((item: AnyRecord) => item.documentType === 'purchase_invoice')).toHaveLength(1);
  });
});

describe('ProcessConfig sale stock automation (FEFO)', () => {
  it('allocates lots FEFO-first and decrements traced quantities', async () => {
    const { ProcessConfig, stores } = loadSettings();
    const config = ProcessConfig.defaults();
    config.lotAllocationOnSale = 'fefo';
    await ProcessConfig.save(config);
    const order = { id: 'ord-1', documentType: 'delivery_note', referenceCode: 'SARI-LIV26-00001' };
    const ids = await ProcessConfig.applySaleStock(order, [{ productId: 'prod-1', qty: 7 }]);
    expect(ids).toHaveLength(2);
    const lots = stores.get('productLots') || [];
    expect(lots.find((item: AnyRecord) => item.id === 'lot-1')?.quantity).toBe(0);
    expect(lots.find((item: AnyRecord) => item.id === 'lot-2')?.quantity).toBe(98);
    expect(stores.get('products')?.[0].stock).toBe(3);
    const movements = stores.get('stockMovements') || [];
    expect(movements.map((item: AnyRecord) => item.lotId)).toEqual(['lot-1', 'lot-2']);
    expect(movements.every((item: AnyRecord) => item.type === 'out' && item.sourceId === 'ord-1')).toBe(true);
  });

  it('does nothing in manual mode', async () => {
    const { ProcessConfig, stores } = loadSettings();
    const config = ProcessConfig.defaults();
    config.stockOnSale = 'manual';
    await ProcessConfig.save(config);
    const ids = await ProcessConfig.applySaleStock({ id: 'ord-2', documentType: 'invoice' }, [{ productId: 'prod-1', qty: 3 }]);
    expect(ids).toEqual([]);
    expect(stores.get('products')?.[0].stock).toBe(10);
  });
});

describe('lots list autocomplete filters (word search)', () => {
  let ctx: ReturnType<typeof loadInventoryOps>;
  beforeEach(() => { ctx = loadInventoryOps(); });

  it('filters products by free words over name/SKU/reference when nothing is selected', () => {
    const { mod } = ctx;
    mod.state.lotProductQuery = 'masque iir';
    expect(mod.lotsFiltered().map((lot: AnyRecord) => lot.id)).toEqual(['lot-1', 'lot-3']);
    mod.state.lotProductQuery = 'PPE-GNT';
    expect(mod.lotsFiltered().map((lot: AnyRecord) => lot.id)).toEqual(['lot-2']);
  });

  it('filters warehouses by words, accent-insensitively', () => {
    const { mod } = ctx;
    mod.state.lotWarehouseQuery = 'depot sud';
    expect(mod.lotsFiltered().map((lot: AnyRecord) => lot.id)).toEqual(['lot-2', 'lot-3']);
  });

  it('a selected product id wins over the free-text query', () => {
    const { mod } = ctx;
    mod.state.lotProduct = 'prod-2';
    mod.state.lotProductQuery = 'masque';
    expect(mod.lotsFiltered().map((lot: AnyRecord) => lot.id)).toEqual(['lot-2']);
  });
});

describe('process configuration wiring (source)', () => {
  it('exposes the Processus tab with drag & drop steps and save', () => {
    expect(settingsSource).toContain("setTab('productProcess')");
    expect(settingsSource).toContain('renderProductProcessTab');
    expect(settingsSource).toContain('dragStartProcessAction');
    expect(settingsSource).toContain('dragOverProcessAction');
    expect(settingsSource).not.toContain('dragStartProcessStep');
    expect(settingsSource).toContain('réordonner les sous-étapes');
    expect(settingsSource).toContain('saveProductProcess');
    expect(settingsSource).toContain('window.ProcessConfig = ProcessConfig');
    expect(stylesSource).toContain('.process-step-row');
    expect(stylesSource).toContain('@keyframes processStepIn');
  });

  it('hooks purchases and sales into the process engine', () => {
    expect(purchasesSource).toContain('afterReceptionValidated');
    expect(salesSource).toContain('onSaleCreated');
    expect(salesSource).toContain('maybeAutoDeliveryNote');
  });

  it('wires lot autocomplete filters, product codes and consultation links', () => {
    expect(opsSource).toContain("id:'lot-filter-product'");
    expect(opsSource).toContain("id:'lot-filter-warehouse'");
    expect(opsSource).toContain('syncLotFilter');
    expect(opsSource).toContain('productCodeLine');
    expect(opsSource).toContain("InventoryModule?.openDetail");
    expect(inventorySource).toContain('id="form-lot-ac"');
    expect(inventorySource).toContain('onLotInput(this.value)');
    expect(inventorySource).toContain('form-lot-dropdown');
    expect(inventorySource).toContain('syncProductLotDates');
    expect(inventorySource).toContain("id:'form-parent'");
    expect(inventorySource).toContain('variantPackaging');
  });
});

describe('ProcessConfig v2 — tokens, migration, sub-actions', () => {
  it('substitutes document tokens and blanks unknown ones', () => {
    const { ProcessConfig } = loadSettings();
    expect(ProcessConfig.substitute('{{referenceCode}}|{{stepKey}}|{{total}}|{{unknown}}', { referenceCode: 'SARI-REC26-1', stepKey: 'purchase_reception', total: 1500 })).toBe('SARI-REC26-1|purchase_reception|1500|');
  });

  it('migrates legacy flags into sub-actions', () => {
    const { ProcessConfig } = loadSettings();
    const normalized = ProcessConfig.normalize({ steps: [{ key: 'purchase_reception', notifyExternal: true, externalChannel: 'webhook', externalRecipients: 'https://legacy.test/hook', notifyInternal: true }] });
    const step = normalized.steps.find((item: AnyRecord) => item.key === 'purchase_reception');
    const types = (step.actions || []).map((action: AnyRecord) => action.type);
    expect(types).toContain('notify_webhook');
    expect(types).toContain('notify_internal');
    expect(types).toContain('stock_in');
    expect(step.actions.find((action: AnyRecord) => action.type === 'notify_webhook')?.urlTemplate).toBe('https://legacy.test/hook');
  });

  it('runs a stock_out sub-action on sale creation (FEFO allocation)', async () => {
    const { ProcessConfig, stores } = loadSettings();
    const config = ProcessConfig.defaults();
    const step = config.steps.find((item: AnyRecord) => item.key === 'sales_invoice');
    step.actions = [{ type: 'stock_out', enabled: true, allocation: 'fefo' }];
    await ProcessConfig.save(config);
    const order = { id: 'ord-9', documentType: 'invoice', referenceCode: 'SARI-FAV26-9', items: [{ productId: 'prod-1', qty: 2 }] };
    const results = await ProcessConfig.onSaleCreated(order);
    expect(results.some((result: AnyRecord) => result.type === 'stock_out' && result.ok)).toBe(true);
    expect(stores.get('products')?.[0].stock).toBe(8);
    const movements = stores.get('stockMovements') || [];
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({ type: 'out', quantity: 2, lotId: 'lot-1' });
  });

  it('creates a draft document once via the create_document sub-action', async () => {
    const { ProcessConfig, stores } = loadSettings();
    const config = ProcessConfig.defaults();
    const step = config.steps.find((item: AnyRecord) => item.key === 'purchase_reception');
    step.actions = [{ type: 'create_document', enabled: true, targetType: 'purchase_invoice' }];
    await ProcessConfig.save(config);
    const doc = { id: 'rec-9', documentType: 'goods_receipt', status: 'received', items: [] as AnyRecord[] };
    const event = { document: doc, store: 'purchaseDocuments', documentType: 'goods_receipt', documentId: 'rec-9', referenceCode: 'REC-9' };
    await ProcessConfig.executeStepActions('purchase_reception', event);
    await ProcessConfig.executeStepActions('purchase_reception', event);
    const invoices = (stores.get('purchaseDocuments') || []).filter((item: AnyRecord) => item.documentType === 'purchase_invoice' && item.sourceDocumentId === 'rec-9');
    expect(invoices).toHaveLength(1);
    expect(invoices[0].status).toBe('draft');
  });
});

describe('wave wiring (source)', () => {
  it('exposes lot/category scripts, grouped variants and the rich product sheet', () => {
    expect(settingsSource).toContain('recalculateAllLotCodes');
    expect(settingsSource).toContain('reorderProductCategories');
    expect(settingsSource).toContain('Scripts de maintenance');
    expect(inventorySource).not.toContain('Recalculer codes de lots');
    expect(inventorySource).not.toContain('InventoryModule.recalculateAllLotCodes');
    expect(inventorySource).toContain('variantView');
    expect(inventorySource).toContain('Description détaillée');
    expect(settingsSource).toContain('showProcessHelp');
    expect(settingsSource).toContain('executeStepActions');
  });

  it('adds dynamic company types across db, master data and partner lists', () => {
    const dbSource2 = source('js/db.js');
    const masterSource = source('js/modules/master-data.js');
    const customersSource = source('js/modules/customers.js');
    const suppliersSource = source('js/modules/suppliers.js');
    expect(dbSource2).toContain('companyTypes');
    expect(dbSource2).toContain('seedCompanyTypes');
    expect(masterSource).toContain('companyTypes:{');
    expect(customersSource).toContain('filterCompanyType');
    expect(customersSource).toContain('cust-company-type');
    expect(suppliersSource).toContain('sup-company-type');
    expect(suppliersSource).toContain('filterCompanyType');
    expect(settingsSource).toContain('cfg-company-type');
    expect(settingsSource).toContain('documentCodeTokenHelpHtml');
    expect(settingsSource).toContain("name:'_tokenHelp'");
    expect(source('js/dialogs.js')).toContain("field.type === 'html'");
    const externalDbSource = source('external-db.js');
    expect(externalDbSource).toContain("companyTypes: 'company_types'");
    expect(source('sql/migrations/019_company_types.sql')).toContain('CREATE TABLE IF NOT EXISTS `company_types`');
    expect(source('js/reference-codes.js')).toContain('generateLotReferenceCode');
  });
});
