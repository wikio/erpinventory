import { normalizeSalesDocumentType } from './commerce';

export interface FiscalPayment { taxRecordId?: string; amount?: number; }
export interface FiscalRecord { id: string; amountDue?: number; bilanLines?: Record<string, number>; }

export function paidAmount(recordId: string, payments: FiscalPayment[]): number {
  return payments.filter(payment=>payment.taxRecordId===recordId).reduce((sum,payment)=>sum+Number(payment.amount||0),0);
}

export function remainingBalance(record: FiscalRecord, payments: FiscalPayment[]): number {
  return Math.max(0,Number(record.amountDue||0)-paidAmount(record.id,payments));
}

export function bilanSideTotal(lines: Record<string, number> | undefined, codes: string[]): number {
  return codes.reduce((sum,code)=>sum+Number(lines?.[code]||0),0);
}

export function isBalanced(actif: number, passif: number, tolerance=.01): boolean {
  return Math.abs(actif-passif)<tolerance;
}

/* ------------------------------------------------------------------ */
/* Exercices fiscaux — séparation logique des pièces par année         */
/* (une seule base, un fiscalYearId par pièce, vue consolidée possible) */
/* ------------------------------------------------------------------ */

export type FiscalYearStatus = 'preparation' | 'open' | 'closing' | 'closed_provisional' | 'closed' | 'archived';

export interface FiscalYear {
  id: string;
  code: string;
  name?: string;
  startDate: string;
  endDate: string;
  status: FiscalYearStatus;
  currency?: string;
  previousFiscalYearId?: string | null;
  openedAt?: string | null;
  openedBy?: string | null;
  closedAt?: string | null;
  closedBy?: string | null;
  reopenReason?: string | null;
  history?: Array<{ fromStatus?: string | null; toStatus?: string | null; at?: string; by?: string; reason?: string }>;
  [key: string]: unknown;
}

export interface FiscalAwareRecord {
  id?: string;
  fiscalYearId?: string | null;
  fiscalYearCode?: string | null;
  fiscalSequence?: number;
  documentType?: string;
  documentDate?: string;
  createdAt?: string;
  referenceCode?: string;
  total?: number;
  subtotal?: number;
  discountAmount?: number;
  shippingFee?: number;
  taxAmount?: number;
  status?: string;
  [key: string]: unknown;
}

/** Stores whose records carry a fiscalYearId (commercial + financial pieces). */
export const FISCAL_STORES = new Set([
  'orders', 'purchaseDocuments', 'stockMovements', 'inventoryCounts',
  'paymentTransactions', 'taxRecords', 'payslips', 'g50Payments',
  'cnasDeclarations', 'casnosDeclarations'
]);

export const FISCAL_YEAR_STATUSES: FiscalYearStatus[] = ['preparation', 'open', 'closing', 'closed_provisional', 'closed', 'archived'];

/** Allowed status transitions for the closing workflow. */
export const FISCAL_YEAR_TRANSITIONS: Record<FiscalYearStatus, FiscalYearStatus[]> = {
  preparation: ['open', 'archived'],
  open: ['closing', 'closed'],
  closing: ['closed_provisional', 'open'],
  closed_provisional: ['closed', 'open'],
  closed: ['archived', 'open'],
  archived: ['open']
};

export function canTransitionFiscalYear(from: string, to: string): boolean {
  const allowed = FISCAL_YEAR_TRANSITIONS[from as FiscalYearStatus];
  return Boolean(allowed && allowed.includes(to as FiscalYearStatus));
}

/** Hard lock: definitive closure or archiving. Only a reopen (status change) unlocks. */
export function isHardLockedFiscalStatus(status?: string | null): boolean {
  return status === 'closed' || status === 'archived';
}

/** Soft lock: ordinary edits blocked, privileged financial managers may still correct. */
export function isSoftLockedFiscalStatus(status?: string | null): boolean {
  return status === 'closing' || status === 'closed_provisional';
}

export function isLockedFiscalStatus(status?: string | null): boolean {
  return isHardLockedFiscalStatus(status) || isSoftLockedFiscalStatus(status);
}

