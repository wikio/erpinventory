import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assignFiscalSequences,
  assignFiscalYearToRecord,
  businessDateOf,
  canModifyFiscalYear,
  canTransitionFiscalYear,
  compareFiscalSummaries,
  createFiscalYear,
  filterByFiscalYearSelection,
  fiscalYearCodesFromDates,
  fiscalYearIdForCode,
  fiscalYearRangesOverlap,
  nextFiscalSequence,
  resolveFiscalYear,
  resolveRecordFiscalYear,
  runClosingControls,
  summarizeFiscalYear
} from '../src/core/fiscal';

const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

const years = [createFiscalYear('2025'), createFiscalYear('2026'), createFiscalYear('2027')];
const y2026 = years[1];

describe('fiscal year entity', () => {
  it('creates a calendar fiscal year with stable identity', () => {
    const year = createFiscalYear('2026');
    expect(year.id).toBe('fiscal-year-2026');
    expect(year.startDate).toBe('2026-01-01');
    expect(year.endDate).toBe('2026-12-31');
    expect(year.status).toBe('open');
    expect(fiscalYearIdForCode('2026')).toBe(year.id);
  });

  it('supports custom ranges (incomplete first year) and detects overlaps', () => {
    const custom = createFiscalYear('2026', { startDate: '2026-07-01', endDate: '2026-12-31' });
    expect(resolveFiscalYear([custom], '2026-06-30')).toBeNull();
    expect(resolveFiscalYear([custom], '2026-07-01')?.id).toBe(custom.id);
    expect(fiscalYearRangesOverlap(custom, createFiscalYear('2027'))).toBe(false);
    expect(fiscalYearRangesOverlap(custom, createFiscalYear('2026'))).toBe(true);
  });

  it('collects calendar codes from business dates for backfill seeding', () => {
    expect(fiscalYearCodesFromDates(['2024-05-01', '2026-01-01', '2026-12-31', '', 'bad'])).toEqual(['2024', '2026']);
  });
});

describe('business date driven attribution', () => {
  it('uses documentDate rather than the technical createdAt', () => {
    const record = { documentDate: '2025-12-31', createdAt: '2026-01-02T09:00:00.000Z' };
    expect(businessDateOf('orders', record)).toBe('2025-12-31');
    expect(resolveRecordFiscalYear(record, years, 'orders')?.code).toBe('2025');
  });

  it('derives tax and payroll attribution from their period', () => {
    expect(businessDateOf('taxRecords', { period: '2026-08' })).toBe('2026-08-01');
    expect(businessDateOf('taxRecords', { period: '2026' })).toBe('2026-01-01');
    // A December payslip paid in January still belongs to the December period year.
    expect(businessDateOf('payslips', { period: '2026-12', paymentDate: '2027-01-10' })).toBe('2026-12-01');
    expect(businessDateOf('paymentTransactions', { transactionDate: '2026-03-05', createdAt: '2026-03-06' })).toBe('2026-03-05');
  });

  it('stamps fiscalYearId from documentDate and reassigns when the date moves to another open year', () => {
    const stamped: Record<string, unknown> = assignFiscalYearToRecord({ id: 'o1', documentDate: '2026-02-01', createdAt: '2026-02-01' }, years, 'orders');
    expect(stamped.fiscalYearId).toBe('fiscal-year-2026');
    expect(stamped.fiscalYearCode).toBe('2026');
    const moved = resolveRecordFiscalYear({ ...stamped, documentDate: '2027-01-15' }, years, 'orders');
    expect(moved?.code).toBe('2027');
  });

  it('filters by a single fiscal year and exposes the consolidated all-years view', () => {
    const orders = [
      { id: 'a', documentType: 'invoice', documentDate: '2026-01-10', fiscalYearId: 'fiscal-year-2026' },
      { id: 'b', documentType: 'invoice', documentDate: '2025-06-10' },
      { id: 'c', documentType: 'invoice', documentDate: '2026-11-01' }
    ];
    expect(filterByFiscalYearSelection(orders, years, 'all', 'orders')).toHaveLength(3);
    expect(filterByFiscalYearSelection(orders, years, '', 'orders')).toHaveLength(3);
    expect(filterByFiscalYearSelection(orders, years, 'fiscal-year-2026', 'orders').map(row => row.id)).toEqual(['a', 'c']);
    expect(filterByFiscalYearSelection(orders, years, 'fiscal-year-2025', 'orders').map(row => row.id)).toEqual(['b']);
  });
});

