import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');
const moduleSource = source('js/modules/import-export.js');
const externalSource = source('external-db.js');
const schemaSource = source('sql/schema.sql');
const iconSetSource = source('src/icon-set.ts');
const migration017 = source('sql/migrations/017_shipment_tasks_workflow.sql');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyModule = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRecord = Record<string, any>;

const escapeHtml = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#039;');

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** Loads the browser module with in-memory stubs so helpers + task CRUD can be exercised functionally. */
function loadModule(lang = 'fr') {
  const code = moduleSource.replace(/export\s*\{\s*\};?\s*$/, '') + '\nreturn ImportExportModule;';
  const records: Record<string, AnyRecord> = {
    'SHIP-1': {
      id: 'SHIP-1', referenceCode: 'IMP-2026-001', type: 'import', status: 'inTransit',
      partnerName: 'Shenzhen MediCare Tech Ltd', partnerCountryCode: 'CHN', incoterm: 'CIF',
      currency: 'USD', foreignAmount: 28500, exchangeRate: 134.2, totalLandedCostDZD: 4709700,
      expectedArrival: '2026-08-25', documents: ['Facture Commerciale'], notes: 'Port d\'Alger',
      tasks: [], workflowHistory: []
    }
  };
  const fields: Record<string, { value: string; checked: boolean; innerHTML?: string }> = {
    'sari-modal-root': { value: '', checked: false, innerHTML: '' },
    'sh-task-title': { value: '', checked: false },
    'sh-task-notes': { value: '', checked: false },
    'sh-task-date': { value: '', checked: false },
    'sh-task-done': { value: '', checked: false }
  };
  const saved: Array<{ store: string; op: string; payload: AnyRecord }> = [];
  const sariDB = {
    getById: async (_store: string, id: string) => (records[id] ? clone(records[id]) : null),
    getAll: async () => Object.values(records).map(item => clone(item))
  };
  const windowStub: AnyRecord = {
    sariDB,
    syncController: {
      enqueueMutation: async (store: string, op: string, payload: AnyRecord) => {
        saved.push({ store, op, payload: clone(payload) });
        records[payload.id] = clone(payload);
      }
    },
    app: { showToast: () => undefined, closeModalRoot: () => undefined },
    SariIcons: { hydrate: () => undefined }
  };
  const i18n = {
    currentLang: lang,
    t: (key: string) => ({
      orderPlaced: 'Commande passée', inTransit: 'En transit', customsClearance: 'Dédouanement',
      received: 'Réceptionné', exported: 'Exporté / livré',
      savedSuccessfully: 'Enregistré', deletedSuccessfully: 'Supprimé'
    }[key] ?? key),
    formatCurrency: (value: number) => `${value} DA`
  };
  const factory = new Function(
    'window', 'document', 'SariUtils', 'i18n', 'TableSort', 'ManagedAutocomplete',
    'auth', 'app', 'sariDB', 'ReferenceCodeManager', 'DialogManager', code
  ) as (...args: unknown[]) => AnyModule;
  const mod: AnyModule = factory(
    windowStub,
    { getElementById: (id: string) => fields[id] ?? { value: '', checked: false } },
    {
      escapeHtml,
      matchesAdvancedSearch: (row: AnyRecord, query: string, fieldsList: string[]) => {
        if (!query) return true;
        const haystack = fieldsList.map(field => String(row[field] ?? '')).join(' ').toLowerCase();
        return query.toLowerCase().split(/\s+/).every(token => haystack.includes(token));
      }
    },
    i18n,
    {},
    {},
    { can: () => true },
    { showToast: () => undefined, closeModalRoot: () => undefined },
    sariDB,
    {},
    { confirm: async () => true }
  );
  mod.state.logisticsStatuses = [
    { id: 'orderPlaced', order: 1, isActive: true, name: { fr: 'Commande passée', ar: 'تم تقديم الطلب', en: 'Order placed' } },
    { id: 'inTransit', order: 2, isActive: true, name: { fr: 'En transit (config)', ar: 'قيد النقل', en: 'In transit' } },
    { id: 'customsClearance', order: 3, isActive: true, name: { fr: 'Dédouanement (config)', ar: 'التخليص الجمركي', en: 'Customs clearance' } },
    { id: 'received', order: 4, isActive: true, name: { fr: 'Réceptionné', ar: 'تم الاستلام', en: 'Received' } }
  ];
  mod.state.countries = [
    { id: 'CHN', iso2: 'CN', iso3: 'CHN', name: { fr: 'Chine', ar: 'الصين', en: 'China' }, isActive: true },
    { id: 'FRA', iso2: 'FR', iso3: 'FRA', name: { fr: 'France', ar: 'فرنسا', en: 'France' }, isActive: true }
  ];
  return { mod, records, fields, saved, i18n };
}

