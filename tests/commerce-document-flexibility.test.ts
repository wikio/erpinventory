import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { filterCommerceDocuments, normalizeSalesDocumentType, salesStatistics } from '../src/core/commerce';

const source = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');

describe('commercial document dates, QR format and FAR controls', () => {
  it('uses the editable business date for filtering instead of the immutable creation timestamp', () => {
    const rows=[{id:'1',documentType:'invoice',documentDate:'2026-06-10',createdAt:'2026-08-20T10:00:00Z'}];
    expect(filterCommerceDocuments(rows,{from:'2026-06-01',to:'2026-06-30'})).toHaveLength(1);
    expect(filterCommerceDocuments(rows,{from:'2026-08-01',to:'2026-08-31'})).toHaveLength(0);
    expect(source('js/modules/sales.js')).toContain('documentDate: this.state.documentDate');
    expect(source('js/modules/purchases.js')).toContain("document.getElementById('pdoc-date').value");
  });

  it('treats FAR as a separate non-official type excluded from recognized revenue', () => {
    const far={id:'far',referenceCode:'SARI-FAR26-00001',documentType:'route_invoice',status:'closed',total:999};
    expect(normalizeSalesDocumentType(far)).toBe('route_invoice');
    expect(salesStatistics([far])).toMatchObject({count:0,revenue:0});
    const sales=source('js/modules/sales.js'),db=source('js/db.js');
    expect(sales).toContain("auth.currentRole==='admin'&&auth.can('fictitiousInvoices','view')");
    expect(sales).toContain("route_invoice:'FAR'");
    expect(sales).toContain("requestedType==='route_invoice'?docTitles.facture");
    expect(sales).not.toContain('DOCUMENT NON OFFICIEL');
    expect(sales).not.toContain('FACTURE FICTIVE DE ROUTE');
    expect(sales).toContain('farOrder');
    expect(db).toContain("record.documentType==='route_invoice'");
  });

  it('generates document QR values from centralized settings and has no hard-coded sales QR field', () => {
    const sales=source('js/modules/sales.js'),security=source('js/document-security.js');
    expect(security).toContain("labelSettings?.qrPattern");
    expect(sales).not.toContain("qrContent: 'https://sarisysteme.dz/verify'");
    expect(sales).toContain('printVerificationUrl = await DocumentSecurity.url');
    expect(sales).toContain('Contenu QR centralisé');
  });

  it('prints the configured company identity, contacts and fiscal details', () => {
    const sales=source('js/modules/sales.js');
    for (const field of ['companyName','companySubtitle','address','phone','mobile','fax','email','website','nif','rc','ai','nis','bankRib']) {
      expect(sales).toContain(`companySettings.${field}`);
    }
    expect(sales).not.toContain('Distribution & Import Équipements Médicaux');
    expect(sales).not.toContain('BNA Agence 001 - RIB 00100161609876543209');
  });

  it('adds search, filters, sortable columns and permission checks to document numbering', () => {
    const settings=source('js/modules/settings.js');
    expect(settings).toContain("TableSort.ensure('documentCodes','code')");
    expect(settings).toContain('documentCodeMaskType');
    expect(settings).toContain('documentCodeReset');
    expect(settings).toContain("auth.can('documentCodes','view')");
    expect(settings).toContain("'fictitiousInvoices'");
  });
});