/**
 * Whether a record may be created/edited in this fiscal year.
 * `privileged` = user holding fiscalYears.close / fiscalYears.reopen.
 */
export function canModifyFiscalYear(year: FiscalYear | null | undefined, privileged = false): boolean {
  if (!year) return true;
  if (isHardLockedFiscalStatus(year.status)) return false;
  if (isSoftLockedFiscalStatus(year.status)) return privileged;
  return true;
}

export function fiscalYearIdForCode(code: string): string {
  return `fiscal-year-${String(code).trim()}`;
}

export function createFiscalYear(code: string | number, overrides: Partial<FiscalYear> = {}): FiscalYear {
  const clean = String(code).trim();
  const yearNumber = Number(clean.slice(0, 4));
  const startDate = overrides.startDate || (Number.isFinite(yearNumber) ? `${yearNumber}-01-01` : clean);
  const endDate = overrides.endDate || (Number.isFinite(yearNumber) ? `${yearNumber}-12-31` : clean);
  return {
    id: fiscalYearIdForCode(clean),
    code: clean,
    name: `Exercice fiscal ${clean}`,
    startDate,
    endDate,
    status: 'open',
    currency: 'DZD',
    previousFiscalYearId: null,
    openedAt: null,
    openedBy: null,
    closedAt: null,
    closedBy: null,
    ...overrides
  } as FiscalYear;
}

export function isValidFiscalYearRange(year: Pick<FiscalYear, 'startDate' | 'endDate'>): boolean {
  return Boolean(year.startDate && year.endDate && String(year.startDate) <= String(year.endDate));
}

export function fiscalYearRangesOverlap(a: Pick<FiscalYear, 'startDate' | 'endDate'>, b: Pick<FiscalYear, 'startDate' | 'endDate'>): boolean {
  return String(a.startDate) <= String(b.endDate) && String(b.startDate) <= String(a.endDate);
}

/** ISO date (YYYY-MM-DD) on which a record is fiscally attributed, per store. */
export function businessDateOf(storeName: string, record: FiscalAwareRecord = {}): string {
  const raw = (value: unknown) => String(value || '').slice(0, 10);
  const periodDate = (value: unknown) => {
    const period = String(value || '').trim();
    if (/^\d{4}-\d{2}$/.test(period)) return `${period}-01`;
    if (/^\d{4}$/.test(period)) return `${period}-01-01`;
    return raw(period);
  };
  switch (storeName) {
    case 'taxRecords':
      return periodDate(record.period) || raw(record.filingDate) || raw(record.createdAt);
    case 'payslips':
      // Payroll follows the pay period, not the payment run date.
      return periodDate(record.period) || raw(record.paymentDate) || raw(record.createdAt);
    case 'paymentTransactions':
      return raw(record.transactionDate) || raw(record.date) || raw(record.createdAt);
    case 'stockMovements':
      return raw(record.movementDate) || raw(record.date) || raw(record.createdAt);
    case 'inventoryCounts':
      return raw(record.countDate) || raw(record.date) || raw(record.createdAt);
    case 'cnasDeclarations':
    case 'casnosDeclarations':
      return raw(record.filingDate) || periodDate(record.period) || raw(record.createdAt);
    case 'g50Payments':
      return raw(record.paymentDate) || raw(record.date) || raw(record.createdAt);
    default:
      return raw(record.documentDate) || raw(record.createdAt);
  }
}

/** Fiscal year containing the given ISO date, if any configured range covers it. */
export function resolveFiscalYear(years: FiscalYear[], date: string): FiscalYear | null {
  const day = String(date || '').slice(0, 10);
  if (!day) return null;
  return years.find(year => String(year.startDate) <= day && day <= String(year.endDate)) || null;
}

export function fiscalYearById(years: FiscalYear[], id?: string | null): FiscalYear | null {
  if (!id) return null;
  return years.find(year => year.id === id) || null;
}

/**
 * Resolved fiscal year of a record: explicit fiscalYearId first, then the
 * business date (documentDate — never the technical createdAt alone when a
 * documentDate exists). Legacy records without fiscalYearId are resolved
 * through their business date.
 */
