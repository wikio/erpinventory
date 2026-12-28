import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');

describe('BPU lines with a manually fixed unit price (no margin on purchase cost)', () => {
  const tenders = source('js/modules/tenders.js');

  it('renders the unit price cell in auto (cost + margin) or manual mode', () => {
    expect(tenders).toContain('bpuPriceCellHtml(mode, unitOffer)');
    expect(tenders).toContain('bpu-unit-price-input');
    expect(tenders).toContain('>Manuel</span>');
    expect(tenders).toContain('>Fixer le prix</button>');
    expect(tenders).toContain('>Calcul auto</button>');
    expect(tenders).toContain('data-price-mode="${mode}"');
    expect(tenders).toContain("data-price-mode', 'auto'");
  });

  it('switches a line between computed and manually fixed price', () => {
    expect(tenders).toContain("setBPUPriceMode(this,'manual')");
    expect(tenders).toContain("setBPUPriceMode(this,'auto')");
    expect(tenders).toContain('setBPUPriceMode(el, mode)');
    expect(tenders).toContain("row.setAttribute('data-price-mode', mode)");
    expect(tenders).toContain("marginInput.disabled = mode === 'manual'");
  });

  it('recalculates manual lines from the entered price, without margin', () => {
    expect(tenders).toContain("r.getAttribute('data-price-mode') === 'manual'");
    expect(tenders).toContain("unitOffer = Math.round(Number(r.querySelector('.bpu-unit-price-input')?.value) || 0);");
    expect(tenders).toContain('Math.round(cost * (1 + margin / 100))');
    expect(tenders).toContain('manualCount');
    expect(tenders).toContain('prix unitaire fixé manuellement (sans marge sur le coût d\'achat)');
  });

  it('keeps the computed cost + margin behaviour for automatic lines', () => {
    expect(tenders).toContain("const priceEl = r.querySelector('.bpu-unit-price');");
    expect(tenders).toContain("priceEl.textContent = i18n.formatCurrency(unitOffer);");
    expect(tenders).toContain('Prix Offre Unitaire (DA)');
  });

  it('persists bid lines (mode, margin, qty, fixed price) and restores them on reopen', () => {
    expect(tenders).toContain('bidLines.push({ productId: pid, cost, margin, qty, priceMode: mode, unitPrice, vatRate });');
    expect(tenders).toContain('t.bidLines = bidLines;');
    expect(tenders).toContain('t.linkedProductIds = pids;');
    expect(tenders).toContain('const savedByPid = Object.fromEntries(savedLines.map(line => [line.productId, line]));');
    expect(tenders).toContain("const mode = saved.priceMode === 'manual' ? 'manual' : 'auto';");
    expect(tenders).toContain('Number(saved.unitPrice) || computed');
  });
});
