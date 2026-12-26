import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');

describe('optional electronic signatures on issued commercial documents', () => {
  const sales = source('js/modules/sales.js');

  it('offers the shared canvas for invoices, FAR and delivery notes', () => {
    expect(sales).toContain("import '../signature-pad.js'");
    expect(sales).toContain("const allowed=['invoice','route_invoice','delivery_note']");
    expect(sales).toContain("SariSignaturePad.field('commercial-sign-pad'");
    expect(sales).toContain("SariSignaturePad.mount('commercial-sign-pad'");
    expect(sales).toContain("SariSignaturePad.value('commercial-sign-pad')");
    expect(sales).toContain("document.getElementById('sales-signature-modal')");
    expect(sales).toContain("z-[9999]");
    expect(sales).toContain('aria-modal="true"');
    expect(sales).toContain('closeCommercialSigning()');
    expect(sales).toContain("type=\"button\" onclick=\"SalesModule.openCommercialSigning");
  });

  it('stores signatures separately by printed document type with signer metadata', () => {
    expect(sales).toContain('order.commercialSignatures');
    expect(sales).toContain('[type]:signature');
    for (const field of ['fullName','role','place','wording','signedAt','drawing','userId']) expect(sales).toContain(field);
    expect(sales).toContain('commercial-sign-wording');
    expect(sales).toContain("'DOCUMENT_SIGNED'");
    expect(sales).toContain("'DOCUMENT_SIGNATURE_REMOVED'");
  });

  it('keeps signing optional and prints a saved signature', () => {
    expect(sales).toContain("commercialSignature?'Modifier signature':'Signer'");
    expect(sales).toContain('commercialSignatureHtml');
    expect(sales).toContain('Signature électronique optionnelle');
    expect(sales).toContain("startsWith('data:image/png;base64,')");
  });
});
