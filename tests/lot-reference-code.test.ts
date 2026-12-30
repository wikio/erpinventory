import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');
const dbSource = source('js/db.js');
const opsSource = source('js/modules/inventory-ops.js');
const batchSelectSource = source('js/batch-select.js');
const referenceCodesSource = source('js/reference-codes.js');
const schemaSource = source('sql/schema.sql');
const migration018 = source('sql/migrations/018_product_lot_reference_code.sql');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyModule = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRecord = Record<string, any>;

const escapeHtml = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** Loads js/reference-codes.js with an in-memory documentCodes/sequenceCounters stub. */
function loadReferenceCodeManager(mask = 'SARI-LOT{YY}-{SEQ}') {
  const code = referenceCodesSource.replace(/export\s*\{\s*\};?\s*$/, '') + '\nreturn ReferenceCodeManager;';
  const definition = {
    id: 'LOT', code: 'LOT', mask, maskType: 'Standard', sequenceMinDigits: 5,
    resetFrequency: 'yearly', isActive: true, subTypeOptions: []
  };
  const counters = new Map<string, AnyRecord>();
  const sariDB = {
    getById: async (store: string, id: string) => {
      if (store === 'documentCodes' && id === 'LOT') return definition;
      return counters.get(id) ?? null;
    },
    save: async (store: string, row: AnyRecord) => { counters.set(row.id, clone(row)); return row; }
  };
  const factory = new Function('window', 'sariDB', code) as (...args: unknown[]) => AnyModule;
  const manager: AnyModule = factory({}, sariDB);
  return { manager, definition, counters };
}

function loadBatchSelect(): AnyModule {
  const code = batchSelectSource.replace(/export\s*\{\s*\};?\s*$/, '') + '\nreturn BatchSelect;';
  const factory = new Function('window', 'SariUtils', 'DialogManager', code) as (...args: unknown[]) => AnyModule;
  return factory({}, { escapeHtml: (v: unknown) => String(v ?? '') }, { confirm: async () => true });
}

/**
 * Loads InventoryOpsModule with stubs. The sariDB stub mimics the persistence
 * layer: it assigns numericId and derives referenceCode from the LOT mask.
 */
function loadInventoryOps() {
  const code = opsSource.replace(/export\s*\{\s*\};?\s*$/, '') + '\nreturn InventoryOpsModule;';
  const lots = new Map<string, AnyRecord>();
  let sequence = 0;
  let formValues: AnyRecord = {};
  const toasts: Array<{ message: string; type?: string }> = [];
  const products = [{ id: 'prod-1', referenceCode: 'SARI-PRO01-00001', name: 'Masque IIR' }];
  const warehouses = [{ id: 'wh-1', name: 'Dépôt Alger' }];
  const sariDB = {
    save: async (_store: string, row: AnyRecord) => {
      const previous = lots.get(row.id);
      const record = clone(row);
      if (!previous) { sequence += 1; record.numericId = sequence; } else record.numericId = previous.numericId;
      const yy = String(record.manufacturingDate || '2026').slice(2, 4);
      record.referenceCode = `SARI-LOT${yy}-${String(record.numericId).padStart(5, '0')}`;
      lots.set(record.id, clone(record));
      return clone(record);
    },
    getById: async (store: string, id: string) => {
      if (store === 'productLots') return lots.has(id) ? clone(lots.get(id)) : null;
      return {};
    },
    getAll: async (store: string) => {
      if (store === 'products') return clone(products);
      if (store === 'warehouses') return clone(warehouses);
      if (store === 'productLots') return [...lots.values()].map(item => clone(item));
      return [];
    }
  };
  const factory = new Function(
    'window', 'document', 'i18n', 'SariUtils', 'TableSort',
    'DialogManager', 'auth', 'app', 'sariDB', 'ManagedAutocomplete', 'BatchSelect', code
  ) as (...args: unknown[]) => AnyModule;
  const mod: AnyModule = factory(
    { SariIcons: { hydrate: () => undefined } },
    { getElementById: () => ({ innerHTML: '' }) },
    { currentLang: 'fr', t: (key: string, fallback = '') => fallback || key, formatDate: (value: string) => value || '' },
    { escapeHtml },
    { ensure: () => undefined, apply: (_key: string, rows: unknown[]) => rows, th: () => '' },
    { form: async () => formValues, confirm: async () => true },
    { can: () => true, currentUser: { id: 'user-1', name: 'Testeur' } },
    { showToast: (message: string, type?: string) => { toasts.push({ message, type }); } },
    sariDB,
    { html: () => '', set: () => '' },
    loadBatchSelect()
  );
  mod.state.products = products;
  mod.state.warehouses = warehouses;
  mod.state.lots = [];
  return { mod, lots, toasts, setForm: (values: AnyRecord) => { formValues = values; } };
}

const baseForm = {
  productId: 'prod-1', warehouseId: 'wh-1', quantity: '50',
  manufacturingDate: '2026-01-15', expirationDate: '2029-01-10', status: 'active'
};

