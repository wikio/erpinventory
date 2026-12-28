import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');

describe('BPU per-line VAT rate (default + manual) and global HT/TVA/TTC amounts', () => {
  const tenders = source('js/modules/tenders.js');

  it('shows a TVA (%) column and a Total Ligne HT column', () => {
    expect(tenders).toContain('<th class="p-2.5">TVA (%)</th>');
    expect(tenders).toContain('<th class="p-2.5">Total Ligne HT (DA)</th>');
  });

  it('loads the configurable vatRates and resolves the default rate per product', () => {
    expect(tenders.match(/window\.sariDB\.getAll\('vatRates'\)/g)).toHaveLength(2);
    expect(tenders).toContain('bpuDefaultVatPercent(product)');
    expect(tenders).toContain('rate.id === product?.vatRateId');
    expect(tenders).toContain('rates.find(rate => rate.isDefault)');
    expect(tenders).toContain('return 19;');
  });

  it('renders an editable per-line VAT input in both row builders', () => {
    expect(tenders.match(/class="bpu-vat w-16/g)).toHaveLength(2);
    expect(tenders).toContain('saved.vatRate != null ? Number(saved.vatRate) : this.bpuDefaultVatPercent(p)');
    expect(tenders).toContain('const vatPercent = this.bpuDefaultVatPercent(p);');
  });

  it('recalculates line VAT and accumulates HT, TVA and TTC globals', () => {
    expect(tenders).toContain('const lineVat = Math.round(lineTotal * vatPercent / 100);');
    expect(tenders).toContain('let htTotalDZD = 0;');
    expect(tenders).toContain('let vatTotalDZD = 0;');
    expect(tenders).toContain('const ttcTotalDZD = htTotalDZD + vatTotalDZD;');
    expect(tenders).toContain("const vatEl = r.querySelector('.bpu-line-vat');");
    expect(tenders).toContain('bpu-line-vat');
  });

  it('presents the three global amounts: Total HT, Montant TVA, Montant Total TTC', () => {
    expect(tenders).toContain('Total HT (hors TVA)');
    expect(tenders).toContain('Montant TVA');
    expect(tenders).toContain('Montant Total TTC');
    expect(tenders).toContain('${i18n.formatCurrency(htTotalDZD)}');
    expect(tenders).toContain('${i18n.formatCurrency(vatTotalDZD)}');
    expect(tenders).toContain('${i18n.formatCurrency(ttcTotalDZD)}');
  });

  it('persists the per-line VAT rate in bidLines', () => {
    expect(tenders).toContain("const vatRate = Number(r.querySelector('.bpu-vat')?.value) || 0;");
    expect(tenders).toContain('priceMode: mode, unitPrice, vatRate');
  });
});