export function resolveRecordFiscalYear(record: FiscalAwareRecord, years: FiscalYear[], storeName = ''): FiscalYear | null {
  const byId = fiscalYearById(years, record.fiscalYearId);
  if (byId) {
    // If the business date now falls in another configured year, the date wins
    // (reassignment while the year is still open is handled by the caller).
    const byDate = resolveFiscalYear(years, businessDateOf(storeName, record));
    return byDate && byDate.id !== byId.id ? byDate : byId;
  }
  return resolveFiscalYear(years, businessDateOf(storeName, record));
}

export function fiscalYearIdOf(record: FiscalAwareRecord, years: FiscalYear[], storeName = ''): string | null {
  return resolveRecordFiscalYear(record, years, storeName)?.id || null;
}

/** Stamp fiscalYearId/fiscalYearCode from the business date. Returns a new record. */
export function assignFiscalYearToRecord<T extends FiscalAwareRecord>(record: T, years: FiscalYear[], storeName = ''): T {
  const year = resolveFiscalYear(years, businessDateOf(storeName, record));
  if (!year) return { ...record };
  return { ...record, fiscalYearId: year.id, fiscalYearCode: year.code };
}

/** Selection filter: 'all' (consolidated view), a fiscalYearId, or empty = all. */
export function filterByFiscalYearSelection<T extends FiscalAwareRecord>(records: T[], years: FiscalYear[], selection?: string | null, storeName = ''): T[] {
  if (!selection || selection === 'all') return [...records];
  return records.filter(record => fiscalYearIdOf(record, years, storeName) === selection);
}

export function matchesFiscalYearSelection(record: FiscalAwareRecord, years: FiscalYear[], selection?: string | null, storeName = ''): boolean {
  if (!selection || selection === 'all') return true;
  return fiscalYearIdOf(record, years, storeName) === selection;
}

/** Calendar years mentioned by a list of ISO dates (for backfill seeding). */
export function fiscalYearCodesFromDates(dates: Array<string | undefined>): string[] {
  const codes = new Set<string>();
  for (const date of dates) {
    const match = String(date || '').match(/^\d{4}/);
    if (match) codes.add(match[0]);
  }
  return [...codes].sort();
}

/** Document-type partition key used for per-year sequences (FAR stays independent). */
export function fiscalTypeKey(storeName: string, record: FiscalAwareRecord): string {
  if (storeName === 'orders') return normalizeSalesDocumentType(record);
  return String(record.documentType || 'document');
}

function sequenceValueOf(record: FiscalAwareRecord): number {
  const fiscal = Number(record.fiscalSequence);
  if (Number.isInteger(fiscal) && fiscal >= 1) return fiscal;
  const order = Number(record.order);
  if (Number.isInteger(order) && order >= 1) return order;
  const far = Number(record.farOrder);
  if (Number.isInteger(far) && far >= 1) return far;
  return 0;
}

/**
 * Next sequence inside a (store, document type, fiscal year) partition.
 * Sequences restart each fiscal year and never reuse a number within it.
 */
export function nextFiscalSequence(records: FiscalAwareRecord[], years: FiscalYear[], storeName: string, candidate: FiscalAwareRecord): number {
  const yearId = fiscalYearIdOf(candidate, years, storeName);
  const typeKey = fiscalTypeKey(storeName, candidate);
  const max = records
    .filter(record => record.id !== candidate.id)
    .filter(record => fiscalTypeKey(storeName, record) === typeKey)
    .filter(record => !yearId || fiscalYearIdOf(record, years, storeName) === yearId)
    .reduce((highest, record) => Math.max(highest, sequenceValueOf(record)), 0);
  return max + 1;
}

/**
 * Backfill helper: assign fiscalYearId + per-year fiscalSequence to a store's
 * records. Returns a map id -> assignment. Records outside every configured
 * range are left untouched (controls will flag them as unassigned).
 */