describe('LOT reference mask (configurable like the existing types)', () => {
  it('renders the LOT mask with year and padded sequence', () => {
    const { manager, definition } = loadReferenceCodeManager();
    expect(manager.render(definition, 42, { date: '2026-03-05' })).toBe('SARI-LOT26-00042');
    expect(manager.render(definition, 7, { date: '2025-12-31' })).toBe('SARI-LOT25-00007');
  });

  it('honours a customised mask (sub-type, 4-digit year) exactly like PRO/IMP masks', () => {
    const { manager, definition } = loadReferenceCodeManager('LOT-{YYYY}-{SUBTYPE}-{SEQ}');
    expect(manager.render(definition, 3, { date: '2026-01-15', subType: '1' })).toBe('LOT-2026-01-00003');
  });

  it('links the lot code to the product SKU via the {PRODUCT} token', () => {
    const { manager, definition } = loadReferenceCodeManager('SARI-LOT-{PRODUCT}-{SEQ}');
    expect(manager.render(definition, 7, { productCode: 'PPE-MSK-050' })).toBe('SARI-LOT-PPE-MSK-050-00007');
  });

  it('supports the full product reference via {PRODUCTREF} and sanitises values', () => {
    const { manager, definition } = loadReferenceCodeManager('LOT-{PRODUCTREF}-{SEQ}');
    expect(manager.render(definition, 3, { productRef: 'SARI-PRO01-00042' })).toBe('LOT-SARI-PRO01-00042-00003');
    const other = loadReferenceCodeManager('SARI-LOT-{PRODUCT}-{SEQ}');
    expect(other.manager.render(other.definition, 1, { productCode: 'ppe msk/050' })).toBe('SARI-LOT-PPEMSK050-00001');
    expect(other.manager.render(other.definition, 1, {})).toBe('SARI-LOT-NA-00001');
  });

  it('builds SARI-LOT-PRO01-00042-00007 via the {PRODREF} token (product ref without SARI-)', () => {
    const { manager, definition } = loadReferenceCodeManager('SARI-LOT-{PRODREF}-{SEQ}');
    expect(manager.render(definition, 7, { productRef: 'SARI-PRO01-00042' })).toBe('SARI-LOT-PRO01-00042-00007');
    // A product reference that does not start with SARI- is used as-is.
    expect(manager.render(definition, 7, { productRef: 'PRO03-00123' })).toBe('SARI-LOT-PRO03-00123-00007');
    // No product context: falls back to the product-code token value (NA).
    expect(manager.render(definition, 7, {})).toBe('SARI-LOT-NA-00007');
  });

  it('exposes the product category code as {SUBTYPE} in lot masks', () => {
    const { manager, definition } = loadReferenceCodeManager('SARI-LOT{SUBTYPE}-{PRODUCT}-{SEQ}');
    expect(manager.render(definition, 9, { subType: '01', productCode: 'PPE-MSK-050' })).toBe('SARI-LOT01-PPE-MSK-050-00009');
  });

  it('generate() consumes the LOT preview sequence', async () => {
    const { manager } = loadReferenceCodeManager();
    expect(await manager.generate('LOT', { date: '2026-03-05' })).toBe('SARI-LOT26-00001');
    expect(await manager.generate('LOT', { date: '2026-03-05' })).toBe('SARI-LOT26-00002');
  });
});

describe('lot number auto-generation in the lot form', () => {
  let ctx: ReturnType<typeof loadInventoryOps>;
  beforeEach(() => { ctx = loadInventoryOps(); });

  it('fills a blank lot number with the generated LOT reference code', async () => {
    const { mod, lots, setForm } = ctx;
    setForm({ ...baseForm, lotNumber: '' });
    await mod.editLot();
    expect(lots.size).toBe(1);
    const [lot] = [...lots.values()];
    expect(lot.referenceCode).toBe('SARI-LOT26-00001');
    expect(lot.lotNumber).toBe('SARI-LOT26-00001');
    expect(lot.quantity).toBe(50);
  });

  it('keeps a manually entered supplier lot number untouched', async () => {
    const { mod, lots, setForm } = ctx;
    setForm({ ...baseForm, lotNumber: 'LOT-FOURNISSEUR-9' });
    await mod.editLot();
    const [lot] = [...lots.values()];
    expect(lot.lotNumber).toBe('LOT-FOURNISSEUR-9');
    expect(lot.referenceCode).toBe('SARI-LOT26-00001');
  });

  it('trims whitespace-only lot numbers and generates the code instead', async () => {
    const { mod, lots, setForm } = ctx;
    setForm({ ...baseForm, lotNumber: '   ' });
    await mod.editLot();
    const [lot] = [...lots.values()];
    expect(lot.lotNumber).toBe(lot.referenceCode);
  });
});

