const { loadLocalEnvironment } = require('./load-env');
const sariEnvLoaded = loadLocalEnvironment();
console.log(sariEnvLoaded ? `[SARI] Fichier .env chargé : ${__dirname}/.env` : "[SARI] Aucun fichier .env à la racine du projet — les variables SARI_DB_* ne seront pas chargées depuis un fichier (mode 100% local si la base externe n’est pas configurée dans Paramètres).");

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { ExternalDatabaseManager } = require('./external-db');
const { FileContentRepository } = require('./file-content');
const { AuthVault, securePassword, tokenHash, verifyPassword } = require('./auth-vault');
const { SmtpService } = require('./smtp-service');
const { EmailTemplateService, sanitizeHtml } = require('./email-template-service');
const { StoragePathManager, resolveRuntimeFile } = require('./storage-paths');
const QRCode = require('qrcode');
const totp = require('./totp.js');

const PORT = process.env.PORT || 3000;
const DIST_INDEX = path.join(__dirname, 'dist', 'index.html');
if (process.env.NODE_ENV === 'production' && !fs.existsSync(DIST_INDEX)) {
  console.error('[SARI] NODE_ENV=production mais dist/index.html introuvable : lancez « npm run build » avant « node server.js ». Refus de servir la racine du dépôt (audit C1).');
  process.exit(1);
}
const STATIC_ROOT = fs.existsSync(DIST_INDEX) ? path.join(__dirname, 'dist') : __dirname;
const HOST = '0.0.0.0';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const CAPTCHA_TTL_MS = 5 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_MS = 60 * 1000;
const TRUST_PROXY = process.env.SARI_TRUST_PROXY === '1';
const FORCE_SECURE_COOKIE = process.env.SARI_COOKIE_SECURE === '1';
const PUBLIC_URL = /^https?:\/\/[^\s/]+/.test(process.env.SARI_PUBLIC_URL || '') ? String(process.env.SARI_PUBLIC_URL).replace(/\/+$/, '') : '';
function isSecureRequest(req) {
  if (FORCE_SECURE_COOKIE || req.socket.encrypted) return true;
  return TRUST_PROXY && (req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase() === 'https';
}
function auditSecurity(event, details = {}) {
  try { fs.appendFileSync(AUDIT_FILE, JSON.stringify({ ts: new Date().toISOString(), event, ...details }) + '\n', { mode: 0o600 }); } catch (_) { /* logging must never break requests */ }
}
function actorName(user) { return user?.username || user?.id || 'unknown'; }

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.eot': 'application/vnd.ms-fontobject',
  '.webmanifest': 'application/manifest+json'
};

// Authentication identities and password hashes live in the private runtime vault.
const sessions = new Map();
const captchas = new Map();
const loginAttempts = new Map();
const usernameAttempts = new Map();
const publicRequestLimits = new Map();
const integrationTokens = new Map();
const integrationData = new Map(['products','customers','suppliers','sales','purchases'].map(name => [name, []]));
const integrationEndpointAliases = new Map(['products','customers','suppliers','sales','purchases'].map(name => [name,name]));
let integrationBasePath = '/api/v1';
let integrationAllowedOriginsList = [];
const storagePaths = new StoragePathManager(__dirname);
const AUDIT_FILE = resolveRuntimeFile(__dirname, storagePaths.runtimeRoot, 'SARI_AUDIT_LOG_FILE', 'security-audit.log');
const externalDB = new ExternalDatabaseManager(__dirname, storagePaths.runtimeRoot);
console.log(`[SARI] Journal de diagnostic de synchronisation : ${externalDB.diagnosticsFile}`);
{
  const extCfg = externalDB.publicConfig();
  console.log(`[SARI] Base externe : type=${extCfg.type} active=${extCfg.active} requestedActive=${extCfg.requestedActive} credentialsReady=${extCfg.credentialsReady} secretsSource=${extCfg.secretsSource} cible=${extCfg.host || '?'}:${extCfg.port || '?'}/${extCfg.database || '?'}${extCfg.credentialError ? ' (' + extCfg.credentialError + ', voir SARI_DB_PASSWORD)' : ''}`);
}
const fileContent = new FileContentRepository(__dirname, storagePaths.get('content'));
const authVault = new AuthVault(__dirname, storagePaths.runtimeRoot);
const smtpService = new SmtpService(__dirname, storagePaths.runtimeRoot);
const emailTemplates = new EmailTemplateService(__dirname, storagePaths.runtimeRoot);

const TOKEN_FILE = resolveRuntimeFile(__dirname, storagePaths.runtimeRoot, 'SARI_API_TOKENS_FILE', 'api-tokens.json');
try { for (const item of JSON.parse(fs.readFileSync(TOKEN_FILE,'utf8'))) integrationTokens.set(item.id,item); } catch (_) { /* first run */ }
function persistApiTokens(){try{fs.mkdirSync(path.dirname(TOKEN_FILE),{recursive:true});fs.writeFileSync(TOKEN_FILE,JSON.stringify([...integrationTokens.values()],null,2),{mode:0o600});try{fs.chmodSync(TOKEN_FILE,0o600);}catch(_){}}catch(error){console.warn('[API] Could not persist token metadata:',error.message);}}
const INTEGRATION_CONFIG_FILE = resolveRuntimeFile(__dirname, storagePaths.runtimeRoot, 'SARI_INTEGRATION_CONFIG_FILE', 'integration-endpoints.json');
try {
  const savedConfig = JSON.parse(fs.readFileSync(INTEGRATION_CONFIG_FILE,'utf8'));
  if (savedConfig && typeof savedConfig.basePath === 'string' && savedConfig.basePath.startsWith('/api/')) integrationBasePath = savedConfig.basePath.replace(/\/+$/,'');
  if (Array.isArray(savedConfig?.allowedOrigins)) integrationAllowedOriginsList = [...new Set(savedConfig.allowedOrigins.map(origin => normalizeAllowedOrigin(origin)).filter(Boolean))];
  if (Array.isArray(savedConfig?.endpoints) && savedConfig.endpoints.length) {
    integrationEndpointAliases.clear();
    for (const endpoint of savedConfig.endpoints) {
      const cfgPath = String(endpoint.path || endpoint.name || '').replace(/[^a-z0-9_-]/gi,'');
      const cfgStore = String(endpoint.store || endpoint.name || '').replace(/[^a-z0-9_-]/gi,'');
      if (!cfgPath || !cfgStore) continue;
      if (!integrationData.has(cfgStore)) integrationData.set(cfgStore,[]);
      integrationEndpointAliases.set(cfgPath, cfgStore);
    }
    if (!integrationEndpointAliases.size) for (const cfgName of ['products','customers','suppliers','sales','purchases']) integrationEndpointAliases.set(cfgName,cfgName);
  }
} catch (_) { /* first run: defaults */ }
function normalizeAllowedOrigin(value){try{const url=new URL(String(value||'').trim());return ['http:','https:'].includes(url.protocol)?url.origin:null;}catch(_){return null;}}
function integrationOriginAllowed(req){const origin=String(req.headers.origin||'');return !origin||!integrationAllowedOriginsList.length||integrationAllowedOriginsList.includes(origin);}
function integrationCorsOrigin(req){const origin=String(req.headers.origin||'');if(!origin||!integrationAllowedOriginsList.length)return '*';return integrationAllowedOriginsList.includes(origin)?origin:null;}
function persistIntegrationConfig(){try{fs.mkdirSync(path.dirname(INTEGRATION_CONFIG_FILE),{recursive:true});fs.writeFileSync(INTEGRATION_CONFIG_FILE,JSON.stringify({basePath:integrationBasePath,allowedOrigins:integrationAllowedOriginsList,endpoints:[...integrationEndpointAliases].map(([cfgPath,cfgStore])=>({name:cfgStore,path:cfgPath,store:cfgStore}))},null,2),{mode:0o600});try{fs.chmodSync(INTEGRATION_CONFIG_FILE,0o600);}catch(_){}}catch(error){console.warn('[API] Could not persist integration endpoints:',error.message);}}
// (Verification is stateless + server-side document lookup: nothing is persisted here.)
// Sessions survive a server restart: only the user id + expiry are stored
// (never password hashes); the full user record is rehydrated from the vault.
const SESSIONS_FILE = resolveRuntimeFile(__dirname, storagePaths.runtimeRoot, 'SARI_SESSIONS_FILE', 'sessions.json');
try {
  const now = Date.now();
  for (const entry of JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8'))) {
    const [token, saved] = Array.isArray(entry) ? entry : [entry?.token, entry?.session];
    const userId = saved?.user?.id;
    if (typeof token === 'string' && userId && saved.expiresAt > now) {
      const user = authVault.find(userId);
      if (user) sessions.set(/^[0-9a-f]{64}$/.test(token) ? token : tokenHash(token), { user, expiresAt: saved.expiresAt });
    }
  }
} catch (_) { /* first run */ }
function persistSessions() {
  try {
    fs.mkdirSync(path.dirname(SESSIONS_FILE), { recursive: true });
    const entries = [...sessions.entries()].map(([token, session]) => [token, { user: { id: session.user?.id || '' }, expiresAt: session.expiresAt }]);
    const serialized = JSON.stringify(entries);
    // Same Windows transient-lock tolerance as AuthVault.persist().
    let lastError = null;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      try { fs.writeFileSync(SESSIONS_FILE, serialized, { mode: 0o600 }); lastError = null; break; }
      catch (error) { lastError = error; try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (_) {} }
    }
    if (lastError) throw lastError;
  } catch (error) { console.warn('[Auth] Session persistence failed:', error.message); }
}
function hashApiToken(token) { return crypto.createHash('sha256').update(String(token)).digest('hex'); }
function requireAdmin(req) { const auth=getSession(req); return auth?.session?.user?.role === 'admin' ? auth : null; }
function requireDataWriter(req) { const auth=getSession(req); return auth && auth.session.user?.role !== 'readonly' ? auth : null; }
function bearerToken(req) { const value=req.headers.authorization||''; return value.startsWith('Bearer ') ? value.slice(7).trim() : ''; }
function requestIp(req) { if(TRUST_PROXY){const forwarded=String(req.headers['x-forwarded-for']||'').split(',')[0].trim();if(forwarded)return forwarded;} return String(req.socket.remoteAddress || 'unknown'); }
function withinPublicRateLimit(req, bucket, limit, windowMs) {
  const key=`${bucket}:${requestIp(req)}`,now=Date.now(),current=publicRequestLimits.get(key);
  if(!current||current.resetAt<=now){publicRequestLimits.set(key,{count:1,resetAt:now+windowMs});return true;}
  current.count+=1;return current.count<=limit;
}
function isTrustedBrowserRequest(req) {
  if (String(req.headers['sec-fetch-site'] || '').toLowerCase() === 'cross-site') return false;
  const origin=req.headers.origin;if(!origin)return true;
  try { const parsed=new URL(origin),host=String(req.headers.host||'').toLowerCase();return ['http:','https:'].includes(parsed.protocol)&&parsed.host.toLowerCase()===host; }
  catch (_) { return false; }
}
function validApiToken(req) { const hash=hashApiToken(bearerToken(req)); return [...integrationTokens.values()].find(item => !item.revokedAt && item.tokenHash === hash); }
function revokeUserSessions(userId){for(const[token,session]of sessions)if(session.user?.id===userId)sessions.delete(token);persistSessions();}