export function assignFiscalSequences(records: FiscalAwareRecord[], years: FiscalYear[], storeName: string): Map<string, { fiscalYearId: string; fiscalYearCode: string; fiscalSequence: number }> {
  const assignments = new Map<string, { fiscalYearId: string; fiscalYearCode: string; fiscalSequence: number }>();
  const partitions = new Map<string, FiscalAwareRecord[]>();
  for (const record of records) {
    const year = resolveRecordFiscalYear(record, years, storeName);
    if (!year || !record.id) continue;
    const key = `${year.id}|${fiscalTypeKey(storeName, record)}`;
    if (!partitions.has(key)) partitions.set(key, []);
    partitions.get(key)!.push(record);
  }
  for (const [key, rows] of partitions) {
    const [yearId] = key.split('|');
    const year = fiscalYearById(years, yearId)!;
    const sorted = [...rows].sort((a, b) =>
      String(businessDateOf(storeName, a)).localeCompare(String(businessDateOf(storeName, b))) ||
      (Number(a.numericId) || 0) - (Number(b.numericId) || 0) ||
      String(a.id).localeCompare(String(b.id)));
    // Keep an existing fiscalSequence when the partition has no collision.
    const used = new Set<number>();
    const pending: FiscalAwareRecord[] = [];
    for (const record of sorted) {
      const existing = Number(record.fiscalSequence);
      if (Number.isInteger(existing) && existing >= 1 && !used.has(existing)) {
        used.add(existing);
        assignments.set(record.id!, { fiscalYearId: year.id, fiscalYearCode: year.code, fiscalSequence: existing });
      } else pending.push(record);
    }
    let next = 1;
    for (const record of pending) {
      while (used.has(next)) next++;
      assignments.set(record.id!, { fiscalYearId: year.id, fiscalYearCode: year.code, fiscalSequence: next });
      used.add(next);
    }
  }
  return assignments;
}

/* ------------------------------------------------------------------ */
/* Synthèse annuelle reliée aux pièces justificatives                  */
/* ------------------------------------------------------------------ */

export interface FiscalSummaryData {
  orders?: FiscalAwareRecord[];
  purchaseDocuments?: FiscalAwareRecord[];
  stockMovements?: FiscalAwareRecord[];
  inventoryCounts?: FiscalAwareRecord[];
  paymentTransactions?: FiscalAwareRecord[];
  taxRecords?: FiscalAwareRecord[];
  payslips?: FiscalAwareRecord[];
}

export interface MoneySection {
  ht: number; tva: number; ttc: number; count: number; sourceIds: string[];
}

function documentAmounts(record: FiscalAwareRecord): { ht: number; tva: number; ttc: number } {
  const ttc = Number(record.total || 0);
  const tva = Number(record.taxAmount || 0);
  let ht = Number(record.subtotal || 0) - Number(record.discountAmount || 0) + Number(record.shippingFee || 0);
  if (!ht && ttc) ht = ttc - tva;
  return { ht, tva, ttc: ttc || ht + tva };
}

const CREDIT_NOTE_TYPES = new Set(['credit_note', 'creditNote', 'avoir', 'return_note']);
const CANCELLED_STATUSES = new Set(['cancelled', 'annulé', 'annule']);