describe('per-fiscal-year document sequences', () => {
  const orders = [
    { id: 'i1', documentType: 'invoice', documentDate: '2026-01-05', fiscalYearId: 'fiscal-year-2026', fiscalSequence: 1 },
    { id: 'i2', documentType: 'invoice', documentDate: '2026-03-05', fiscalYearId: 'fiscal-year-2026', fiscalSequence: 2 },
    { id: 'i3', documentType: 'invoice', documentDate: '2027-01-05', fiscalYearId: 'fiscal-year-2027', fiscalSequence: 1 },
    { id: 'f1', documentType: 'route_invoice', documentDate: '2026-02-01', fiscalYearId: 'fiscal-year-2026', fiscalSequence: 1 }
  ];

  it('restarts numbering every fiscal year and keeps FAR independent from invoices', () => {
    expect(nextFiscalSequence(orders, years, 'orders', { documentType: 'invoice', documentDate: '2026-06-01' })).toBe(3);
    expect(nextFiscalSequence(orders, years, 'orders', { documentType: 'invoice', documentDate: '2027-06-01' })).toBe(2);
    expect(nextFiscalSequence(orders, years, 'orders', { documentType: 'route_invoice', documentDate: '2026-06-01' })).toBe(2);
    expect(nextFiscalSequence(orders, years, 'orders', { documentType: 'quote', documentDate: '2026-06-01' })).toBe(1);
  });

  it('backfills fiscal year and per-year sequence on legacy records without collisions', () => {
    const legacy = [
      { id: 'l2', documentType: 'invoice', documentDate: '2026-05-01', numericId: 9 },
      { id: 'l1', documentType: 'invoice', documentDate: '2026-01-01', numericId: 3 },
      { id: 'l3', documentType: 'invoice', documentDate: '2027-01-01', numericId: 20 },
      { id: 'l4', documentType: 'invoice', documentDate: '2030-01-01', numericId: 30 }
    ];
    const assignments = assignFiscalSequences(legacy, years, 'orders');
    expect(assignments.get('l1')).toMatchObject({ fiscalYearId: 'fiscal-year-2026', fiscalSequence: 1 });
    expect(assignments.get('l2')).toMatchObject({ fiscalYearId: 'fiscal-year-2026', fiscalSequence: 2 });
    expect(assignments.get('l3')).toMatchObject({ fiscalYearId: 'fiscal-year-2027', fiscalSequence: 1 });
    expect(assignments.has('l4')).toBe(false);
  });
});

