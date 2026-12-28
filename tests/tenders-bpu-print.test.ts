import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');

describe('BPU per-line TTC total', () => {
  const tenders = source('js/modules/tenders.js');

  it('adds a Total Ligne TTC column after the HT column', () => {
    expect(tenders).toContain('<th class="p-2.5">Total Ligne TTC (DA)</th>');
    expect(tenders.indexOf('Total Ligne HT (DA)')).toBeLessThan(tenders.indexOf('Total Ligne TTC (DA)'));
  });

  it('renders and recalculates the TTC amount on every line', () => {
    expect(tenders.match(/bpu-line-ttc-amount/g)).toHaveLength(3);
    expect(tenders).toContain("const ttcEl = r.querySelector('.bpu-line-ttc-amount');");
    expect(tenders).toContain('ttcEl.textContent = i18n.formatCurrency(lineTotal + lineVat);');
  });
});

describe('BPU offer sheet print / PDF', () => {
  const tenders = source('js/modules/tenders.js');

  it('exposes a single Imprimer / PDF button in the calculation sheet footer', () => {
    expect(tenders).toContain('onclick="TendersModule.printBPU()"');
    expect(tenders).toContain('Imprimer / PDF');
    expect(tenders).toContain('async printBPU()');
  });

  it('builds a printable area without buttons, with PDF and print actions in the (hidden) header', () => {
    expect(tenders).toContain('id="bpu-print-area"');
    expect(tenders).toContain('no-print flex justify-between mb-4');
    expect(tenders).toContain("SariUtils.downloadPDF('bpu-print-area'");
    expect(tenders).toContain("SariUtils.openPrintWindow('bpu-print-area','A4'");
    expect(tenders).toContain('closeBPUPrint()');
  });

  it('puts tender information, dates and description before the table', () => {
    const titleIndex = tenders.indexOf('Bordereau des Prix Unitaires (BPU) — Offre Financière');
    const descriptionIndex = tenders.indexOf('>Description / Notes</h3>');
    const tableIndex = tenders.indexOf('<table class="w-full text-left border-collapse text-xs mt-6">');
    expect(titleIndex).toBeGreaterThan(-1);
    expect(descriptionIndex).toBeGreaterThan(titleIndex);
    expect(tableIndex).toBeGreaterThan(descriptionIndex);
    expect(tenders).toContain('Objet du marché');
    expect(tenders).toContain('Budget estimatif');
    expect(tenders).toContain('Date limite de dépôt');
    expect(tenders).toContain("Date d'ouverture des plis");
    expect(tenders).toContain('RichTextEditor.sanitize(t.extendedDescription || t.notes || \'\')');
  });

  it('mirrors the list columns and styles in static form, with HT/TVA/TTC totals', () => {
    expect(tenders).toContain('Total Ligne TTC (DA)</th>\n                </tr>');
    expect(tenders).toContain('text-sari-lime-dark">${i18n.formatCurrency(l.ttc)}</td>');
    expect(tenders).toContain('Montant Total TTC</span><b class="font-mono-tech text-sari-lime-dark">${i18n.formatCurrency(ttcTotal)}</b>');
    expect(tenders).toContain('Marge globale estimée');
  });
});
