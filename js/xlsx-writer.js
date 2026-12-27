/**
 * SariXlsxWriter — dependency-free XLSX (OpenXML) writer.
 *
 * Builds a stored-zip workbook with inline strings so generated spreadsheets
 * open in Excel / LibreOffice without any npm dependency (avoids requiring
 * `npm install xlsx` on deployment machines). Numbers stay numeric cells,
 * strings are inlineStr, column widths and merges are supported.
 */
const SariXlsxWriter = (() => {
  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  const utf8 = (text) => new TextEncoder().encode(String(text));
  const escXml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

  // Named cell styles (indexes into cellXfs below): borders, header fill,
  // totals, money number format and NEANT banner — mirroring the PDF forms.
  const CELL_STYLE_INDEX = { none: 0, text: 1, bold: 2, header: 3, title: 4, total: 5, money: 6, moneyBold: 7, neant: 8 };

  function colName(index) {
    let name = '';
    let n = index;
    do { name = String.fromCharCode(65 + (n % 26)) + name; n = Math.floor(n / 26) - 1; } while (n >= 0);
    return name;
  }

  function sanitizeSheetName(name, fallbackIndex) {
    const cleaned = String(name || '').replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31);
    return cleaned || `Sheet${fallbackIndex + 1}`;
  }

  function sheetXml(sheet) {
    const rows = sheet.rows || [];
    const maxCols = rows.reduce((max, row) => Math.max(max, (row || []).length), 0);
    const dimension = `A1:${colName(Math.max(maxCols - 1, 0))}${Math.max(rows.length, 1)}`;
    let cols = '';
    if (Array.isArray(sheet.widths) && sheet.widths.length) {
      cols = `<cols>${sheet.widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${Number(width) || 10}" customWidth="1"/>`).join('')}</cols>`;
    }
    const styleIndexFor = (value, rowIndex, colIndex) => {
      const raw = value && typeof value === 'object' ? value.v : value;
      let name = (value && typeof value === 'object' && value.s) || sheet.rowStyles?.[rowIndex] || sheet.colStyles?.[colIndex] || (sheet.borders ? 'text' : null);
      if (typeof raw === 'number') { if (name === 'text') name = 'money'; else if (name === 'bold') name = 'moneyBold'; }
      return CELL_STYLE_INDEX[name] ?? 0;
    };
    const body = rows.map((row, rowIndex) => {
      const cells = (row || []).map((value, colIndex) => {
        const raw = value && typeof value === 'object' ? value.v : value;
        const styleIdx = styleIndexFor(value, rowIndex, colIndex);
        const ref = `${colName(colIndex)}${rowIndex + 1}`;
        const styleAttr = styleIdx ? ` s="${styleIdx}"` : '';
        if (raw === null || raw === undefined || raw === '') return styleIdx ? `<c r="${ref}"${styleAttr}/>` : '';
        if (typeof raw === 'number' && Number.isFinite(raw)) return `<c r="${ref}"${styleAttr}><v>${raw}</v></c>`;
        return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${escXml(raw)}</t></is></c>`;
      }).join('');
      return `<row r="${rowIndex + 1}">${cells}</row>`;
    }).join('');
    let merges = '';
    if (Array.isArray(sheet.merges) && sheet.merges.length) {
      merges = `<mergeCells count="${sheet.merges.length}">${sheet.merges.map(([r1, c1, r2, c2]) => `<mergeCell ref="${colName(c1)}${r1}:${colName(c2)}${r2}"/>`).join('')}</mergeCells>`;
    }
    const printSetup = sheet.pageSetup === false ? '' : `<pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="${sheet.orientation === 'landscape' ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>`;
    const sheetProperties = sheet.pageSetup === false ? '' : '<sheetProperties><pageSetUpPr fitToPage="1"/></sheetProperties>';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${sheetProperties}<dimension ref="${dimension}"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${body}</sheetData>${merges}${printSetup}</worksheet>`;
  }

  function buildZip(files) {
    const dosTime = 0;
    const dosDate = ((2024 - 1980) << 9) | (1 << 5) | 1;
    const chunks = [];
    const central = [];
    let offset = 0;
    const push = (bytes) => { chunks.push(bytes); offset += bytes.length; };
    for (const file of files) {
      const nameBytes = utf8(file.name);
      const crc = crc32(file.data);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0x0800, true);
      local.setUint16(8, 0, true);
      local.setUint16(10, dosTime, true);
      local.setUint16(12, dosDate, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, file.data.length, true);
      local.setUint32(22, file.data.length, true);
      local.setUint16(26, nameBytes.length, true);
      local.setUint16(28, 0, true);
      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true);
      cen.setUint16(4, 20, true);
      cen.setUint16(6, 20, true);
      cen.setUint16(8, 0x0800, true);
      cen.setUint16(10, 0, true);
      cen.setUint16(12, dosTime, true);
      cen.setUint16(14, dosDate, true);
      cen.setUint32(16, crc, true);
      cen.setUint32(20, file.data.length, true);
      cen.setUint32(24, file.data.length, true);
      cen.setUint16(28, nameBytes.length, true);
      cen.setUint32(42, offset, true);
      central.push(new Uint8Array(cen.buffer), nameBytes);
      push(new Uint8Array(local.buffer));
      push(nameBytes);
      push(file.data);
    }
    const centralStart = offset;
    let centralSize = 0;
    central.forEach(bytes => { chunks.push(bytes); centralSize += bytes.length; });
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, centralSize, true);
    end.setUint32(16, centralStart, true);
    chunks.push(new Uint8Array(end.buffer));
    const out = new Uint8Array(offset + centralSize + 22);
    let position = 0;
    chunks.forEach(bytes => { out.set(bytes, position); position += bytes.length; });
    return out;
  }

  function buildWorkbook(sheets) {
    const list = (sheets || []).map((sheet, index) => ({ ...sheet, name: sanitizeSheetName(sheet.name, index) }));
    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${list.map((sheet, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;
    const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
    const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${list.map((sheet, index) => `<sheet name="${escXml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')}</sheets></workbook>`;
    const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map((sheet, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('')}<Relationship Id="rId${list.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
    const side = (name, style) => `<${name} style="${style}"><color auto="1"/></${name}>`;
    const borderThin = `<border>${side('left', 'thin')}${side('right', 'thin')}${side('top', 'thin')}${side('bottom', 'thin')}<diagonal/></border>`;
    const borderTotal = `<border>${side('left', 'thin')}${side('right', 'thin')}${side('top', 'double')}${side('bottom', 'thin')}<diagonal/></border>`;
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0"/></numFmts><fonts count="4"><font><name val="Calibri"/><sz val="11"/></font><font><name val="Calibri"/><b/><sz val="11"/></font><font><name val="Calibri"/><b/><sz val="14"/></font><font><name val="Calibri"/><b/><color rgb="FFC00000"/><sz val="14"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDDEBF7"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEDEDED"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border>${borderThin}${borderTotal}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="9"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center"/></xf><xf numFmtId="164" fontId="1" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center"/></xf></cellXfs></styleSheet>`;
    const files = [
      { name: '[Content_Types].xml', data: utf8(contentTypes) },
      { name: '_rels/.rels', data: utf8(rels) },
      { name: 'xl/workbook.xml', data: utf8(workbook) },
      { name: 'xl/_rels/workbook.xml.rels', data: utf8(workbookRels) },
      { name: 'xl/styles.xml', data: utf8(styles) },
      ...list.map((sheet, index) => ({ name: `xl/worksheets/sheet${index + 1}.xml`, data: utf8(sheetXml(sheet)) }))
    ];
    return buildZip(files);
  }

  function writeWorkbook(sheets, filename) {
    const bytes = buildWorkbook(sheets);
    const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 500);
    return bytes;
  }

  return { buildWorkbook, writeWorkbook, _internals: { crc32, sheetXml, sanitizeSheetName, buildZip } };
})();

globalThis.SariXlsxWriter = SariXlsxWriter;

export {};