describe('shipment type normalisation + badges', () => {
  it('defaults legacy rows to import and only honours explicit export', () => {
    const { mod } = loadModule();
    expect(mod.shipmentTypeOf({})).toBe('import');
    expect(mod.shipmentTypeOf({ type: 'import' })).toBe('import');
    expect(mod.shipmentTypeOf({ type: 'export' })).toBe('export');
    expect(mod.shipmentTypeOf({ type: 'EXPORT' })).toBe('import');
    expect(mod.shipmentTypeOf(null)).toBe('import');
  });

  it('labels the type in the current language', () => {
    expect(loadModule('fr').mod.shipmentTypeLabel('export')).toBe('Export');
    expect(loadModule('fr').mod.shipmentTypeLabel('import')).toBe('Import');
    expect(loadModule('ar').mod.shipmentTypeLabel('export')).toBe('تصدير');
    expect(loadModule('en').mod.shipmentTypeLabel('anything')).toBe('Import');
  });

  it('renders Import / Export badges with the matching direction icon', () => {
    const { mod } = loadModule();
    expect(mod.shipmentTypeBadge({ type: 'import' })).toContain('download');
    expect(mod.shipmentTypeBadge({ type: 'import' })).toContain('Import');
    expect(mod.shipmentTypeBadge({ type: 'export' })).toContain('upload');
    expect(mod.shipmentTypeBadge({ type: 'export' })).toContain('Export');
  });
});

describe('Import / Export / Tout type filter', () => {
  const fixtures = () => ([
    { id: 'IMP-1', type: 'import', status: 'inTransit' },
    { id: 'IMP-2', status: 'received' },
    { id: 'EXP-1', type: 'export', status: 'exported' }
  ]);

  it('filters by type (legacy rows count as import)', () => {
    const { mod } = loadModule();
    mod.state.shipments = fixtures();
    mod.state.searchQuery = '';
    mod.state.filterStatus = 'all';

    mod.state.filterType = 'all';
    expect(mod.getFilteredShipments().map((s: AnyRecord) => s.id)).toEqual(['IMP-1', 'IMP-2', 'EXP-1']);
    mod.state.filterType = 'import';
    expect(mod.getFilteredShipments().map((s: AnyRecord) => s.id)).toEqual(['IMP-1', 'IMP-2']);
    mod.state.filterType = 'export';
    expect(mod.getFilteredShipments().map((s: AnyRecord) => s.id)).toEqual(['EXP-1']);
  });

  it('combines the type filter with the status filter', () => {
    const { mod } = loadModule();
    mod.state.shipments = fixtures();
    mod.state.searchQuery = '';
    mod.state.filterType = 'import';
    mod.state.filterStatus = 'received';
    expect(mod.getFilteredShipments().map((s: AnyRecord) => s.id)).toEqual(['IMP-2']);
  });

  it('offers Tout / Import / Export in the filter bar with counts', () => {
    expect(moduleSource).toContain('handleTypeFilter(this.value)');
    expect(moduleSource).toContain('Filtrer par Type (Import / Export)');
    expect(moduleSource).toContain('Toutes les opérations');
  });
});

describe('translated status + country on the shipment sheet', () => {
  it('prefers the configured logistics status label, then the UI dictionary', () => {
    const { mod } = loadModule('fr');
    expect(mod.logisticsStatusLabel('inTransit')).toBe('En transit (config)');
    expect(mod.logisticsStatusLabel('customsClearance')).toBe('Dédouanement (config)');
    expect(mod.logisticsStatusLabel('exported')).toBe('Exporté / livré'); // dictionary fallback
    expect(mod.logisticsStatusLabel('unknownStatus')).toBe('unknownStatus');
    expect(mod.logisticsStatusLabel('')).toBe('');
  });

  it('translates Arabic labels when the UI language is Arabic', () => {
    const { mod } = loadModule('ar');
    expect(mod.logisticsStatusLabel('inTransit')).toBe('قيد النقل');
    expect(mod.countryLabel('CHN')).toBe('الصين (CHN)');
  });

  it('translates the partner country and keeps its ISO3 code', () => {
    const { mod } = loadModule('fr');
    expect(mod.countryLabel('CHN')).toBe('Chine (CHN)');
    expect(mod.countryLabel('CN')).toBe('Chine (CHN)');
    expect(mod.countryLabel('ZZZ')).toBe('ZZZ');
    expect(mod.countryLabel('')).toBe('—');
  });

  it('no longer shows the raw status id on the detail sheet', () => {
    expect(moduleSource).toContain('countryLabel(shipment.partnerCountryCode)');
    expect(moduleSource).toContain('shipmentStatusBadge(shipment.status)');
    expect(moduleSource).toContain('logisticsStatusLabel(status)');
    expect(moduleSource).not.toContain('<b class="block">${s.status}</b>');
  });
});