function json(res, status, body) {
  const raw = Buffer.from(JSON.stringify(body));
  const accepted = String(res.req?.headers['accept-encoding'] || '');
  let payload = raw;
  const headers = { 'Content-Type': MIME_TYPES['.json'], 'Cache-Control': 'no-store' };
  if (raw.length > 1024 && accepted.includes('br')) {
    payload = zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } });
    headers['Content-Encoding'] = 'br'; headers.Vary = 'Accept-Encoding';
  } else if (raw.length > 1024 && accepted.includes('gzip')) {
    payload = zlib.gzipSync(raw, { level: 5 });
    headers['Content-Encoding'] = 'gzip'; headers.Vary = 'Accept-Encoding';
  }
  headers['Content-Length'] = payload.length;
  res.writeHead(status, headers);
  res.end(payload);
}

function parseCookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map(part => {
    const index = part.indexOf('=');
    return [part.slice(0, index).trim(), decodeURIComponent(part.slice(index + 1).trim())];
  }));
}

function publicUser(user) { return authVault.public(user); }

// --- Source des comptes : table MySQL `users` quand la base externe est
// active, sinon coffre fichier. Le coffre reste le repli : un compte absent
// de MySQL peut toujours se connecter via le fichier (transition douce).
let mysqlUsersReadyPromise = null;
async function mysqlUsersEnabled() {
  try {
    const config = externalDB.publicConfig();
    if (!config.active || config.type !== 'mysql') return false;
    mysqlUsersReadyPromise ||= externalDB.ensureUsersTable().catch((error) => { console.warn('[Auth] Table MySQL users indisponible, repli sur le coffre fichier :', error.message); return false; });
    return mysqlUsersReadyPromise;
  } catch (_) { return false; }
}
async function storeFindUser(value) {
  if (await mysqlUsersEnabled()) {
    try { const user = await externalDB.findMysqlUser(value); if (user) return user; }
    catch (error) { console.warn('[Auth] Recherche MySQL users impossible, repli coffre :', error.message); }
  }
  authVault.reloadIfChanged();
  return authVault.find(value);
}
async function storeListUsers() {
  const vaultUsers = authVault.list();
  if (await mysqlUsersEnabled()) {
    try {
      const byUsername = new Map();
      for (const user of await externalDB.listMysqlUsers()) byUsername.set(user.username, publicUser(user));
      for (const user of vaultUsers) if (!byUsername.has(user.username)) byUsername.set(user.username, user);
      return [...byUsername.values()];
    } catch (error) { console.warn('[Auth] Liste MySQL users impossible, repli coffre :', error.message); }
  }
  return vaultUsers;
}
async function storeVerify(username, password) {
  const clean = String(username || '').trim().toLowerCase();
  if (await mysqlUsersEnabled()) {
    try {
      const user = await externalDB.findMysqlUser(clean);
      if (user) {
        if (user.isActive === false || (user.isDemo && !authVault.settings().demoAccountsEnabled)) return null;
        const check = verifyPassword(String(password || ''), user.salt || '', user.hash || '');
        if (!check.ok) return null;
        if (check.legacy && user.mysqlId) { try { await externalDB.updateMysqlUser(user.mysqlId, { password: String(password || '') }); } catch (_) {} }
        return user;
      }
    } catch (error) { console.warn('[Auth] Vérification MySQL impossible, repli coffre :', error.message); }
  }
  authVault.reloadIfChanged();
  return authVault.verify(clean, String(password || ''));
}
async function storeTouchLogin(user) {
  if (!user) return;
  if (user.mysqlId) { try { await externalDB.touchMysqlUserLogin(user.mysqlId); } catch (_) {} return; }
  if (user.id) authVault.touchLogin(user.id);
}
async function storeCreateUser(input) {
  const password = input.password || securePassword();
  if (await mysqlUsersEnabled()) {
    if (await externalDB.findMysqlUser(input.username)) throw Error('Username already exists');
    const saved = await externalDB.insertMysqlUser({
      id: `usr-${crypto.randomUUID()}`, username: String(input.username).trim().toLowerCase(),
      name: input.name || input.username, email: input.email || '', description: input.description || '',
      role: input.role || 'readonly', employeeId: input.employeeId || '', permissionOverrides: input.permissionOverrides || [],
      isDemo: false, isActive: input.isActive !== false, activationRequired: Boolean(input.activationRequired), password,
    });
    return { user: publicUser(saved), temporaryPassword: password };
  }
  return authVault.create({ ...input, password });
}
async function storeUpdateUser(id, input) {
  const current = await storeFindUser(id);
  if (!current) throw Error('User not found');
  if (input.username && String(input.username).toLowerCase() !== current.username && await storeFindUser(input.username)) throw Error('Username already exists');
  if (current.mysqlId) return publicUser(await externalDB.updateMysqlUser(current.mysqlId, input));
  return authVault.update(current.id, input);
}
async function storeDeleteUser(id) {
  const current = await storeFindUser(id);
  if (!current) throw Error('User not found');
  if (current.username === 'admin') throw Error('The primary Administrator cannot be deleted');
  let result = null;
  if (current.mysqlId) result = await externalDB.deleteMysqlUser(current.mysqlId);
  // Audit M1: also remove any vault copy so a MySQL-deleted account cannot
  // keep logging in through the file fallback (and vice versa).
  const vaultCopy = authVault.find(current.id) || authVault.find(current.username);
  if (vaultCopy && vaultCopy.username !== 'admin') { try { authVault.delete(vaultCopy.id); } catch (_) {} }
  return result || { deleted: true, id: current.id };
}
async function storeConsumeToken(raw, password) {
  const entry = authVault.data.tokens.find(item => item.hash === tokenHash(raw) && !item.usedAt && new Date(item.expiresAt) > new Date());
  if (!entry) throw Error('Invalid or expired activation/reset link');
  const user = await storeFindUser(entry.userId);
  if (!user) throw Error('Invalid or expired activation/reset link');
  if (user.mysqlId) {
    await externalDB.updateMysqlUser(user.mysqlId, { password, isActive: true, activationRequired: false });
    entry.usedAt = new Date().toISOString();
    authVault.persist();
    return publicUser(await storeFindUser(user.id));
  }
  return authVault.consumeToken(raw, password);
}

// --- Two-factor authentication (TOTP + backup codes, see totp.js) ---
// After a correct password, users with 2FA enabled receive a short-lived
// single-use challenge token (only its SHA-256 hash is kept in memory);
// the real session cookie is issued only after /api/auth/login/verify-2fa.
const twoFactorChallenges = new Map();
const TWO_FACTOR_CHALLENGE_TTL_MS = 5 * 60 * 1000;
const TWO_FACTOR_MAX_ATTEMPTS = 5;
function hashChallengeToken(raw) { return crypto.createHash('sha256').update(String(raw || '')).digest('hex'); }
function pruneTwoFactorChallenges() { const now = Date.now(); for (const [key, item] of twoFactorChallenges) if (item.expiresAt <= now) twoFactorChallenges.delete(key); }
function totpEnabledFor(user) { return Boolean(user && user.totpEnabled && user.totpSecret); }
function sessionUserCopy(user) { if (!user) return user; const { totpSecret, totpPendingSecret, backupCodeHashes, ...rest } = user; return { ...rest, twoFactorEnabled: Boolean(user.totpEnabled && user.totpSecret) }; }
async function storeUpdateTotp(user, fields) {
  if (!user) throw Error('User not found');
  if (user.mysqlId) return externalDB.updateMysqlUser(user.mysqlId, fields);
  return authVault.updateTotp(user.id, fields);
}
async function storeVerifyPassword(user, password) {
  if (!user || !password) return false;
  if (user.mysqlId) return verifyPassword(String(password), user.salt || '', user.hash || '').ok;
  authVault.reloadIfChanged();
  return Boolean(authVault.verify(user.username, String(password)));
}
async function verifyTwoFactorCode(user, code) {
  const clean = String(code || '').trim();
  if (totpEnabledFor(user) && totp.verifyTotp(user.totpSecret, clean)) return { ok: true, via: 'totp' };
  const hashes = Array.isArray(user.backupCodeHashes) ? user.backupCodeHashes : [];
  if (hashes.length) {
    const target = Buffer.from(totp.backupCodeHash(clean), 'hex');
    for (const stored of hashes) {
      const candidate = Buffer.from(String(stored || ''), 'hex');
      if (candidate.length === target.length && crypto.timingSafeEqual(candidate, target)) return { ok: true, via: 'backup', hash: String(stored) };
    }
  }
  return { ok: false };
}

function getSession(req) {
  const rawToken = parseCookies(req).sari_session;
  const key = rawToken ? tokenHash(rawToken) : '';
  const session = key && sessions.get(key);
  if (!session || session.expiresAt <= Date.now()) {
    if (key && sessions.delete(key)) persistSessions();
    return null;
  }
  return { token: key, session };
}

function readJson(req, maxBytes = 10 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > maxBytes) req.destroy();
    });
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); } catch (error) { reject(error); }
    });
    req.on('error', reject);
  });
}

function escapeHtml(value = '') { return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;'); }
// Collapse duplicate slashes and '.'/'..' segments BEFORE any routing or
// static-path protection runs. Without this, requests such as
// '//.runtime/auth-vault.json' or '/x/../.runtime/auth-vault.json' slipped past
// the sensitive-path blocklist (which expects a leading dot segment) while
// path.resolve() still served the protected file (no-dist fallback mode).
function normalizeUrlPath(value) {
  const segments = [];
  for (const segment of String(value || '').replace(/\\/g, '/').split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') { segments.pop(); continue; }
    segments.push(segment);
  }
  return '/' + segments.join('/');
}
function requestBaseUrl(req) { if(PUBLIC_URL)return PUBLIC_URL; const protocol=(TRUST_PROXY?(req.headers['x-forwarded-proto']||'http').split(',')[0]:'http');return `${protocol}://${req.headers.host}`; }
function applyEmailPlaceholders(value, replacements) { return String(value||'').replace(/\{(qr_password_link|qr_activation_link|name|email|message)\}/g,(_match,key)=>replacements[key]??''); }
async function qrLinkBlock(link, language='fr') {
  if (!link) return '';
  const image = await QRCode.toDataURL(link, { type:'image/png',width:190,margin:2,errorCorrectionLevel:'M',color:{dark:'#0f172a',light:'#ffffff'} });
  if(!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(image))throw Error('QR PNG generation failed');
  const label = language==='ar'?'افتح الرابط الآمن':language==='en'?'Open secure link':'Ouvrir le lien sécurisé';
  return `<div style="margin:18px 0;text-align:center"><img src="${image}" width="190" height="190" alt="QR" style="display:block;margin:0 auto 12px"><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#009CC5;color:#fff;text-decoration:none;font-weight:bold">${label}</a><p style="font:11px monospace;color:#64748b;overflow-wrap:anywhere">${escapeHtml(link)}</p></div>`;
}
async function composeAccountEmail({user,type,language='fr',templateId='',messageHtml='',link=''}) {
  const defaultIds={password_reset:'email-template-password-reset',activation:'email-template-activation',custom:'email-template-custom'};
  const template=emailTemplates.find(templateId||defaultIds[type])||emailTemplates.list().find(item=>item.type===type&&item.isDefault)||emailTemplates.list().find(item=>item.type===type);
  if(!template)throw Error('Email template not found');if(template.type!==type)throw Error('Email template type does not match send type');
  const localizedTemplate=emailTemplates.localized(template,language),qr=await qrLinkBlock(link,language),message=sanitizeHtml(messageHtml||'');
  const replacements={name:escapeHtml(user.name||user.username),email:escapeHtml(user.email),message,qr_password_link:type==='password_reset'?qr:'',qr_activation_link:type==='activation'?qr:''};
  const subjectReplacements={...replacements,name:String(user.name||user.username).replace(/[\r\n]/g,' '),email:String(user.email).replace(/[\r\n]/g,' '),message:'',qr_password_link:'',qr_activation_link:''};
  const subject=applyEmailPlaceholders(localizedTemplate.localizedSubject,subjectReplacements).replace(/[\r\n]/g,' ').slice(0,240),html=applyEmailPlaceholders(localizedTemplate.localizedHtml,replacements),text=html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
  return{template,localizedTemplate,subject,html,text,language};
}

function setSessionCookie(req, res, token) {
  const secure = isSecureRequest(req) ? '; Secure' : '';
  res.setHeader('Set-Cookie', `sari_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_MS / 1000}${secure}`);
}

function clearSessionCookie(req, res) {
  const secure = isSecureRequest(req) ? '; Secure' : '';
  res.setHeader('Set-Cookie', `sari_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`);
}

function gedRoot(){return storagePaths.get('ged');}
function safeGedPart(value='file'){const clean=String(value).normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g,'_').replace(/^[_ .]+|[_ .]+$/g,'').slice(0,140);return clean||'file';}
function gedFileFromUrl(storagePath=''){const parsed=new URL(String(storagePath),'http://localhost'),parts=parsed.pathname.split('/').filter(Boolean);if(parts[0]!=='api'||parts[1]!=='ged'||parts[2]!=='file'||parts.length!==5)throw Error('Invalid GED storage path');const folder=safeGedPart(decodeURIComponent(parts[3])),file=safeGedPart(decodeURIComponent(parts[4])),root=gedRoot(),target=path.resolve(root,folder,file);if(!target.startsWith(path.resolve(root)+path.sep))throw Error('Invalid GED path');return{folder,file,target};}
function gedTarget({documentType='autre',name='document',id='',fileCode=''}){const folder=safeGedPart(documentType),original=safeGedPart(name),extension=path.extname(original),base=path.basename(original,extension),code=safeGedPart(fileCode||base||'GED').toUpperCase(),suffix=safeGedPart(id||crypto.randomUUID()),file=`${code}-${suffix}${extension}`,root=gedRoot(),directory=path.join(root,folder),target=path.resolve(directory,file);if(!target.startsWith(path.resolve(root)+path.sep))throw Error('Invalid GED target');return{folder,file,directory,target};}

