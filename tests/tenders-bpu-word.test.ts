import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');

describe('SariUtils.amountInWords (amounts in letters, interface language)', () => {
  it('spells amounts in French, English and Arabic with the currency name', async () => {
    (globalThis as unknown as { window: unknown }).window = globalThis;
    await import('../js/utils.js');
    const utils = (globalThis as unknown as { SariUtils: { amountInWords: (amount: number, currency: string, language: string) => string } }).SariUtils;
    expect(utils.amountInWords(1234, 'DZD', 'fr')).toBe('mille deux cent trente-quatre dinars algériens');
    expect(utils.amountInWords(1234, 'DZD', 'en')).toBe('one thousand two hundred thirty-four Algerian dinars');
    expect(utils.amountInWords(1234, 'DZD', 'ar')).toBe('ألف ومائتان وأربعة وثلاثون دينار جزائري');
    expect(utils.amountInWords(1, 'DZD', 'fr')).toBe('un dinar algérien');
    expect(utils.amountInWords(1, 'USD', 'en')).toBe('one US dollar');
    expect(utils.amountInWords(2500000, 'EUR', 'en')).toBe('two million five hundred thousand euros');
    expect(utils.amountInWords(2, 'EUR', 'fr')).toBe('deux euros');
  });
});

describe('BPU amounts in letters (Excel, PDF) and Word export', () => {
  const tenders = source('js/modules/tenders.js');

  it('resolves the configured currency and spells amounts via SariUtils in the interface language', () => {
    expect(tenders).toContain('async bpuCurrencyCode()');
    expect(tenders).toContain("settings?.currency || settings?.mainCurrency || 'DZD'");
    expect(tenders).toContain('SariUtils.amountInWords(amount, currencyCode, i18n.currentLang)');
  });

  it('adds HT / TVA / TTC amounts in letters to the Excel export rows', () => {
    expect(tenders).toContain("['Montant total HT en lettres', this.bpuAmountWords(htTotal, currencyCode)]");
    expect(tenders).toContain("['Montant TVA en lettres', this.bpuAmountWords(vatTotal, currencyCode)]");
    expect(tenders).toContain("['Montant Total TTC en lettres', this.bpuAmountWords(htTotal + vatTotal, currencyCode)]");
  });

  it('adds HT / TVA / TTC amounts in letters to the printable BPU sheet', () => {
    expect(tenders).toContain('Montant total HT en lettres :</span>');
    expect(tenders).toContain('Montant TVA en lettres :</span>');
    expect(tenders).toContain('Montant total TTC en lettres :</span>');
    expect(tenders).toContain('this.bpuAmountWords(htTotal, currencyCode)');
  });

  it('exports the BPU as a Word file with the requested columns', () => {
    expect(tenders).toContain('onclick="TendersModule.exportBPUWord()"');
    expect(tenders).toContain('async exportBPUWord()');
    expect(tenders).toContain("type: 'application/msword;charset=utf-8;'");
    expect(tenders).toContain('link.download = `BPU-${reference}.doc`;');
    expect(tenders).toContain('<th>N°</th><th>Désignation</th><th>Quantité</th><th>Prix unitaire HT</th><th>Prix unitaire HT (lettres)</th><th>Montant total HT</th><th>Montant total HT (lettres)</th>');
  });

  it('presents global amounts in figures and letters with the configured currency in Word', () => {
    expect(tenders).toContain('Montants en chiffres et en lettres (${SariUtils.escapeHtml(currencyCode)})');
    expect(tenders).toContain('<p>Montant total HT : <b>${money(htTotal)}</b> — ${words(htTotal)}</p>');
    expect(tenders).toContain('<p>Montant TVA : <b>${money(vatTotal)}</b> — ${words(vatTotal)}</p>');
    expect(tenders).toContain('<p>Montant total TTC : <b>${money(ttcTotal)}</b> — ${words(ttcTotal)}</p>');
  });
});