describe('per-shipment tasklist (add / edit / toggle / delete)', () => {
  let ctx: ReturnType<typeof loadModule>;
  beforeEach(() => { ctx = loadModule(); });

  it('normalises tasks: drops title-less rows and coerces the done flag', () => {
    const { mod } = ctx;
    const tasks = mod.normalizeTasks({ tasks: [
      { title: '  Valider la D10 ', notes: 'Récupérer le BL', date: '2026-09-01', done: 1 },
      { title: '', notes: 'sans titre' },
      { title: 'Payer les droits' }
    ] });
    expect(tasks).toHaveLength(2);
    expect(tasks[0]).toMatchObject({ title: 'Valider la D10', notes: 'Récupérer le BL', date: '2026-09-01', done: true });
    expect(tasks[1].done).toBe(false);
    expect(mod.normalizeTasks({})).toEqual([]);
    expect(mod.normalizeTasks(null)).toEqual([]);
  });

  it('adds a task with title, notes, date and state, and logs it in the workflow', async () => {
    const { mod, fields, saved, records } = ctx;
    fields['sh-task-title'].value = 'Valider la déclaration D10';
    fields['sh-task-notes'].value = 'Récupérer le BL signé';
    fields['sh-task-date'].value = '2026-09-01';
    fields['sh-task-done'].checked = false;

    await mod.saveShipmentTask('SHIP-1');

    expect(saved).toHaveLength(1);
    expect(saved[0].store).toBe('shipments');
    const payload = saved[0].payload;
    expect(payload.tasks).toHaveLength(1);
    expect(payload.tasks[0]).toMatchObject({
      title: 'Valider la déclaration D10', notes: 'Récupérer le BL signé', date: '2026-09-01', done: false
    });
    expect(payload.tasks[0].id).toBeTruthy();
    expect(payload.workflowHistory).toHaveLength(1);
    expect(payload.workflowHistory[0]).toMatchObject({ kind: 'task' });
    expect(payload.workflowHistory[0].label).toContain('Valider la déclaration D10');
    expect(Number.isNaN(Date.parse(payload.workflowHistory[0].at))).toBe(false);
    expect(records['SHIP-1'].tasks).toHaveLength(1);
  });

  it('edits an existing task in place instead of duplicating it', async () => {
    const { mod, fields, records } = ctx;
    fields['sh-task-title'].value = 'Première tâche';
    await mod.saveShipmentTask('SHIP-1');
    const taskId = records['SHIP-1'].tasks[0].id;

    mod.state.editingTaskId = taskId;
    fields['sh-task-title'].value = 'Tâche renommée';
    fields['sh-task-notes'].value = 'Note mise à jour';
    fields['sh-task-done'].checked = true;
    await mod.saveShipmentTask('SHIP-1');

    expect(records['SHIP-1'].tasks).toHaveLength(1);
    expect(records['SHIP-1'].tasks[0]).toMatchObject({ id: taskId, title: 'Tâche renommée', notes: 'Note mise à jour', done: true });
    const last = records['SHIP-1'].workflowHistory.at(-1);
    expect(last.kind).toBe('task-done');
    expect(last.label).toContain('Tâche renommée');
  });

  it('toggles the task state and records the transition', async () => {
    const { mod, fields, records } = ctx;
    fields['sh-task-title'].value = 'Suivre le navire';
    await mod.saveShipmentTask('SHIP-1');
    const taskId = records['SHIP-1'].tasks[0].id;

    await mod.toggleShipmentTask('SHIP-1', taskId);
    expect(records['SHIP-1'].tasks[0].done).toBe(true);
    expect(records['SHIP-1'].workflowHistory.at(-1).kind).toBe('task-done');

    await mod.toggleShipmentTask('SHIP-1', taskId);
    expect(records['SHIP-1'].tasks[0].done).toBe(false);
    expect(records['SHIP-1'].workflowHistory.at(-1).kind).toBe('task');
  });

  it('deletes a task and keeps a dated trace in the workflow', async () => {
    const { mod, fields, records } = ctx;
    fields['sh-task-title'].value = 'Tâche à supprimer';
    await mod.saveShipmentTask('SHIP-1');
    const taskId = records['SHIP-1'].tasks[0].id;

    await mod.deleteShipmentTask('SHIP-1', taskId);
    expect(records['SHIP-1'].tasks).toEqual([]);
    expect(records['SHIP-1'].workflowHistory.at(-1).label).toContain('Tâche supprimée');
    expect(records['SHIP-1'].workflowHistory.at(-1).label).toContain('Tâche à supprimer');
  });

  it('requires a task title', async () => {
    const { mod, fields, saved } = ctx;
    fields['sh-task-title'].value = '   ';
    await mod.saveShipmentTask('SHIP-1');
    expect(saved).toHaveLength(0);
  });
});

