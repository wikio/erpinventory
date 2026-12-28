import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');

describe('Requested items grid (articles demandés) entry point in the tender list', () => {
  const tenders = source('js/modules/tenders.js');

  it('adds a row action button opening the styled grid sheet', () => {
    expect(tenders).toContain("onclick=\"TendersModule.openRequestedItemsModal('${t.id}')\"");
    expect(tenders).toContain('Articles demandés (grille Excel)');
    expect(tenders).toContain('id="tender-items-modal"');
    expect(tenders).toContain('async openRequestedItemsModal(tenderId)');
  });
});

describe('Requested items Excel-like grid', () => {
  const tenders = source('js/modules/tenders.js');

  it('shows designation, quantity and remarks columns with editable cells', () => {
    expect(tenders).toContain('>Article / Désignation</th>');
    expect(tenders).toContain('>Quantité</th>');
    expect(tenders).toContain('>Remarques</th>');
    expect(tenders).toContain('items-designation');
    expect(tenders).toContain('items-qty');
    expect(tenders).toContain('items-remarks');
    expect(tenders).toContain('renderRequestedItemsGrid(items)');
  });

  it('imports by pasting Excel rows directly into the grid', () => {
    expect(tenders).toContain('onpaste="TendersModule.handleRequestedItemsPaste(event)"');
    expect(tenders).toContain('requested-items-paste-zone');
    expect(tenders).toContain('event.clipboardData');
    expect(tenders).toContain('parseRequestedItemsGridText(text)');
  });

  it('imports from .xlsx/.csv files and detects the header row', () => {
    expect(tenders).toContain('handleRequestedItemsFile(this)');
    expect(tenders).toContain('accept=".csv,.xlsx"');
    expect(tenders).toContain("import('read-excel-file/browser')");
    expect(tenders).toContain('requestedItemsFromMatrix(matrix)');
    expect(tenders).toContain('const hasHeader = qIdx >= 0 || (dIdx >= 0 && rIdx >= 0);');
  });

  it('copies the grid back to Excel as TSV with header', () => {
    expect(tenders).toContain('copyRequestedItemsToClipboard()');
    expect(tenders).toContain('navigator.clipboard.writeText(tsv)');
    expect(tenders).toContain('Copier vers Excel');
  });

  it('persists the grid on the tender (requestedItems)', () => {
    expect(tenders).toContain('t.requestedItems = this.collectRequestedItemsGrid()');
    expect(tenders).toContain('await window.syncController.enqueueMutation(\'tenders\', \'save\', t);');
  });
});

describe('BPU and requested-items exports (Excel file, PDF, GED)', () => {
  const tenders = source('js/modules/tenders.js');

  it('generates real .xlsx blobs via write-excel-file with CSV fallback', () => {
    expect(tenders).toContain("import('write-excel-file/browser')");
    expect(tenders).toContain('.toBlob()');
    expect(tenders).toContain('async sheetFileBlob(sheetRows)');
    expect(tenders).toContain('async downloadSheetFile(baseName, sheetRows)');
  });

  it('adds an Excel export button to the BPU sheet footer', () => {
    expect(tenders).toContain('onclick="TendersModule.exportBPUExcel()"');
    expect(tenders).toContain('async exportBPUExcel()');
    expect(tenders).toContain('collectBPUEditorLines()');
    expect(tenders).toContain("const lines = this.collectBPUEditorLines();");
  });

  it('exports the requested-items grid to Excel and PDF', () => {
    expect(tenders).toContain('async exportRequestedItemsExcel()');
    expect(tenders).toContain('async printRequestedItems()');
    expect(tenders).toContain('id="items-print-area"');
    expect(tenders).toContain("SariUtils.downloadPDF('items-print-area'");
  });

  it('saves the grid as a file in the tender GED', () => {
    expect(tenders).toContain('async saveRequestedItemsToGed()');
    expect(tenders).toContain('SariUtils.fileToDataURL(blob)');
    expect(tenders).toContain("links: [{ recordType: 'tender', recordId: tenderId }]");
    expect(tenders).toContain('Mettre dans la GED');
    expect(tenders).toContain('const designation = `Articles demandés — ${reference} — ${i18n.formatDate(now.toISOString())}`;');
    expect(tenders).toContain('name: designation,');
    expect(tenders).toContain('fileName: `Articles-demandes-${reference}.${ext}`,');
    expect(tenders).toContain("await DocumentManager.open('tender', tenderId, reference);");
  });
});