export function summarizeFiscalYear(data: FiscalSummaryData, years: FiscalYear[], selection?: string | null) {
  const scoped = (rows: FiscalAwareRecord[] | undefined, store: string) =>
    filterByFiscalYearSelection(rows || [], years, selection, store)
      .filter(row => !CANCELLED_STATUSES.has(String(row.status || '').toLowerCase()));

  const orders = scoped(data.orders, 'orders');
  const purchases = scoped(data.purchaseDocuments, 'purchaseDocuments');
  const movements = scoped(data.stockMovements, 'stockMovements');
  const counts = scoped(data.inventoryCounts, 'inventoryCounts');
  const payments = scoped(data.paymentTransactions, 'paymentTransactions');
  const taxRecords = scoped(data.taxRecords, 'taxRecords');
  const payslips = scoped(data.payslips, 'payslips');

  const salesInvoices = orders.filter(row => normalizeSalesDocumentType(row) === 'invoice');
  const creditNotes = orders.filter(row => CREDIT_NOTE_TYPES.has(String(row.documentType || '')));
  const far = orders.filter(row => normalizeSalesDocumentType(row) === 'route_invoice');
  const salesCountsByType: Record<string, number> = {};
  for (const row of orders) {
    const key = normalizeSalesDocumentType(row);
    salesCountsByType[key] = (salesCountsByType[key] || 0) + 1;
  }
  const sumDocuments = (rows: FiscalAwareRecord[]): MoneySection => rows.reduce<MoneySection>((acc, row) => {
    const amounts = documentAmounts(row);
    acc.ht += amounts.ht; acc.tva += amounts.tva; acc.ttc += amounts.ttc; acc.count += 1;
    acc.sourceIds.push(String(row.id || ''));
    return acc;
  }, { ht: 0, tva: 0, ttc: 0, count: 0, sourceIds: [] });

  const salesBase = sumDocuments(salesInvoices);
  const creditBase = sumDocuments(creditNotes);
  const sales: MoneySection = {
    ht: salesBase.ht - creditBase.ht,
    tva: salesBase.tva - creditBase.tva,
    ttc: salesBase.ttc - creditBase.ttc,
    count: salesBase.count,
    sourceIds: [...salesBase.sourceIds, ...creditBase.sourceIds]
  };
  const farSection = sumDocuments(far);

  const purchaseInvoices = purchases.filter(row => String(row.documentType || 'purchase_invoice') === 'purchase_invoice');
  const purchaseSection = sumDocuments(purchaseInvoices);
  const purchaseCountsByType: Record<string, number> = {};
  for (const row of purchases) {
    const key = String(row.documentType || 'purchase_invoice');
    purchaseCountsByType[key] = (purchaseCountsByType[key] || 0) + 1;
  }

  const stockIn = movements.filter(row => String(row.type || '') === 'in');
  const stockOut = movements.filter(row => String(row.type || '') === 'out');
  const stock = {
    inQuantity: stockIn.reduce((sum, row) => sum + Number(row.quantity || 0), 0),
    outQuantity: stockOut.reduce((sum, row) => sum + Number(row.quantity || 0), 0),
    movementCount: movements.length,
    inventoryCount: counts.length,
    sourceIds: movements.map(row => String(row.id || ''))
  };

  const collected = payments.filter(row => String(row.direction || '') === 'in');
  const disbursed = payments.filter(row => String(row.direction || '') === 'out');
  const clientCollected = collected.filter(row => String(row.partnerType || '') === 'customer')
    .reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const supplierPaid = disbursed.filter(row => String(row.partnerType || '') === 'supplier')
    .reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const treasury = {
    collected: collected.reduce((sum, row) => sum + Number(row.amount || 0), 0),
    disbursed: disbursed.reduce((sum, row) => sum + Number(row.amount || 0), 0),
    // Indicative balances derived from commercial pieces (full accounting is a later phase).
    customerReceivables: sales.ttc - clientCollected,
    supplierPayables: purchaseSection.ttc - supplierPaid,
    sourceIds: payments.map(row => String(row.id || ''))
  };

  const vatCollected = taxRecords.reduce((sum, row) => sum + Number(row.vatCollected || 0), 0);
  const vatDeductible = taxRecords.reduce((sum, row) => sum + Number(row.vatDeductible || 0), 0);
  const taxes = {
    vatCollected,
    vatDeductible,
    vatNet: vatCollected - vatDeductible,
    amountDue: taxRecords.reduce((sum, row) => sum + Number(row.amountDue || 0), 0),
    count: taxRecords.length,
    byType: taxRecords.reduce<Record<string, number>>((acc, row) => {
      const key = String(row.type || '—');
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {}),
    sourceIds: taxRecords.map(row => String(row.id || ''))
  };

  const payroll = {
    gross: payslips.reduce((sum, row) => sum + Number(row.grossSalary || row.baseSalary || 0), 0),
    net: payslips.reduce((sum, row) => sum + Number(row.netPayable || 0), 0),
    cnasEmployee: payslips.reduce((sum, row) => sum + Number(row.cnasEmployee || 0), 0),
    cnasEmployer: payslips.reduce((sum, row) => sum + Number(row.cnasEmployer || 0), 0),
    count: payslips.length,
    sourceIds: payslips.map(row => String(row.id || ''))
  };

  return {
    selection: selection || 'all',
    sales,
    creditNotes: { ...creditBase, count: creditNotes.length },
    far: farSection,
    salesCountsByType,
    purchases: purchaseSection,
    purchaseCountsByType,
    stock,
    treasury,
    taxes,
    payroll,
    // Indicative gross margin before payroll, taxes and operating costs.
    grossMargin: sales.ht - purchaseSection.ht,
    documentCounts: {
      orders: orders.length,
      purchaseDocuments: purchases.length,
      stockMovements: movements.length,
      inventoryCounts: counts.length,
      paymentTransactions: payments.length,
      taxRecords: taxRecords.length,
      payslips: payslips.length
    }
  };
}

export type FiscalSummary = ReturnType<typeof summarizeFiscalYear>;

export interface ClosingControl {
  code: string;
  label: string;
  severity: 'error' | 'warning' | 'info';
  ok: boolean;
  count: number;
  sourceIds: string[];
}

/** Pre-closing checks for one fiscal year (or consolidated when year is null). */
export function runClosingControls(data: FiscalSummaryData, years: FiscalYear[], year: FiscalYear | null): ClosingControl[] {
  const selection = year?.id || 'all';
  const controls: ClosingControl[] = [];
  const add = (code: string, label: string, severity: ClosingControl['severity'], sourceIds: string[], okWhenZero = true) => {
    controls.push({ code, label, severity, ok: okWhenZero ? sourceIds.length === 0 : sourceIds.length > 0, count: sourceIds.length, sourceIds });
  };

  const orders = filterByFiscalYearSelection(data.orders || [], years, selection, 'orders');
  const purchases = filterByFiscalYearSelection(data.purchaseDocuments || [], years, selection, 'purchaseDocuments');
  const allFiscalRows = [...orders, ...purchases];

  // Pieces without a resolvable fiscal year (outside every configured range).
  const unassigned = [
    ...(data.orders || []).filter(row => !resolveRecordFiscalYear(row, years, 'orders')),
    ...(data.purchaseDocuments || []).filter(row => !resolveRecordFiscalYear(row, years, 'purchaseDocuments'))
  ];
  add('unassignedFiscalYear', 'Pièces hors de tout exercice fiscal configuré', 'warning',
    unassigned.map(row => String(row.id || '')).filter(Boolean));

  // Duplicate internal references inside the selection.
  const seenRefs = new Map<string, string>();
  const duplicates: string[] = [];
  for (const row of allFiscalRows) {
    const ref = String(row.referenceCode || '').trim().toUpperCase();
    if (!ref) continue;
    if (seenRefs.has(ref)) duplicates.push(String(row.id || ''));
    else seenRefs.set(ref, String(row.id || ''));
  }
  add('duplicateReferences', 'Références internes dupliquées', 'error', duplicates);

  add('missingDocumentDate', 'Pièces sans date métier (documentDate)', 'warning',
    allFiscalRows.filter(row => !row.documentDate).map(row => String(row.id || '')).filter(Boolean));

  const draftInvoices = orders.filter(row => normalizeSalesDocumentType(row) === 'invoice' && String(row.status || 'draft') === 'draft');
  add('draftSalesInvoices', 'Factures de vente encore en brouillon', 'warning', draftInvoices.map(row => String(row.id || '')).filter(Boolean));

  const farRows = orders.filter(row => normalizeSalesDocumentType(row) === 'route_invoice');
  controls.push({
    code: 'routeInvoicesExcluded', label: 'Factures de route FAR exclues des résultats officiels',
    severity: 'info', ok: true, count: farRows.length, sourceIds: farRows.map(row => String(row.id || '')).filter(Boolean)
  });

  // Stock coherence per product.
  const movements = filterByFiscalYearSelection(data.stockMovements || [], years, selection, 'stockMovements');
  const netByProduct = new Map<string, number>();
  for (const row of movements) {
    const key = String(row.productId || row.id || '');
    const qty = Number(row.quantity || 0);
    const delta = String(row.type || '') === 'out' ? -qty : String(row.type || '') === 'in' ? qty : 0;
    netByProduct.set(key, (netByProduct.get(key) || 0) + delta);
  }
  const negativeStockProducts = [...netByProduct.entries()].filter(([, net]) => net < 0).map(([key]) => key);
  add('negativeStockMovements', 'Produits avec sorties supérieures aux entrées de l’exercice', 'warning', negativeStockProducts);

  const payments = filterByFiscalYearSelection(data.paymentTransactions || [], years, selection, 'paymentTransactions');
  add('unreconciledPayments', 'Transactions de paiement non terminées / non rapprochées', 'warning',
    payments.filter(row => row.status && !['completed', 'paid', 'reconciled'].includes(String(row.status))).map(row => String(row.id || '')).filter(Boolean));

  const taxRecords = filterByFiscalYearSelection(data.taxRecords || [], years, selection, 'taxRecords');
  const hasAnnualDeclaration = taxRecords.some(row => ['BILAN', 'IBS'].includes(String(row.type || '')));
  controls.push({
    code: 'annualTaxDeclaration', label: 'Déclaration annuelle (bilan / IBS) rattachée à l’exercice',
    severity: 'warning', ok: hasAnnualDeclaration, count: hasAnnualDeclaration ? 1 : 0,
    sourceIds: taxRecords.filter(row => ['BILAN', 'IBS'].includes(String(row.type || ''))).map(row => String(row.id || '')).filter(Boolean)
  });

  const payslips = filterByFiscalYearSelection(data.payslips || [], years, selection, 'payslips');
  add('draftPayslips', 'Fiches de paie encore en brouillon', 'warning',
    payslips.filter(row => String(row.status || 'draft') === 'draft').map(row => String(row.id || '')).filter(Boolean));

  const inventoryCounts = filterByFiscalYearSelection(data.inventoryCounts || [], years, selection, 'inventoryCounts');
  controls.push({
    code: 'finalInventory', label: 'Inventaire physique enregistré sur l’exercice',
    severity: 'warning', ok: inventoryCounts.length > 0, count: inventoryCounts.length,
    sourceIds: inventoryCounts.map(row => String(row.id || '')).filter(Boolean)
  });

  return controls;
}

export interface SummaryComparisonRow {
  key: string;
  label: string;
  current: number;
  previous: number;
  delta: number;
  deltaPercent: number | null;
}

export function compareFiscalSummaries(current: FiscalSummary, previous: FiscalSummary): SummaryComparisonRow[] {
  const metrics: Array<[string, string, number, number]> = [
    ['salesHt', 'Chiffre d’affaires HT', current.sales.ht, previous.sales.ht],
    ['salesTtc', 'Chiffre d’affaires TTC', current.sales.ttc, previous.sales.ttc],
    ['purchasesHt', 'Achats HT', current.purchases.ht, previous.purchases.ht],
    ['grossMargin', 'Marge brute indicative', current.grossMargin, previous.grossMargin],
    ['customerReceivables', 'Créances clients (indicatif)', current.treasury.customerReceivables, previous.treasury.customerReceivables],
    ['supplierPayables', 'Dettes fournisseurs (indicatif)', current.treasury.supplierPayables, previous.treasury.supplierPayables],
    ['stockInQuantity', 'Entrées de stock (quantités)', current.stock.inQuantity, previous.stock.inQuantity],
    ['stockOutQuantity', 'Sorties de stock (quantités)', current.stock.outQuantity, previous.stock.outQuantity],
    ['payrollGross', 'Salaires bruts', current.payroll.gross, previous.payroll.gross],
    ['vatNet', 'TVA nette déclarée', current.taxes.vatNet, previous.taxes.vatNet]
  ];
  return metrics.map(([key, label, cur, prev]) => ({
    key,
    label,
    current: cur,
    previous: prev,
    delta: cur - prev,
    deltaPercent: prev === 0 ? null : Math.round(((cur - prev) / Math.abs(prev)) * 10000) / 100
  }));
}