describe('dated workflow history', () => {
  it('normalises workflow entries and drops empty ones', () => {
    const { mod } = loadModule();
    const entries = mod.normalizeWorkflow({ workflowHistory: [
      { at: '2026-08-01T10:00:00.000Z', kind: 'created', label: 'Transaction créée' },
      { label: '', at: '' },
      { date: '2026-08-02', label: 'Statut modifié' }
    ] });
    expect(entries).toHaveLength(2);
    expect(entries[1].at).toBe('2026-08-02');
    expect(mod.normalizeWorkflow({})).toEqual([]);
  });

  it('workflowEntry stamps the current ISO date', () => {
    const { mod } = loadModule();
    const entry = mod.workflowEntry('status', 'Statut : A → B');
    expect(entry.kind).toBe('status');
    expect(Number.isNaN(Date.parse(entry.at))).toBe(false);
    expect(mod.formatWorkflowDate(entry.at)).toBeTruthy();
    expect(mod.formatWorkflowDate('')).toBe('');
  });

  it('appends workflow entries without dropping carried tasks', async () => {
    const { mod, saved } = loadModule();
    const payload = await mod.persistShipmentPatch('SHIP-1',
      { tasks: [{ id: 'task-1', title: 'Conserver celle-ci', notes: '', date: '', done: false }] },
      mod.workflowEntry('status', 'Statut : En transit → Dédouanement'));
    expect(payload.tasks).toHaveLength(1);
    expect(payload.workflowHistory).toHaveLength(1);
    expect(saved[0].payload.workflowHistory[0].label).toContain('Dédouanement');
  });
});

describe('list + sheet presentation wiring', () => {
  it('adds a sortable Type column to the shipments table', () => {
    expect(moduleSource).toContain("TableSort.th('shipments','type','Type','ImportExportModule.render()')");
    expect(moduleSource).toContain('shipmentTypeBadge(s)');
  });

  it('keeps the curated Lucide set complete for every icon used by the sheet', () => {
    const needed = ['Upload', 'Download', 'Building2', 'Package', 'Globe2', 'GitBranch', 'Coins', 'FileCheck2',
      'ListChecks', 'CalendarDays', 'Pencil', 'Trash2', 'Plus', 'History', 'Sparkles', 'ArrowRightLeft',
      'CheckCircle2', 'FolderOpen', 'X'];
    for (const name of needed) {
      expect(iconSetSource, `${name} must be registered in src/icon-set.ts`).toMatch(new RegExp(`\\b${name}\\b`));
    }
  });
});

describe('MySQL persistence for tasks + workflow', () => {
  it('declares tasks_json / workflow_history_json on the shipments table', () => {
    expect(schemaSource).toContain('`tasks_json` JSON NULL');
    expect(schemaSource).toContain('`workflow_history_json` JSON NULL');
  });

  it('ships incremental migration 017 for existing databases', () => {
    expect(migration017).toContain('ALTER TABLE `shipments` ADD COLUMN IF NOT EXISTS `tasks_json`');
    expect(migration017).toContain('ALTER TABLE `shipments` ADD COLUMN IF NOT EXISTS `workflow_history_json`');
  });

  it('maps tasks / workflowHistory and auto-creates the columns during MySQL migration', () => {
    expect(externalSource).toContain("tasks_json: ['tasks']");
    expect(externalSource).toContain("workflow_history_json: ['workflowHistory']");
    expect(externalSource).toContain('ensureMySqlShipmentJsonColumns');
    expect(externalSource).toContain("storeName === 'shipments'");
    expect(externalSource).toContain("'tasks_json', 'workflow_history_json'");
  });
});
