import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('official G50 generation (principal / annexe registers)', () => {
  const taxes = () => source('js/modules/taxes.js');

  it('resolves the trade register and its kind from the configuration', () => {
    const moduleSource = taxes();
    expect(moduleSource).toContain('resolveG50Register');
    expect(moduleSource).toContain('tradeRegisters');
    expect(moduleSource).toContain('selectedTradeRegisterId');
    expect(moduleSource).toContain("'annexe'");
    expect(moduleSource).toContain('g50PrincipalForm');
    expect(moduleSource).toContain('g50AnnexForm');
    expect(moduleSource).toContain('generateG50Official');
  });

  it('builds the full G50 boxes with SCF/DGI codes and the TVA statement', () => {
    const moduleSource = taxes();
    for (const code of ['C1A11', 'C1A13', 'C1A20', 'E1M10', 'E1M20', 'C1C10', 'E1L20', 'E1L80', 'E2E00', 'E3B12', 'E3B22', 'E3B92', 'E3B97', 'E3B99', 'MONTANT TOTAL A PAYER']) {
      expect(moduleSource).toContain(code);
    }
    // Principal register: 3 pages (G50 p1, récap p2, TVA) + 2 annex pages.
    expect(moduleSource).toContain('g50-p1');
    expect(moduleSource).toContain('g50-p2');
    expect(moduleSource).toContain('g50-tva');
    expect(moduleSource).toContain('g50-annex-clients');
    expect(moduleSource).toContain('g50-annex-fourn');
    // Annexe register: simplified form, no TVA page / no AP-IBS section.
    expect(moduleSource).toContain("data.kind==='annexe'");
    expect(moduleSource).toContain('page-break-before:always');
  });

  it('derives amounts from the period documents and supports manual box overrides', () => {
    const moduleSource = taxes();
    expect(moduleSource).toContain('g50Boxes');
    expect(moduleSource).toContain('g50DocAmountsOf');
    expect(moduleSource).toContain('associatedSalesInvoiceIds');
    expect(moduleSource).toContain('associatedPurchaseInvoiceIds');
    expect(moduleSource).toContain('tax-tap-amount');
    expect(moduleSource).toContain('tax-tap-base50');
    expect(moduleSource).toContain('tax-vf-amount');
    expect(moduleSource).toContain('tax-irg-amount');
    expect(moduleSource).toContain('tax-ibs-advance');
    expect(moduleSource).toContain('precompteAnterieur');
    // IRG/VF derived from the payslips of the month when not entered manually.
    expect(moduleSource).toContain("getAll('payslips')");
    expect(moduleSource).toContain('irgAmount');
  });

  it('produces PDF (section-aware) and Excel outputs', () => {
    const moduleSource = taxes();
    expect(moduleSource).toContain('downloadG50Pdf');
    expect(moduleSource).toContain('downloadG50Excel');
    expect(moduleSource).toContain('SariXlsxWriter');
    expect(moduleSource).toContain('writeWorkbook');
    // No npm spreadsheet dependency: the writer is embedded so a deployment
    // without `npm install` can still generate Excel files.
    expect(source('src/vendors.ts')).not.toContain('xlsx');
    expect(source('package.json')).not.toContain('"xlsx"');
    expect(source('js/xlsx-writer.js')).toContain('SariXlsxWriter');
    expect(source('src/main.ts')).toContain("import '../js/xlsx-writer.js';");
    expect(moduleSource).toContain("addSheet('Annexe Clients'");
    expect(moduleSource).toContain("addSheet('Annexe Fournisseurs'");
    expect(moduleSource).toContain("addSheet('Suivi annuel'");
  });

  it('tracks the year month by month with paid totals and the purchases/VAT annex', () => {
    const moduleSource = taxes();
    expect(moduleSource).toContain('g50AnnualTrackingHtml');
    expect(moduleSource).toContain('g50AnnualRows');
    expect(moduleSource).toContain('g50AnnualTracking');
    expect(moduleSource).toContain('g50PaidByMonth');
    expect(moduleSource).toContain('purchasesVatAnnex');
    expect(moduleSource).toContain("this.state.tab==='g50'?this.g50AnnualTrackingHtml():''");
  });

  it('exposes the official generation from each G50 row', () => {
    expect(taxes()).toContain("generateG50Official('${record.id}','pdf')");
    expect(taxes()).toContain("generateG50Official('${record.id}','xlsx')");
  });
  it('reads the tax-administration coordinates from each trade register', () => {
    const registerEditor = source('js/modules/commerce-direction.js');
    for (const field of ['wilaya', 'directionImpots', 'taxInspection', 'taxRecette', 'commune']) {
      expect(registerEditor).toContain(field);
    }
    const moduleSource = taxes();
    expect(moduleSource).toContain('fiscalRegister?.wilaya');
    expect(moduleSource).toContain('fiscalRegister?.directionImpots');
    expect(moduleSource).toContain('resolveFiscalIdentifiersAt');
    expect(moduleSource).toContain('Direction des Impôts de');
    expect(moduleSource).toContain('Inspection des impôts de');
    expect(moduleSource).toContain('Recette des impôts de');
  });

  it('exports landscape PDF / portrait Excel and never signs automatically (button only)', () => {
    const moduleSource = taxes();
    // PDF: A4 landscape, each part starting on a fresh page, captured at landscape width.
    expect(moduleSource).toContain("orientation:'landscape'");
    expect(moduleSource).toContain("addPage('a4','landscape')");
    expect(moduleSource).toContain('width:\'1123px\'');
    expect(moduleSource).not.toContain("orientation:'portrait'");
    // Tables must not be cut: tighter form density, smaller margins, per-part fit-to-page scaling.
    expect(moduleSource).toContain('font-size:10px');
    expect(moduleSource).toContain('padding:3px 6px');
    expect(moduleSource).toContain('vertical-align:middle');
    expect(moduleSource).toContain('overflow-wrap:break-word');
    expect(moduleSource).toContain('marginX=8,top=14,bottom=10');
    // Bold section titles (TVA / annexes) and the G50 running header (company + reference + period, no 'officielle'/kind).
    expect(moduleSource).toContain('.g50f h1{font-size:13px;font-weight:800');
    expect(moduleSource).toContain("['G50',data.header.legalName,data.record.referenceCode,data.period]");
    expect(moduleSource).toContain('part.imgH<=capacity*1.45?capacity/part.imgH:1');
    expect(moduleSource).toContain('marginX+(contentW-part.imgW)/2');
    // Excel: portrait A4 page setup in the built-in writer.
    const writer = source('js/xlsx-writer.js');
    expect(writer).toContain("'portrait'");
    expect(writer).toContain('paperSize="9"');
    expect(writer).toContain('fitToWidth="1"');
    // Signature: only from the explicit Sign button, never from settings.
    expect(moduleSource).not.toContain('companySignature');
    expect(moduleSource).toContain('saveG50Signature');
    expect(moduleSource).toContain('g50SignButton');
    expect(moduleSource).toContain('record.signatureDataUrl');
  });

  it('opens the detailed customers/suppliers sub-list with linked GED files and payments', () => {
    const moduleSource = taxes();
    expect(moduleSource).toContain('openG50Partners');
    expect(moduleSource).toContain('salesDocuments');
    expect(moduleSource).toContain("gedButton('order'");
    expect(moduleSource).toContain("gedButton('purchaseDocument'");
    expect(moduleSource).toContain('proofDocumentId');
    expect(moduleSource).toContain('g50ClientsSuppliers');
  });

  it('marks an empty G50 as NEANT: barred PDF pages, NEANT amounts in PDF and Excel', () => {
    const moduleSource = taxes();
    // No documents, no payslips and zero totals => néant declaration.
    expect(moduleSource).toContain('const neant=!salesDocs.length&&!purchaseDocs.length&&!payslips.length');
    expect(moduleSource).toContain('Number(boxes.totalAPayer||0)===0&&Number(boxes.caHt||0)===0');
    // PDF: diagonal barring overlay with rotated NEANT on every official page.
    expect(moduleSource).toContain('.g50-neant-bar{position:absolute');
    expect(moduleSource).toContain('.g50-neant-bar span{transform:rotate(-30deg)');
    expect(moduleSource).toContain('g50-neant-bar"><span>NEANT</span>');
    for (const part of ['g50-p1', 'g50-p2', 'g50-tva', 'g50-annex-clients', 'g50-annex-fourn']) {
      expect(moduleSource).toContain(`id="${part}"`);
    }
    // PDF amounts: zero values render NEANT in every section formatter.
    expect(moduleSource).not.toContain('f=v=>this.g50FmtDA(v)');
    expect(moduleSource).toContain("?'NEANT':this.g50FmtDA(v)");
    // Excel: banner row on official sheets + zero amounts replaced by NEANT.
    expect(moduleSource).toContain("sheet.rows.unshift(['NEANT — AUCUNE ACTIVITÉ'");
    expect(moduleSource).toContain("typeof cell==='number'&&cell===0?'NEANT':cell");
    expect(moduleSource).toContain("if(sheet.name==='Suivi annuel')return;");
  });

  it('drops "officielle" from the G50 buttons and formats the Excel output with borders and styles', () => {
    const moduleSource = taxes();
    // Buttons: no 'officielle' anywhere in the visible labels.
    expect(moduleSource).not.toContain('G50 officielle (PDF)');
    expect(moduleSource).not.toContain('G50 officielle (Excel)');
    expect(moduleSource).toContain("i18n.t('g50OfficialPdf','G50 (PDF)')");
    expect(moduleSource).toContain("i18n.t('g50OfficialExcel','G50 (Excel)')");
    const fr = JSON.parse(source('content/translations/fr.json'));
    expect(fr.g50OfficialPdf).toBe('G50 (PDF)');
    expect(fr.g50OfficialExcel).toBe('G50 (Excel)');
    expect(fr.g50OfficialTitle).toBe('Générer la G50');
    expect(moduleSource).not.toContain('Générer la G50 officielle');
    // Sheets mirror the cabinet model workbook: G.50-1 / G.50-2 / G.50-3.
    expect(moduleSource).toContain("'G.50-1'");
    expect(moduleSource).toContain("'G.50-2'");
    expect(moduleSource).toContain("'G.50-3'");
    // Excel sheets are dressed like the PDF forms: borders everywhere,
    // title/header/total row styles and money-formatted numeric columns.
    expect(moduleSource).toContain('sheet.borders=true');
    expect(moduleSource).toContain('sheet.rowStyles[rowIndex]=');
    expect(moduleSource).toContain("sheet.colStyles[colIndex]='money'");
    // The built-in writer emits the matching style table.
    const writer = source('js/xlsx-writer.js');
    expect(writer).toContain('<cellXfs count="9">');
    expect(writer).toContain('formatCode="#,##0"');
    expect(writer).toContain('sheet.rowStyles?.[rowIndex]');
    expect(writer).toContain('CELL_STYLE_INDEX');
    // Strict OOXML desktop apps need schema-ordered font children and applyBorder.
    expect(writer).toContain('<name val="Calibri"/><b/>');
    expect(writer).toContain('applyBorder="1"');
    // Border style is an ATTRIBUTE in OOXML (<left style="thin"/>), not a child element —
    // the child-element form was silently dropped by Excel/LibreOffice (no borders shown).
    expect(writer).toContain('style="${style}"');
    // Stored translation overrides carrying the old wording are purged at startup.
    expect(source('js/i18n.js')).toContain('renamedLabels');
    // Header block labels are merged/wide enough not to clip; G.50-2 uses a 6-column grid.
    expect(moduleSource).toContain('firstSheet.merges');
    expect(moduleSource).toContain('[36,18,18,38,38,38]');
  });

  it('keeps every G50 button label free of "officielle" in runtime, packs and code fallbacks', () => {
    const forbidden = ['officielle (PDF)', 'officielle (Excel)', 'Official G50', 'G50 الرسمية'];
    const runtime = source('js/config.js');
    const moduleSource = taxes();
    for (const text of forbidden) {
      expect(runtime).not.toContain(text);
      expect(moduleSource).not.toContain(text);
    }
    for (const lang of ['fr', 'en', 'ar']) {
      const pack = JSON.parse(source(`content/translations/${lang}.json`));
      expect(pack.g50OfficialPdf).toBe('G50 (PDF)');
      expect(pack.g50OfficialExcel).toBe('G50 (Excel)');
      expect(pack.g50OfficialTitle).not.toContain('officielle');
      expect(pack.g50OfficialTitle).not.toContain('official');
      expect(pack.g50OfficialTitle).not.toContain('الرسمية');
    }
  });

});
