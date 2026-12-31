import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyModule = any;

const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const stripExport = (path: string) => source(path).replace(/export\s*\{[^}]*\};?/g, '');

const FIXTURES: Record<string, unknown[]> = {
  notifications: [],
  employees: [{ id: 'e1', userId: 'u1', firstName: 'Test', lastName: 'User', status: 'active' }],
  tradeRegisters: [
    { id: 'reg1', registerNumber: 'RC-001', legalName: 'SARI Alpha' },
    { id: 'reg2', registerNumber: 'RC-002', legalName: 'SARI Beta' }
  ],
  fiscalYears: [
    { id: 'fy26', code: '2026', startDate: '2026-01-01', endDate: '2026-12-31', status: 'open' },
    { id: 'fy25', code: '2025', startDate: '2025-01-01', endDate: '2025-12-31', status: 'closed' }
  ],
  orders: [
    { id: 'o1', documentType: 'invoice', status: 'paid', total: 1000, documentDate: '2026-03-05', customerName: 'Client A', tradeRegisterId: 'reg1' },
    { id: 'o2', documentType: 'invoice', status: 'sent', total: 500, documentDate: '2026-04-10', customerName: 'Client A', tradeRegisterId: 'reg1' },
    { id: 'o3', documentType: 'quote', status: 'draft', total: 9999, documentDate: '2026-03-01', customerName: 'Client B', tradeRegisterId: 'reg2' },
    { id: 'o4', documentType: 'invoice', status: 'paid', total: 2000, documentDate: '2025-06-01', customerName: 'Client B', tradeRegisterId: 'reg2' },
    { id: 'o5', documentType: 'delivery_note', status: 'sent', total: 300, documentDate: '2026-05-01', customerName: 'Client C', tradeRegisterId: 'reg2' }
  ],
  purchaseDocuments: [
    { id: 'p1', documentType: 'purchase_invoice', status: 'paid', total: 700, documentDate: '2026-03-12', supplierName: 'Fourn X', tradeRegisterId: 'reg1' },
    { id: 'p2', documentType: 'purchase_order', status: 'sent', total: 400, documentDate: '2026-02-01', supplierName: 'Fourn Y', tradeRegisterId: 'reg2' },
    { id: 'p3', documentType: 'purchase_quote', status: 'draft', total: 5555, documentDate: '2026-03-01', supplierName: 'Fourn X', tradeRegisterId: 'reg1' },
    { id: 'p4', documentType: 'goods_receipt', status: 'received', total: 100, documentDate: '2025-01-15', supplierName: 'Fourn Y', tradeRegisterId: 'reg1' }
  ],
  tasks: [
    { id: 't1', title: 'Relancer client', stageId: 'todo', priority: 'urgent', assigneeId: 'e1', dueDate: '2020-01-01' },
    { id: 't2', title: 'Préparer BL', stageId: 'doing', priority: 'normal', assigneeId: 'e1', dueDate: '2999-01-01' },
    { id: 't3', title: 'Clôturer dossier', stageId: 'done', priority: 'high', assigneeId: 'e2', dueDate: '2020-01-01' },
    { id: 't4', title: 'Revue devis', stageId: 'review', priority: 'low', assigneeId: 'e2' }
  ],
  documents: [
    { id: 'd1', name: 'Fichier A', documentType: 'invoice', category: 'invoices', size: 2048, createdAt: '2026-01-02' },
    { id: 'd2', name: 'Fichier B', documentType: 'invoice', category: 'fiscal', size: 1024, createdAt: '2026-02-02' },
    { id: 'd3', name: 'Fichier C', documentType: 'report', category: 'fiscal', size: 512, createdAt: '2025-12-01' }
  ],
  products: [], stockMovements: [], shipments: [], tenders: [], leaveRequests: [], leaveTypes: [], publicHolidays: [], payslips: [], attendance: []
};

function loadEnvironment() {
  const container = { innerHTML: '' };
  const context = vm.createContext({
    console,
    localStorage: { getItem: () => null, setItem: () => {} }
  }) as AnyModule;
  context.window = context;
  vm.runInContext(
    `
    var SariUtils = {
      escapeHtml: v => !v ? '' : String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;')
    };
    var i18n = {
      currentLang: 'fr',
      t: (k, f) => f || k,
      getRoleName: () => 'Administrateur',
      formatCurrency: (v) => String(Math.round(Number(v) || 0)) + ' DA',
      formatDate: (v) => String(v || '').slice(0, 10)
    };
    window.auth = { can: () => true, currentUser: { id: 'u1', name: 'Test User' }, currentRole: 'admin' };
    var auth = window.auth;
    window.sariDB = {
      async getAll(store) { return (globalThis.__fixtures[store] || []).map(r => ({ ...r })); },
      async getById() { return null; }
    };
    var sariDB = window.sariDB;
    window.SariCore = {
      commerce: { filterByRegister: (rows, regs, sel) => ['all', null, undefined, ''].includes(sel) ? rows : rows.filter(r => r.tradeRegisterId === sel) },
      leave: { isoDate: (d) => d.toISOString().slice(0, 10) }
    };
    window.SariIcons = { hydrate: () => {} };
    window.app = { navigate: () => {}, openNotificationsModal: () => {} };
    var document = {
      getElementById(id) { return id === 'sari-main-view' ? globalThis.__container : { innerHTML: '' }; },
      querySelectorAll: () => []
    };
    globalThis.__container = null;
    globalThis.__fixtures = {};
    `,
    context
  );
  context.__container = container;
  context.__fixtures = FIXTURES;
  vm.runInContext(stripExport('js/modules/dashboard.js'), context);
  return { context, mod: context.DashboardModule, container };
}