describe('annual synthesis linked to supporting pieces', () => {
  const data = {
    orders: [
      { id: 'inv-2026', documentType: 'invoice', status: 'paid', documentDate: '2026-03-01', referenceCode: 'SARI-FAV26-00001', customerId: 'c1', subtotal: 1000, taxAmount: 190, total: 1190 },
      { id: 'far-2026', documentType: 'route_invoice', status: 'closed', documentDate: '2026-03-02', referenceCode: 'SARI-FAR26-00001', subtotal: 999, taxAmount: 0, total: 999 },
      { id: 'quote-2026', documentType: 'quote', status: 'sent', documentDate: '2026-03-03', subtotal: 500, taxAmount: 95, total: 595 },
      { id: 'inv-2025', documentType: 'invoice', status: 'paid', documentDate: '2025-03-01', subtotal: 2000, taxAmount: 380, total: 2380 }
    ],
    purchaseDocuments: [
      { id: 'fac-2026', documentType: 'purchase_invoice', status: 'paid', documentDate: '2026-04-01', referenceCode: 'SARI-FAC26-00001', supplierId: 's1', subtotal: 600, taxAmount: 114, total: 714 },
      { id: 'dva-2026', documentType: 'purchase_quote', status: 'draft', documentDate: '2026-04-02', subtotal: 300, taxAmount: 57, total: 357 }
    ],
    stockMovements: [
      { id: 'mv-in', type: 'in', quantity: 10, productId: 'p1', createdAt: '2026-04-03T10:00:00.000Z' },
      { id: 'mv-out', type: 'out', quantity: 4, productId: 'p1', createdAt: '2026-04-04T10:00:00.000Z' }
    ],
    inventoryCounts: [{ id: 'inv-count', countDate: '2026-12-20', warehouseId: 'wh1' }],
    paymentTransactions: [
      { id: 'pay-in', direction: 'in', partnerType: 'customer', partnerId: 'c1', amount: 1190, transactionDate: '2026-03-10', status: 'completed' },
      { id: 'pay-out', direction: 'out', partnerType: 'supplier', partnerId: 's1', amount: 714, transactionDate: '2026-04-10', status: 'completed' }
    ],
    taxRecords: [
      { id: 'g50', type: 'G50', period: '2026-05', vatCollected: 190, vatDeductible: 114, amountDue: 76 },
      { id: 'bilan', type: 'BILAN', period: '2026', fiscalYearId: 'fiscal-year-2026', bilanLines: { terrains: 500 }, amountDue: 0 }
    ],
    payslips: [
      { id: 'pay1', period: '2026-03', paymentDate: '2026-03-28', grossSalary: 100000, netPayable: 80000, cnasEmployee: 9000, cnasEmployer: 26000, status: 'paid' }
    ]
  };

  it('recognizes commercial invoices only, excludes FAR from official results and quotes from revenue', () => {
    const summary = summarizeFiscalYear(data, years, 'fiscal-year-2026');
    expect(summary.sales).toMatchObject({ ht: 1000, tva: 190, ttc: 1190, count: 1 });
    expect(summary.sales.sourceIds).toEqual(['inv-2026']);
    expect(summary.far).toMatchObject({ ht: 999, ttc: 999, count: 1 });
    expect(summary.salesCountsByType.quote).toBe(1);
    expect(summary.purchases).toMatchObject({ ht: 600, tva: 114, ttc: 714, count: 1 });
    expect(summary.purchaseCountsByType.purchase_quote).toBe(1);
    expect(summary.grossMargin).toBe(400);
    expect(summary.stock).toMatchObject({ inQuantity: 10, outQuantity: 4, inventoryCount: 1 });
  });

  it('derives treasury balances and payroll/tax sections with source ids', () => {
    const summary = summarizeFiscalYear(data, years, 'fiscal-year-2026');
    expect(summary.treasury.customerReceivables).toBe(0);
    expect(summary.treasury.supplierPayables).toBe(0);
    expect(summary.taxes).toMatchObject({ vatCollected: 190, vatDeductible: 114, vatNet: 76, count: 2 });
    expect(summary.payroll).toMatchObject({ gross: 100000, net: 80000, cnasEmployer: 26000, count: 1 });
    expect(summary.payroll.sourceIds).toEqual(['pay1']);
  });

  it('consolidates every fiscal year when selection is all', () => {
    const summary = summarizeFiscalYear(data, years, 'all');
    expect(summary.sales.ht).toBe(3000);
    expect(summary.sales.count).toBe(2);
  });

  it('compares two fiscal years with variations', () => {
    const current = summarizeFiscalYear(data, years, 'fiscal-year-2026');
    const previous = summarizeFiscalYear(data, years, 'fiscal-year-2025');
    const rows = compareFiscalSummaries(current, previous);
    const revenue = rows.find(row => row.key === 'salesHt');
    expect(revenue).toMatchObject({ current: 1000, previous: 2000, delta: -1000, deltaPercent: -50 });
  });
});