function publicVerificationBody(evaluation, hash) {
  const body = verificationResponse(evaluation);
  return { valid: evaluation.resultCode === 1, code: body.documentCode, hash: String(hash || '').trim().toUpperCase(), documentType: body.documentType, company: 'SARI Système', resultCode: body.code, status: body.status, behavior: body.behavior, label: body.label, message: body.message, verifiedAt: body.verifiedAt, expiresAt: body.expiresAt, revokedAt: body.revokedAt, source: body.source, documentFound: body.documentFound, documentStatus: body.documentStatus };
}
function verificationHash(code=''){const bytes=new TextEncoder().encode(String(code||''));let h1=0xdeadbeef^bytes.length,h2=0x41c6ce57^bytes.length;for(const value of bytes){h1=Math.imul(h1^value,2654435761);h2=Math.imul(h2^value,1597334677);}h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);return `${(h2>>>0).toString(16).padStart(8,'0')}${(h1>>>0).toString(16).padStart(8,'0')}`.toUpperCase();}
function verificationCodePrefix(code=''){let p=String(code||'').trim().toUpperCase();while(p.startsWith('SARI-'))p=p.slice(5);return p;}
function verificationDocumentType(code=''){const p=verificationCodePrefix(code);if(p.startsWith('PAY'))return'Fiche de paie';if(p.startsWith('CTT')||p.startsWith('CTR'))return'Contrat de travail';if(p.startsWith('FAV')||p.startsWith('FAC')||p.startsWith('FAR'))return'Facture';if(p.startsWith('DVV')||p.startsWith('DVA'))return'Devis';if(p.startsWith('BCV')||p.startsWith('BCA'))return'Bon de commande';if(p.startsWith('LIV'))return'Bon de livraison';if(p.startsWith('REC'))return'Bon de réception';if(p.startsWith('AO')||p.startsWith('CON'))return'Appel d’offres';return'Document SARI';}
// Verification result contract for external applications:
//   0 Falsifié (Document falsifié) | 1 Validé (Document valide)
//   2 Expiré (Document expiré)     | 3 Révoqué (Document révoqué)
// Server-side evaluation: hash consistency, then the actual document found
// in the synchronized server stores (orders, purchaseDocuments, payslips,
// employmentContracts, tenders): archived/deleted/cancelled -> revoked,
// inactive -> falsified, per-type expiry date passed -> expired, else valid.
// When no external database is active, fall back to the hash-only check.
const VERIFICATION_RESULTS = {
  0: { status: 'falsified', behavior: 'Falsifié', label: 'Document falsifié' },
  1: { status: 'valid', behavior: 'Validé', label: 'Document valide' },
  2: { status: 'expired', behavior: 'Expiré', label: 'Document expiré' },
  3: { status: 'revoked', behavior: 'Révoqué', label: 'Document révoqué' },
};
async function findVerificationDocument(code) {
  const upper = String(code || '').trim().toUpperCase();
  const prefixed = verificationCodePrefix(upper);
  const prioritized = [];
  if (prefixed.startsWith('PAY')) prioritized.push('payslips');
  else if (prefixed.startsWith('CTT') || prefixed.startsWith('CTR')) prioritized.push('employmentContracts');
  else if (prefixed.startsWith('AO') || prefixed.startsWith('CON')) prioritized.push('tenders');
  else prioritized.push('orders', 'purchaseDocuments');
  for (const store of ['orders', 'purchaseDocuments', 'payslips', 'employmentContracts', 'tenders']) if (!prioritized.includes(store)) prioritized.push(store);
  for (const store of prioritized) {
    try { const record = await externalDB.findRecordByReferenceCode(store, upper); if (record) return { store, record }; }
    catch (error) { console.warn(`[Verification] Recherche du document dans « ${store} » impossible :`, error.message); }
  }
  return null;
}
function verificationRecordState(record) {
  if (!record) return 'missing';
  const status = String(record.status || '').toLowerCase();
  if (record.archivedAt || record.deletedAt || record.isArchived === true || record.deleted === true || ['archived', 'cancelled', 'canceled', 'void'].includes(status)) return 'revoked';
  if (record.isActive === false || ['inactive', 'disabled'].includes(status)) return 'inactive';
  return 'active';
}
function verificationExpiryDate(record, store) {
  if (!record) return null;
  const status = String(record.status || '').toLowerCase();
  const type = String(record.documentType || '').toLowerCase();
  const day = value => (value ? String(value).slice(0, 10) : '');
  const addDays = (value, days) => { const base = day(value); if (!base) return ''; const date = new Date(`${base}T00:00:00`); if (Number.isNaN(date.getTime())) return ''; date.setDate(date.getDate() + Number(days || 0)); return date.toISOString().slice(0, 10); };
  const docDate = record.documentDate || record.date || record.createdAt || '';
  const parsePaymentDays = (doc, fallback = 30) => { const match = String(doc?.paymentTerms || doc?.paymentCondition || '').match(/(\d+)\s*(?:jour|jours|يوم|day|days)/i); if (match) return Number(match[1]); const field = Number(doc?.paymentDays || doc?.paymentTermDays || 0); return field > 0 ? field : fallback; };
  if (type === 'quote' || type === 'purchase_quote') return day(record.validUntil || record.validTo || record.expiryDate) || addDays(docDate, 30) || null;
  if (type === 'invoice' || type === 'purchase_invoice') {
    if (['paid', 'closed'].includes(status)) return null;
    return day(record.dueDate || record.paymentDueDate || record.deadline) || addDays(docDate, parsePaymentDays(record, 30)) || null;
  }
  if (store === 'employmentContracts') return day(record.endDate) || null;
  if (record.submissionDeadline) return day(record.submissionDeadline) || null;
  return day(record.validUntil || record.validTo || record.expiryDate) || null;
}
async function evaluateVerification(code, hash) {
  const documentCode = String(code || '').trim();
  const cleanHash = String(hash || '').trim().toUpperCase();
  const hashOk = Boolean(documentCode && cleanHash) && cleanHash === verificationHash(documentCode);
  const lookupAvailable = Boolean(externalDB.publicConfig().active);
  const found = lookupAvailable ? await findVerificationDocument(documentCode) : null;
  const record = found?.record || null;
  const state = verificationRecordState(record);
  const expiryDate = record ? verificationExpiryDate(record, found?.store) : null;
  const today = new Date().toISOString().slice(0, 10);
  let resultCode;
  if (!hashOk) resultCode = 0;
  else if (lookupAvailable && !found) resultCode = 0;
  else if (state === 'revoked') resultCode = 3;
  else if (state === 'inactive') resultCode = 0;
  else if (expiryDate && expiryDate < today) resultCode = 2;
  else resultCode = 1;
  let reason = 'valid';
  if (!hashOk) reason = 'hash_mismatch';
  else if (lookupAvailable && !found) reason = 'not_found';
  else if (state === 'revoked') reason = 'revoked';
  else if (state === 'inactive') reason = 'inactive';
  else if (expiryDate && expiryDate < today) reason = 'expired';
  else if (!lookupAvailable) reason = 'hash_only';
  return { resultCode, ...VERIFICATION_RESULTS[resultCode], documentCode, documentType: verificationDocumentType(documentCode), record, store: found?.store || null, expiryDate, state, lookupAvailable, reason };
}
function verificationMessage(evaluation) {
  const type = evaluation.documentType || 'Document';
  if (evaluation.reason === 'hash_mismatch') return "Échec de vérification : le hash fourni ne correspond pas au code de ce document.";
  if (evaluation.reason === 'not_found') return "Aucun document correspondant à ce code n'a été trouvé sur le serveur.";
  if (evaluation.reason === 'inactive') return "Le document correspondant à ce code n'est plus actif.";
  if (evaluation.reason === 'revoked') { const revokedAt = evaluation.record?.archivedAt || evaluation.record?.deletedAt || ''; return revokedAt ? `Document révoqué le ${String(revokedAt).slice(0, 10)} : il a été archivé ou annulé par l'émetteur.` : "Document révoqué : il a été archivé ou annulé par l'émetteur."; }
  if (evaluation.reason === 'expired') return evaluation.expiryDate ? `Document expiré le ${evaluation.expiryDate} : sa validité est dépassée pour ce type de document.` : "Document expiré : sa validité est dépassée pour ce type de document.";
  if (evaluation.reason === 'hash_only') return "Code et hash cohérents (contrôle limité au couple code + hash, base documentaire non interrogée).";
  return `${type} valide : document authentique, actif et non expiré.`;
}
function verificationResponse(evaluation) {
  return {
    code: evaluation.resultCode,
    status: evaluation.status,
    behavior: evaluation.behavior,
    label: evaluation.label,
    message: verificationMessage(evaluation),
    documentCode: evaluation.documentCode,
    documentType: evaluation.documentType,
    verifiedAt: new Date().toISOString(),
    source: evaluation.lookupAvailable ? 'database' : 'hash-only',
    documentFound: evaluation.lookupAvailable ? Boolean(evaluation.record) : null,
    documentStatus: evaluation.record ? String(evaluation.record.status || '') : null,
    expiresAt: evaluation.expiryDate || null,
    revokedAt: evaluation.record?.archivedAt || evaluation.record?.deletedAt || null,
  };
}
async function handleApi(req, res, pathname) {
  if(pathname==='/api/admin/storage'&&req.method==='GET'){
    if(!requireAdmin(req))return json(res,403,{error:'Administrator access required'});
    return json(res,200,storagePaths.describe());
  }
  if(pathname==='/api/admin/storage'&&req.method==='PUT'){
    const administrator=requireAdmin(req);if(!administrator)return json(res,403,{error:'Administrator access required'});
    try{const body=await readJson(req),result=storagePaths.update(body.paths||{},{migrate:body.migrate!==false});fileContent.setBase(storagePaths.get('content'));auditSecurity('admin.storage.update',{actor:actorName(administrator.session.user),ip:requestIp(req)});return json(res,200,result);}catch(error){return json(res,400,{error:error.message,code:'STORAGE_PATH_INVALID'});}
  }
  if(pathname==='/api/verification'&&req.method==='GET'){const params=new URL(req.url,'http://localhost').searchParams,code=String(params.get('code')||''),hash=String(params.get('hash')||'');if(!code||!hash)return json(res,400,{valid:false,resultCode:0,status:'falsified',behavior:'Falsifié',label:'Document falsifié',message:'Code ou hash manquant : fournissez le code et le hash du document.',reason:'Code ou hash manquant'});if(!withinPublicRateLimit(req,'verification-public',900,15*60*1000))return json(res,429,{valid:false,resultCode:0,status:'falsified',behavior:'Falsifié',label:'Document falsifié',message:'Trop de demandes. Réessayez plus tard.',reason:'RATE_LIMITED'});const evaluation=await evaluateVerification(code,hash);return json(res,200,{...publicVerificationBody(evaluation,hash),reason:evaluation.resultCode===1?'Code et signature de vérification valides':evaluation.resultCode===0?'Hash invalide : document altéré ou QR inconnu':evaluation.label});}

  // --- Verification API for external applications (API key required) ---
  // POST|GET /api/verification/check {code, hash} -> {code:0..3,status,behavior,label,...}
  if (pathname === '/api/verification/check' && (req.method === 'GET' || req.method === 'POST')) { if(!integrationOriginAllowed(req))return json(res,403,{error:'Origin not allowed',code:'ORIGIN_NOT_ALLOWED'});
    const token = validApiToken(req);
    if (!token) return json(res, 401, { error: 'Invalid or revoked API token', code: 'API_TOKEN_REQUIRED' });
    if (!withinPublicRateLimit(req, 'verification-check', 900, 15 * 60 * 1000)) return json(res, 429, { error: 'Too many verification requests' });
    let code = '', hash = '';
    if (req.method === 'POST') { try { const body = await readJson(req); code = String(body.code || body.documentCode || ''); hash = String(body.hash || ''); } catch (_) { return json(res, 400, { error: 'Invalid JSON' }); } }
    else { const params = new URL(req.url, 'http://localhost').searchParams; code = String(params.get('code') || ''); hash = String(params.get('hash') || ''); }
    if (!code || !hash) return json(res, 400, { error: 'Code et hash requis', code: 'CODE_AND_HASH_REQUIRED' });
    const evaluation = await evaluateVerification(code, hash);
    if (evaluation.resultCode === 0) auditSecurity('verification.check_falsified', { tokenId: token.id, documentCode: evaluation.documentCode, ip: requestIp(req) });
    return json(res, 200, verificationResponse(evaluation));
  }

  if(pathname==='/api/ged/files'&&req.method==='POST'){
    if(!requireDataWriter(req))return json(res,403,{error:'Write access required'});
    try{const body=await readJson(req,20*1024*1024),match=String(body.data||'').match(/^data:([^;,]+)?(?:;base64)?,(.*)$/s);if(!match)throw Error('Invalid GED data');const {folder,file,directory,target}=gedTarget(body),buffer=Buffer.from(match[2],String(body.data).includes(';base64,')?'base64':'utf8');fs.mkdirSync(directory,{recursive:true});fs.writeFileSync(target,buffer);return json(res,201,{storagePath:`/api/ged/file/${encodeURIComponent(folder)}/${encodeURIComponent(file)}`,diskPath:`ged/${folder}/${file}`,fileName:file,fileCode:safeGedPart(body.fileCode||path.basename(body.name||'document',path.extname(body.name||''))).toUpperCase(),size:buffer.length});}catch(error){return json(res,400,{error:error.message});}
  }
  if(pathname==='/api/ged/files'&&req.method==='PATCH'){
    if(!requireDataWriter(req))return json(res,403,{error:'Write access required'});try{const body=await readJson(req),current=gedFileFromUrl(body.storagePath),next=gedTarget(body);fs.mkdirSync(next.directory,{recursive:true});if(current.target!==next.target&&fs.existsSync(current.target))fs.renameSync(current.target,next.target);return json(res,200,{storagePath:`/api/ged/file/${encodeURIComponent(next.folder)}/${encodeURIComponent(next.file)}`,diskPath:`ged/${next.folder}/${next.file}`,fileName:next.file,fileCode:safeGedPart(body.fileCode||path.basename(body.name||'document',path.extname(body.name||''))).toUpperCase()});}catch(error){return json(res,400,{error:error.message});}
  }
  if(pathname==='/api/ged/files'&&req.method==='DELETE'){
    if(!requireDataWriter(req))return json(res,403,{error:'Write access required'});try{const body=await readJson(req),file=gedFileFromUrl(body.storagePath);if(fs.existsSync(file.target))fs.unlinkSync(file.target);return json(res,200,{deleted:true});}catch(error){return json(res,400,{error:error.message});}
  }
  if(pathname.startsWith('/api/ged/file/')&&req.method==='GET'){
    if(!getSession(req))return json(res,401,{error:'Authentication required'});try{const file=gedFileFromUrl(pathname);if(!fs.existsSync(file.target))return json(res,404,{error:'GED file not found'});const content=fs.readFileSync(file.target),type=MIME_TYPES[path.extname(file.target).toLowerCase()]||'application/octet-stream';res.writeHead(200,{'Content-Type':type,'Content-Length':content.length,'Cache-Control':'private, max-age=300','Content-Security-Policy':"sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:",'Content-Disposition':`inline; filename="${file.file.replace(/"/g,'')}"`});return res.end(content);}catch(error){return json(res,400,{error:error.message});}
  }
  if (pathname === '/api/content/reload' && req.method === 'POST') {
    if (!requireAdmin(req)) return json(res, 403, { error: 'Administrator access required' });
    try { return json(res, 200, { reloadedAt: new Date().toISOString(), content: fileContent.snapshot() }); }
    catch (error) { return json(res, 400, { error: error.message }); }
  }
  if (pathname.startsWith('/api/content/')) {
    if (!getSession(req)) return json(res, 401, { error: 'Authentication required' });
    const [, , , kind, ...fileParts] = pathname.split('/');
    const name = fileParts.join('/');
    try {
      if (req.method === 'GET' && !name) return json(res, 200, { kind, files: fileContent.list(kind) });
      if (req.method === 'GET') return json(res, 200, fileContent.read(kind, name));
      if (req.method === 'PUT') {
        if (!requireAdmin(req)) return json(res, 403, { error: 'Administrator access required' });
        const body = await readJson(req, 5 * 1024 * 1024);
        return json(res, 200, fileContent.write(kind, name, body.content));
      }
      return json(res, 405, { error: 'Method not allowed' });
    } catch (error) { return json(res, error.code === 'ENOENT' ? 404 : 400, { error: error.message }); }
  }
  if (pathname === '/api/db/config' && req.method === 'GET') { if(!requireAdmin(req))return json(res,403,{error:'Administrator access required'});return json(res,200,externalDB.publicConfig()); }
  if (pathname === '/api/db/diagnostics' && req.method === 'GET') { if(!requireAdmin(req))return json(res,403,{error:'Administrator access required'});const since=Number(new URL(req.url,'http://localhost').searchParams.get('since')||0);return json(res,200,{entries:externalDB.diagnosticLog(since)}); }
  if (pathname === '/api/db/diagnostics' && req.method === 'DELETE') { if(!requireAdmin(req))return json(res,403,{error:'Administrator access required'});return json(res,200,externalDB.clearDiagnostics()); }
  if (pathname === '/api/db/migration/preflight' && req.method === 'GET') { if(!requireAdmin(req))return json(res,403,{error:'Administrator access required'});try{return json(res,200,await externalDB.migrationPreflight());}catch(error){return json(res,400,{ready:false,error:error.message,code:error.code,target:error.target,hint:error.hint});} }
  if (pathname === '/api/db/status' && req.method === 'GET') { if(!getSession(req))return json(res,401,{error:'Authentication required'});const config=externalDB.publicConfig();return json(res,200,{active:config.active,type:config.type,configured:config.configured,requestedActive:config.requestedActive,credentialsReady:config.credentialsReady,credentialError:config.credentialError,secretsSource:config.secretsSource}); }
  if (/^\/api\/db\/records\/[A-Za-z0-9_-]+$/.test(pathname) && req.method === 'GET') { if(!getSession(req))return json(res,401,{error:'Authentication required'});try{return json(res,200,{records:await externalDB.listRecords(pathname.split('/').pop())});}catch(error){return json(res,400,{error:error.message});} }
  if (pathname === '/api/db/test' && req.method === 'POST') { if(!requireAdmin(req))return json(res,403,{error:'Administrator access required'});try{return json(res,200,await externalDB.test(await readJson(req)));}catch(error){return json(res,400,{success:false,error:error.message,code:error.code,target:error.target,hint:error.hint});} }
  if (pathname === '/api/db/config' && req.method === 'POST') { const administrator=requireAdmin(req);if(!administrator)return json(res,403,{error:'Administrator access required'});try{const body=await readJson(req),saved=await externalDB.configure(body);auditSecurity('admin.db_config',{actor:actorName(administrator.session.user),type:body?.type||'',host:body?.host||'',ip:requestIp(req)});return json(res,200,saved);}catch(error){return json(res,400,{success:false,error:error.message,code:error.code,target:error.target,hint:error.hint});} }
  if (pathname === '/api/db/migrate-batch' && req.method === 'POST') { if(!requireDataWriter(req))return json(res,403,{error:'Write access required'});try{const body=await readJson(req);return json(res,200,await externalDB.migrateBatch(body.storeName,body.records||[]));}catch(error){return json(res,400,{success:false,error:error.message,code:error.code,target:error.target,hint:error.hint});} }
  if (pathname === '/api/db/delete-record' && req.method === 'POST') { if(!requireDataWriter(req))return json(res,403,{error:'Write access required'});try{const body=await readJson(req);return json(res,200,await externalDB.deleteRecord(body.storeName,body.numericId));}catch(error){return json(res,400,{success:false,error:error.message});} }
  if (pathname === '/api/integration/tokens' && req.method === 'GET') {
    if (!requireAdmin(req)) return json(res, 403, { error: 'Administrator access required' });
    return json(res, 200, { tokens: [...integrationTokens.values()].map(({tokenHash,...item}) => item) });
  }
  if (pathname === '/api/integration/tokens' && req.method === 'POST') {
    const auth=requireAdmin(req); if (!auth) return json(res,403,{error:'Administrator access required'});
    let body;try{body=await readJson(req);}catch(_){return json(res,400,{error:'Invalid JSON'});}
    const raw=`sari_${crypto.randomBytes(24).toString('base64url')}`,id=crypto.randomUUID();const tokenScope=['read','write','full'].includes(body.scope)?body.scope:'full';
    integrationTokens.set(id,{id,name:String(body.name||'Integration token'),scope:tokenScope,prefix:raw.slice(0,12),tokenHash:hashApiToken(raw),createdAt:new Date().toISOString(),createdBy:auth.session.user.id,revokedAt:null});persistApiTokens();auditSecurity('admin.integration_token.create',{actor:actorName(auth.session.user),tokenId:id,scope:tokenScope,ip:requestIp(req)});
    return json(res,201,{id,token:raw,message:'Copy this token now; it will not be displayed again.'});
  }
  if (pathname.startsWith('/api/integration/tokens/') && req.method === 'DELETE') {
    const administrator=requireAdmin(req);if (!administrator) return json(res,403,{error:'Administrator access required'});const id=pathname.split('/').pop(),token=integrationTokens.get(id);if(!token)return json(res,404,{error:'Token not found'});if(new URL(req.url,'http://localhost').searchParams.get('mode')==='delete'){integrationTokens.delete(id);persistApiTokens();auditSecurity('admin.integration_token.delete',{actor:actorName(administrator.session.user),tokenId:id,tokenName:token.name,ip:requestIp(req)});return json(res,200,{deleted:true,id});}token.revokedAt=new Date().toISOString();persistApiTokens();auditSecurity('admin.integration_token.revoke',{actor:actorName(administrator.session.user),tokenId:id,ip:requestIp(req)});return json(res,200,{revoked:true,id});
  }
  if (pathname === '/api/integration/endpoints' && req.method === 'GET') { if(!getSession(req)&&!validApiToken(req))return json(res,401,{error:'Authentication required',code:'AUTH_REQUIRED'});return json(res,200,{basePath:integrationBasePath,authentication:'Bearer token',tokenScopes:{read:'GET',write:'GET, POST, PUT',full:'GET, POST, PUT, DELETE'},allowedOrigins:integrationAllowedOriginsList,endpoints:[...integrationEndpointAliases].map(([path,name])=>({name,path:`${integrationBasePath}/${path}`,store:name,methods:['GET','POST','PUT','DELETE']})),verification:{check:{path:'/api/verification/check',methods:['GET','POST'],authentication:'Bearer token (API key)',arguments:{code:'Document reference code',hash:'Verification hash (clé de vérification)'},evaluation:'Server-side: hash consistency, then document lookup in synchronized stores (orders, purchaseDocuments, payslips, employmentContracts, tenders) — archived/deleted/cancelled=revoked, inactive=missing, per-type expiry date passed=expired',response:{code:'0=Falsifié,1=Validé,2=Expiré,3=Révoqué',status:'falsified|valid|expired|revoked',behavior:'Falsifié|Validé|Expiré|Révoqué',label:'Document falsifié|Document valide|Document expiré|Document révoqué',message:'Détail du statut en langage naturel (sans données confidentielles)'}},publicCheck:{path:'/api/verification?code={code}&hash={hash}',methods:['GET'],authentication:'none'}}}) }
if (pathname === '/api/integration/endpoints' && req.method === 'POST') { if(!requireAdmin(req))return json(res,403,{error:'Administrator access required'});let body;try{body=await readJson(req);}catch(_){return json(res,400,{error:'Invalid JSON'});}integrationBasePath=String(body.basePath||'/api/v1');if(!integrationBasePath.startsWith('/api/'))integrationBasePath='/api/'+integrationBasePath.replace(/^\/+/, '');if(Array.isArray(body.allowedOrigins))integrationAllowedOriginsList=[...new Set(body.allowedOrigins.map(normalizeAllowedOrigin).filter(Boolean))];integrationEndpointAliases.clear();for(const endpoint of body.endpoints||[]){const cfgPath=String(endpoint.path||endpoint.name||'').replace(/[^a-z0-9_-]/gi,''),cfgStore=String(endpoint.store||endpoint.name||'').replace(/[^a-z0-9_-]/gi,'');if(!cfgPath||!cfgStore)continue;if(!integrationData.has(cfgStore))integrationData.set(cfgStore,[]);integrationEndpointAliases.set(cfgPath,cfgStore);}if(!integrationEndpointAliases.size)for(const cfgName of ['products','customers','suppliers','sales','purchases'])integrationEndpointAliases.set(cfgName,cfgName);persistIntegrationConfig();auditSecurity('admin.integration_endpoints.update',{actor:actorName(requireAdmin(req).session.user),basePath:integrationBasePath,count:integrationEndpointAliases.size,allowedOrigins:integrationAllowedOriginsList.length,ip:requestIp(req)});return json(res,200,{configured:true,basePath:integrationBasePath,allowedOrigins:integrationAllowedOriginsList,count:integrationEndpointAliases.size,endpoints:[...integrationEndpointAliases].map(([cfgPath,cfgStore])=>({name:cfgStore,path:cfgPath,store:cfgStore}))}); }
  if (pathname.startsWith(integrationBasePath + '/')) {
    if(!integrationOriginAllowed(req))return json(res,403,{error:'Origin not allowed',code:'ORIGIN_NOT_ALLOWED'});
    const token=validApiToken(req);if(!token)return json(res,401,{error:'Invalid or revoked API token'});if(!withinPublicRateLimit(req,'integration-gateway',900,15*60*1000))return json(res,429,{error:'Too many requests',code:'RATE_LIMITED'});const parts=pathname.slice(integrationBasePath.length+1).split('/'),alias=parts[0],entity=integrationEndpointAliases.get(alias),id=parts[1],collection=integrationData.get(entity);if(!collection)return json(res,404,{error:'Unknown endpoint'});const tokenScope=token.scope||'full';if(tokenScope==='read'&&!['GET','HEAD'].includes(req.method))return json(res,403,{error:'Token is read-only (scope: read)',code:'API_TOKEN_READ_ONLY'});if(tokenScope==='write'&&req.method==='DELETE')return json(res,403,{error:'Token scope does not allow DELETE (scope: write)',code:'API_TOKEN_READ_ONLY'});if(!['GET','HEAD'].includes(req.method))auditSecurity('integration.gateway_write',{tokenId:token.id,tokenName:token.name,scope:tokenScope,method:req.method,alias,store:entity,recordId:id||null,ip:requestIp(req)});
    if(req.method==='GET')return json(res,200,id?(collection.find(x=>x.id===id)||null):{data:collection,count:collection.length});
    let body={};if(['POST','PUT'].includes(req.method))try{body=await readJson(req);}catch(_){return json(res,400,{error:'Invalid JSON'});}
    if(req.method==='POST'){const record={...body,id:body.id||crypto.randomUUID(),receivedAt:new Date().toISOString()};collection.push(record);return json(res,201,record);}
    if(req.method==='PUT'){const index=collection.findIndex(x=>x.id===id);if(index<0)return json(res,404,{error:'Record not found'});collection[index]={...collection[index],...body,id};return json(res,200,collection[index]);}
    if(req.method==='DELETE'){const index=collection.findIndex(x=>x.id===id);if(index<0)return json(res,404,{error:'Record not found'});collection.splice(index,1);return json(res,200,{deleted:true,id});}
    return json(res,405,{error:'Method not allowed'});
  }
  if (pathname === '/api/auth/public-settings' && req.method === 'GET') return json(res,200,authVault.settings());
  if (pathname === '/api/auth/password-reset-requests' && req.method === 'POST') { if(!withinPublicRateLimit(req,'password-reset',5,15*60*1000))return json(res,429,{error:'Trop de demandes. Réessayez plus tard.'});try{const body=await readJson(req);const result=authVault.requestReset(body.identifier||body.username||body.email,{ip:requestIp(req)});return json(res,202,{...result,message:'La demande a été ajoutée à la file Administrateur.'});}catch(error){return json(res,400,{error:error.message});} }
  if (pathname === '/api/auth/token/validate' && req.method === 'POST') { if(!withinPublicRateLimit(req,'token-validate',30,15*60*1000))return json(res,429,{error:'Trop de tentatives.'});try{const body=await readJson(req);return json(res,200,authVault.validateToken(body.token));}catch(error){return json(res,400,{error:error.message});} }
  if (pathname === '/api/auth/token/consume' && req.method === 'POST') { if(!withinPublicRateLimit(req,'token-consume',10,15*60*1000))return json(res,429,{error:'Trop de tentatives.'});try{const body=await readJson(req);if(String(body.password||'').length<10)return json(res,400,{error:'Le mot de passe doit contenir au moins 10 caractères.'});const consumedUser=await storeConsumeToken(body.token,body.password);auditSecurity('token.consume',{userId:consumedUser?.id,username:consumedUser?.username,ip:requestIp(req)});return json(res,200,{success:true,user:consumedUser});}catch(error){return json(res,400,{error:error.message});} }
  if (pathname === '/api/auth/change-password' && req.method === 'POST') { const session=getSession(req);if(!session)return json(res,401,{error:'Authentication required',code:'AUTH_REQUIRED'});try{const body=await readJson(req);if(body.newPassword!==body.confirmation)return json(res,400,{error:'Password confirmation does not match',code:'PASSWORD_MISMATCH'});const currentUser=await storeFindUser(session.session.user.id);if(!currentUser)throw Error('User not found');
      let user;
      if(currentUser.mysqlId){
        if(String(body.newPassword||'').length<10)return json(res,400,{error:'New password must contain at least 10 characters',code:'PASSWORD_TOO_SHORT'});
        if(String(body.currentPassword)===String(body.newPassword))return json(res,400,{error:'New password must be different from current password',code:'PASSWORD_UNCHANGED'});
        const candidate=crypto.scryptSync(String(body.currentPassword||''),currentUser.salt||'',64);const expected=Buffer.from(currentUser.hash||'','hex');
        if(candidate.length!==expected.length||!crypto.timingSafeEqual(candidate,expected))return json(res,400,{error:'Current password is incorrect',code:'CURRENT_PASSWORD_INCORRECT'});
        user=publicUser(await externalDB.updateMysqlUser(currentUser.mysqlId,{password:body.newPassword,activationRequired:false}));
        authVault.data.tokens.filter(t=>t.userId===currentUser.id&&!t.usedAt).forEach(t=>{t.usedAt=new Date().toISOString();});authVault.persist();
      }else{
        user=authVault.changePassword(session.session.user.id,body.currentPassword,body.newPassword);
      }
      session.session.user=await storeFindUser(user.id);for(const[token,item]of sessions)if(token!==session.token&&item.user?.id===user.id)sessions.delete(token);persistSessions();auditSecurity('password.change',{userId:user.id,username:user.username,ip:requestIp(req)});return json(res,200,{success:true,user});}catch(error){return json(res,400,{error:error.message,code:error.code||'PASSWORD_CHANGE_FAILED'});} }
  // --- 2FA management (authenticated session required; setup/disable/regenerate
  // additionally require the current password as step-up authentication) ---
  if (pathname === '/api/auth/2fa/setup' && req.method === 'POST') {
    const session = getSession(req);
    if (!session) return json(res, 401, { error: 'Authentication required', code: 'AUTH_REQUIRED' });
    try {
      const body = await readJson(req);
      const current = await storeFindUser(session.session.user.id) || session.session.user;
      if (!(await storeVerifyPassword(current, String(body.currentPassword || '')))) return json(res, 401, { error: 'Mot de passe actuel incorrect.', code: 'CURRENT_PASSWORD_INCORRECT' });
      if (totpEnabledFor(current)) return json(res, 409, { error: 'La double authentification est déjà activée.', code: 'TWO_FACTOR_ALREADY_ENABLED' });
      const secret = totp.generateSecret();
      await storeUpdateTotp(current, { totpPendingSecret: secret, totpSecret: null, totpEnabled: false, totpConfirmedAt: null, backupCodeHashes: null });
      session.session.user = sessionUserCopy(await storeFindUser(current.id) || current);
      const url = totp.otpauthUrl({ account: current.username, secret });
      let qrDataUrl = '';
      try { qrDataUrl = await QRCode.toDataURL(url, { width: 240, margin: 1 }); } catch (_) {}
      auditSecurity('two_factor.setup_started', { userId: current.id, username: current.username, ip: requestIp(req) });
      return json(res, 200, { secret, otpauthUrl: url, qrDataUrl, issuer: 'SARI ERP' });
    } catch (error) { return json(res, 400, { error: error.message || 'Request failed' }); }
  }

  if (pathname === '/api/auth/2fa/confirm' && req.method === 'POST') {
    const session = getSession(req);
    if (!session) return json(res, 401, { error: 'Authentication required', code: 'AUTH_REQUIRED' });
    try {
      const body = await readJson(req);
      const current = await storeFindUser(session.session.user.id) || session.session.user;
      if (!current.totpPendingSecret) return json(res, 409, { error: 'Aucune configuration en cours. Lancez d\'abord la configuration.', code: 'TWO_FACTOR_SETUP_MISSING' });
      if (!totp.verifyTotp(current.totpPendingSecret, String(body.code || ''))) return json(res, 401, { error: 'Code incorrect.', code: 'TWO_FACTOR_INVALID' });
      const plainCodes = totp.generateBackupCodes(10);
      await storeUpdateTotp(current, { totpSecret: current.totpPendingSecret, totpPendingSecret: null, totpEnabled: true, totpConfirmedAt: new Date().toISOString(), backupCodeHashes: plainCodes.map(code => totp.backupCodeHash(code)) });
      session.session.user = sessionUserCopy(await storeFindUser(current.id) || current);
      persistSessions();
      auditSecurity('two_factor.enabled', { userId: current.id, username: current.username, ip: requestIp(req) });
      return json(res, 200, { user: publicUser(session.session.user), backupCodes: plainCodes });
    } catch (error) { return json(res, 400, { error: error.message || 'Request failed' }); }
  }

  if (pathname === '/api/auth/2fa/disable' && req.method === 'POST') {
    const session = getSession(req);
    if (!session) return json(res, 401, { error: 'Authentication required', code: 'AUTH_REQUIRED' });
    try {
      const body = await readJson(req);
      const current = await storeFindUser(session.session.user.id) || session.session.user;
      if (!totpEnabledFor(current)) return json(res, 409, { error: 'La double authentification n\'est pas activée.', code: 'TWO_FACTOR_NOT_ENABLED' });
      if (!(await storeVerifyPassword(current, String(body.currentPassword || '')))) return json(res, 401, { error: 'Mot de passe actuel incorrect.', code: 'CURRENT_PASSWORD_INCORRECT' });
      const check = await verifyTwoFactorCode(current, String(body.code || ''));
      if (!check.ok) return json(res, 401, { error: 'Code incorrect.', code: 'TWO_FACTOR_INVALID' });
      await storeUpdateTotp(current, { totpSecret: null, totpPendingSecret: null, totpEnabled: false, totpConfirmedAt: null, backupCodeHashes: null });
      session.session.user = sessionUserCopy(await storeFindUser(current.id) || current);
      persistSessions();
      auditSecurity('two_factor.disabled', { userId: current.id, username: current.username, ip: requestIp(req) });
      return json(res, 200, { user: publicUser(session.session.user) });
    } catch (error) { return json(res, 400, { error: error.message || 'Request failed' }); }
  }

  if (pathname === '/api/auth/2fa/backup-codes/regenerate' && req.method === 'POST') {
    const session = getSession(req);
    if (!session) return json(res, 401, { error: 'Authentication required', code: 'AUTH_REQUIRED' });
    try {
      const body = await readJson(req);
      const current = await storeFindUser(session.session.user.id) || session.session.user;
      if (!totpEnabledFor(current)) return json(res, 409, { error: 'La double authentification n\'est pas activée.', code: 'TWO_FACTOR_NOT_ENABLED' });
      if (!(await storeVerifyPassword(current, String(body.currentPassword || '')))) return json(res, 401, { error: 'Mot de passe actuel incorrect.', code: 'CURRENT_PASSWORD_INCORRECT' });
      const plainCodes = totp.generateBackupCodes(10);
      await storeUpdateTotp(current, { backupCodeHashes: plainCodes.map(code => totp.backupCodeHash(code)) });
      auditSecurity('two_factor.backup_codes_regenerated', { userId: current.id, username: current.username, ip: requestIp(req) });
      return json(res, 200, { backupCodes: plainCodes });
    } catch (error) { return json(res, 400, { error: error.message || 'Request failed' }); }
  }

  if (pathname === '/api/admin/email-templates' && req.method === 'GET') { if(!requireAdmin(req))return json(res,403,{error:'Administrator access required'});return json(res,200,{templates:emailTemplates.list()}); }
  if (pathname === '/api/admin/email-templates' && req.method === 'POST') { const administrator=requireAdmin(req);if(!administrator)return json(res,403,{error:'Administrator access required'});try{const template=emailTemplates.create(await readJson(req));auditSecurity('admin.email_template.create',{actor:actorName(administrator.session.user),templateId:template.id,ip:requestIp(req)});return json(res,201,{template});}catch(error){return json(res,400,{error:error.message});} }
  if (pathname.startsWith('/api/admin/email-templates/')) { const administrator=requireAdmin(req);if(!administrator)return json(res,403,{error:'Administrator access required'});const id=pathname.split('/')[4];try{if(req.method==='GET'){const template=emailTemplates.find(id);return template?json(res,200,{template}):json(res,404,{error:'Email template not found'});}if(req.method==='PUT'){const template=emailTemplates.update(id,await readJson(req));auditSecurity('admin.email_template.update',{actor:actorName(administrator.session.user),templateId:id,ip:requestIp(req)});return json(res,200,{template});}if(req.method==='DELETE'){const deleted=emailTemplates.delete(id);auditSecurity('admin.email_template.delete',{actor:actorName(administrator.session.user),templateId:id,ip:requestIp(req)});return json(res,200,deleted);}return json(res,405,{error:'Method not allowed'});}catch(error){return json(res,400,{error:error.message});} }
  if (pathname === '/api/admin/users' && req.method === 'GET') { if(!requireAdmin(req))return json(res,403,{error:'Administrator access required'});return json(res,200,{users:await storeListUsers(),settings:authVault.settings()}); }
  if (pathname === '/api/admin/users' && req.method === 'POST') { const administrator=requireAdmin(req);if(!administrator)return json(res,403,{error:'Administrator access required'});try{const body=await readJson(req),result=await storeCreateUser(body);auditSecurity('admin.user.create',{actor:actorName(administrator.session.user),username:result.user?.username,role:result.user?.role,ip:requestIp(req)});return json(res,201,result);}catch(error){return json(res,400,{error:error.message});} }
  if (pathname === '/api/admin/auth-settings' && req.method === 'PUT') { const administrator=requireAdmin(req);if(!administrator)return json(res,403,{error:'Administrator access required'});try{const settings=authVault.settings(await readJson(req));auditSecurity('admin.auth_settings',{actor:actorName(administrator.session.user),demoAccountsEnabled:settings.demoAccountsEnabled,ip:requestIp(req)});if(settings.demoAccountsEnabled===false)for(const user of (await storeListUsers()).filter(item=>item.isDemo))revokeUserSessions(user.id);return json(res,200,settings);}catch(error){return json(res,400,{error:error.message});} }
  if (pathname === '/api/admin/password-reset-requests' && req.method === 'GET') { if(!requireAdmin(req))return json(res,403,{error:'Administrator access required'});return json(res,200,{requests:authVault.requests()}); }
  if (pathname.startsWith('/api/admin/password-reset-requests/') && pathname.endsWith('/reject') && req.method === 'POST') { const administrator=requireAdmin(req);if(!administrator)return json(res,403,{error:'Administrator access required'});try{const request=authVault.rejectRequest(pathname.split('/')[4]);auditSecurity('admin.password_reset.reject',{actor:actorName(administrator.session.user),requestId:request.id,ip:requestIp(req)});return json(res,200,{request});}catch(error){return json(res,400,{error:error.message});} }
  if (pathname.startsWith('/api/admin/password-reset-requests/') && pathname.endsWith('/approve') && req.method === 'POST') {
    const administrator=requireAdmin(req);if(!administrator)return json(res,403,{error:'Administrator access required'});
    let result=null;
    try{
      const id=pathname.split('/')[4],body=await readJson(req),base=requestBaseUrl(req);result=authVault.approveRequest(id,base);let email=null;
      if(body.sendEmail&&result.request.email){
        const user=await storeFindUser(result.request.userId)||{id:result.request.userId,name:result.request.username,username:result.request.username,email:result.request.email},composed=await composeAccountEmail({user,type:'password_reset',language:'fr',link:result.link}),subject=composed.subject;
        try{email=await smtpService.send({to:result.request.email,subject,text:composed.text,html:composed.html,language:'fr'});emailTemplates.record({userId:result.request.userId,userName:user.name,userEmail:result.request.email,type:'password_reset',status:'sent',templateId:composed.template.id,templateName:composed.localizedTemplate.localizedName,subject,messageId:email.messageId||'',accepted:email.accepted||[],sentBy:administrator.session.user.id,sentByName:administrator.session.user.name});}
        catch(error){emailTemplates.record({userId:result.request.userId,userName:user.name,userEmail:result.request.email,type:'password_reset',status:'failed',templateId:composed.template.id,templateName:composed.localizedTemplate.localizedName,subject,error:error.message,sentBy:administrator.session.user.id,sentByName:administrator.session.user.name});throw error;}
      }
      auditSecurity('admin.password_reset.approve',{actor:actorName(administrator.session.user),requestId:id,emailed:Boolean(body.sendEmail&&result.request.email),ip:requestIp(req)});
      return json(res,200,{...result,email});
    }catch(error){return json(res,400,{error:error.message,request:result?.request});}
  }
  if (pathname.startsWith('/api/admin/users/')) {
    const administrator=requireAdmin(req);if(!administrator)return json(res,403,{error:'Administrator access required'});
    const parts=pathname.split('/'),id=parts[4],action=parts[5];
    if(req.method==='GET'&&action==='email-history')return json(res,200,{history:emailTemplates.history(id)});
    if(req.method==='POST'&&action==='send-email'){
      let user=null,type='',template=null,subject='';
      try{
        const body=await readJson(req);user=await storeFindUser(id);if(!user)throw Error('User not found');if(!user.email)throw Error('User email address is required');
        type=String(body.type||'');if(!['password_reset','activation','custom'].includes(type))throw Error('Invalid email send type');
        const language=['fr','ar','en'].includes(body.language)?body.language:'fr',base=requestBaseUrl(req);let link='';
        if(type==='password_reset'){const issued=authVault.issueToken(user.id,'reset');link=`${base}/?reset=${encodeURIComponent(issued.raw)}`;}
        if(type==='activation')link=authVault.issueActivation(user.id,base).link;
        const composed=await composeAccountEmail({user,type,language,templateId:body.templateId,messageHtml:body.messageHtml||body.message||'',link});template=composed.template;subject=composed.subject;
        const result=await smtpService.send({to:user.email,subject,text:composed.text,html:composed.html,language});
        const history=emailTemplates.record({userId:user.id,userName:user.name,userEmail:user.email,type,status:'sent',templateId:template.id,templateName:composed.localizedTemplate.localizedName,subject,messageId:result.messageId||'',accepted:result.accepted||[],sentBy:administrator.session.user.id,sentByName:administrator.session.user.name});
        auditSecurity('admin.email.send',{actor:actorName(administrator.session.user),userId:user.id,type,ip:requestIp(req)});return json(res,200,{success:true,history});
      }catch(error){
        const history=user?emailTemplates.record({userId:user.id,userName:user.name,userEmail:user.email,type:type||'custom',status:'failed',templateId:template?.id||'',templateName:template?.name?.fr||'',subject,error:error.message,sentBy:administrator.session.user.id,sentByName:administrator.session.user.name}):null;
        return json(res,400,{success:false,error:error.message,history});
      }
    }
    try{
      if(req.method==='GET'&&!action)return json(res,200,{user:publicUser(await storeFindUser(id))});
      if(req.method==='PUT'&&!action){const user=await storeUpdateUser(id,await readJson(req));auditSecurity('admin.user.update',{actor:actorName(administrator.session.user),targetId:id,username:user.username,role:user.role,isActive:user.isActive,ip:requestIp(req)});if(!user.isActive)revokeUserSessions(user.id);return json(res,200,{user});}
      if(req.method==='DELETE'&&!action){const result=await storeDeleteUser(id);auditSecurity('admin.user.delete',{actor:actorName(administrator.session.user),targetId:id,ip:requestIp(req)});revokeUserSessions(result.id);return json(res,200,result);}
      if(req.method==='POST'&&action==='generate-password'){const password=securePassword();const generatedUser=await storeUpdateUser(id,{password});auditSecurity('admin.user.generate_password',{actor:actorName(administrator.session.user),targetId:id,ip:requestIp(req)});return json(res,200,{user:generatedUser,temporaryPassword:password});}
      if(req.method==='POST'&&action==='reset-2fa'){
        const body=await readJson(req);
        const target=await storeFindUser(id);
        if(!target)return json(res,404,{error:'User not found'});
        if(target.id===administrator.session.user.id)return json(res,400,{error:'Pour votre propre compte, utilisez la désactivation depuis votre profil.',code:'TWO_FACTOR_RESET_SELF'});
        if(!totpEnabledFor(target)&&!target.totpPendingSecret)return json(res,409,{error:'La 2FA n’est pas activée sur ce compte.',code:'TWO_FACTOR_NOT_ENABLED'});
        const adminUser=await storeFindUser(administrator.session.user.id)||administrator.session.user;
        if(!(await storeVerifyPassword(adminUser,String(body.currentPassword||''))))return json(res,401,{error:'Mot de passe actuel incorrect.',code:'CURRENT_PASSWORD_INCORRECT'});
        await storeUpdateTotp(target,{totpSecret:null,totpPendingSecret:null,totpEnabled:false,totpConfirmedAt:null,backupCodeHashes:null});
        revokeUserSessions(target.id);
        auditSecurity('two_factor.admin_reset',{actor:actorName(administrator.session.user),targetId:target.id,username:target.username,ip:requestIp(req)});
        const refreshed=await storeFindUser(target.id);
        return json(res,200,{user:publicUser(refreshed||target)});
      }
      if(req.method==='POST'&&action==='activation'){const base=requestBaseUrl(req),result=authVault.issueActivation(id,base),body=await readJson(req);auditSecurity('admin.user.activation_issue',{actor:actorName(administrator.session.user),targetId:id,ip:requestIp(req)});let email=null;const user=await storeFindUser(id);if(body.sendEmail&&user?.email){const composed=await composeAccountEmail({user,type:'activation',language:'fr',link:result.link}),subject=composed.subject;try{email=await smtpService.send({to:user.email,subject,text:composed.text,html:composed.html,language:'fr'});emailTemplates.record({userId:user.id,userName:user.name,userEmail:user.email,type:'activation',status:'sent',templateId:composed.template.id,templateName:composed.localizedTemplate.localizedName,subject,messageId:email.messageId||'',accepted:email.accepted||[],sentBy:administrator.session.user.id,sentByName:administrator.session.user.name});}catch(error){emailTemplates.record({userId:user.id,userName:user.name,userEmail:user.email,type:'activation',status:'failed',templateId:composed.template.id,templateName:composed.localizedTemplate.localizedName,subject,error:error.message,sentBy:administrator.session.user.id,sentByName:administrator.session.user.name});throw error;}}return json(res,200,{...result,email});}
      return json(res,405,{error:'Method not allowed'});
    }catch(error){return json(res,400,{error:error.message});}
  }
  if (pathname === '/api/admin/smtp' && req.method === 'GET') { if(!requireAdmin(req))return json(res,403,{error:'Administrator access required'});return json(res,200,smtpService.public()); }
  if (pathname === '/api/admin/smtp' && req.method === 'PUT') { const administrator=requireAdmin(req);if(!administrator)return json(res,403,{error:'Administrator access required'});try{const saved=smtpService.save(await readJson(req));auditSecurity('admin.smtp.update',{actor:actorName(administrator.session.user),ip:requestIp(req)});return json(res,200,saved);}catch(error){return json(res,400,{error:error.message});} }
  if (pathname === '/api/admin/smtp/test' && req.method === 'POST') { if(!requireAdmin(req))return json(res,403,{error:'Administrator access required'});try{return json(res,200,{success:true,result:await smtpService.test()});}catch(error){return json(res,400,{success:false,error:error.message,code:error.code||'SMTP_TEST_FAILED',hasPassword:smtpService.public().hasPassword});} }
  if (pathname === '/api/process/email' && req.method === 'POST') { const auth=getSession(req); if(!auth?.session?.user)return json(res,401,{error:'Authentication required'}); if(auth.session.user?.role==='readonly')return json(res,403,{error:'Write access required'}); if(!withinPublicRateLimit(req,`process-email:${auth.session.user.id}`,60,60*60*1000))return json(res,429,{error:'Trop d\'envois de courriels. Réessayez plus tard.'}); try{const body=await readJson(req); const to=Array.isArray(body.to)?body.to.join(','):String(body.to||'').trim(); if(!to||!String(body.subject||'').trim())return json(res,400,{error:'to and subject are required'}); auditSecurity('email.process',{actor:actorName(auth.session.user),recipients:String(to).split(',').length,subject:String(body.subject||'').slice(0,80),ip:requestIp(req)});const result=await smtpService.send({to,subject:String(body.subject),text:String(body.text||''),html:String(body.html||''),language:'fr'}); return json(res,200,{ok:true,messageId:result.messageId||'',accepted:result.accepted||[]});}catch(error){return json(res,502,{error:error.message||'Email sending failed'});} }
  if (pathname === '/api/auth/captcha' && req.method === 'GET') {
    if(!withinPublicRateLimit(req,'captcha',40,5*60*1000)){console.warn('[Auth API] CAPTCHA refusé par la limite de débit',{activeChallenges:captchas.size});return json(res,429,{error:'Trop de demandes CAPTCHA.'});}
    const left = crypto.randomInt(2, 10);
    const right = crypto.randomInt(1, 10);
    const operation = crypto.randomInt(0, 2) ? '+' : '−';
    const answer = operation === '+' ? left + right : Math.max(left, right) - Math.min(left, right);
    const displayLeft = operation === '−' ? Math.max(left, right) : left;
    const displayRight = operation === '−' ? Math.min(left, right) : right;
    const id = crypto.randomUUID();
    captchas.set(id, { answer: String(answer), expiresAt: Date.now() + CAPTCHA_TTL_MS });
    console.info('[Auth API] CAPTCHA généré',{activeChallenges:captchas.size,expiresInSeconds:CAPTCHA_TTL_MS/1000});
    return json(res, 200, { id, prompt: `${displayLeft} ${operation} ${displayRight} = ?`, expiresIn: CAPTCHA_TTL_MS / 1000 });
  }

  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const auth = getSession(req);
    if (!auth) return json(res, 401, { authenticated: false });
    return json(res, 200, { authenticated: true, user: publicUser(auth.session.user) });
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    let body;
    try { body = await readJson(req); } catch (_) { return json(res, 400, { error: 'Requête invalide.' }); }
    const username = String(body.username || '').trim().toLowerCase();
    const attemptKey = `${req.socket.remoteAddress || 'unknown'}:${username}`;
    const attempt = loginAttempts.get(attemptKey);
    if (attempt && attempt.lockedUntil > Date.now()) {
      return json(res, 429, { error: 'Trop de tentatives. Réessayez dans une minute.', retryAfter: Math.ceil((attempt.lockedUntil - Date.now()) / 1000) });
    }
    const userAttempt = usernameAttempts.get(username);
    if (userAttempt && userAttempt.lockedUntil > Date.now()) {
      return json(res, 429, { error: 'Trop de tentatives. Réessayez dans quelques minutes.', retryAfter: Math.ceil((userAttempt.lockedUntil - Date.now()) / 1000) });
    }

    const captcha = captchas.get(String(body.captchaId || ''));
    captchas.delete(String(body.captchaId || '')); // CAPTCHA is always single-use.
    if (!captcha || captcha.expiresAt <= Date.now() || String(body.captchaAnswer || '').trim() !== captcha.answer) {
      console.warn('[Auth API] Connexion refusée',{reason:!captcha?'captcha-missing':captcha.expiresAt<=Date.now()?'captcha-expired':'captcha-incorrect'});
      auditSecurity('login.captcha_invalid',{username,ip:requestIp(req),reason:!captcha?'captcha-missing':captcha.expiresAt<=Date.now()?'captcha-expired':'captcha-incorrect'});
      return json(res, 400, { error: 'Le code CAPTCHA est incorrect ou a expiré.', code: 'CAPTCHA_INVALID' });
    }

    const user = await storeVerify(username, String(body.password || ''));
    if (!user) {
      const failures = (attempt && attempt.failures || 0) + 1;
      loginAttempts.set(attemptKey, { failures, lockedUntil: failures >= MAX_LOGIN_ATTEMPTS ? Date.now() + LOCKOUT_MS : 0 });
      const now = Date.now();
      const userState = (!userAttempt || userAttempt.windowResetAt <= now) ? { failures: 0, windowResetAt: now + 15 * 60 * 1000, lockedUntil: 0 } : userAttempt;
      userState.failures += 1;
      if (userState.failures >= 15) userState.lockedUntil = now + 5 * 60 * 1000;
      usernameAttempts.set(username, userState);
      console.warn('[Auth API] Connexion refusée',{reason:'credentials-invalid',failures,locked:failures>=MAX_LOGIN_ATTEMPTS,ip:requestIp(req),username});
      auditSecurity('login.failure',{username,ip:requestIp(req),reason:'credentials-invalid',failures});
      return json(res, 401, { error: 'Identifiant ou mot de passe incorrect.', attemptsRemaining: Math.max(0, MAX_LOGIN_ATTEMPTS - failures) });
    }

    loginAttempts.delete(attemptKey);
    usernameAttempts.delete(username);
    if (totpEnabledFor(user)) {
      pruneTwoFactorChallenges();
      const challengeToken = crypto.randomBytes(32).toString('base64url');
      twoFactorChallenges.set(hashChallengeToken(challengeToken), { userId: user.id, username: user.username, attempts: 0, expiresAt: Date.now() + TWO_FACTOR_CHALLENGE_TTL_MS });
      auditSecurity('login.two_factor_challenge', { username: user.username, role: user.role, ip: requestIp(req) });
      return json(res, 200, { twoFactorRequired: true, challengeToken, expiresIn: TWO_FACTOR_CHALLENGE_TTL_MS / 1000 });
    }
    const token = crypto.randomBytes(32).toString('base64url');
    sessions.set(tokenHash(token), { user: sessionUserCopy(user), expiresAt: Date.now() + SESSION_TTL_MS });
    persistSessions();
    await storeTouchLogin(user);
    setSessionCookie(req, res, token);
    console.info('[Auth API] Connexion acceptée',{role:user.role,activeSessions:sessions.size});
    auditSecurity('login.success',{username:user.username,role:user.role,ip:requestIp(req)});
    return json(res, 200, { authenticated: true, user: publicUser(user) });
  }

  if (pathname === '/api/auth/login/verify-2fa' && req.method === 'POST') {
    let body;
    try { body = await readJson(req); } catch (_) { return json(res, 400, { error: 'Requête invalide.' }); }
    pruneTwoFactorChallenges();
    const key = hashChallengeToken(String(body.challengeToken || ''));
    const challenge = twoFactorChallenges.get(key);
    if (!challenge) {
      auditSecurity('login.two_factor_expired', { ip: requestIp(req) });
      return json(res, 401, { error: 'Session de vérification expirée. Reconnectez-vous.', code: 'TWO_FACTOR_EXPIRED' });
    }
    const user = await storeFindUser(challenge.userId);
    if (!user || !totpEnabledFor(user)) {
      twoFactorChallenges.delete(key);
      return json(res, 401, { error: 'Session de vérification invalide.', code: 'TWO_FACTOR_EXPIRED' });
    }
    const check = await verifyTwoFactorCode(user, String(body.code || ''));
    if (!check.ok) {
      challenge.attempts += 1;
      auditSecurity('login.two_factor_failure', { username: user.username, ip: requestIp(req), attempts: challenge.attempts });
      if (challenge.attempts >= TWO_FACTOR_MAX_ATTEMPTS) {
        twoFactorChallenges.delete(key);
        auditSecurity('login.two_factor_locked', { username: user.username, ip: requestIp(req) });
        return json(res, 429, { error: 'Trop de tentatives. Reconnectez-vous pour réessayer.', code: 'TWO_FACTOR_LOCKED' });
      }
      return json(res, 401, { error: 'Code incorrect.', code: 'TWO_FACTOR_INVALID', attemptsRemaining: TWO_FACTOR_MAX_ATTEMPTS - challenge.attempts });
    }
    if (check.via === 'backup') {
      const remaining = (user.backupCodeHashes || []).filter(item => item !== check.hash);
      try { await storeUpdateTotp(user, { backupCodeHashes: remaining }); } catch (error) { console.warn('[2FA] Consommation du code de secours impossible :', error.message); }
    }
    twoFactorChallenges.delete(key);
    const token = crypto.randomBytes(32).toString('base64url');
    sessions.set(tokenHash(token), { user: sessionUserCopy(user), expiresAt: Date.now() + SESSION_TTL_MS });
    persistSessions();
    await storeTouchLogin(user);
    setSessionCookie(req, res, token);
    console.info('[Auth API] Connexion acceptée après vérification 2FA', { role: user.role, via: check.via });
    auditSecurity('login.two_factor_success', { username: user.username, role: user.role, via: check.via, ip: requestIp(req) });
    return json(res, 200, { authenticated: true, user: publicUser(user) });
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    const auth = getSession(req);
    if (auth && sessions.delete(auth.token)) persistSessions();
    if (auth) auditSecurity('logout',{userId:auth.session.user?.id,username:auth.session.user?.username,ip:requestIp(req)});
    clearSessionCookie(req, res);
    return json(res, 200, { authenticated: false });
  }

  return json(res, 404, { error: 'API endpoint not found' });
}