describe('dashboard filters + commercial statistics', () => {
  it('renders register/year/date filters and consolidated sales/purchases/missions/GED statistics', async () => {
    const { mod, container } = loadEnvironment();
    await mod.render();
    const html = container.innerHTML;
    // Filtres
    expect(html).toContain('Filtrer le tableau de bord');
    expect(html).toContain('RC-001');
    expect(html).toContain('RC-002');
    expect(html).toContain('2026 • open');
    expect(html).toContain("DashboardModule.setFilter('register',this.value)");
    expect(html).toContain("DashboardModule.setFilter('year',this.value)");
    expect(html).toContain("DashboardModule.setFilter('from',this.value)");
    expect(html).toContain('Réinitialiser les filtres');
    // Statistiques commerciales (devis exclus des totaux)
    expect(html).toContain('Statistiques commerciales');
    expect(html).toContain('3800 DA'); // CA ventes consolidé (1000+500+2000+300, devis 9999 exclu)
    expect(html).toContain('1200 DA'); // Achats (700+400+100, devis achat 5555 exclu)
    expect(html).toContain('Évolution mensuelle — Ventes vs Achats');
    expect(html).toContain('Ventes par statut');
    expect(html).toContain('Achats par statut');
    expect(html).toContain('Pièces commerciales par type');
    expect(html).toContain('Top clients');
    expect(html).toContain('Client A');
    expect(html).toContain('Top fournisseurs');
    expect(html).toContain('Fourn X');
    // Missions + GED
    expect(html).toContain('Missions par statut');
    expect(html).toContain('Missions par priorité');
    expect(html).toContain('mission(s) en retard');
    expect(html).toContain('GED — fichiers par type');
    expect(html).toContain('Fichier B'); // fichier récent GED
    // Animations
    expect(html).toContain('dash-anim');
    expect(html).toContain('data-dash-count="3800"');
    expect(html).toContain('dash-donut');
    expect(html).toContain('dash-bar sales');
  });

  it('filters totals by trade register', async () => {
    const { mod, container } = loadEnvironment();
    await mod.render();
    await mod.setFilter('register', 'reg1');
    const html = container.innerHTML;
    expect(html).toContain('1500 DA'); // reg1 : 1000 + 500
    expect(html).not.toContain('3800 DA');
    expect(html).toContain('800 DA'); // achats reg1 : 700 + 100
  });

  it('filters totals by fiscal year, then by explicit date range (range wins over year)', async () => {
    const { mod, container } = loadEnvironment();
    await mod.render();
    await mod.setFilter('year', 'fy26');
    expect(container.innerHTML).toContain('1800 DA'); // 2026 : 1000+500+300 (2000 de 2025 exclu)
    expect(container.innerHTML).not.toContain('3800 DA');
    await mod.setFilter('from', '2026-04-01');
    await mod.setFilter('to', '2026-04-30');
    expect(container.innerHTML).toContain('500 DA'); // avril 2026 uniquement
    await mod.resetFilters();
    expect(container.innerHTML).toContain('3800 DA');
  });

  it('computes monthly evolution, missions and GED helpers correctly', async () => {
    const { mod } = loadEnvironment();
    await mod.loadScopedData();
    const evolution = mod.monthlyEvolution(mod.state.data.orders, mod.state.data.purchaseDocuments);
    expect(evolution.map((m: AnyModule) => m.month)).toEqual(['2025-01', '2025-06', '2026-02', '2026-03', '2026-04', '2026-05']);
    expect(evolution.find((m: AnyModule) => m.month === '2026-03')).toMatchObject({ sales: 1000, purchases: 700 });
    expect(evolution.find((m: AnyModule) => m.month === '2025-06')).toMatchObject({ sales: 2000, purchases: 0 });

    const missions = mod.missionsStats(mod.state.data.tasks);
    expect(missions).toMatchObject({ total: 4, open: 3, done: 1, overdue: 1 });
    expect(missions.byStage).toEqual(expect.arrayContaining([
      { label: 'À faire', value: 1 }, { label: 'En cours', value: 1 }, { label: 'Terminées', value: 1 }
    ]));
    expect(missions.byPriority).toEqual(expect.arrayContaining([
      { label: 'Urgente', value: 1 }, { label: 'Haute', value: 1 }
    ]));

    const ged = mod.gedStats(mod.state.data.documents);
    expect(ged).toMatchObject({ total: 3, totalSize: 3584 });
    expect(ged.byType).toEqual(expect.arrayContaining([{ label: 'invoice', value: 2 }, { label: 'report', value: 1 }]));
    expect(mod.formatBytes(3584)).toBe('3.5 Ko');
    expect(mod.formatBytes(512)).toBe('512 o');
  });

  it('ships the dashboard animations CSS and translated labels', () => {
    const css = source('css/styles.css');
    for (const snippet of ['@keyframes dashFadeUp', '@keyframes dashBarGrowY', '@keyframes dashBarGrowX', '.dash-donut', '.dash-bar.sales', '.dash-hbar>i', 'prefers-reduced-motion:reduce){.dash-anim'])
      expect(css, snippet).toContain(snippet);
    const context = vm.createContext({ console }) as AnyModule;
    context.window = context;
    vm.runInContext('var UICopy = { phrases: {} };', context);
    vm.runInContext(stripExport('js/module-translations.js'), context);
    for (const label of ['Filtrer le tableau de bord', 'Statistiques commerciales', 'Évolution mensuelle — Ventes vs Achats', 'Pièces commerciales par type', 'Missions par statut', 'GED — fichiers par type', 'Réinitialiser les filtres'])
      expect(context.UICopy.phrases[label]?.ar, label).toBeTruthy();
  });
});
