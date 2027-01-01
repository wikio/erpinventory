import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('document verification API (code + hash, API-key secured)', () => {
  const server = () => source('server.js');

  it('maps results to the 0-3 contract: falsified / valid / expired / revoked', () => {
    const text = server();
    expect(text).toContain('const VERIFICATION_RESULTS = {');
    expect(text).toContain("0: { status: 'falsified', behavior: 'Falsifié', label: 'Document falsifié' }");
    expect(text).toContain("1: { status: 'valid', behavior: 'Validé', label: 'Document valide' }");
    expect(text).toContain("2: { status: 'expired', behavior: 'Expiré', label: 'Document expiré' }");
    expect(text).toContain("3: { status: 'revoked', behavior: 'Révoqué', label: 'Document révoqué' }");
  });

  it('evaluates hash first, then revocation, then expiry, then valid', () => {
    const text = server();
    expect(text).toContain('function evaluateVerification(code, hash)');
    expect(text).toContain('cleanHash === verificationHash(documentCode)');
    expect(text).toContain('entry?.revokedAt ? 3 : entry?.expiresAt && new Date(entry.expiresAt).getTime() <= Date.now() ? 2 : 1');
    expect(text).toContain('function verificationResponse(evaluation)');
    expect(text).toContain('behavior: evaluation.behavior');
    expect(text).toContain('label: evaluation.label');
  });

  it('secures the check endpoint with a Bearer API token and rate limit', () => {
    const text = server();
    const block = text.slice(text.indexOf("pathname === '/api/verification/check'"), text.indexOf("pathname === '/api/verification/register'"));
    expect(block).toContain('validApiToken(req)');
    expect(block).toContain("'API_TOKEN_REQUIRED'");
    expect(block).toContain("withinPublicRateLimit(req, 'verification-check', 900");
    expect(block).toContain('CODE_AND_HASH_REQUIRED');
    expect(block).toContain('verificationResponse(evaluation)');
  });

  it('accepts registration from an API token or a writer session, and revocation from a token or an admin', () => {
    const text = server();
    const registerBlock = text.slice(text.indexOf("pathname === '/api/verification/register'"), text.indexOf("pathname === '/api/verification/revoke'"));
    expect(registerBlock).toContain('requireDataWriter(req)');
    expect(registerBlock).toContain('verificationRegistry.set(key, entry)');
    expect(registerBlock).toContain('persistVerificationRegistry()');
    expect(registerBlock).toContain("auditSecurity('verification.register'");
    const revokeBlock = text.slice(text.indexOf("pathname === '/api/verification/revoke'"), text.indexOf("pathname === '/api/verification/registry'"));
    expect(revokeBlock).toContain('requireAdmin(req)');
    expect(revokeBlock).toContain('revokedAt: new Date().toISOString()');
    expect(revokeBlock).toContain("auditSecurity('verification.revoke'");
  });

  it('persists the registry in a 0600 runtime file keyed by upper-cased code', () => {
    const text = server();
    expect(text).toContain("SARI_VERIFICATION_REGISTRY_FILE', 'verification-registry.json'");
    expect(text).toContain('verificationRegistry.set(String(item.code).trim().toUpperCase(), item)');
    expect(text).toContain("{mode:0o600}");
  });

  it('keeps the public endpoint backward-compatible while exposing the new fields', () => {
    const text = server();
    const block = text.slice(text.indexOf("pathname==='/api/verification'&&req.method==='GET'"), text.indexOf("pathname==='/api/verification'&&req.method==='GET'") + 900);
    expect(block).toContain('resultCode:0,status:\'falsified\'');
    expect(block).toContain('valid:evaluation.resultCode===1');
    expect(block).toContain('resultCode:body.code');
    expect(block).toContain('behavior:body.behavior');
    expect(block).toContain('label:body.label');
  });

  it('advertises the verification contract in the integration endpoints listing', () => {
    const text = server();
    expect(text).toContain("check:{path:'/api/verification/check'");
    expect(text).toContain("0=Falsifié,1=Validé,2=Expiré,3=Révoqué");
  });
});

describe('ERP client hooks into the verification registry', () => {
  it('registers each signed document best-effort at sign time', () => {
    const security = source('js/document-security.js');
    expect(security).toContain("'/api/verification/register'");
    expect(security).toContain('this.register(document).catch');
    expect(security).toContain('hash: document.verificationHash');
  });

  it('documents the secured verification endpoint on the API page', () => {
    const apiPage = source('js/modules/api.js');
    expect(apiPage).toContain('/api/verification/check');
    expect(apiPage).toContain('0 · Falsifié');
    expect(apiPage).toContain('3 · Révoqué');
    expect(apiPage).toContain('Document falsifié');
    expect(apiPage).toContain('Document révoqué');
  });
});