describe('closing controls and locks', () => {
  it('validates the closing workflow transitions', () => {
    expect(canTransitionFiscalYear('open', 'closing')).toBe(true);
    expect(canTransitionFiscalYear('closing', 'closed_provisional')).toBe(true);
    expect(canTransitionFiscalYear('closed_provisional', 'closed')).toBe(true);
    expect(canTransitionFiscalYear('closed', 'open')).toBe(true);
    expect(canTransitionFiscalYear('open', 'archived')).toBe(false);
    expect(canTransitionFiscalYear('archived', 'closed')).toBe(false);
  });

  it('hard-locks definitively closed years while privileged managers may correct provisional ones', () => {
    expect(canModifyFiscalYear({ ...y2026, status: 'open' })).toBe(true);
    expect(canModifyFiscalYear({ ...y2026, status: 'closed' })).toBe(false);
    expect(canModifyFiscalYear({ ...y2026, status: 'closed' }, true)).toBe(false);
    expect(canModifyFiscalYear({ ...y2026, status: 'archived' }, true)).toBe(false);
    expect(canModifyFiscalYear({ ...y2026, status: 'closed_provisional' })).toBe(false);
    expect(canModifyFiscalYear({ ...y2026, status: 'closed_provisional' }, true)).toBe(true);
  });

  it('reports duplicates, drafts, FAR exclusion, missing inventory and unassigned pieces', () => {
    const controls = runClosingControls({
      orders: [
        { id: 'd1', documentType: 'invoice', status: 'draft', documentDate: '2026-01-01', referenceCode: 'SARI-FAV26-00001' },
        { id: 'd2', documentType: 'invoice', status: 'paid', documentDate: '2026-01-02', referenceCode: 'SARI-FAV26-00001' },
        { id: 'far', documentType: 'route_invoice', status: 'closed', documentDate: '2026-01-03', referenceCode: 'SARI-FAR26-00001' },
        { id: 'orphan', documentType: 'invoice', status: 'draft', documentDate: '2030-01-01' }
      ],
      purchaseDocuments: [],
      taxRecords: [{ id: 'bilan', type: 'BILAN', period: '2026', fiscalYearId: 'fiscal-year-2026' }],
      payslips: [],
      stockMovements: [],
      inventoryCounts: [],
      paymentTransactions: []
    }, years, y2026);
    const byCode = (code: string) => controls.find(control => control.code === code)!;
    expect(byCode('duplicateReferences')).toMatchObject({ ok: false, severity: 'error', count: 1 });
    expect(byCode('draftSalesInvoices').ok).toBe(false);
    expect(byCode('routeInvoicesExcluded')).toMatchObject({ severity: 'info', count: 1 });
    expect(byCode('annualTaxDeclaration').ok).toBe(true);
    expect(byCode('finalInventory').ok).toBe(false);
    expect(byCode('unassignedFiscalYear').count).toBeGreaterThanOrEqual(1);
  });
});

