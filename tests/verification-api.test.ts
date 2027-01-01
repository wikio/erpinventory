import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('document verification API (server-side, stateless, API-key secured)', () => {
  const server = () => source('server.js');

  it('maps results to the 0-3 contract: falsified / valid / expired / revoked', () => {
    const text = server();
    expect(text).toContain('const VERIFICATION_RESULTS = {');
    expect(text).toContain("0: { status: 'falsified', behavior: 'Falsifié', label: 'Document falsifié' }");
    expect(text).toContain("1: { status: 'valid', behavior: 'Validé', label: 'Document valide' }");
    expect(text).toContain("2: { status: 'expired', behavior: 'Expiré', label: 'Document expiré' }");
    expect(text).toContain("3: { status: 'revoked', behavior: 'Révoqué', label: 'Document révoqué' }");
  });

  it('persists nothing: no registry file, register/revoke endpoints or client registration', () => {
    const text = server();
    expect(text).not.toContain('verification-registry');
    expect(text).not.toContain("'/api/verification/register'");
    expect(text).not.toContain("'/api/verification/revoke'");
    expect(text).not.toContain("pathname === '/api/verification/registry'");
    expect(source('js/document-security.js')).not.toContain('/api/verification/register');
  });

  it('looks the document up in the synchronized server stores, prioritized by code prefix', () => {
    const text = server();
    expect(text).toContain('async function findVerificationDocument(code)');
    expect(text).toContain("prioritized.push('payslips')");
    expect(text).toContain("prioritized.push('employmentContracts')");
    expect(text).toContain("prioritized.push('tenders')");
    expect(text).toContain('const prefixed = verificationCodePrefix(upper)');
    expect(text).toContain("prioritized.push('orders', 'purchaseDocuments')");
    expect(text).toContain('externalDB.findRecordByReferenceCode(store, upper)');
    expect(text).toContain('externalDB.publicConfig().active');
  });

  it('classifies archived/deleted/cancelled as revoked and inactive as falsified', () => {
    const text = server();
    expect(text).toContain('function verificationRecordState(record)');
    expect(text).toContain("'archived', 'cancelled', 'canceled', 'void'");
    expect(text).toContain('record.isActive === false');
    expect(text).toContain("['inactive', 'disabled']");
    expect(text).toContain("state === 'revoked') resultCode = 3");
    expect(text).toContain("state === 'inactive') resultCode = 0");
  });

  it('applies per-type expiry: unpaid invoice due date, quote validity, contract end, tender deadline', () => {
    const text = server();
    expect(text).toContain('function verificationExpiryDate(record, store)');
    expect(text).toContain("type === 'quote' || type === 'purchase_quote'");
    expect(text).toContain("record.validUntil || record.validTo || record.expiryDate");
    expect(text).toContain("type === 'invoice' || type === 'purchase_invoice'");
    expect(text).toContain("['paid', 'closed'].includes(status)");
    expect(text).toContain('const parsePaymentDays = (doc, fallback = 30)');
    expect(text).toContain("store === 'employmentContracts'");
    expect(text).toContain('record.submissionDeadline');
    expect(text).toContain('expiryDate && expiryDate < today) resultCode = 2');
  });

  it('requires hash consistency first, then existence, archived, inactive, expiry, else valid', () => {
    const text = server();
    expect(text).toContain('cleanHash === verificationHash(documentCode)');
    expect(text).toContain('if (!hashOk) resultCode = 0;');
    expect(text).toContain('else if (lookupAvailable && !found) resultCode = 0;');
    expect(text).toContain("source: evaluation.lookupAvailable ? 'database' : 'hash-only'");
  });

  it('secures the check endpoint with a Bearer API token and rate limit', () => {
    const text = server();
    const block = text.slice(text.indexOf("pathname === '/api/verification/check'"), text.indexOf("pathname === '/api/verification/register'") > 0 ? text.indexOf("pathname === '/api/verification/register'") : text.indexOf("pathname === '/api/verification/check'") + 1600);
    expect(block).toContain('validApiToken(req)');
    expect(block).toContain("'API_TOKEN_REQUIRED'");
    expect(block).toContain("withinPublicRateLimit(req, 'verification-check', 900");
    expect(block).toContain('CODE_AND_HASH_REQUIRED');
    expect(block).toContain('await evaluateVerification(code, hash)');
    expect(block).toContain("auditSecurity('verification.check_falsified'");
  });

  it('keeps the public endpoint backward-compatible while exposing the new fields', () => {
    const text = server();
    const block = text.slice(text.indexOf("pathname==='/api/verification'&&req.method==='GET'"), text.indexOf("pathname==='/api/verification'&&req.method==='GET'") + 1100);
    expect(block).toContain('await evaluateVerification(code,hash)');
    expect(block).toContain('publicVerificationBody(evaluation,hash)');
    expect(text).toContain('valid: evaluation.resultCode === 1');
    expect(text).toContain('resultCode: body.code');
    expect(text).toContain('behavior: body.behavior');
    expect(text).toContain('source: body.source');
  });

  it('detects document types from the real SARI- masks (FAV, DVV, BCV, FAR, PAY, CTT, CON…)', () => {
    const text = server();
    expect(text).toContain("while(p.startsWith('SARI-'))");
    expect(text).toContain("p.startsWith('FAV')||p.startsWith('FAC')||p.startsWith('FAR')");
    expect(text).toContain("p.startsWith('DVV')||p.startsWith('DVA')");
    expect(text).toContain("p.startsWith('BCV')||p.startsWith('BCA')");
    expect(text).toContain("p.startsWith('AO')||p.startsWith('CON')");
    expect(text).toContain("return'Bon de commande'");
    expect(text).toContain("prefixed.startsWith('CON')");
  });

  it('returns a non-confidential detail message for each verification outcome', () => {
    const text = server();
    expect(text).toContain('function verificationMessage(evaluation)');
    expect(text).toContain('message: verificationMessage(evaluation)');
    expect(text).toContain('ne correspond pas au code de ce document');
    expect(text).toContain("n'a été trouvé sur le serveur");
    expect(text).toContain("n'est plus actif");
    expect(text).toContain('a été archivé ou annulé');
    expect(text).toContain('validité est dépassée');
    expect(text).toContain('contrôle limité au couple code + hash');
    expect(text).toContain('document authentique, actif et non expiré');
    expect(text).toContain('message: body.message');
    expect(text).toContain("reason = 'hash_mismatch'");
    expect(text).toContain("reason = 'not_found'");
    expect(text).toContain("reason = 'expired'");
    expect(text).toContain("reason = 'revoked'");
  });

  it('serves the printed QR path (/verification/{code}/{hash}) with the public result', () => {
    const text = server();
    expect(text).toContain('qrVerificationMatch && req.method === \'GET\'');
    expect(text).toContain('qrVerificationMatch[1]');
    expect(text).toContain('function publicVerificationBody(evaluation, hash)');
    expect(text).toContain('publicVerificationBody(qrEvaluation, qrVerificationMatch[2])');
    expect(text).toContain("'verification-public',900");
    expect(source('js/modules/api.js')).toContain('/verification/{code}/{hash}');
    expect(source('js/modules/api.js')).toContain('Pourquoi deux endpoints de vérification ?');
  });

  it('advertises the server-side contract in the integration endpoints listing', () => {
    const text = server();
    expect(text).toContain("check:{path:'/api/verification/check'");
    expect(text).toContain("0=Falsifié,1=Validé,2=Expiré,3=Révoqué");
    expect(text).toContain('Server-side: hash consistency, then document lookup');
  });
});

describe('server-side document lookup helpers', () => {
  it('queries synchronized stores by upper-cased reference_code with a payload fallback', () => {
    const external = source('external-db.js');
    expect(external).toContain('async findRecordByReferenceCode(storeName, code)');
    expect(external).toContain("names.has('reference_code')");
    expect(external).toContain('CAST(payload_json AS CHAR)');
    expect(external).toContain('payload_json::text');
    expect(external).toContain('findOne({ referenceCode: clean })');
    expect(external).toContain('Object.values(record.referenceCodes || {})');
    expect(external).toContain("`referenceCodes.${kind}`");
  });

  it('documents the stateless server-side evaluation on the API page', () => {
    const apiPage = source('js/modules/api.js');
    expect(apiPage).toContain('/api/verification/check');
    expect(apiPage).toContain('0 · Falsifié');
    expect(apiPage).toContain('3 · Révoqué');
    expect(apiPage).toContain('Évaluation côté serveur, sans sauvegarde');
    expect(apiPage).not.toContain('/api/verification/register');
  });
});