function servePublicMedia(req,res,pathname){
  if(!['GET','HEAD'].includes(req.method))return json(res,405,{error:'Method not allowed'});
  const match=pathname.match(/^\/media\/public\/(images|files)\/(.+)$/);if(!match)return json(res,404,{error:'Media not found'});
  const area=match[1]==='images'?'publicImages':'publicFiles',allowed=area==='publicImages'?new Set(['.png','.jpg','.jpeg','.webp','.gif','.ico']):new Set(['.pdf','.txt','.csv','.doc','.docx','.xls','.xlsx','.zip','.png','.jpg','.jpeg','.webp']);
  try{const target=storagePaths.safeFile(area,match[2]),extension=path.extname(target).toLowerCase();if(!allowed.has(extension))return json(res,415,{error:'Unsupported public media type'});if(!fs.existsSync(target)||!fs.statSync(target).isFile())return json(res,404,{error:'Media not found'});const rootReal=fs.realpathSync(storagePaths.get(area)),targetReal=fs.realpathSync(target);if(targetReal!==rootReal&&!targetReal.startsWith(`${rootReal}${path.sep}`))return json(res,403,{error:'Invalid media path'});const content=fs.readFileSync(targetReal),type=MIME_TYPES[extension]||'application/octet-stream',disposition=area==='publicFiles'?`attachment; filename="${path.basename(target).replace(/"/g,'')}"`:'inline';res.writeHead(200,{'Content-Type':type,'Content-Length':content.length,'Cache-Control':'public, max-age=3600, stale-while-revalidate=86400','Content-Disposition':disposition,'X-Content-Type-Options':'nosniff'});return res.end(req.method==='HEAD'?undefined:content);}catch(_){return json(res,400,{error:'Invalid media path'});}
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (isSecureRequest(req)) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:; worker-src 'self' blob:");

  let pathname;
  try {
    pathname = decodeURIComponent(req.url.split('?')[0]);
  } catch (_) {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    return res.end('400 Bad Request');
  }
  pathname = normalizeUrlPath(pathname);
  if(pathname.startsWith('/media/public/'))return servePublicMedia(req,res,pathname);
  if (pathname.startsWith(integrationBasePath + '/') || pathname === '/api/integration/endpoints' || pathname === '/api/verification/check' || pathname === '/api/verification' || /^\/verification\/[^/]+\/[^/]+$/.test(pathname)) {
    const corsOrigin=integrationCorsOrigin(req);if(corsOrigin)res.setHeader('Access-Control-Allow-Origin',corsOrigin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');res.setHeader('Access-Control-Allow-Methods','GET, POST, PUT, DELETE, OPTIONS');
    if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
  }
  const stateChanging=!['GET','HEAD','OPTIONS'].includes(req.method||'GET');
  if(pathname.startsWith('/api/')&&stateChanging&&!bearerToken(req)&&!isTrustedBrowserRequest(req))return json(res,403,{error:'Cross-site request rejected',code:'CSRF_REJECTED'});
  if (pathname.startsWith('/api/')) return handleApi(req, res, pathname);
  const qrVerificationMatch = pathname.match(/^\/verification\/([^/]+)\/([^/]+)$/);
  if (qrVerificationMatch && req.method === 'GET') {
    if (!withinPublicRateLimit(req, 'verification-public', 900, 15 * 60 * 1000)) return json(res, 429, { valid: false, resultCode: 0, status: 'falsified', behavior: 'Falsifié', label: 'Document falsifié', message: 'Trop de demandes. Réessayez plus tard.', reason: 'RATE_LIMITED' });
    const qrEvaluation = await evaluateVerification(decodeURIComponent(qrVerificationMatch[1]), decodeURIComponent(qrVerificationMatch[2]));
    return json(res, 200, publicVerificationBody(qrEvaluation, qrVerificationMatch[2]));
  }
  const sensitiveStaticPath=/^\/(?:\.|GED(?:\/|$)|content(?:\/|$)|secure(?:\/|$)|\.runtime(?:\/|$)|src(?:\/|$)|scripts(?:\/|$)|sql(?:\/|$)|tests?(?:\/|$)|e2e(?:\/|$)|docs(?:\/|$)|node_modules(?:\/|$)|auth-vault\.js$|load-env\.js$|smtp-service\.js$|email-template-service\.js$|server\.js$|external-db\.js$|file-content\.js$|storage-paths\.js$|package(?:-lock)?\.json$|.*\.(?:config\.[cm]?[jt]s|env|log|sql)$)/i;
  if (sensitiveStaticPath.test(pathname)) { res.writeHead(404,{'Content-Type':'text/plain'});return res.end('404 File Not Found'); }
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end();
  }

  const requested = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const absolutePath = path.resolve(STATIC_ROOT, requested);
  if (!absolutePath.startsWith(`${path.resolve(STATIC_ROOT)}${path.sep}`) && absolutePath !== path.resolve(STATIC_ROOT, 'index.html')) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    return res.end('403 Forbidden');
  }

  fs.stat(absolutePath, (err, stats) => {
    let target = absolutePath;
    if (err || !stats.isFile()) {
      if (!path.extname(requested)) target = path.join(STATIC_ROOT, 'index.html');
      else { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('404 File Not Found'); }
    }
    fs.readFile(target, (readErr, content) => {
      if (readErr) { res.writeHead(500, { 'Content-Type': 'text/plain' }); return res.end('500 Internal Server Error'); }
      const ext = path.extname(target).toLowerCase();
      const basename = path.basename(target);
      const etag = `"${crypto.createHash('sha256').update(content).digest('base64url').slice(0, 24)}"`;
      const isHashedAsset = pathname.startsWith('/assets/') && /-[A-Za-z0-9_-]{8,}\.[^.]+$/.test(basename);
      const isRevalidated = basename === 'sw.js' || basename === 'index.html' || basename === 'manifest.json';
      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', isHashedAsset
        ? 'public, max-age=31536000, immutable'
        : isRevalidated ? 'no-cache' : 'public, max-age=3600, stale-while-revalidate=86400');
      if (basename === 'sw.js') res.setHeader('Service-Worker-Allowed', '/');
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304);
        return res.end();
      }

      const type = MIME_TYPES[ext] || 'application/octet-stream';
      const compressible = /^(text\/|application\/(javascript|json|manifest\+json)|image\/svg\+xml)/.test(type);
      const accepted = String(req.headers['accept-encoding'] || '');
      let payload = content;
      if (compressible && content.length > 1024 && accepted.includes('br')) {
        payload = zlib.brotliCompressSync(content, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } });
        res.setHeader('Content-Encoding', 'br');
        res.setHeader('Vary', 'Accept-Encoding');
      } else if (compressible && content.length > 1024 && accepted.includes('gzip')) {
        payload = zlib.gzipSync(content, { level: 6 });
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
      }
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': payload.length });
      res.end(req.method === 'HEAD' ? undefined : payload);
    });
  });
});

