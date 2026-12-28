import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');

describe('Tender interactive dossier checklist footer', () => {
  const tenders = source('js/modules/tenders.js');
  const styles = source('css/styles.css');

  it('balances the label and date fields before the Add button', () => {
    expect(tenders).toContain('class="check-add-form"');
    expect(tenders).toContain('doc-input check-add-label');
    expect(tenders).toContain('doc-input check-add-date');
    expect(tenders).not.toContain('doc-input sm:w-40');
    expect(styles).toContain('.check-add-label{flex:2 1 0%');
    expect(styles).toContain('.check-add-date{flex:0 0 10.5rem;width:10.5rem}');
  });
});

describe('Tender statuses follow the interface language everywhere', () => {
  const tenders = source('js/modules/tenders.js');
  const config = source('js/config.js');

  it('renders the list filter and the editor form through translated status options', () => {
    expect(tenders).toContain('statusOptions(selected = \'\')');
    expect(tenders).toContain('i18n.t(status)');
    expect(tenders).toContain('this.statusOptions(this.state.filterStatus)');
    expect(tenders).toContain('this.statusOptions(ten.status)');
    expect(tenders).not.toContain('>Sous Surveillance');
    expect(tenders).not.toContain('>En Préparation (In Preparation)<');
    expect(tenders).not.toContain('>Attribué / Gagné (Won)</option>');
  });

  it('translates checklist item statuses through the dictionary', () => {
    expect(tenders).toContain("['todo', 'in_progress', 'done', 'not_applicable'].map(id => ({ id, label: i18n.t(id) }))");
  });

  it('provides closed/draft/checklist statuses in the three language packs', () => {
    for (const key of ['closed', 'draft', 'todo', 'in_progress', 'done', 'not_applicable']) {
      expect(config.match(new RegExp(`(?<![\\w"'])${key}:`, 'g'))).toHaveLength(3);
    }
  });

  it('provides the documentary traceability labels in the three language packs', () => {
    for (const key of ['documentaryTraceability', 'traceStepConsultation', 'traceStepSupply', 'traceStepSalesDelivery', 'traceStepClosing', 'noDocumentAtThisStage', 'openRecordSheet', 'openGedFiles']) {
      expect(config.match(new RegExp(`(?<![\\w"'])${key}:`, 'g'))).toHaveLength(3);
    }
  });
});

describe('Documentary traceability sheet', () => {
  const tenders = source('js/modules/tenders.js');
  const styles = source('css/styles.css');

  it('opens the corresponding record sheet for tender, purchase and sale documents', () => {
    expect(tenders).toContain('SalesModule.viewOrder(id)');
    expect(tenders).toContain('PurchasesModule.openDetail(id)');
    expect(tenders).toContain('return this.openDetail(id)');
    expect(tenders).not.toContain("'void 0'");
  });

  it('opens the GED files of each document', () => {
    expect(tenders).toContain("DocumentManager.open(recordType, id, label)");
    expect(tenders).toContain('trace-doc-ged');
    expect(tenders).toContain("TendersModule.traceOpenGed(");
  });

  it('guarantees the purchase modal root when opening a purchase from anywhere', () => {
    expect(tenders).toContain("document.getElementById('purchase-modal')");
    expect(tenders).toContain("root.id = 'purchase-modal'");
  });

  it('shows a translated, colour-coded status badge instead of the raw status', () => {
    expect(tenders).toContain('traceStatusBadge(status)');
    expect(tenders).toContain('OptionCatalog?.label(\'documentStatus\', status)');
    expect(tenders).not.toContain("${item.status||'active'}");
    expect(styles).toContain('.trace-status.st-lime');
    expect(styles).toContain('.trace-status.st-red');
    expect(styles).toContain('.trace-status.st-violet');
  });

  it('colour-codes the reference code by document kind', () => {
    expect(tenders).toContain('trace-code');
    expect(tenders).toContain('trace-${kind}');
    expect(styles).toContain('.trace-purchase .trace-code{color:#b45309}');
    expect(styles).toContain('.trace-sale .trace-code{color:#4d7c0f}');
  });
});
