import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  defaultTradeRegister,
  documentTradeRegisterId,
  filterByRegister,
  registerSnapshot,
  resolveActiveRegister,
} from '../src/core/commerce';

const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

const principal = { id: 'rc-main', registerKind: 'principal', isDefault: true, registerNumber: '16/00-1', nif: 'NIF-MAIN', nis: 'NIS-MAIN', legalName: 'Main SARL' };
const annexe = { id: 'rc-annexe', registerKind: 'annexe', registerNumber: '16/00-2', nif: 'NIF-ANNEXE', legalName: 'Annexe EURL' };
const registers = [principal, annexe];

describe('document trade-register helpers', () => {
  it('resolves the active register from the global selection, then the default one', () => {
    expect(defaultTradeRegister(registers)?.id).toBe('rc-main');
    expect(resolveActiveRegister(registers, 'rc-annexe')?.id).toBe('rc-annexe');
    expect(resolveActiveRegister(registers, 'missing')?.id).toBe('rc-main');
    expect(resolveActiveRegister(registers)?.id).toBe('rc-main');
    expect(resolveActiveRegister([], 'rc-main')).toBeUndefined();
  });

  it('reads the register id from the document or its snapshot, with a default fallback', () => {
    expect(documentTradeRegisterId({ tradeRegisterId: 'rc-annexe' }, 'rc-main')).toBe('rc-annexe');
    expect(documentTradeRegisterId({ tradeRegisterSnapshot: { id: 'rc-main' } }, 'rc-annexe')).toBe('rc-main');
    expect(documentTradeRegisterId({}, 'rc-main')).toBe('rc-main');
    expect(documentTradeRegisterId({})).toBe('');
  });

  it('snapshots only the fiscal identity fields of the register', () => {
    const snapshot = registerSnapshot({ ...principal, status: 'active', notesHtml: '<p>x</p>' } as never);
    expect(snapshot).toEqual(expect.objectContaining({ id: 'rc-main', nif: 'NIF-MAIN', nis: 'NIS-MAIN', registerKind: 'principal' }));
    expect(snapshot).not.toHaveProperty('notesHtml');
    expect(registerSnapshot(null)).toBeUndefined();
  });

  it('filters documents by register; untagged legacy documents belong to the default register', () => {
    const docs = [
      { id: 'legacy' },
      { id: 'main', tradeRegisterId: 'rc-main' },
      { id: 'annexe', tradeRegisterId: 'rc-annexe' },
      { id: 'annexe-snap', tradeRegisterSnapshot: { id: 'rc-annexe' } },
    ];
    expect(filterByRegister(docs, registers).map(doc => doc.id)).toEqual(['legacy', 'main']);
    expect(filterByRegister(docs, registers, 'rc-annexe').map(doc => doc.id)).toEqual(['annexe', 'annexe-snap']);
    // No registers configured: everything stays visible (single-register installs).
    expect(filterByRegister(docs, [])).toHaveLength(4);
  });
});

describe('documents carry their trade register (editors)', () => {
  it('fixes the purchases editor crash: fiscal-year hint helpers are defined', () => {
    const purchases = source('js/modules/purchases.js');
    expect(purchases).toContain('fiscalYearHint(dateStr){');
    expect(purchases).toContain('updateFiscalYearHint(dateStr){');
    expect(purchases).toContain('pdoc-fiscal-year-hint');
  });

  it('offers the register select with fiscal identifiers in purchase and sales editors', () => {
    const purchases = source('js/modules/purchases.js');
    expect(purchases).toContain('id="pdoc-register"');
    expect(purchases).toContain('setTradeRegister');
    expect(purchases).toContain('tradeRegisterSnapshot');
    expect(purchases).toContain('registerFiscalIdentifiers');

    const sales = source('js/modules/sales.js');
    expect(sales).toContain('SalesModule.setTradeRegister(this.value)');
    expect(sales).toContain('sales-register-panel');
    expect(sales).toContain('tradeRegisterId: this.state.tradeRegisterId');
    expect(sales).toContain('registerSnapshot(salesRegister)');
  });

  it('scopes G50, fiscal years/balance and statistics to the active register', () => {
    const taxes = source('js/modules/taxes.js');
    expect(taxes).toContain('id="tax-rc"');
    expect(taxes).toContain("rcId:document.getElementById('tax-rc')");
    expect(taxes).toContain('filterByRegister(salesDocs,g50Registers,register.id)');
    expect(taxes).toContain('filterByRegister(purchaseDocs,g50Registers,register.id)');

    const fiscalYears = source('js/modules/fiscal-years.js');
    expect(fiscalYears).toContain('scopedData()');
    expect(fiscalYears).toContain('filterByRegister(data.orders');
    expect(fiscalYears).toContain('filterByRegister(data.purchaseDocuments');
    expect(fiscalYears).toContain('record.rcId === registerId');

    const dashboard = source('js/modules/dashboard.js');
    expect(dashboard).toContain('commerce.filterByRegister(rows');
    expect(dashboard).toContain('selectedTradeRegisterId');
    expect(dashboard).toContain('scopedDocs(this.state.data.orders');
  });
});
