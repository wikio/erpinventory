import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');
const tendersSource = source('js/modules/tenders.js');
const stylesSource = source('css/styles.css');
const externalSource = source('external-db.js');
const iconSetSource = source('src/icon-set.ts');
const batchSelectSource = source('js/batch-select.js');

/** Loads the browser module with minimal stubs so the grouping helpers can be exercised functionally. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyModule = any;

function loadBatchSelect(): AnyModule {
  const code = batchSelectSource.replace(/export\s*\{\s*\};?\s*$/, '') + '\nreturn BatchSelect;';
  const factory = new Function('window', code) as (win: unknown) => AnyModule;
  return factory({});
}

function loadTendersModule(): AnyModule {
  const code = tendersSource.replace(/export\s*\{\s*\};?\s*$/, '') + '\nreturn TendersModule;';
  const escapeHtml = (value: unknown) => String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  const factory = new Function(
    'window', 'document', 'SariUtils', 'i18n', 'DynamicI18n', 'TableSort',
    'RichTextEditor', 'DocumentManager', 'auth', 'app', 'ReferenceCodeManager', 'sariDB', 'BatchSelect', code
  ) as (...args: unknown[]) => AnyModule;
  return factory(
    {},
    undefined,
    { escapeHtml },
    {
      currentLang: 'fr',
      t: (key: string, fallback = '') => fallback || key,
      formatDate: (value: string) => value || '—',
      formatCurrency: (value: number) => `${value} DA`,
      getCategoryName: (id: string) => id
    },
    { get: (_entity: string, _id: string, _field: string, fallback = '') => fallback, attributes: () => '' },
    {},
    {},
    {},
    {},
    {},
    {},
    {},
    loadBatchSelect()
  );
}

const lotL2 = { id: 'AO-2026-CHU-01-L2', referenceCode: 'CON-2026-002', issuingOrganization: 'CHU Mustapha Pacha - Alger', title: 'Lot 2 — Équipements', status: 'submitted', submissionDeadline: '2026-09-20', estimatedValue: 200, category: 'equipment', order: 2, lotNumber: 2 };
const lotL1 = { id: 'AO-2026-CHU-01-L1', referenceCode: 'CON-2026-001', issuingOrganization: ' chu mustapha pacha - alger ', title: 'Lot 1 — Moniteurs', status: 'inPreparation', submissionDeadline: '2026-09-15', estimatedValue: 100, category: 'diagnostic', order: 1, lotLabel: 'Lot 1 — Moniteurs' };
const dspWon = { id: 'AO-2026-DSP-04', referenceCode: 'CON-2026-003', issuingOrganization: 'DSP Blida', title: 'Consommables', status: 'won', submissionDeadline: '2026-08-30', estimatedValue: 50, category: 'consumables', tenderCode: 'AO-2026-DSP', order: 3 };
const dspLost = { id: 'AO-2026-DSP-04-L2', referenceCode: 'CON-2026-004', issuingOrganization: 'DSP Blida', title: 'Lot 2 — EPI', status: 'lost', submissionDeadline: '2026-09-01', estimatedValue: 70, category: 'consumables', tenderCode: 'AO-2026-DSP', lotNumber: 2, order: 4 };

describe('parent tender code + lot derivation', () => {
  let mod: AnyModule;
  beforeEach(() => { mod = loadTendersModule(); });

  it('prefers the explicit parent code, then strips a legacy -L1/-LOT suffix from the consultation code', () => {
    expect(mod.tenderCodeOf({ id: 'AO-X-9', tenderCode: 'AO-PARENT' })).toBe('AO-PARENT');
    expect(mod.tenderCodeOf(lotL1)).toBe('AO-2026-CHU-01');
    expect(mod.tenderCodeOf({ id: 'AO-2026-DSP-04_LOT3' })).toBe('AO-2026-DSP-04');
    expect(mod.tenderCodeOf({ id: 'AO-2026-DSP-04' })).toBe('AO-2026-DSP-04');
  });

  it('reads the lot number from explicit fields, the code suffix, then the title', () => {
    expect(mod.tenderLotNumberOf(lotL2)).toBe(2);
    expect(mod.tenderLotNumberOf({ id: 'AO-1', title: 'Lot 3 — Mobilier' })).toBe(3);
    expect(mod.tenderLotNumberOf(dspWon)).toBeNull();
    expect(mod.tenderLotLabelOf(lotL1)).toBe('Lot 1 — Moniteurs');
    expect(mod.tenderLotLabelOf(lotL2)).toBe('Lot 2');
  });

  it('keys groups by normalised code + establishment (accents/case/spacing are ignored)', () => {
    expect(mod.tenderGroupKey(lotL1)).toBe(mod.tenderGroupKey(lotL2));
    expect(mod.tenderGroupKey(lotL1)).not.toBe(mod.tenderGroupKey({ ...lotL1, issuingOrganization: 'Autre établissement' }));
    expect(mod.tenderGroupKey({ ...lotL1, id: 'AO-2026-CHU-01-L1', issuingOrganization: 'CHU Mustapha Pâcha - Alger' })).toBe(mod.tenderGroupKey(lotL2));
  });
});

describe('grouping consultations by tender with aggregates', () => {
  let mod: AnyModule;
  beforeEach(() => {
    mod = loadTendersModule();
    mod.state.checklistItems = [
      { tenderId: 'AO-2026-CHU-01-L1', status: 'done' },
      { tenderId: 'AO-2026-CHU-01-L2', status: 'todo' }
    ];
    mod.state.documents = [
      { links: [{ recordType: 'tender', recordId: 'AO-2026-CHU-01-L1' }] },
      { links: [{ recordType: 'tender', recordId: 'AO-2026-CHU-01-L2' }] }
    ];
  });

  it('groups lots under their parent tender, sorted by lot number', () => {
    const groups = mod.groupTendersByTender([lotL2, lotL1, dspWon, dspLost]);
    expect(groups).toHaveLength(2);
    expect(groups[0].tenderCode).toBe('AO-2026-CHU-01');
    expect(groups[0].tenders.map((t: { id: string }) => t.id)).toEqual(['AO-2026-CHU-01-L1', 'AO-2026-CHU-01-L2']);
    expect(groups[1].tenderCode).toBe('AO-2026-DSP');
    expect(groups[1].lotCount).toBe(2);
  });

  it('aggregates lot count, earliest deadline, total value, documents and checklist', () => {
    const groups = mod.groupTendersByTender([lotL2, lotL1, dspWon, dspLost]);
    expect(groups[0].lotCount).toBe(2);
    expect(groups[0].earliestDeadline).toBe('2026-09-15');
    expect(groups[0].totalEstimatedValue).toBe(300);
    expect(groups[0].docsCount).toBe(2);
    expect(groups[0].checklistCompleted).toBe(1);
    expect(groups[0].checklistTotal).toBe(2);
    expect(groups[0].issuingOrganization).toBe('CHU Mustapha Pacha - Alger');
  });

  it('derives the overall submission status from the lots', () => {
    const groups = mod.groupTendersByTender([lotL2, lotL1, dspWon, dspLost]);
    expect(groups[0].statusAggregate.status).toBe('partial:submitted');
    expect(groups[0].statusAggregate.label).toContain('partiel');
    expect(groups[0].statusAggregate.summary).toContain('inPreparation');
    expect(groups[0].statusAggregate.summary).toContain('submitted');
    expect(groups[1].statusAggregate.status).toBe('mixedResults');
    expect(groups[1].statusAggregate.label).toBe('Résultats mixtes');
    expect(mod.aggregateTenderStatus([dspWon, { ...dspWon, id: 'AO-2026-DSP-04-L2' }]).status).toBe('won');
  });

  it('renders a lot row with Code AO + Lot columns content', () => {
    const row = mod.renderTenderRow(lotL1, true, true);
    expect(row).toContain('AO-2026-CHU-01');
    expect(row).toContain('Code AO parent');
    expect(row).toContain('Lot 1 — Moniteurs');
    expect(row).toContain('tender-lot-row');
    expect(row).toContain('CON-2026-001');
  });

  it('renders the parent tender row with lot count, establishment, date and aggregate status', () => {
    const groups = mod.groupTendersByTender([lotL2, lotL1, dspWon, dspLost]);
    const row = mod.renderTenderGroupRow(groups[0]);
    expect(row).toContain('tender-group-row');
    expect(row).toContain('AO-2026-CHU-01');
    expect(row).toContain('2 lot(s)');
    expect(row).toContain('2 consultation(s)');
    expect(row).toContain('CHU Mustapha Pacha - Alger');
    expect(row).toContain('2026-09-15');
    expect(row).toContain('Échéance la plus proche');
    expect(row).toContain('partiel');
    expect(row).toContain('toggleTenderGroup(this)');
    expect(row).toContain('aria-expanded="true"');
    expect(row).toContain('chevron-up');
    expect(row).toContain('tender-group-toggle');
  });

  it('shows a downward arrow once the group is collapsed (after the first click)', () => {
    const groups = mod.groupTendersByTender([lotL2, lotL1]);
    mod.state.collapsedTenderGroups = { [groups[0].key]: true };
    const row = mod.renderTenderGroupRow(groups[0]);
    expect(row).toContain('aria-expanded="false"');
    expect(row).toContain('chevron-down');
    expect(row).not.toContain('chevron-up');
  });

  it('renders enlarged wrapping action buttons', () => {
    const row = mod.renderTenderRow(lotL1, true, true);
    expect(row).toContain('tender-row-actions');
    expect(row).toContain('tender-action-btn');
    expect(row).toContain('w-5 h-5');
    expect(row).toContain('aria-label="Consulter"');
    expect(row).toContain('aria-label="Supprimer"');
  });
});

describe('consultations list UI (grouped view wiring)', () => {
  const tenders = tendersSource;

  it('adds the list-tree toggle icon for the grouped-by-tender view', () => {
    expect(tenders).toContain('onclick="TendersModule.toggleGroupedView()"');
    expect(tenders).toContain('data-lucide="list-tree"');
    expect(tenders).toContain('Grouper par AO');
    expect(tenders).toContain('groupedView: false');
    expect(tenders).toContain('toggleTenderGroup(target)');
  });

  it('adds Code AO and Lot columns to the list (ERP reference kept separate)', () => {
    expect(tenders).toContain("TableSort.th('tenders','tenderCode',i18n.t('tenderColCode','Code AO'),'TendersModule.render()')");
    expect(tenders).toContain("TableSort.th('tenders','lotNumber',i18n.t('tenderColLot','Lot'),'TendersModule.render()')");
    expect(tenders).toContain("TableSort.th('tenders','referenceCode',i18n.t('tenderColRef','Réf. ERP'),'TendersModule.render()')");
    expect(tenders).toContain("'tenderCode','lotNumber','lotLabel'");
  });

  it('renders parent rows followed by their lot sub-rows in grouped mode', () => {
    expect(tenders).toContain('const tenderGroups = this.state.groupedView ? this.groupTendersByTender(filtered) : [];');
    expect(tenders).toContain('tenderGroups.map(group => `${this.renderTenderGroupRow(group)}');
    expect(tenders).toContain('group.tenders.map(t => this.renderTenderRow(t, canWrite, true))');
    expect(tenders).toContain('filtered.map(t => this.renderTenderRow(t, canWrite))');
  });

  it('re-hydrates icons after internal re-renders so arrows never disappear after a click', () => {
    expect(tenders).toContain('async toggleTenderGroup(target)');
    expect(tenders).toContain('await this.render();');
    expect(tenders).toContain('window.SariIcons?.hydrate();');
    expect(tenders).toContain("if (typeof lucide !== 'undefined') lucide.createIcons();");
    expect(tenders).toContain("collapsed ? 'chevron-down' : 'chevron-up'");
  });

  it('captures the parent code + lot fields in the editor form and persists them', () => {
    expect(tenders).toContain('id="ten-tender-code"');
    expect(tenders).toContain('list="ten-code-options"');
    expect(tenders).toContain('id="ten-lot-number"');
    expect(tenders).toContain('id="ten-lot-label"');
    expect(tenders).toContain("const tenderCode = document.getElementById('ten-tender-code')?.value.trim() || this.tenderCodeOf({ id, referenceCode });");
    expect(tenders).toContain("const derivedLotNumber = this.tenderLotNumberOf({ id, lotNumber: lotNumberInput, lotLabel: lotLabelInput, title: document.getElementById('ten-title')?.value || '' });");
    expect(tenders).toContain("const lotNumber = lotNumberInput || (derivedLotNumber !== null && derivedLotNumber !== undefined ? String(derivedLotNumber) : '');");
    expect(tenders).toContain("const lotLabel = lotLabelInput || (lotNumber ? `Lot ${lotNumber}` : '');");
    expect(tenders).toContain('      tenderCode,\n      lotNumber,\n      lotLabel,');
  });

  it('keeps enlarged wrapping action buttons via CSS (44px targets)', () => {
    expect(stylesSource).toContain('.tender-row-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:.5rem;min-width:min(11rem,100%);max-width:100%}');
    expect(stylesSource).toContain('.tender-action-btn,.tender-group-toggle{display:inline-flex;align-items:center;justify-content:center;width:2.75rem;height:2.75rem;min-width:2.75rem;min-height:2.75rem;');
    expect(stylesSource).toContain('.tender-action-btn svg,.tender-group-toggle svg{width:1.25rem;height:1.25rem;flex:0 0 auto}');
    expect(tenders).toContain('tender-actions-head');
  });

  it('registers chevron-up (and the other grouped-list icons) in the curated Lucide set', () => {
    // Cause of the invisible upward arrow: createIcons only knows icons listed in src/icon-set.ts.
    for (const icon of ['ChevronUp', 'ChevronDown', 'Layers', 'CornerDownRight', 'FolderTree', 'ListTree', 'ClipboardCopy', 'ClipboardPaste', 'FolderDown', 'PencilLine']) {
      expect(iconSetSource).toContain(`  ${icon},`);
    }
  });

  it('ships an incremental migration adding the lot columns to existing MySQL tenders tables', () => {
    const migration = source('sql/migrations/016_tender_lot_grouping.sql');
    expect(migration).toContain('ALTER TABLE `tenders` ADD COLUMN IF NOT EXISTS `tender_code` VARCHAR(100) NULL');
    expect(migration).toContain('ALTER TABLE `tenders` ADD COLUMN IF NOT EXISTS `lot_number` VARCHAR(50) NULL');
    expect(migration).toContain('ALTER TABLE `tenders` ADD COLUMN IF NOT EXISTS `lot_label` VARCHAR(255) NULL');
    expect(migration).toContain('idx_tender_parent_group');
    expect(migration).toContain('idx_tender_lot');
  });

  it('persists lot number/designation to MySQL (tender_code/lot_number/lot_label columns)', () => {
    expect(externalSource).toContain("['tender_code', 'VARCHAR(100) NULL']");
    expect(externalSource).toContain("['lot_number', 'VARCHAR(50) NULL']");
    expect(externalSource).toContain("['lot_label', 'VARCHAR(255) NULL']");
    expect(externalSource).toContain('await this.ensureMySqlTenderLotColumns(connection);');
  });

  it('includes the parent code and lot in the CSV export', () => {
    expect(tenders).toContain('tenderCode: this.tenderCodeOf(t),');
    expect(tenders).toContain('lotNumber: this.tenderLotNumberOf(t) ?? t.lotNumber ?? \'\',');
    expect(tenders).toContain('lotLabel: this.tenderLotLabelOf(t)');
  });
});
