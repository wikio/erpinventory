import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const server = () => source('server.js');
const gatewayBlock = () => {
  const text = server();
  const start = text.indexOf("pathname.startsWith(integrationBasePath + '/')");
  return text.slice(start, start + 2400);
};

describe('integration gateway: protection, scopes and configuration', () => {
  it('requires a valid Bearer API token on every gateway call', () => {
    const block = gatewayBlock();
    expect(block).toContain('validApiToken(req)');
    expect(block).toContain("json(res,401,{error:'Invalid or revoked API token'})");
  });

  it('rate-limits the gateway (900 calls / 15 min / IP)', () => {
    expect(gatewayBlock()).toContain("withinPublicRateLimit(req,'integration-gateway',900,15*60*1000)");
    expect(gatewayBlock()).toContain('RATE_LIMITED');
  });

  it('enforces token scopes: read = GET only, write = no DELETE, legacy tokens stay full', () => {
    const block = gatewayBlock();
    expect(block).toContain("const tokenScope=token.scope||'full'");
    expect(block).toContain("tokenScope==='read'");
    expect(block).toContain('API_TOKEN_READ_ONLY');
    expect(block).toContain("tokenScope==='write'&&req.method==='DELETE'");
    expect(server()).toContain("['read','write','full'].includes(body.scope)?body.scope:'full'");
  });

  it('audits gateway writes with token identity', () => {
    expect(gatewayBlock()).toContain("auditSecurity('integration.gateway_write'");
    expect(gatewayBlock()).toContain('tokenId:token.id');
  });

  it('protects the endpoints listing (session or valid token required)', () => {
    const text = server();
    const start = text.indexOf("pathname === '/api/integration/endpoints' && req.method === 'GET'");
    const block = text.slice(start, start + 320);
    expect(block).toContain('!getSession(req)&&!validApiToken(req)');
    expect(block).toContain('AUTH_REQUIRED');
    expect(block).toContain('tokenScopes:{');
  });

  it('reserves token management and gateway configuration to administrators', () => {
    const text = server();
    expect(text).toContain("pathname === '/api/integration/tokens' && req.method === 'POST'");
    const configStart = text.indexOf("pathname === '/api/integration/endpoints' && req.method === 'POST'");
    expect(text.slice(configStart, configStart + 220)).toContain('requireAdmin(req)');
    expect(text).toContain("auditSecurity('admin.integration_endpoints.update'");
    expect(text).toContain("auditSecurity('admin.integration_token.create'");
    expect(text).toContain("auditSecurity('admin.integration_token.revoke'");
  });

  it('stores only token hashes and persists the gateway configuration (0600)', () => {
    const text = server();
    expect(text).toContain('tokenHash:hashApiToken(raw)');
    expect(text).toContain("'SARI_INTEGRATION_CONFIG_FILE', 'integration-endpoints.json'");
    expect(text).toContain('function persistIntegrationConfig()');
    expect(text).toContain('persistIntegrationConfig();');
    expect(text).toContain("{mode:0o600}");
  });

  it('lets an administrator add endpoints with new stores (collection created on demand)', () => {
    const text = server();
    const configStart = text.indexOf("pathname === '/api/integration/endpoints' && req.method === 'POST'");
    const block = text.slice(configStart, configStart + 1400);
    expect(block).toContain('if(!integrationData.has(cfgStore))integrationData.set(cfgStore,[])');
    expect(block).toContain('integrationEndpointAliases.set(cfgPath,cfgStore)');
    expect(block).toContain("startsWith('/api/')");
  });

  it('keeps the document verification check open to any valid token (read tokens included)', () => {
    const text = server();
    const start = text.indexOf("pathname === '/api/verification/check'");
    const block = text.slice(start, start + 700);
    expect(block).toContain('validApiToken(req)');
    expect(block).not.toContain('tokenScope');
  });
});

describe('API & Intégrations page: styled configuration window', () => {
  it('renders the dedicated configuration modal with add/remove rows', () => {
    const page = source('js/modules/api.js');
    expect(page).toContain('api-config-panel');
    expect(page).toContain('api-config-row');
    expect(page).toContain('Ajouter un endpoint');
    expect(page).toContain('addConfigRow()');
    expect(page).toContain('removeConfigRow(this)');
    expect(page).toContain('previewConfigPath(this)');
    expect(page).toContain("app.showToast('Configuration API enregistrée.','success')");
  });

  it('offers token scopes at creation and displays them in the token list', () => {
    const page = source('js/modules/api.js');
    expect(page).toContain("value:'read',label:'Lecture seule");
    expect(page).toContain("value:'write',label:'Lecture + écriture");
    expect(page).toContain("value:'full',label:'Complet");
    expect(page).toContain("t.scope==='read'?'Lecture seule'");
    expect(page).toContain('api-auth-badge');
    expect(page).toContain('api-endpoint-store');
  });

  it('styles the configuration window in the stylesheet', () => {
    const css = source('css/styles.css');
    expect(css).toContain('.api-config-backdrop');
    expect(css).toContain('.api-config-panel');
    expect(css).toContain('.api-config-row');
    expect(css).toContain('.api-config-help');
    expect(css).toContain('.api-auth-badge');
    expect(css).toContain('.api-endpoint-store');
  });
});

describe('allowed domains (CORS), definitive token deletion, API documentation', () => {
  it('configures an Origin allowlist enforced on the gateway and verification check', () => {
    const text = server();
    expect(text).toContain('let integrationAllowedOriginsList = []');
    expect(text).toContain('function normalizeAllowedOrigin(value)');
    expect(text).toContain('integrationAllowedOriginsList.includes(origin)');
    expect(text).toContain('ORIGIN_NOT_ALLOWED');
    expect(text).toContain('Array.isArray(body.allowedOrigins)');
    expect(text).toContain('allowedOrigins:integrationAllowedOriginsList,');
    expect(text).toContain("pathname === '/api/verification/check' || pathname === '/api/verification'");
  });

  it('distinguishes revoking a token (history kept) from deleting it (record erased)', () => {
    const text = server();
    expect(text).toContain("searchParams.get('mode')==='delete'");
    expect(text).toContain('integrationTokens.delete(id)');
    expect(text).toContain("auditSecurity('admin.integration_token.delete'");
    expect(text).toContain("auditSecurity('admin.integration_token.revoke'");
    const page = source('js/modules/api.js');
    expect(page).toContain('async removeToken(id)');
    expect(page).toContain("?mode=delete");
    expect(page).toContain('>Supprimer</button>');
  });

  it('prevents accidental closing of the token dialog (backdrop and Escape)', () => {
    const dialogs = source('js/dialogs.js');
    expect(dialogs).toContain('dismissable = true');
    expect(dialogs).toContain('options.dismissable !== false');
    expect(dialogs).toContain('dismissable && event.target.classList.contains');
    expect(source('js/modules/api.js')).toContain('dismissable:false');
  });

  it('documents every possible API call in the page, with parameters and outputs', () => {
    const page = source('js/modules/api.js');
    expect(page).toContain('Documentation des appels API');
    expect(page).toContain('apiDocHtml()');
    expect(page).toContain('/api/verification/check');
    expect(page).toContain('/api/integration/endpoints');
    expect(page).toContain('method-delete');
    expect(page).toContain('api-config-origins');
    expect(source('css/styles.css')).toContain('.api-doc-row');
    expect(source('css/styles.css')).toContain('.api-doc-method');
  });
});