describe('application wiring', () => {
  it('persists fiscal years in IndexedDB v23 with a fiscalYearId index and stamping on save', () => {
    const db = source('js/db.js');
    expect(db).toContain('version = 23');
    expect(db).toContain("'fiscalYears', 'fiscalYearReports'");
    expect(db).toContain('ensureFiscalYears');
    expect(db).toContain('assignFiscalYearFields');
    expect(db).toContain('stampFiscalYear');
    expect(db).toContain("createIndex('fiscalYearId'");
    expect(db).toContain('fiscalYears.view');
  });

  it('registers the module, global selector and consolidated view', () => {
    expect(source('src/module-loader.ts')).toContain("fiscalYears: () => importModule(() => import('../js/modules/fiscal-years.js'), 'FiscalYearsModule')");
    expect(source('src/main.ts')).toContain("import '../js/fiscal-years.js';");
    const app = source('js/app.js');
    expect(app).toContain("'fiscalYears'");
    // The route registry entry is what makes navigate('fiscalYears') resolve to
    // the module instead of falling back to the dashboard.
    expect(app).toContain("'documentDetail', 'bankAccountDetail', 'fiscalYears'");
    expect(app).toContain("{id:'directionCommerce'");
    expect(app).toContain("{id:'fiscalite'");
    expect(app).toContain("tab:'tradeRegisters'");
    expect(app).toContain("run:'manageInspections'");
    expect(app).toContain('navigateDeep');
    expect(app).toContain('syncDeepNav');
    expect(app).toContain('data-nav-sub');
    for (const mod of ['taxes', 'cnas', 'casnos']) {
      expect(source(`js/modules/${mod}.js`)).not.toContain('sari-deep-tabs');
      expect(source(`js/modules/${mod}.js`)).toContain(`syncDeepNav('${mod}')`);
    }
    for (const mod of ['commerce-direction', 'company-minutes']) {
      expect(source(`js/modules/${mod}.js`)).toContain('sari-deep-tabs');
    }
    expect(app).toContain('sidebar-menu-search');
    expect(app).toContain('FiscalYearManager');
    const html = source('index.html');
    expect(html).toContain('id="sari-fiscal-year-selector"');
    expect(html).toContain('data-nav-item="fiscalYears"');
    expect(source('js/fiscal-years.js')).toContain('allFiscalYears');
    expect(source('js/fiscal-years.js')).toContain('setSelection');
    expect(source('js/fiscal-years.js')).toContain('ensureFiscalYears');
    expect(source('js/fiscal-years.js')).toContain('openNewYear');
    expect(source('js/fiscal-years.js')).toContain('noFiscalYearConfigured');
  });

  it('filters commercial modules by the active fiscal year with a tous-les-exercices option', () => {
    expect(source('js/modules/sales.js')).toContain("FiscalYearManager.matches(o,'orders')");
    expect(source('js/modules/purchases.js')).toContain('pdoc-fiscal-year-hint');
    expect(source('js/modules/purchases.js')).toContain("FiscalYearManager.matches(d,'purchaseDocuments')");
    expect(source('js/modules/reports.js')).toContain("FiscalYearManager.filter(this.state.orders, 'orders')");
    expect(source('js/modules/taxes.js')).toContain("FiscalYearManager.matches(record,'taxRecords')");
  });

  it('surfaces the closing file, supporting-piece drill-down and linked balance sheet', () => {
    const moduleSource = source('js/modules/fiscal-years.js');
    expect(moduleSource).toContain('FiscalYearsModule');
    expect(moduleSource).toContain('openDrill');
    expect(moduleSource).toContain('transitionYear');
    expect(moduleSource).toContain('runClosingControls');
    expect(moduleSource).toContain('linkedBilan');
    expect(moduleSource).toContain('generateReport');
    expect(moduleSource).toContain('fiscalYearReports');
  });

  it('translates the fiscalYears title in the runtime dictionary (FR/AR/EN)', () => {
    const config = source('js/config.js');
    expect(config).toContain('"fiscalYears": "Exercices & clôtures"');
    expect(config).toContain('"fiscalYears": "Fiscal years & closings"');
    expect(config).toContain('"fiscalYears": "السنوات المالية والإقفالات"');
    // Empty DB translation rows must not overwrite the bundled label with ''.
    expect(source('js/i18n.js')).toContain('if(row.value)TRANSLATIONS[row.language][row.translationKey]=row.value;');
    for (const lang of ['fr', 'en', 'ar']) {
      const pack = JSON.parse(source(`content/translations/${lang}.json`)) as Record<string, string>;
      expect(pack.fiscalYears).toBeTruthy();
      expect(pack.completeBalanceSheet).toBeTruthy();
      // The document title carries no "(modèle algérien)" parenthetical.
      expect(pack.completeBalanceSheet).not.toContain('(');
      expect(pack.deleteAnnualReport).toBeTruthy();
      expect(pack.deleteFiscalYear).toBeTruthy();
    }
  });

  it('deletes a generated annual report and guards fiscal-year deletion', () => {
    const moduleSource = source('js/modules/fiscal-years.js');
    expect(moduleSource).toContain('deleteReport');
    expect(moduleSource).toContain("sariDB.delete('fiscalYearReports'");
    expect(moduleSource).toContain('deleteAnnualReportConfirm');
    expect(moduleSource).toContain('deleteFiscalYear');
    expect(moduleSource).toContain('fiscalYearDeleteBlocked');
    expect(moduleSource).toContain("sariDB.delete('fiscalYears'");
    // The linked balance sheet is mounted inside the annual file tab too.
    expect(moduleSource).toContain("['records', 'reports'].includes(this.state.tab)");
  });

  it('generates the complete Algerian balance sheet in PDF and Word', () => {
    const moduleSource = source('js/modules/fiscal-years.js');
    expect(moduleSource).toContain('openBalanceSheet');
    expect(moduleSource).toContain('balanceSheetHtml');
    expect(moduleSource).toContain('downloadBalancePdf');
    expect(moduleSource).toContain('downloadBalanceWord');
    expect(moduleSource).toContain('application/msword');
    expect(moduleSource).toContain('BILAN_LINES');
    expect(moduleSource).toContain('algerianRepublic');
    expect(moduleSource).toContain('indicativeIncomeStatement');
  });

  it('aligns the generated balance sheet with the official SCF models and drops the source notes', () => {
    const moduleSource = source('js/modules/fiscal-years.js');
    // The two explanatory notes must no longer be rendered in the document.
    expect(moduleSource).not.toContain('generatedFromPiecesNote');
    expect(moduleSource).not.toContain('balanceSheetModelNote');
    expect(moduleSource).not.toContain('Document généré à partir des pièces de l’exercice (ventes, achats, stocks, trésorerie, paie, fiscalité). Le bilan officiel reste celui déposé via le module Fiscalité.');
    // Official SCF presentation: gross/depreciation/net columns, N-1, roman subtotals.
    expect(moduleSource).toContain('TOTAL ACTIF NON COURANT (I)');
    expect(moduleSource).toContain('TOTAL GENERAL ACTIF (I + II)');
    expect(moduleSource).toContain('SITUATION NETTE (TOTAL I)');
    expect(moduleSource).toContain('TOTAL GENERAL PASSIF (I + II + III)');
    expect(moduleSource).toContain('Amortissements & pertes de valeur');
    expect(moduleSource).toContain('previousBilan');
    expect(moduleSource).toContain('X RESULTAT NET DE L’EXERCICE');
  });

  it('supports canvas signature and manual completion of empty balance-sheet fields', () => {
    const moduleSource = source('js/modules/fiscal-years.js');
    expect(moduleSource).toContain('fy-signature-canvas');
    expect(moduleSource).toContain('initSignatureCanvas');
    expect(moduleSource).toContain('saveBalanceSignature');
    expect(moduleSource).toContain('signatureDataUrl');
    expect(moduleSource).toContain('companySignature');
    expect(moduleSource).toContain('saveBalanceEdits');
    expect(moduleSource).toContain('data-fy-bilan-line');
    expect(moduleSource).toContain('data-fy-bilan-amort');
    expect(moduleSource).toContain("sariDB.save('taxRecords', bilan)");
  });

  it('paginates the balance-sheet PDF by section and keeps headers clear of the tables', () => {
    const moduleSource = source('js/modules/fiscal-years.js');
    // Actif / Passif / income statement are separate capture parts; the Passif
    // always starts on a fresh page (and carries a Word page-break).
    expect(moduleSource).toContain('fy-part-actif');
    // The official header (Republic / Ministry / title / closing line) must be
    // INSIDE the first captured part, otherwise it vanishes from the PDF.
    const actifPartPos = moduleSource.indexOf('id="fy-part-actif"');
    const republicPos = moduleSource.indexOf("i18n.t('algerianRepublic'");
    expect(actifPartPos).toBeGreaterThan(-1);
    expect(republicPos).toBeGreaterThan(actifPartPos);
    expect(moduleSource).toContain('fy-part-passif');
    expect(moduleSource).toContain('fy-part-income');
    expect(moduleSource).toContain('page-break-before:always');
    expect(moduleSource).toContain("part.id === 'fy-part-passif'");
    // Signature sits under its label, right aligned as a block.
    expect(moduleSource).toContain('.fybs .sign .sign-label{display:block');
    expect(moduleSource).toContain('.fybs .sign img{display:block;margin:8px 0 0 auto}');
    // The shared PDF engine must mask the previous page slice up to the real
    // content top, otherwise continuation pages ghost rows under the header.
    expect(source('js/utils.js')).toContain("pdf.rect(0,0,pageW,contentTop,'F')");
  });

  it('gives form actions generous padding with icons', () => {
    const css = source('css/styles.css');
    expect(css).toContain('padding: 0.7rem 1.35rem');
    expect(css).toContain('.sari-btn-primary');
    expect(source('js/dialogs.js')).toContain('data-lucide="x"');
    expect(source('js/modules/fiscal-years.js')).toContain('data-lucide="save"');
  });
});