setInterval(() => {
  const now = Date.now();
  const sessionCountBeforeCleanup = sessions.size;
  for (const [key, value] of sessions) if (value.expiresAt <= now) sessions.delete(key);
  if (sessions.size !== sessionCountBeforeCleanup) persistSessions();
  for (const [key, value] of captchas) if (value.expiresAt <= now) captchas.delete(key);
  for (const [key, value] of loginAttempts) if (value.lockedUntil && value.lockedUntil <= now) loginAttempts.delete(key);
  for (const [key, value] of usernameAttempts) if (value.lockedUntil <= now && value.windowResetAt <= now) usernameAttempts.delete(key);
  for (const [key, value] of publicRequestLimits) if (value.resetAt <= now) publicRequestLimits.delete(key);
}, 60 * 1000).unref();

server.listen(PORT, HOST, () => {
  console.log(`[SARI Système] Secure ERP server listening on http://${HOST}:${PORT}`);
  console.log(`[Assets] Serving ${STATIC_ROOT} with ETag + Brotli/gzip caching`);
  console.log(`[Auth] Base des comptes : ${authVault.file} (${authVault.list().length} comptes, démos ${authVault.settings().demoAccountsEnabled ? 'activés' : 'désactivés'})`);
  mysqlUsersEnabled().then(async (enabled) => {
    if (!enabled) return;
    for (const [, session] of sessions) {
      const fresh = await externalDB.findMysqlUser(session.user?.id).catch(() => null);
      if (fresh) session.user = fresh;
    }
    console.log(`[Auth] Connexions MySQL actives : table \`users\` (${(await externalDB.listMysqlUsers().catch(() => [])).length} comptes) — comptes du coffre fichier toujours acceptés en repli.`);
  }).catch((error) => console.warn('[Auth] Initialisation MySQL users échouée :', error.message));
  console.log('[Auth] CAPTCHA, scrypt passwords, secure sessions and role-based access enabled');
});

async function shutdown(signal) {
  console.log(`[SARI Système] ${signal} received; draining database pools...`);
  server.close(async () => {
    try { await externalDB.close(); } finally { process.exit(0); }
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));