describe('LOT type wiring (types list, derivation, MySQL)', () => {
  it('derives the LOT reference for productLots from the manufacturing date', () => {
    expect(dbSource).toContain("storeName==='productLots'){code='LOT';context.date=record.manufacturingDate||record.createdAt;");
    // The lot context carries the linked product code/reference and its category sub-type.
    expect(dbSource).toContain("context.productCode=product?.sku||product?.referenceCode||''");
    expect(dbSource).toContain("context.productRef=product?.referenceCode||''");
    expect(dbSource).toContain("context.subType=category?.code||'01'");
  });

  it('freezes auto-generated lot codes so product reorder/SKU changes cannot alter them', () => {
    expect(dbSource).toContain("storeName==='productLots'&&record.referenceCode&&record.lotNumber===record.referenceCode");
  });

  it('seeds LOT for fresh databases and creates it for existing ones', () => {
    expect(dbSource).toContain("'LOT|Lot / Batch'");
    expect(dbSource).toContain("getById('documentCodes','LOT')");
    expect(dbSource).toContain("mask:'SARI-LOT{YY}-{SEQ}'");
    expect(dbSource).toContain("LOT:{fr:'Lot / Batch'");
  });

  it('makes the lot number optional with the automatic LOT code in the form', () => {
    expect(opsSource).toContain('N° lot (vide = code LOT automatique)');
    expect(opsSource).toContain('saved.lotNumber=saved.referenceCode');
    expect(opsSource).not.toContain("label:'N° lot',value:old.lotNumber||'',required:true");
  });

  it('persists reference_code on product_lots (schema + migration 018)', () => {
    expect(schemaSource).toContain('`reference_code` VARCHAR(150) NULL UNIQUE');
    expect(migration018).toContain('ALTER TABLE `product_lots` ADD COLUMN IF NOT EXISTS `reference_code`');
  });
});

describe('automatic fields for all modules — generic tokens, aliases, lot rebuild', () => {
  it('resolves generic *NumericId / *Ref / *Code context arguments for any module', () => {
    const { manager, definition } = loadReferenceCodeManager('{CUSTOMERID}-{SUPPLIERREF}-{WAREHOUSECODE}-{CATEGORYID}-{SEQ}');
    const rendered = manager.render(definition, 9, {
      customerNumericId: 11,
      supplierRef: 'SARI-FOU04-00009',
      warehouseCode: 'wh-alger',
      categoryNumericId: 3
    });
    expect(rendered).toBe('00011-SARI-FOU04-00009-WH-ALGER-00003-00009');
  });

  it('exposes friendly aliases for product, employee and category ids', () => {
    const { manager, definition } = loadReferenceCodeManager('{PRODID}/{PRODUCTID}/{EMPID}/{EMPLOYEEID}/{CATEGORYCODE}/{LOTID}/{ID}');
    const rendered = manager.render(definition, 7, { productNumericId: 42, employeeNumericId: 5, subType: '03' });
    expect(rendered).toBe('00042/00042/00005/00005/03/00007/7');
  });

  it('rebuilds a lot code from the current LOT mask (maintenance script path)', async () => {
    const { manager } = loadReferenceCodeManager('SARI-LOT-{PRODID}-{SEQ}');
    const product = { sku: 'PPE-MSK-050', referenceCode: 'SARI-PRO01-00042', numericId: 42, category: 'diagnostic' };
    const lot = { numericId: 7, manufacturingDate: '2026-02-01', lotNumber: 'OLD', referenceCode: 'OLD' };
    await expect(manager.generateLotReferenceCode(product, lot)).resolves.toBe('SARI-LOT-00042-00007');
  });

  it('keeps product code and sub-type when rebuilding a lot code', async () => {
    const { manager } = loadReferenceCodeManager('SARI-LOT-{PRODUCT}-{SUBTYPE}-{SEQ}');
    const product = { sku: 'PPE-MSK-050', referenceCode: 'SARI-PRO01-00042', numericId: 42, category: 'diagnostic' };
    const lot = { numericId: 7, manufacturingDate: '2026-02-01', referenceCode: 'OLD' };
    await expect(manager.generateLotReferenceCode(product, lot)).resolves.toBe('SARI-LOT-PPE-MSK-050-01-00007');
  });

  it('publishes a help catalog covering every module domain', () => {
    const { manager } = loadReferenceCodeManager();
    const catalog = manager.tokenCatalog();
    expect(catalog.length).toBeGreaterThanOrEqual(4);
    const tokens = JSON.stringify(catalog);
    for (const expected of ['{SEQ}', '{PRODID}', '{CUSTOMERID}', '{SUPPLIERID}', '{WAREHOUSEID}', '{EMPLOYEEID}', '{CATEGORYCODE}']) {
      expect(tokens).toContain(expected);
    }
  });

  it('wires company_types to MySQL (schema + mapping + migration 019)', () => {
    const externalDb = source('external-db.js');
    expect(externalDb).toContain("companyTypes: 'company_types'");
    expect(schemaSource).toContain('CREATE TABLE `company_types`');
    expect(source('sql/migrations/019_company_types.sql')).toContain('company_types');
  });
});
