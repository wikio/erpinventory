'use strict';

const fs = require('fs');
const path = require('path');
const { hashPassword } = require('./auth-vault');
const { resolveRuntimeFile } = require('./storage-paths');

// --- Comptes de connexion MySQL (table `users`) : mapping ligne <-> utilisateur du coffre ---
function parseJsonArray(value) {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  try { const parsed = typeof value === 'string' ? JSON.parse(value) : value; return Array.isArray(parsed) ? parsed : []; } catch (_) { return []; }
}
function mysqlUserRowToVaultUser(row) {
  if (!row) return null;
  return {
    id: row.legacy_uid || `usr-mysql-${row.id}`,
    mysqlId: Number(row.id),
    username: row.username,
    name: row.display_name || row.username,
    email: row.email || '',
    description: row.description || '',
    role: row.role || 'readonly',
    employeeId: row.employee_id || '',
    permissionOverrides: parseJsonArray(row.permission_overrides),
    isDemo: Boolean(row.is_demo),
    totpSecret: row.totp_secret || undefined,
    totpPendingSecret: row.totp_pending_secret || undefined,
    totpEnabled: row.totp_enabled === 1 || row.totp_enabled === true,
    totpConfirmedAt: row.totp_confirmed_at ? new Date(row.totp_confirmed_at).toISOString() : undefined,
    backupCodeHashes: parseJsonArray(row.backup_code_hashes),
    isActive: row.is_active === null || row.is_active === undefined ? true : Boolean(row.is_active),
    activationRequired: Boolean(row.activation_required),
    salt: row.password_salt || '',
    hash: row.password_hash || '',
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
    lastLoginAt: row.last_login_at || null,
  };
}
function mysqlCellText(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  return String(value).trim();
}
function mysqlTextEqual(left, right, caseInsensitive = false) {
  const a = mysqlCellText(left), b = mysqlCellText(right);
  return caseInsensitive ? a.toLowerCase() === b.toLowerCase() : a === b;
}
function mysqlUserMismatchCount(mapped, expected) {
  if (!mapped || !expected) return 99;
  let mismatches = 0;
  if (!mysqlTextEqual(mapped.id, expected.legacyUid, true)) mismatches += 1;
  if (!mysqlTextEqual(mapped.username, expected.username, true)) mismatches += 1;
  if (!mysqlTextEqual(mapped.name, expected.name)) mismatches += 1;
  if (!mysqlTextEqual(mapped.email, expected.email, true)) mismatches += 1;
  if (!mysqlTextEqual(mapped.description, expected.description)) mismatches += 1;
  if (!mysqlTextEqual(mapped.role, expected.role, true)) mismatches += 1;
  if (!mysqlTextEqual(mapped.employeeId, expected.employeeId)) mismatches += 1;
  if (JSON.stringify(mapped.permissionOverrides || []) !== JSON.stringify(expected.permissionOverrides || [])) mismatches += 1;
  if (Boolean(mapped.isDemo) !== Boolean(expected.isDemo)) mismatches += 1;
  if (Boolean(mapped.isActive) !== Boolean(expected.isActive)) mismatches += 1;
  if (Boolean(mapped.activationRequired) !== Boolean(expected.activationRequired)) mismatches += 1;
  if (!mysqlTextEqual(mapped.hash, expected.hash)) mismatches += 1;
  if (!mysqlTextEqual(mapped.salt, expected.salt)) mismatches += 1;
  return mismatches;
}
function shiftedMysqlUserScore(row, expected) {
  // Signature d'une ligne écrite avec un décalage d'une colonne (capture réelle) :
  // legacy_uid∈username, username∈display_name, nom∈password_hash, courriel∈role,
  // hash∈last_login_at, sel∈created_at, rôle∈updated_at.
  const pairs = [
    [row?.username, expected.legacyUid, true],
    [row?.display_name, expected.username, true],
    [row?.password_hash, expected.name, false],
    [row?.role, expected.email, true],
    [row?.last_login_at, expected.hash, false],
    [row?.created_at, expected.salt, false],
    [row?.updated_at, expected.role, true],
  ];
  const matches = pairs.map(([left, right, insensitive]) => {
    const a = mysqlCellText(left), b = mysqlCellText(right);
    return Boolean(a && b && mysqlTextEqual(a, b, insensitive));
  });
  // Exiger au moins un marqueur d'identité (legacy_uid/username/nom) évite les
  // faux positifs sur les seules paires hash/sel, p. ex. identifiants clonés.
  if (!matches.slice(0, 3).some(Boolean)) return 0;
  return matches.reduce((score, matched) => score + (matched ? 1 : 0), 0);
}

const STORE_TABLES = Object.freeze({
  products: 'products', warehouses: 'warehouses', suppliers: 'suppliers', shipments: 'shipments',
  tenders: 'tenders', customers: 'customers', orders: 'orders', notifications: 'notifications',
  settings: 'app_settings', auditLogs: 'audit_logs', checklistItems: 'checklist_items',
  checklistTemplates: 'checklist_templates', documents: 'ged_documents', employees: 'employees',
  missions: 'missions', jobPostings: 'job_postings', candidates: 'candidates', tasks: 'tasks',
  taskStages: 'task_stages', roles: 'roles', documentTemplates: 'document_templates',
  vatRates: 'vat_rates', documentCodes: 'document_codes', sequenceCounters: 'sequence_counters',
  conversations: 'conversations', messages: 'messages', careerRecords: 'career_records',
  purchaseDocuments: 'purchase_documents', documentLinks: 'document_links',
  paymentMethods: 'payment_methods', banks: 'banks', bankAccounts: 'bank_accounts', coupons: 'coupons',
  referrals: 'referrals', taxRecords: 'tax_records', g50Payments: 'g50_payments', attendance: 'attendance',
  performanceRecords: 'performance_records', salaryHistory: 'salary_history', taskHistory: 'task_history',
  clientTypes: 'client_types', supplierTypes: 'supplier_types', bankTypes: 'bank_types', companyTypes: 'company_types',
  countries: 'countries', productCategories: 'product_categories', salesStages: 'sales_stages',
  productLots: 'product_lots', stockMovements: 'stock_movements', inventoryCounts: 'inventory_counts',
  importProfiles: 'import_profiles', apiTokens: 'api_tokens', apiEndpoints: 'api_endpoints',
  logisticsStatuses: 'logistics_statuses', incoterms: 'incoterms',
  paymentTransactions: 'payment_transactions', reportAnnotations: 'report_annotations',
  entityTranslations: 'entity_translations', translationTexts: 'translation_texts',
  gedCategories: 'ged_categories', gedModules: 'ged_modules', gedTags: 'ged_tags', gedTypes: 'ged_types',
  configurableOptions: 'configurable_options', userProfiles: 'user_profiles',
  barcodeLabelSettings: 'barcode_label_settings',
  cnasDeclarations: 'cnas_declarations', cnasPayments: 'cnas_payments',
  casnosDeclarations: 'casnos_declarations', casnosPayments: 'casnos_payments',
  cnasDeclarationHistory: 'cnas_declaration_history', casnosDeclarationHistory: 'casnos_declaration_history',
  shareholders: 'shareholders', shareholderHistory: 'shareholder_history', companyRegisters: 'company_registers',
  socialAccounts: 'social_accounts', companyMinutes: 'company_minutes', tradeRegisters: 'trade_registers',
  tradeRegisterHistory: 'trade_register_history', commerceRequests: 'commerce_requests', payslips: 'payslips',
  leaveTypes: 'leave_types', publicHolidays: 'public_holidays', leaveRequests: 'leave_requests',
  workedHolidays: 'worked_holidays', paymentTypes: 'payment_types',
  employmentContracts: 'employment_contracts', ruleAcceptances: 'rule_acceptances',
  conflictDeclarations: 'conflict_declarations', workRules: 'work_rules',
  occasionalWorkers: 'occasional_workers', workerAssignments: 'worker_assignments', onboardingStates: 'onboarding_states',
  positionFunctions: 'position_functions', workCertificates: 'work_certificates', certificateTemplates: 'certificate_templates',
  contractTemplates: 'contract_templates', conflictDeclarationTemplates: 'conflict_declaration_templates', jobPositions: 'job_positions'
});

const FOREIGN_TABLES = Object.freeze({
  warehouse_id: 'warehouses', supplier_id: 'suppliers', customer_id: 'customers', product_id: 'products',
  lot_id: 'product_lots', bank_id: 'banks', bank_account_id: 'bank_accounts', vat_rate_id: 'vat_rates',
  tender_id: 'tenders', linked_tender_id: 'tenders', job_posting_id: 'job_postings', employee_id: 'employees',
  assignee_id: 'employees', stage_id: 'task_stages', template_id: 'checklist_templates',
  tax_record_id: 'tax_records', conversation_id: 'conversations', user_id: 'users', sender_user_id: 'users',
  shareholder_id: 'shareholders', trade_register_id: 'trade_registers', salary_history_id: 'salary_history', cnas_declaration_id: 'cnas_declarations', document_template_id: 'document_templates',
  payment_type_id: 'payment_types', rc_id: 'trade_registers'
});

const SOURCE_ALIASES = Object.freeze({
  user_name: ['user', 'userName'], user_role: ['role', 'userRole'], is_read: ['isRead'],
  legacy_uid: ['id'], display_order: ['order'], option_value: ['value'], sort_order: ['order', 'sortOrder'], name_json: ['name', 'nameI18n', 'label'], label_json: ['label'], items_json: ['items'],
  document_code: ['documentCode', 'code'], period_key: ['periodKey'], counter_value: ['counterValue', 'value'],
  discount_value: ['discountValue', 'value'], effective_date: ['effectiveDate', 'validFrom'], expiration_date: ['expirationDate', 'validTo'],
  lines_json: ['lines'], documents_json: ['documents'], tasks_json: ['tasks'], workflow_history_json: ['workflowHistory'], objectives_json: ['objectives'],
  prerequisites_json: ['prerequisites'], custom_translations_json: ['customTranslations'],
  sub_type_options_json: ['subTypeOptions'], designation_i18n_json: ['designationI18n'], participant_user_ids_json: ['participantUserIds'],
  read_by_user_ids_json: ['readBy', 'readByUserIds'], linked_product_ids_json: ['linkedProductIds'],
  linked_sales_ids_json: ['linkedSalesDocumentIds', 'linkedSalesIds'], client_ids_json: ['clientIds'],
  endpoint_json: ['endpoints'], permissions_json: ['permissions'], overrides_json: ['overrides'],
  metadata_json: ['metadata'], versions_json: ['versions'], elements_json: ['elements'],
  links_json: ['links'], tags_json: ['tags'], attachments_json: ['attachments'],
  employee_entries_json: ['employeeEntries'], shareholder_entries_json: ['shareholderEntries'],
  related_invoice_ids_json: ['relatedInvoiceIds'], register_ids_json: ['registerIds'], participants_json: ['participants'],
  shareholder_ids_json: ['shareholderIds'], resolutions_json: ['resolutions'], snapshot_json: ['snapshot'],
  legal_notes_json: ['legalNotesI18n'], content_json: ['contentI18n'], title_json: ['titleI18n'],
  blocked_modules_json: ['blockedModules'], exempt_roles_json: ['exemptRoles'],
  leave_adjustments_json: ['leaveAdjustments'], worked_holidays_json: ['workedHolidays'], signature_json: ['signature'],
  payment_type_id: ['paymentTypeId'], rc_id: ['rcId'],
  declaration_uid: ['declarationId'], pv_type: ['pvType'], request_type: ['requestType'],
  template_html: ['templateHtml'], template_html_i18n_json: ['templateHtmlI18n'], document_template_id: ['templateId'],
  type: ['type','documentType'], file_name: ['fileName','name'], file_size: ['fileSize','size'], expires_at: ['expiresAt','expirationDate']
});

function snakeToCamel(value) {
  return value.replace(/_([a-z0-9])/g, (_, letter) => letter.toUpperCase());
}

function sourceValue(record, column) {
  for (const key of SOURCE_ALIASES[column] || []) if (record[key] !== undefined) return record[key];
  const direct = snakeToCamel(column);
  if (record[direct] !== undefined) return record[direct];
  if (column.endsWith('_json')) {
    const base = snakeToCamel(column.slice(0, -5));
    if (record[base] !== undefined) return record[base];
  }
  return undefined;
}

function relationalSourceValue(table, record, column) {
  let value = sourceValue(record, column);
  if (table === 'sequence_counters') {
    if (column === 'document_code') value = record.documentCode || record.code || String(record.id || '').split(':')[0];
    if (column === 'period_key') value = record.periodKey || String(record.id || '').split(':').slice(1).join(':') || 'all';
    if (column === 'counter_value') value = Number(record.counterValue ?? record.value ?? 0);
  }
  if (table === 'coupons') {
    if (column === 'name_json' && (value === undefined || typeof value === 'string')) {
      const label = value || record.label || record.code || 'Coupon'; value = { fr: label, ar: label, en: label };
    }
    if (column === 'discount_expression' && value === undefined) value = record.discountExpression || (record.discountType === 'percentage' ? `${record.value || 0}%` : String(record.value || 0));
    if (column === 'discount_value') value = Number(record.discountValue ?? record.value ?? 0);
    if (column === 'effective_date') value = record.effectiveDate || record.validFrom || new Date().toISOString().slice(0,10);
    if (column === 'expiration_date') value = record.expirationDate || record.validTo || '2099-12-31';
  }
  if (table === 'roles') {
    if (column === 'code') value = record.code || record.id;
    if (column === 'name') value = record.name || record.code || record.id;
    if (column === 'permissions_json') value = record.permissions || [];
  }
  return value;
}

function databaseValue(value, column) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return value === '' ? null : value;
  if (['json','jsonb'].includes(column.dataType) || column.name.endsWith('_json')) return JSON.stringify(value);
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'object') return JSON.stringify(value);
  return value;
}

function withTimeout(promise, timeoutMs, label = 'Operation') {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`${label} interrompue après ${Math.round(timeoutMs / 1000)} secondes.`);
      error.code = 'ETIMEDOUT';
      reject(error);
    }, timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function connectionError(error, config = {}) {
  const code = String(error?.code || error?.name || 'CONNECTION_ERROR');
  const messages = {
    ENOTFOUND: 'Hôte introuvable. Vérifiez le nom DNS ou l’adresse du serveur.',
    EAI_AGAIN: 'Résolution DNS temporairement indisponible.',
    ECONNREFUSED: 'Connexion refusée. Vérifiez le port, le pare-feu et que le service est démarré.',
    ETIMEDOUT: 'Délai de connexion dépassé. Vérifiez le réseau, le pare-feu et la liste blanche.',
    ESOCKETTIMEDOUT: 'Délai de connexion dépassé.',
    ER_ACCESS_DENIED_ERROR: 'Identifiant ou mot de passe MySQL incorrect.',
    ER_BAD_DB_ERROR: 'La base MySQL demandée n’existe pas.',
    '28P01': 'Identifiant ou mot de passe PostgreSQL incorrect.',
    '3D000': 'La base PostgreSQL demandée n’existe pas.',
    MongoServerSelectionError: 'Aucun serveur MongoDB joignable dans le délai imparti.',
    MongoServerError: 'MongoDB a refusé la connexion ou l’opération.'
  };
  const detail = messages[code] || error?.message || 'Échec de connexion inconnu.';
  const wrapped = new Error(`${detail}${error?.message && detail !== error.message ? ` Détail: ${error.message}` : ''}`);
  wrapped.code = code;
  wrapped.driver = config.type;
  wrapped.target = config.host ? `${config.host}:${config.port}` : '';
  wrapped.hint = messages[code] || '';
  return wrapped;
}

class ExternalDatabaseManager {
  constructor(root, runtimeRoot = path.join(root, '.runtime')) {
    this.root = root;
    this.runtime = runtimeRoot;
    this.configFile = resolveRuntimeFile(root, runtimeRoot, 'SARI_EXTERNAL_DB_CONFIG_FILE', 'external-db.json');
    this.diagnosticsFile = resolveRuntimeFile(root, runtimeRoot, 'SARI_EXTERNAL_DB_LOG_FILE', 'sync-diagnostics.log');
    this._diagnosticsDirReady = false;
    this.config = this.load();
    this.mysqlPools = new Map();
    this.pgPools = new Map();
    this.mongoClient = null;
    this.columns = new Map();
    this.sessionSecrets = new Map();
    this.diagnostics = [];
    this.diagnosticSequence = 0;
  }

  log(level, event, message, details = {}) {
    const entry = { id: ++this.diagnosticSequence, timestamp: new Date().toISOString(), level, event, message, details };
    this.diagnostics.push(entry);
    if (this.diagnostics.length > 500) this.diagnostics.splice(0, this.diagnostics.length - 500);
    // Persistent copy on disk (one JSON object per line, rotated at 5 MB):
    // the in-memory ring above is lost on server restart, this file is the
    // durable audit trail of every migration batch and record failure.
    try {
      if (!this._diagnosticsDirReady) { fs.mkdirSync(path.dirname(this.diagnosticsFile), { recursive: true }); this._diagnosticsDirReady = true; }
      try { if (fs.statSync(this.diagnosticsFile).size > 5 * 1024 * 1024) fs.renameSync(this.diagnosticsFile, `${this.diagnosticsFile}.1`); } catch (_) {}
      fs.appendFileSync(this.diagnosticsFile, JSON.stringify(entry) + '\n');
    } catch (_) { /* logging must never break synchronization */ }
    return entry;
  }

  diagnosticLog(since = 0) { return this.diagnostics.filter(entry => entry.id > Number(since || 0)); }
  clearDiagnostics() { this.diagnostics.length = 0; return { cleared: true }; }

  load() {
    try {
      const value = JSON.parse(fs.readFileSync(this.configFile, 'utf8'));
      delete value.password;
      return value;
    } catch (_) {
      return { type: process.env.SARI_DB_TYPE || 'indexeddb', active: process.env.SARI_DB_ACTIVE === 'true' };
    }
  }

  save(config) {
    fs.mkdirSync(path.dirname(this.configFile), { recursive: true });
    const safe = { ...config };
    delete safe.password;
    fs.writeFileSync(this.configFile, JSON.stringify(safe, null, 2), { mode: 0o600 });
    this.config = safe;
  }

  secret(name, fallback = '') {
    return String(process.env[name] || fallback);
  }

  effectiveConfig(input = {}, { transientSecret = false } = {}) {
    const current = this.config || {};
    const type = String(input.type || process.env.SARI_DB_TYPE || current.type || '').toLowerCase();
    const ports = { mysql: 3306, postgresql: 5432, mongodb: 27017 };
    if (!['mysql', 'postgresql', 'mongodb'].includes(type)) throw Error('Unsupported database type');
    const config = {
      type,
      host: String(input.host || process.env.SARI_DB_HOST || current.host || '').trim(),
      port: Number(input.port || process.env.SARI_DB_PORT || current.port || ports[type]),
      database: String(input.database || process.env.SARI_DB_NAME || current.database || '').trim(),
      username: String(input.username || process.env.SARI_DB_USER || current.username || '').trim(),
      password: this.secret('SARI_DB_PASSWORD', (transientSecret ? input.password : '') || this.sessionSecrets.get(type) || ''),
      ssl: input.ssl === undefined ? Boolean(current.ssl || process.env.SARI_DB_SSL === 'true') : Boolean(input.ssl),
      active: input.active === undefined ? Boolean(current.active) : Boolean(input.active),
      poolSize: Number(process.env.SARI_DB_POOL_SIZE || input.poolSize || current.poolSize || 10),
      updatedAt: new Date().toISOString()
    };
    if (!config.host || !config.database) throw Error('Database host and name are required');
    if (config.active && !config.password && (type !== 'mongodb' || config.username)) {
      const error=Error('Un mot de passe est requis pour activer cette connexion. Saisissez-le ou définissez SARI_DB_PASSWORD; il ne sera jamais écrit dans .runtime.');
      error.code='DB_SECRET_REQUIRED';throw error;
    }
    return config;
  }

  publicConfig() {
    const c = this.config || {},type=process.env.SARI_DB_TYPE || c.type || 'indexeddb',username=process.env.SARI_DB_USER || c.username || '',hasPassword=Boolean(process.env.SARI_DB_PASSWORD || this.sessionSecrets.get(type)),requestedActive=Boolean(c.active || process.env.SARI_DB_ACTIVE === 'true'),credentialsRequired=type!=='mongodb'||Boolean(username),credentialsReady=!credentialsRequired||hasPassword;
    return {
      configured: Boolean((process.env.SARI_DB_HOST || c.host) && (process.env.SARI_DB_NAME || c.database)),
      type,
      host: process.env.SARI_DB_HOST || c.host || '', port: process.env.SARI_DB_PORT || c.port || '',
      database: process.env.SARI_DB_NAME || c.database || '', username,
      ssl: Boolean(c.ssl || process.env.SARI_DB_SSL === 'true'), poolSize: Number(c.poolSize || process.env.SARI_DB_POOL_SIZE || 10),
      active: requestedActive&&credentialsReady,requestedActive,credentialsReady,
      hasPassword,
      credentialError:requestedActive&&!credentialsReady?'DB_SECRET_REQUIRED':'',
      secretsSource: process.env.SARI_DB_PASSWORD ? 'environment' : this.sessionSecrets.get(type) ? 'server-memory' : 'none',
      pooled: true, normalized: true,
      readReplicaConfigured: Boolean(process.env.SARI_DB_REPLICA_HOST), updatedAt: c.updatedAt || null
    };
  }

  async test(input = {}) {
    const config = this.effectiveConfig(input, { transientSecret: true });
    const started = Date.now(), target = `${config.host}:${config.port}/${config.database}`, timeoutMs = Number(process.env.SARI_DB_TEST_TIMEOUT_MS || 12000);
    this.log('info', 'connection.attempt', `Test ${config.type} vers ${target}`, { type: config.type, host: config.host, port: config.port, database: config.database, username: config.username, ssl: config.ssl, timeoutMs });
    try {
      const probe = async () => {
        let serverVersion = '';
        if (config.type === 'mysql') {
          this.log('info', 'connection.step', 'Chargement du pilote MySQL et ouverture du socket.', { target });
          const mysql = require('mysql2/promise');
          const connection = await mysql.createConnection(this.mysqlOptions(config));
          try { const [rows] = await connection.execute('SELECT VERSION() AS version, DATABASE() AS databaseName'); serverVersion = rows[0]?.version || ''; }
          finally { await connection.end().catch(() => {}); }
        } else if (config.type === 'postgresql') {
          this.log('info', 'connection.step', 'Chargement du pilote PostgreSQL et négociation de session.', { target });
          const { Client } = require('pg'), connection = new Client(this.pgOptions(config));
          try { await connection.connect(); const result = await connection.query('SELECT version() AS version, current_database() AS "databaseName"'); serverVersion = result.rows[0]?.version || ''; }
          finally { await connection.end().catch(() => {}); }
        } else {
          this.log('info', 'connection.step', 'Sélection du serveur MongoDB et commande ping.', { target });
          const { MongoClient } = require('mongodb'), client = new MongoClient(this.mongoUri(config), { serverSelectionTimeoutMS: Math.min(timeoutMs - 1000, 10000), connectTimeoutMS: Math.min(timeoutMs - 1000, 10000), socketTimeoutMS: Math.min(timeoutMs - 1000, 10000) });
          try { await client.connect(); await client.db(config.database).command({ ping: 1 }); try { const build = await client.db(config.database).admin().command({ buildInfo: 1 }); serverVersion = build.version || ''; } catch (_) { serverVersion = 'MongoDB (version non autorisée)'; } }
          finally { await client.close().catch(() => {}); }
        }
        return serverVersion;
      };
      const serverVersion = await withTimeout(probe(), timeoutMs, `Test ${config.type}`);
      const result = { success: true, type: config.type, target, database: config.database, latencyMs: Date.now() - started, message: `Connexion ${config.type} réussie`, serverVersion, pooled: true };
      this.log('success', 'connection.success', result.message, { target, latencyMs: result.latencyMs, serverVersion });
      return result;
    } catch (error) {
      const normalized = connectionError(error, config);
      this.log('error', 'connection.failure', normalized.message, { type: config.type, target, code: normalized.code, hint: normalized.hint, latencyMs: Date.now() - started });
      throw normalized;
    }
  }

  async configure(input) {
    const config = this.effectiveConfig(input, { transientSecret: true });
    await this.test(input);
    const { password, ...safe } = config;
    await this.close();
    if (password) this.sessionSecrets.set(config.type, password);
    this.save(safe);
    this.log('success', 'configuration.saved', `Configuration ${config.type} activée pour ${config.host}:${config.port}.`, { type: config.type, active: config.active, secretsSource: password ? 'server-memory' : 'environment' });
    return this.publicConfig();
  }

  mysqlOptions(config, replica = false) {
    const prefix = replica ? 'SARI_DB_REPLICA_' : 'SARI_DB_';
    return {
      host: this.secret(`${prefix}HOST`, config.host), port: Number(this.secret(`${prefix}PORT`, config.port)),
      database: this.secret(`${prefix}NAME`, config.database), user: this.secret(`${prefix}USER`, config.username),
      password: this.secret(`${prefix}PASSWORD`, config.password),
      ssl: config.ssl ? { rejectUnauthorized: process.env.SARI_DB_SSL_REJECT_UNAUTHORIZED !== 'false' } : undefined,
      connectTimeout: 7000, enableKeepAlive: true, keepAliveInitialDelay: 0,
      charset: 'utf8mb4', timezone: 'Z'
    };
  }

  pgOptions(config, replica = false) {
    const prefix = replica ? 'SARI_DB_REPLICA_' : 'SARI_DB_';
    return {
      host: this.secret(`${prefix}HOST`, config.host), port: Number(this.secret(`${prefix}PORT`, config.port)),
      database: this.secret(`${prefix}NAME`, config.database), user: this.secret(`${prefix}USER`, config.username),
      password: this.secret(`${prefix}PASSWORD`, config.password),
      ssl: config.ssl ? { rejectUnauthorized: process.env.SARI_DB_SSL_REJECT_UNAUTHORIZED !== 'false' } : false,
      connectionTimeoutMillis: 7000, max: config.poolSize, idleTimeoutMillis: 30000
    };
  }

  mongoUri(config) {
    const auth = config.username ? `${encodeURIComponent(config.username)}:${encodeURIComponent(config.password)}@` : '';
    return `mongodb://${auth}${config.host}:${config.port}/${encodeURIComponent(config.database)}`;
  }

  getMySqlPool(readOnly = false) {
    const config = this.effectiveConfig();
    const replica = readOnly && Boolean(process.env.SARI_DB_REPLICA_HOST);
    const key = replica ? 'replica' : 'primary';
    if (!this.mysqlPools.has(key)) {
      const mysql = require('mysql2/promise');
      this.mysqlPools.set(key, mysql.createPool({
        ...this.mysqlOptions(config, replica), waitForConnections: true,
        connectionLimit: config.poolSize, maxIdle: config.poolSize, idleTimeout: 60000, queueLimit: 0
      }));
    }
    return this.mysqlPools.get(key);
  }

  getPgPool(readOnly = false) {
    const config = this.effectiveConfig();
    const replica = readOnly && Boolean(process.env.SARI_DB_REPLICA_HOST);
    const key = replica ? 'replica' : 'primary';
    if (!this.pgPools.has(key)) {
      const { Pool } = require('pg');
      this.pgPools.set(key, new Pool(this.pgOptions(config, replica)));
    }
    return this.pgPools.get(key);
  }

  async getMongo() {
    if (!this.mongoClient) {
      const config = this.effectiveConfig();
      const { MongoClient } = require('mongodb');
      this.mongoClient = new MongoClient(this.mongoUri(config), { maxPoolSize: config.poolSize, minPoolSize: 1 });
      await this.mongoClient.connect();
    }
    return this.mongoClient;
  }

  tableFor(storeName) {
    const table = STORE_TABLES[storeName];
    if (!table) throw Error(`Store "${storeName}" has no normalized repository mapping`);
    return table;
  }

  async mysqlColumns(connection, table) {
    const key = `mysql:${table}`;
    if (this.columns.has(key)) return this.columns.get(key);
    const [rows] = await connection.execute(
      'SELECT COLUMN_NAME AS name, DATA_TYPE AS dataType, IS_NULLABLE AS nullable, COLUMN_DEFAULT AS defaultValue FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
      [table]
    );
    if (!rows.length) throw Error(`Normalized table "${table}" is missing. Run npm run db:migrate before importing IndexedDB data.`);
    this.columns.set(key, rows);
    return rows;
  }

  async ensurePostgresTable(client, table) {
    const result = await client.query('SELECT column_name AS name, data_type AS "dataType" FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1', [table]);
    if (!result.rows.length) {
      await client.query(`CREATE TABLE IF NOT EXISTS "${table}" (id BIGINT PRIMARY KEY, legacy_uid TEXT UNIQUE, reference_code TEXT, payload_json JSONB NOT NULL DEFAULT '{}'::jsonb, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      this.log('info', 'migration.schema.created', `Table PostgreSQL ${table} créée avec l’enveloppe JSONB par entité.`, { table });
      const refreshed = await client.query('SELECT column_name AS name, data_type AS "dataType" FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1', [table]);
      return refreshed.rows;
    }
    return result.rows;
  }

  async pgColumns(client, table) {
    const key = `postgresql:${table}`;
    if (this.columns.has(key)) return this.columns.get(key);
    const columns = await this.ensurePostgresTable(client, table);
    this.columns.set(key, columns);
    return columns;
  }

  async resolvePostgresForeignId(client, columnName, value) {
    if (value === undefined || value === null || value === '') return value;
    if (Number.isInteger(Number(value)) && String(value).trim() !== '') return Number(value);
    const target = FOREIGN_TABLES[columnName];
    if (!target) return value;
    const columns = await this.pgColumns(client, target);
    const searchable = ['legacy_uid', 'reference_code', 'username', 'code', 'sku', 'barcode'].filter(name => columns.some(column => column.name === name));
    if (!searchable.length) return null;
    const values = searchable.map(name => target==='users'&&name==='username'?String(value).replace(/^usr-/,''):String(value));
    const query = `SELECT id FROM "${target}" WHERE ${searchable.map((name,index) => `"${name}" = $${index+1}`).join(' OR ')} LIMIT 1`;
    const result = await client.query(query, values);
    return result.rows[0]?.id ?? null;
  }

  async postgresRecord(client, table, record, metadata) {
    const names = [], values = [];
    for (const column of metadata) {
      let value;
      if (column.name === 'id') value = Number(record.numericId);
      else if (column.name === 'payload_json') value = record;
      else value = relationalSourceValue(table, record, column.name);
      if (value === undefined || column.name === 'updated_at') continue;
      if (column.name.endsWith('_id')) value = await this.resolvePostgresForeignId(client, column.name, value);
      value = databaseValue(value, column);
      names.push(column.name); values.push(value);
    }
    if (!Number.isInteger(Number(record.numericId)) || Number(record.numericId) < 1) throw Error('numericId is required for normalized migration');
    const referenceIndex=names.indexOf('reference_code');
    if(referenceIndex>=0&&values[referenceIndex])await client.query(`UPDATE "${table}" SET reference_code='__SARI_RESEQ__'||id::text||'_'||EXTRACT(EPOCH FROM NOW())::bigint::text WHERE reference_code=$1 AND id<>$2`,[values[referenceIndex],Number(record.numericId)]);
    const placeholders = values.map((_, index) => `$${index + 1}`).join(',');
    const updates = names.filter(name => name !== 'id').map(name => `"${name}"=EXCLUDED."${name}"`).join(',');
    await client.query(`INSERT INTO "${table}" (${names.map(name => `"${name}"`).join(',')}) VALUES (${placeholders}) ON CONFLICT (id) DO UPDATE SET ${updates || 'id=EXCLUDED.id'}`, values);
  }

  async resolveMySqlForeignId(connection, columnName, value) {
    if (value === undefined || value === null || value === '') return value;
    if (Number.isInteger(Number(value)) && String(value).trim() !== '') return Number(value);
    const target = FOREIGN_TABLES[columnName];
    if (!target) return value;
    const columns = await this.mysqlColumns(connection, target);
    const searchable = ['legacy_uid', 'reference_code', 'username', 'code', 'sku', 'barcode'].filter((name) => columns.some((column) => column.name === name));
    if (!searchable.length) return null;
    const [rows] = await connection.execute(
      `SELECT id FROM \`${target}\` WHERE ${searchable.map((name) => `\`${name}\` = ?`).join(' OR ')} LIMIT 1`,
      searchable.map(name => target==='users'&&name==='username'?String(value).replace(/^usr-/,''):String(value))
    );
    return rows[0]?.id ?? null;
  }

  async mysqlRecord(connection, table, record) {
    if (table === 'users') { this.log('warn', 'migration.users.skipped', "Synchronisation générique ignorée pour la table users (gérée par l'authentification).", {}); return; }
    const available = await this.mysqlColumns(connection, table);
    const names = [];
    const values = [];
    const stringTypes = ['varchar', 'char', 'text', 'tinytext', 'mediumtext', 'longtext'];
    for (const column of available) {
      let value;
      if (column.name === 'id') value = Number(record.numericId);
      else value = relationalSourceValue(table, record, column.name);
      if (value === undefined || column.name === 'updated_at') continue;
      if (column.name.endsWith('_id')) value = await this.resolveMySqlForeignId(connection, column.name, value);
      value = databaseValue(value, column);
      if (value === undefined) continue;
      if (value === null && column.nullable === 'NO') {
        // Never send NULL into a NOT NULL column (diagnostics: settings.bank_rib,
        // shipments.supplier_id, bank_accounts.bank_id, product_lots.product_id):
        // strings keep '' (valid), other columns are omitted so the DB default
        // applies on INSERT and the existing value is preserved on duplicate
        // update. FK columns are nullable since migration 034; the full record
        // (with its unresolved reference) stays in payload_json.
        if (stringTypes.includes(String(column.dataType || '').toLowerCase())) value = '';
        else continue;
      }
      names.push(column.name);
      values.push(value);
    }
    // NOT NULL columns absent from the source record and without a DB default
    // would fail the INSERT ("Field ... doesn't have a default value"):
    // substitute neutral values for scalar/string columns (FKs stay omitted).
    for (const column of available) {
      if (column.name === 'id' || column.name === 'updated_at' || names.includes(column.name)) continue;
      if (column.nullable !== 'NO') continue;
      if (column.defaultValue !== null && column.defaultValue !== undefined) continue;
      if (column.name.endsWith('_id')) continue;
      const type = String(column.dataType || '').toLowerCase();
      if (stringTypes.includes(type)) { names.push(column.name); values.push(''); }
      else if (['json', 'jsonb'].includes(type)) { names.push(column.name); values.push('{}'); }
      else if (['int', 'bigint', 'decimal', 'float', 'double', 'tinyint', 'smallint', 'mediumint'].includes(type)) { names.push(column.name); values.push(0); }
      else if (type === 'date') { names.push(column.name); values.push('1970-01-01'); }
    }
    if (!Number.isInteger(values[names.indexOf('id')]) || values[names.indexOf('id')] < 1) throw Error('numericId is required for normalized migration');
    const numericId = Number(record.numericId);
    const hasLegacyColumn = available.some(column => column.name === 'legacy_uid');
    const legacyIndex = names.indexOf('legacy_uid');
    const legacyValue = hasLegacyColumn ? (legacyIndex >= 0 ? values[legacyIndex] : (record.id != null ? String(record.id) : '')) : '';
    const nonIdEntries = names.map((name, index) => [name, index]).filter(([name]) => name !== 'id');
    const updateAssignments = nonIdEntries.map(([name]) => `\`${name}\`=?`).join(', ');
    const updateValuesFor = targetId => [...nonIdEntries.map(([, index]) => values[index]), targetId];
    const resequenceReference = async (excludeId) => {
      const referenceIndex = names.indexOf('reference_code');
      if (referenceIndex >= 0 && values[referenceIndex]) await connection.execute(`UPDATE \`${table}\` SET reference_code=CONCAT('__SARI_RESEQ__',id,'_',UNIX_TIMESTAMP()) WHERE reference_code=? AND id<>?`, [values[referenceIndex], excludeId]);
    };
    const syncLineItems = async (writtenId) => {
      if (table === 'orders' && Array.isArray(record.items)) await this.syncOrderItems(connection, record, writtenId);
      if (table === 'purchase_documents' && Array.isArray(record.items)) await this.syncPurchaseItems(connection, record, writtenId);
    };
    // Identity reconciliation: the same logical record may already exist in
    // MySQL under a different numeric id (local numericIds reassigned after a
    // restore/reimport). Update that canonical row in place — FKs keep
    // pointing at it — instead of inserting a second row that clashes on
    // legacy_uid, or on a natural unique key (payslip employee+period).
    let canonicalId = null;
    if (hasLegacyColumn && legacyValue) {
      const [rows] = await connection.execute(`SELECT id FROM \`${table}\` WHERE legacy_uid = ? LIMIT 1`, [legacyValue]);
      if (rows.length) canonicalId = Number(rows[0].id);
    }
    if (canonicalId === null && table === 'payslips') {
      const employeeIndex = names.indexOf('employee_id'), periodIndex = names.indexOf('period');
      if (employeeIndex >= 0 && periodIndex >= 0 && values[employeeIndex] != null && values[periodIndex] != null) {
        const [rows] = await connection.execute(`SELECT id FROM \`${table}\` WHERE employee_id = ? AND period = ? LIMIT 1`, [values[employeeIndex], values[periodIndex]]);
        if (rows.length) canonicalId = Number(rows[0].id);
      }
    }
    if (canonicalId !== null && canonicalId !== numericId) {
      await resequenceReference(canonicalId);
      if (updateAssignments) await connection.execute(`UPDATE \`${table}\` SET ${updateAssignments} WHERE id = ?`, updateValuesFor(canonicalId));
      await syncLineItems(canonicalId);
      return canonicalId;
    }
    const quoted = names.map((name) => `\`${name}\``).join(',');
    const updates = nonIdEntries.map(([name]) => `\`${name}\`=VALUES(\`${name}\`)`).join(',');
    await resequenceReference(numericId);
    const sql = `INSERT INTO \`${table}\` (${quoted}) VALUES (${names.map(() => '?').join(',')}) ON DUPLICATE KEY UPDATE ${updates || '`id`=VALUES(`id`)'} `;
    let writtenId = numericId;
    try {
      await connection.execute(sql, values);
    } catch (error) {
      const duplicateEntry = error?.code === 'ER_DUP_ENTRY' || /duplicate entry/i.test(String(error?.message || ''));
      if (!duplicateEntry) throw error;
      // Two unique keys conflict on different rows (numeric slot vs
      // legacy_uid): update the row holding this numeric id in place.
      if (updateAssignments) await connection.execute(`UPDATE \`${table}\` SET ${updateAssignments} WHERE id = ?`, updateValuesFor(numericId));
    }
    if (hasLegacyColumn && legacyValue) {
      // A natural-key merge may have updated a pre-existing row under a
      // different id: report the id actually written so verification passes.
      const [rows] = await connection.execute(`SELECT id FROM \`${table}\` WHERE legacy_uid = ? LIMIT 1`, [legacyValue]);
      if (rows.length) writtenId = Number(rows[0].id);
    }
    await syncLineItems(writtenId);
    return writtenId;
  }

  async syncOrderItems(connection, record, writtenId) {
    const orderId = Number(writtenId ?? record.numericId);
    await connection.execute('DELETE FROM `order_items` WHERE `order_id` = ?', [orderId]);
    for (const item of record.items) {
      const productId = item.productId ? await this.resolveMySqlForeignId(connection, 'product_id', item.productId) : null;
      // Unresolved product (deleted from the catalog, or not yet pushed):
      // keep the line with product_id NULL — name/qty/prices are denormalized
      // and the full record stays in payload_json. Throwing here rolled back
      // the whole order and poisoned the sync queue forever (same tolerance
      // as purchase document items).
      if (item.productId && !productId) this.log('warn', 'migration.order_item.product_unresolved', `Produit non résolu en MySQL pour une ligne de commande : ${item.productId} (${item.name || ''}) — ligne conservée sans product_id.`, { orderId, productId: item.productId });
      await connection.execute(
        'INSERT INTO `order_items` (`order_id`,`product_id`,`product_name`,`qty`,`unit_price`,`total`,`designation_html`) VALUES (?,?,?,?,?,?,?)',
        [orderId, productId, String(item.name || ''), Number(item.qty || 1), Number(item.unitPrice || 0), Number(item.total || Number(item.qty || 1) * Number(item.unitPrice || 0)), item.customDesignationHtml || null]
      );
    }
  }

  async syncPurchaseItems(connection, record, writtenId) {
    const documentId = Number(writtenId ?? record.numericId);
    await connection.execute('DELETE FROM `purchase_document_items` WHERE `purchase_document_id` = ?', [documentId]);
    for (const item of record.items) {
      const productId = item.productId ? await this.resolveMySqlForeignId(connection, 'product_id', item.productId) : null;
      await connection.execute(
        'INSERT INTO `purchase_document_items` (`purchase_document_id`,`product_id`,`product_name`,`description`,`qty`,`unit_price`,`discount_percent`,`vat_rate`,`line_total`,`designation_html`) VALUES (?,?,?,?,?,?,?,?,?,?)',
        [documentId, productId, String(item.name || ''), item.description || null, Number(item.qty || 1), Number(item.unitPrice || 0), Number(item.discountPercent || 0), Number(item.vatRate ?? 0.19), Number(item.total || Number(item.qty || 1) * Number(item.unitPrice || 0)), item.customDesignationHtml || null]
      );
    }
  }

  /** Adds the JSON columns carrying the tender grid (requested_items) and BPU lines (bid_lines) when missing. */
  async ensureMySqlTenderJsonColumns(connection) {
    const table = this.tableFor('tenders');
    this.columns.delete(`mysql:${table}`);
    const existing = (await this.mysqlColumns(connection, table)).map(column => column.name);
    for (const column of ['requested_items', 'bid_lines']) {
      if (existing.includes(column)) continue;
      try {
        await connection.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` JSON NULL`);
        this.log?.('info', 'mysql.tenders.column_added', `Colonne ${column} ajoutée à la table tenders (grille articles demandés / lignes BPU)`, { table, column });
      } catch (error) {
        if (!/duplicate column/i.test(String(error?.message || error))) this.log?.('warn', 'mysql.tenders.column_failed', `Ajout de la colonne ${column} impossible : la donnée restera dans IndexedDB`, { table, column, error: String(error?.message || error) });
      }
    }
    this.columns.delete(`mysql:${table}`);
  }

  /** Adds the scalar columns used to group consultations by parent tender (tender_code) and identify each lot. */
  async ensureMySqlTenderLotColumns(connection) {
    const table = this.tableFor('tenders');
    this.columns.delete(`mysql:${table}`);
    const existing = (await this.mysqlColumns(connection, table)).map(column => column.name);
    const definitions = [
      ['tender_code', 'VARCHAR(100) NULL'],
      ['lot_number', 'VARCHAR(50) NULL'],
      ['lot_label', 'VARCHAR(255) NULL']
    ];
    for (const [column, definition] of definitions) {
      if (existing.includes(column)) continue;
      try {
        await connection.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
        this.log?.('info', 'mysql.tenders.lot_column_added', `Colonne ${column} ajoutée à la table tenders (regroupement des lots par appel d'offre)`, { table, column });
      } catch (error) {
        if (!/duplicate column/i.test(String(error?.message || error))) this.log?.('warn', 'mysql.tenders.lot_column_failed', `Ajout de la colonne ${column} impossible : le regroupement restera local à IndexedDB`, { table, column, error: String(error?.message || error) });
      }
    }
    this.columns.delete(`mysql:${table}`);
  }

  /** Adds the JSON columns carrying a shipment tasklist (tasks) and its dated workflow history when missing. */
  async ensureMySqlShipmentJsonColumns(connection) {
    const table = this.tableFor('shipments');
    this.columns.delete(`mysql:${table}`);
    const existing = (await this.mysqlColumns(connection, table)).map(column => column.name);
    for (const column of ['tasks_json', 'workflow_history_json']) {
      if (existing.includes(column)) continue;
      try {
        await connection.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` JSON NULL`);
        this.log?.('info', 'mysql.shipments.column_added', `Colonne ${column} ajoutée à la table shipments (tâches / historique workflow daté)`, { table, column });
      } catch (error) {
        if (!/duplicate column/i.test(String(error?.message || error))) this.log?.('warn', 'mysql.shipments.column_failed', `Ajout de la colonne ${column} impossible : la donnée restera dans IndexedDB`, { table, column, error: String(error?.message || error) });
      }
    }
    this.columns.delete(`mysql:${table}`);
  }

  /** Adds the supplier fiscal/contact columns (NIF, RC, tax article, address, contact, email, website, phone) when missing. */
  async ensureMySqlSupplierFiscalContactColumns(connection) {
    const table = this.tableFor('suppliers');
    this.columns.delete(`mysql:${table}`);
    const existing = (await this.mysqlColumns(connection, table)).map(column => column.name);
    const definitions = [
      ['nif', 'VARCHAR(30) NULL'],
      ['trade_register_number', 'VARCHAR(60) NULL'],
      ['tax_article', 'VARCHAR(80) NULL'],
      ['address', 'VARCHAR(255) NULL'],
      ['contact_person', 'VARCHAR(150) NULL'],
      ['email', 'VARCHAR(255) NULL'],
      ['website', 'VARCHAR(255) NULL'],
      ['phone', 'VARCHAR(60) NULL']
    ];
    for (const [column, definition] of definitions) {
      if (existing.includes(column)) continue;
      try {
        await connection.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
        this.log?.('info', 'mysql.suppliers.column_added', `Colonne ${column} ajoutée à la table suppliers (fiscalité / coordonnées fournisseur)`, { table, column });
      } catch (error) {
        if (!/duplicate column/i.test(String(error?.message || error))) this.log?.('warn', 'mysql.suppliers.column_failed', `Ajout de la colonne ${column} impossible : la donnée restera dans IndexedDB`, { table, column, error: String(error?.message || error) });
      }
    }
    this.columns.delete(`mysql:${table}`);
  }

  /** Adds the document_codes trilingual-designation column when missing (migration 032 equivalent). */
  async ensureMySqlDocumentCodesI18nColumn(connection) {
    const table = this.tableFor('documentCodes');
    this.columns.delete(`mysql:${table}`);
    const existing = (await this.mysqlColumns(connection, table)).map(column => column.name);
    if (existing.includes('designation_i18n_json')) return;
    try {
      await connection.query(`ALTER TABLE \`${table}\` ADD COLUMN \`designation_i18n_json\` JSON NULL AFTER \`designation\``);
      this.log?.('info', 'mysql.document_codes.column_added', 'Colonne designation_i18n_json ajoutée à la table document_codes (désignations FR/AR/EN)', { table });
    } catch (error) {
      if (!/duplicate column/i.test(String(error?.message || error))) this.log?.('warn', 'mysql.document_codes.column_failed', 'Ajout de la colonne designation_i18n_json impossible : les traductions resteront dans IndexedDB', { table, error: String(error?.message || error) });
    }
    this.columns.delete(`mysql:${table}`);
  }

  /** Adds the customer structured contact columns (contact person, phone, website) when missing. */
  async ensureMySqlCustomerContactColumns(connection) {
    const table = this.tableFor('customers');
    this.columns.delete(`mysql:${table}`);
    const existing = (await this.mysqlColumns(connection, table)).map(column => column.name);
    const definitions = [
      ['contact_person', 'VARCHAR(150) NULL'],
      ['phone', 'VARCHAR(60) NULL'],
      ['website', 'VARCHAR(255) NULL']
    ];
    for (const [column, definition] of definitions) {
      if (existing.includes(column)) continue;
      try {
        await connection.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
        this.log?.('info', 'mysql.customers.column_added', `Colonne ${column} ajoutée à la table customers (coordonnées structurées client)`, { table, column });
      } catch (error) {
        if (!/duplicate column/i.test(String(error?.message || error))) this.log?.('warn', 'mysql.customers.column_failed', `Ajout de la colonne ${column} impossible : la donnée restera dans IndexedDB`, { table, column, error: String(error?.message || error) });
      }
    }
    this.columns.delete(`mysql:${table}`);
  }

  /** Adds the customer fiscal/email columns (NIF, trade register, tax article, email) when missing. */
  async ensureMySqlCustomerFiscalEmailColumns(connection) {
    const table = this.tableFor('customers');
    this.columns.delete(`mysql:${table}`);
    const existing = (await this.mysqlColumns(connection, table)).map(column => column.name);
    const definitions = [
      ['nif', 'VARCHAR(30) NULL'],
      ['trade_register_number', 'VARCHAR(60) NULL'],
      ['tax_article', 'VARCHAR(80) NULL'],
      ['email', 'VARCHAR(255) NULL']
    ];
    for (const [column, definition] of definitions) {
      if (existing.includes(column)) continue;
      try {
        await connection.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
        this.log?.('info', 'mysql.customers.column_added', `Colonne ${column} ajoutée à la table customers (fiscalité / email client)`, { table, column });
      } catch (error) {
        if (!/duplicate column/i.test(String(error?.message || error))) this.log?.('warn', 'mysql.customers.column_failed', `Ajout de la colonne ${column} impossible : la donnée restera dans IndexedDB`, { table, column, error: String(error?.message || error) });
      }
    }
    this.columns.delete(`mysql:${table}`);
  }

  async listRecords(storeName) {
    const table = this.tableFor(storeName);
    const type = this.publicConfig().type;
    if (type === 'mysql') {
      const connection = await this.getMySqlPool(true).getConnection();
      try {
        if (storeName === 'productLots') {
          const lotCols = await this.mysqlColumns(connection, table);
          let productCols = [];
          try { productCols = await this.mysqlColumns(connection, 'products'); } catch (_) { productCols = []; }
          const pick = (cols, name, expr) => cols.some(c => c.name === name) ? expr : `NULL AS ${name}`;
          const hasProductJoin = productCols.length > 0 && lotCols.some(c => c.name === 'product_id');
          const selectParts = [
            pick(lotCols, 'id', 'l.id AS numericId'), pick(lotCols, 'legacy_uid', 'l.legacy_uid AS legacyId'), pick(lotCols, 'reference_code', 'l.reference_code AS referenceCode'),
            pick(lotCols, 'lot_number', 'l.lot_number AS lotNumber'), pick(lotCols, 'quantity', 'l.quantity AS quantity'),
            pick(lotCols, 'manufacturing_date', 'l.manufacturing_date AS manufacturingDate'), pick(lotCols, 'expiration_date', 'l.expiration_date AS expirationDate'),
            pick(lotCols, 'status', 'l.status AS status'), pick(lotCols, 'warehouse_id', 'l.warehouse_id AS warehouseNumericId'),
            ...(hasProductJoin ? [pick(productCols, 'legacy_uid', 'p.legacy_uid AS productLegacyId'), pick(productCols, 'name', 'p.name AS productName'), pick(productCols, 'sku', 'p.sku AS productSku')] : ['NULL AS productLegacyId', 'NULL AS productName', 'NULL AS productSku'])
          ];
          const lotRows = [];
          for (let offset = 0; ; offset += 500) {
            const [rows] = await connection.query(`SELECT ${selectParts.join(', ')} FROM \`product_lots\` l${hasProductJoin ? ' LEFT JOIN \`products\` p ON p.id = l.product_id' : ''} ORDER BY l.id DESC LIMIT 500 OFFSET ${offset}`);
            lotRows.push(...rows);
            if (rows.length < 500) break;
          }
          const toDate = value => !value ? '' : value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
          return lotRows.map(row => ({ id: row.legacyId || `remote-lot-${row.numericId}`, numericId: Number(row.numericId), lotNumber: row.lotNumber || '', referenceCode: row.referenceCode || '', quantity: Number(row.quantity || 0), manufacturingDate: toDate(row.manufacturingDate), expirationDate: toDate(row.expirationDate), status: row.status || 'active', warehouseId: row.warehouseNumericId != null ? Number(row.warehouseNumericId) : '', productId: row.productLegacyId || '', _productName: row.productName || '', _productSku: row.productSku || '', _remote: true }));
        }
        const columns = await this.mysqlColumns(connection, table);
        if (!columns.some(column => column.name === 'payload_json')) throw Error(`Lecture distante non disponible pour « ${storeName} » (table MySQL sans payload_json).`);
        const hasLegacyUid = columns.some(column => column.name === 'legacy_uid');
        const records = [];
        for (let offset = 0; ; offset += 500) {
          const [rows] = await connection.query(`SELECT ${hasLegacyUid ? 'legacy_uid, ' : ''}CAST(payload_json AS CHAR) AS payload FROM \`${table}\` ORDER BY id LIMIT 500 OFFSET ${offset}`);
          for (const row of rows) {
            try {
              const record = JSON.parse(row.payload);
              if (record && !record.id && row.legacy_uid) record.id = String(row.legacy_uid);
              if (record) records.push(record);
            } catch { /* ignore malformed payload */ }
          }
          if (rows.length < 500) break;
        }
        return records;
      } finally { connection.release(); }
    }
    if (type === 'postgresql') {
      const client = await this.getPgPool(true).connect();
      try {
        const records = [];
        for (let offset = 0; ; offset += 500) {
          const result = await client.query(`SELECT legacy_uid, payload_json AS payload FROM "${table}" ORDER BY id LIMIT 500 OFFSET ${offset}`);
          for (const row of result.rows) {
            try {
              const record = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
              if (record && !record.id && row.legacy_uid) record.id = String(row.legacy_uid);
              if (record) records.push(record);
            } catch { /* ignore malformed payload */ }
          }
          if (result.rows.length < 500) break;
        }
        return records;
      } finally { client.release(); }
    }
    throw Error('Lecture distante non disponible pour ce type de base.');
  }
  async findRecordByReferenceCode(storeName, code) {
    const clean = String(code || '').trim();
    if (!clean || !this.publicConfig().active) return null;
    const table = this.tableFor(storeName);
    const type = this.publicConfig().type;
    const matches = (record) => record && typeof record === 'object' && (String(record.referenceCode || '').trim().toUpperCase() === clean.toUpperCase() || Object.values(record.referenceCodes || {}).some(value => String(value || '').trim().toUpperCase() === clean.toUpperCase()));
    const parseRows = (rows) => { for (const row of rows || []) { try { const record = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload; if (matches(record)) return record; } catch (_) {} } return null; };
    if (type === 'mysql') {
      const connection = await this.getMySqlPool(true).getConnection();
      try {
        const columns = await this.mysqlColumns(connection, table).catch(() => []);
        const names = new Set(columns.map(column => column.name));
        if (!names.has('payload_json')) return null;
        let rows;
        if (names.has('reference_code')) { [rows] = await connection.query(`SELECT CAST(payload_json AS CHAR) AS payload FROM \`${table}\` WHERE UPPER(reference_code) = UPPER(?) LIMIT 5`, [clean]); const exactMatch = parseRows(rows); if (exactMatch) return exactMatch; [rows] = await connection.query(`SELECT CAST(payload_json AS CHAR) AS payload FROM \`${table}\` WHERE CAST(payload_json AS CHAR) LIKE ? LIMIT 50`, [`%${clean}%`]); }
        else [rows] = await connection.query(`SELECT CAST(payload_json AS CHAR) AS payload FROM \`${table}\` WHERE CAST(payload_json AS CHAR) LIKE ? LIMIT 50`, [`%${clean}%`]);
        return parseRows(rows);
      } finally { connection.release(); }
    }
    if (type === 'postgresql') {
      const client = await this.getPgPool(true).connect();
      try {
        let rows;
        try { ({ rows } = await client.query(`SELECT payload_json::text AS payload FROM "${table}" WHERE UPPER(reference_code) = UPPER($1) LIMIT 5`, [clean])); if (!parseRows(rows)) ({ rows } = await client.query(`SELECT payload_json::text AS payload FROM "${table}" WHERE payload_json::text LIKE $1 LIMIT 50`, [`%${clean}%`])); }
        catch (_) { ({ rows } = await client.query(`SELECT payload_json::text AS payload FROM "${table}" WHERE payload_json::text LIKE $1 LIMIT 50`, [`%${clean}%`])); }
        return parseRows(rows);
      } finally { client.release(); }
    }
    if (type === 'mongodb') {
      const client = await this.getMongo();
      const collection = client.db(this.effectiveConfig().database).collection(table);
      const exact = await collection.findOne({ referenceCode: clean }).catch(() => null);
      if (exact) return exact;
      for (const kind of ['invoice', 'quote', 'purchase_order', 'delivery_note', 'route_invoice']) { const secondary = await collection.findOne({ [`referenceCodes.${kind}`]: clean }).catch(() => null); if (secondary) return secondary; }
      const fuzzy = await collection.find({ referenceCode: { $regex: `^${clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } }).limit(5).toArray().catch(() => []);
      return (fuzzy || []).find(matches) || null;
    }
    return null;
  }
  async migrateMySql(storeName, records, result) {
    const table = this.tableFor(storeName);
    const connection = await this.getMySqlPool(false).getConnection();
    try {
      if (storeName === 'tenders') {
        await this.ensureMySqlTenderJsonColumns(connection);
        await this.ensureMySqlTenderLotColumns(connection);
      }
      if (storeName === 'shipments') {
        await this.ensureMySqlShipmentJsonColumns(connection);
      }
      if (storeName === 'suppliers') {
        await this.ensureMySqlSupplierFiscalContactColumns(connection);
      }
      if (storeName === 'customers') {
        await this.ensureMySqlCustomerContactColumns(connection);
        await this.ensureMySqlCustomerFiscalEmailColumns(connection);
      }
      if (storeName === 'documentCodes') {
        await this.ensureMySqlDocumentCodesI18nColumn(connection);
      }
      await connection.beginTransaction();
      for (const record of records) {
        await connection.query('SAVEPOINT sari_record');
        try {
          const writtenId = await this.mysqlRecord(connection, table, record);
          await connection.query('RELEASE SAVEPOINT sari_record');
          result.migrated++;
          result.migratedIds.push(Number(writtenId ?? record.numericId));
        } catch (error) {
          await connection.query('ROLLBACK TO SAVEPOINT sari_record');
          result.failed.push({ id: record.id, numericId: record.numericId, code: error.code || 'MIGRATION_ERROR', reason: error.message, table });
        }
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async migratePostgres(storeName, records, result) {
    const table = this.tableFor(storeName), client = await this.getPgPool(false).connect();
    try {
      await client.query('BEGIN');
      const metadata = await this.pgColumns(client, table);
      for (const record of records) {
        await client.query('SAVEPOINT sari_record');
        try {
          await this.postgresRecord(client, table, record, metadata);
          await client.query('RELEASE SAVEPOINT sari_record');
          result.migrated++;
          result.migratedIds.push(Number(record.numericId));
        } catch (error) {
          await client.query('ROLLBACK TO SAVEPOINT sari_record');
          result.failed.push({ id: record.id, numericId: record.numericId, code: error.code || 'MIGRATION_ERROR', reason: error.message, table });
        }
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

  async migrateMongo(storeName, records, result) {
    const client = await this.getMongo();
    const config = this.effectiveConfig();
    const collection = client.db(config.database).collection(this.tableFor(storeName));
    await collection.createIndex({legacyUid:1},{unique:true,sparse:true,name:'uq_legacy_uid'});
    await collection.createIndex({referenceCode:1},{sparse:true,name:'idx_reference_code'});
    for (const record of records) {
      try {
        await collection.updateOne({ _id: Number(record.numericId) }, { $set: { ...record, legacyUid: record.id, updatedAt: record.updatedAt || new Date().toISOString() }, $setOnInsert: { _id: Number(record.numericId) } }, { upsert: true });
        result.migrated++;
        result.migratedIds.push(Number(record.numericId));
      } catch (error) {
        result.failed.push({ id: record.id, numericId: record.numericId, code: error.code || 'MIGRATION_ERROR', reason: error.message });
      }
    }
  }

  async verifyMigratedIds(type, table, ids) {
    if (!ids.length) return 0;
    if (type === 'mysql') {
      const placeholders=ids.map(()=>'?').join(','),[rows]=await this.getMySqlPool(false).execute(`SELECT COUNT(*) AS count FROM \`${table}\` WHERE id IN (${placeholders})`,ids);
      return Number(rows[0]?.count||0);
    }
    if (type === 'postgresql') {
      const result=await this.getPgPool(false).query(`SELECT COUNT(*)::int AS count FROM "${table}" WHERE id = ANY($1::bigint[])`,[ids]);
      return Number(result.rows[0]?.count||0);
    }
    const client=await this.getMongo();
    return client.db(this.effectiveConfig().database).collection(table).countDocuments({_id:{$in:ids}});
  }

  async migrationPreflight() {
    const saved=this.publicConfig();
    if(!['mysql','postgresql','mongodb'].includes(saved.type)){
      const error=new Error('Aucune base externe n’est enregistrée. Un test réussi ne sauvegarde pas la cible : sélectionnez « Backend actif : Oui », puis cliquez sur « Tester & enregistrer ».');
      error.code='DB_NOT_CONFIGURED';error.hint='Enregistrez et activez MySQL, PostgreSQL ou MongoDB avant la prévalidation.';throw error;
    }
    if(!saved.active){const error=new Error(`La cible ${saved.type} est enregistrée mais inactive.`);error.code='DB_NOT_ACTIVE';error.hint='Sélectionnez « Backend actif : Oui », puis enregistrez la configuration.';throw error;}
    const config=this.effectiveConfig(),target=`${config.host}:${config.port}/${config.database}`;
    this.log('info','migration.preflight',`Prévalidation ${config.type} vers ${target}.`,{type:config.type,target,mappings:Object.keys(STORE_TABLES).length});
    await this.test({ ...config, password: config.password, active: config.active });
    let missing=[],missingMigrations=[];
    if(config.type==='mysql'){
      const pool=this.getMySqlPool(false),placeholders=Object.values(STORE_TABLES).map(()=>'?').join(','),[rows]=await pool.execute(`SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN (${placeholders})`,Object.values(STORE_TABLES));
      const existing=new Set(rows.map(row=>row.name));missing=[...new Set(Object.values(STORE_TABLES))].filter(table=>!existing.has(table));
      const required=['002_normalized_domains.sql','003_fiscal_management.sql','004_migration_reference_integrity.sql','005_reference_order_sequence.sql','006_identity_ged_extensions.sql','007_social_trade_governance.sql','008_payslip_management.sql'];
      try{const[migrations]=await pool.execute('SELECT name FROM schema_migrations');const applied=new Set(migrations.map(row=>row.name));missingMigrations=required.filter(name=>!applied.has(name));}catch(_){missingMigrations=required;}
    }else if(config.type==='postgresql'){
      const result=await this.getPgPool(false).query('SELECT table_name AS name FROM information_schema.tables WHERE table_schema=current_schema()');const existing=new Set(result.rows.map(row=>row.name));missing=[...new Set(Object.values(STORE_TABLES))].filter(table=>!existing.has(table));
    }
    const ready=config.type!=='mysql'||(missing.length===0&&missingMigrations.length===0),result={ready,type:config.type,target,mappedStores:Object.keys(STORE_TABLES).length,missingTables:missing,missingMigrations,autoCreateCollections:config.type==='mongodb',autoCreateEntityTables:config.type==='postgresql',message:ready?'Cible prête pour la migration.':`${missing.length} table(s) et ${missingMigrations.length} migration(s) MySQL manquante(s). Exécutez npm run db:migrate, puis prévalidez à nouveau.`};
    this.log(ready?'success':'warning','migration.preflight.result',result.message,result);
    return result;
  }

  async migrateBatch(storeName, records) {
    if (!this.publicConfig().active) throw Error('External database is not active');
    if (!Array.isArray(records)) throw Error('records must be an array');
    const ids=records.map(record=>Number(record.numericId)),uniqueIds=new Set(ids);
    if(ids.some(id=>!Number.isInteger(id)||id<1)||uniqueIds.size!==ids.length){const error=new Error(`Le lot ${storeName} contient des numericId absents ou dupliqués. Rechargez l’application pour réparer les identifiants locaux, puis relancez la migration.`);error.code='DUPLICATE_NUMERIC_ID';throw error;}
    const startedAt = new Date(), table=this.tableFor(storeName),type=this.effectiveConfig().type;
    const result = { runId: `migration-${startedAt.getTime()}-${storeName}`, store: storeName, table, type, attempted: records.length, migrated: 0, verified: 0, failed: [], migratedIds: [], startedAt: startedAt.toISOString() };
    this.log('info','migration.batch.start',`Migration de ${records.length} enregistrement(s) ${storeName} vers ${type}.${table}.`,{runId:result.runId,store:storeName,table,type,attempted:records.length});
    try {
      if (type === 'mysql') await this.migrateMySql(storeName, records, result);
      else if (type === 'postgresql') await this.migratePostgres(storeName, records, result);
      else await this.migrateMongo(storeName, records, result);
      for(const failure of result.failed)this.log('error','migration.record.failure',`${storeName}/${failure.id}: ${failure.reason}`,{runId:result.runId,store:storeName,table,...failure});
      result.verified=await this.verifyMigratedIds(type,table,result.migratedIds);
      if(result.verified!==new Set(result.migratedIds).size)result.failed.push({id:'batch-verification',code:'VERIFY_MISMATCH',reason:`${new Set(result.migratedIds).size} ligne(s) unique(s) écrite(s), mais ${result.verified} vérifiée(s) dans la cible.`,table});
    } catch(error) {
      const normalized=connectionError(error,this.effectiveConfig());
      this.log('error','migration.batch.failure',normalized.message,{runId:result.runId,store:storeName,table,type,code:normalized.code});
      throw normalized;
    }
    result.completedAt = new Date().toISOString();
    result.durationMs = Date.now() - startedAt.getTime();
    result.success = result.failed.length === 0 && result.verified===result.migrated;
    delete result.migratedIds;
    this.log(result.success?'success':'warning','migration.batch.complete',`${storeName}: ${result.migrated}/${result.attempted} migré(s), ${result.verified} vérifié(s), ${result.failed.length} échec(s).`,{...result});
    return result;
  }

  async deleteRecord(storeName, numericId, recordId) {
    if (!this.publicConfig().active) throw Error('External database is not active');
    const table = this.tableFor(storeName);
    const id = Number(numericId);
    const hasNumericId = Number.isInteger(id) && id >= 1;
    const legacyId = recordId != null ? String(recordId) : '';
    if (!hasNumericId && !legacyId) throw Error('A positive numericId (or a recordId) is required');
    const type = this.effectiveConfig().type;
    if (type === 'mysql') {
      if (legacyId) await this.getMySqlPool(false).execute(`DELETE FROM \`${table}\` WHERE legacy_uid = ?`, [legacyId]);
      else await this.getMySqlPool(false).execute(`DELETE FROM \`${table}\` WHERE id = ?`, [id]);
    } else if (type === 'postgresql') {
      if (legacyId) await this.getPgPool(false).query(`DELETE FROM "${table}" WHERE legacy_uid = $1`, [legacyId]);
      else await this.getPgPool(false).query(`DELETE FROM "${table}" WHERE id = $1`, [id]);
    } else {
      const client = await this.getMongo();
      if (legacyId) await client.db(this.effectiveConfig().database).collection(table).deleteOne({ legacy_uid: legacyId });
      else await client.db(this.effectiveConfig().database).collection(table).deleteOne({ _id: id });
    }
    return { deleted: true, store: storeName, table, numericId: hasNumericId ? id : undefined, recordId: legacyId || undefined };
  }

  async ensureUsersTable() {
    const config = this.publicConfig();
    if (!config.active || config.type !== 'mysql') return false;
    if (this.usersTableReady) return true;
    const pool = this.getMySqlPool();
    await pool.execute(`CREATE TABLE IF NOT EXISTS \`users\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      \`legacy_uid\` VARCHAR(255) NULL UNIQUE,
      \`username\` VARCHAR(100) NOT NULL UNIQUE,
      \`display_name\` VARCHAR(150) NOT NULL,
      \`password_hash\` VARCHAR(255) NOT NULL,
      \`password_salt\` VARCHAR(64) NULL,
      \`email\` VARCHAR(255) NULL,
      \`description\` TEXT NULL,
      \`role\` VARCHAR(64) NOT NULL,
      \`employee_id\` VARCHAR(255) NULL,
      \`permission_overrides\` JSON NULL,
      \`is_active\` BOOLEAN NOT NULL DEFAULT TRUE,
      \`is_demo\` BOOLEAN NOT NULL DEFAULT FALSE,
      \`activation_required\` BOOLEAN NOT NULL DEFAULT FALSE,
      \`totp_secret\` VARCHAR(64) NULL,
      \`totp_pending_secret\` VARCHAR(64) NULL,
      \`totp_enabled\` BOOLEAN NOT NULL DEFAULT FALSE,
      \`totp_confirmed_at\` TIMESTAMP NULL,
      \`backup_code_hashes\` JSON NULL,
      \`last_login_at\` TIMESTAMP NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX \`idx_user_role\` (\`role\`), INDEX \`idx_user_active\` (\`is_active\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    const additions = [
      '`legacy_uid` VARCHAR(255) NULL UNIQUE AFTER `id`',
      '`password_salt` VARCHAR(64) NULL AFTER `password_hash`',
      '`email` VARCHAR(255) NULL AFTER `display_name`',
      '`description` TEXT NULL AFTER `email`',
      '`employee_id` VARCHAR(255) NULL AFTER `role`',
      '`permission_overrides` JSON NULL AFTER `employee_id`',
      '`is_demo` BOOLEAN NOT NULL DEFAULT FALSE AFTER `is_active`',
      '`activation_required` BOOLEAN NOT NULL DEFAULT FALSE AFTER `is_demo`',
      '`totp_secret` VARCHAR(64) NULL AFTER `activation_required`',
      '`totp_pending_secret` VARCHAR(64) NULL AFTER `totp_secret`',
      '`totp_enabled` BOOLEAN NOT NULL DEFAULT FALSE AFTER `totp_pending_secret`',
      '`totp_confirmed_at` TIMESTAMP NULL AFTER `totp_enabled`',
      '`backup_code_hashes` JSON NULL AFTER `totp_confirmed_at`',
    ];
    for (const ddl of additions) {
      try { await pool.execute(`ALTER TABLE \`users\` ADD COLUMN ${ddl}`); }
      catch (error) { if (!/Duplicate column/i.test(String(error?.message || error))) throw error; }
    }
    const requiredColumns = ['legacy_uid', 'username', 'display_name', 'password_hash', 'password_salt', 'email', 'description', 'role', 'employee_id', 'permission_overrides', 'is_demo', 'is_active', 'activation_required', 'totp_secret', 'totp_pending_secret', 'totp_enabled', 'totp_confirmed_at', 'backup_code_hashes'];
    const [presentRows] = await pool.execute('SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', ['users']);
    const present = new Set(presentRows.map(row => row.name));
    const missing = requiredColumns.filter(column => !present.has(column));
    if (missing.length) throw Error(`Colonnes manquantes dans la table users après migration : ${missing.join(', ')} — vérifiez les droits ALTER sur la base, ou appliquez sql/migrations/015_mysql_users_auth.sql.`);
    this.usersTableReady = true;
    this.log('info', 'migration.users.ready', 'Table MySQL `users` prête pour les connexions (colonnes auth complétées si besoin).', {});
    return true;
  }

  async mysqlUsersTableInfo() {
    const pool = this.getMySqlPool();
    const [databaseRows] = await pool.execute('SELECT DATABASE() AS databaseName');
    const [columnRows] = await pool.execute("SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' ORDER BY ORDINAL_POSITION");
    const [countRows] = await pool.execute('SELECT COUNT(*) AS total FROM `users`');
    const columns = columnRows.map((row) => row.name);
    return {
      database: databaseRows[0]?.databaseName || '',
      columns,
      columnCount: columns.length,
      rowCount: Number(countRows[0]?.total || 0),
    };
  }

  async listMysqlUsers() {
    const [rows] = await this.getMySqlPool().execute('SELECT * FROM `users` ORDER BY `username`');
    return rows.map(mysqlUserRowToVaultUser);
  }

  async listMysqlUserRows() {
    const [rows] = await this.getMySqlPool().execute('SELECT * FROM `users` ORDER BY `id`');
    return rows;
  }

  async findMysqlUser(value) {
    const asked = String(value ?? '').trim();
    if (!asked) return null;
    const numericId = /^\d+$/.test(asked) ? Number(asked) : null;
    const [rows] = await this.getMySqlPool().execute(
      'SELECT * FROM `users` WHERE `legacy_uid` = ? OR `username` = ? OR `id` = ? ORDER BY CASE WHEN `legacy_uid` = ? THEN 0 WHEN `username` = ? THEN 1 ELSE 2 END, `id` ASC LIMIT 1',
      [asked, asked.toLowerCase(), numericId, asked, asked.toLowerCase()]
    );
    return rows.length ? mysqlUserRowToVaultUser(rows[0]) : null;
  }

  async findMysqlUserById(mysqlId) {
    const id = Number(mysqlId);
    if (!Number.isInteger(id) || id < 1) return null;
    const [rows] = await this.getMySqlPool().execute('SELECT * FROM `users` WHERE `id` = ? LIMIT 1', [id]);
    return rows.length ? mysqlUserRowToVaultUser(rows[0]) : null;
  }

  async insertMysqlUser(user) {
    let salt = user.salt || '', hash = user.hash || '';
    if (!hash && user.password) ({ salt, hash } = hashPassword(String(user.password)));
    const [result] = await this.getMySqlPool().execute(
      'INSERT INTO `users` (`legacy_uid`,`username`,`display_name`,`password_hash`,`password_salt`,`email`,`description`,`role`,`employee_id`,`permission_overrides`,`is_demo`,`is_active`,`activation_required`) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [user.id || null, String(user.username).toLowerCase(), user.name || user.username, hash, salt, user.email || '', user.description || '', user.role || 'readonly', user.employeeId || '', JSON.stringify(user.permissionOverrides || []), user.isDemo ? 1 : 0, user.isActive === false ? 0 : 1, user.activationRequired ? 1 : 0]
    );
    return this.findMysqlUserById(result.insertId);
  }

  async updateMysqlUserById(mysqlId, fields = {}) {
    const current = await this.findMysqlUserById(mysqlId);
    if (!current) throw Error('User not found');
    const sets = [], params = [];
    const put = (column, val) => { sets.push(`\`${column}\` = ?`); params.push(val); };
    if (fields.username !== undefined) put('username', String(fields.username).toLowerCase());
    if (fields.name !== undefined) put('display_name', fields.name);
    if (fields.email !== undefined) put('email', fields.email || '');
    if (fields.description !== undefined) put('description', fields.description || '');
    if (fields.role !== undefined) put('role', fields.role);
    if (fields.employeeId !== undefined) put('employee_id', fields.employeeId || '');
    if (fields.permissionOverrides !== undefined) put('permission_overrides', JSON.stringify(fields.permissionOverrides || []));
    if (fields.isDemo !== undefined) put('is_demo', fields.isDemo ? 1 : 0);
    if (fields.isActive !== undefined) put('is_active', fields.isActive ? 1 : 0);
    if (fields.activationRequired !== undefined) put('activation_required', fields.activationRequired ? 1 : 0);
    if (fields.legacyUid !== undefined) put('legacy_uid', fields.legacyUid);
    if (fields.totpSecret !== undefined) put('totp_secret', fields.totpSecret || null);
    if (fields.totpPendingSecret !== undefined) put('totp_pending_secret', fields.totpPendingSecret || null);
    if (fields.totpEnabled !== undefined) put('totp_enabled', fields.totpEnabled ? 1 : 0);
    if (fields.totpConfirmedAt !== undefined) put('totp_confirmed_at', fields.totpConfirmedAt ? new Date(fields.totpConfirmedAt) : null);
    if (fields.backupCodeHashes !== undefined) put('backup_code_hashes', fields.backupCodeHashes ? JSON.stringify(fields.backupCodeHashes) : null);
    if (fields.password) { const credentials = hashPassword(String(fields.password)); put('password_salt', credentials.salt); put('password_hash', credentials.hash); }
    else {
      if (fields.hash !== undefined) put('password_hash', fields.hash);
      if (fields.salt !== undefined) put('password_salt', fields.salt);
    }
    if (fields.lastLoginAt === null) put('last_login_at', null);
    else if (fields.lastLoginAt) sets.push('`last_login_at` = NOW()');
    if (fields.createdAtNow) sets.push('`created_at` = NOW()');
    if (fields.updatedAtNow) sets.push('`updated_at` = NOW()');
    if (sets.length) { params.push(current.mysqlId); await this.getMySqlPool().execute(`UPDATE \`users\` SET ${sets.join(', ')} WHERE \`id\` = ?`, params); }
    return this.findMysqlUserById(current.mysqlId);
  }

  async updateMysqlUser(value, fields = {}) {
    const current = await this.findMysqlUser(value);
    if (!current) throw Error('User not found');
    return this.updateMysqlUserById(current.mysqlId, fields);
  }

  async deleteMysqlUserById(mysqlId) {
    const id = Number(mysqlId);
    if (!Number.isInteger(id) || id < 1) throw Error('User not found');
    await this.getMySqlPool().execute('DELETE FROM `users` WHERE `id` = ?', [id]);
    return { deleted: true, mysqlId: id };
  }

  async deleteMysqlUser(value) {
    const current = await this.findMysqlUser(value);
    if (!current) throw Error('User not found');
    await this.deleteMysqlUserById(current.mysqlId);
    return { deleted: true, id: current.id };
  }

  async touchMysqlUserLogin(value) {
    const current = await this.findMysqlUser(value);
    if (!current) return null;
    await this.getMySqlPool().execute('UPDATE `users` SET `last_login_at` = NOW() WHERE `id` = ?', [current.mysqlId]);
    return current;
  }

  async findShiftedMysqlUser(account) {
    // Lignes écrites avec un décalage d'une colonne par un ancien import :
    // legacy_uid s'y retrouve dans `username`, le vrai username dans `display_name`.
    const [rows] = await this.getMySqlPool().execute(
      'SELECT * FROM `users` WHERE `username` = ? OR `display_name` = ? LIMIT 1',
      [account.id, account.username]
    );
    return rows.length ? mysqlUserRowToVaultUser(rows[0]) : null;
  }

  async importVaultUsers(vaultUsers = []) {
    await this.ensureUsersTable();
    const stats = { imported: 0, repaired: 0, skipped: 0, duplicatesRemoved: 0 };
    for (const account of vaultUsers) {
      const expected = {
        legacyUid: account.id, username: String(account.username).toLowerCase(), name: account.name || account.username,
        email: account.email || '', description: account.description || '', role: account.role || 'readonly',
        employeeId: account.employeeId || '', permissionOverrides: account.permissionOverrides || [],
        isDemo: Boolean(account.isDemo), isActive: account.isActive !== false,
        activationRequired: Boolean(account.activationRequired), hash: account.hash || '', salt: account.salt || '',
      };
      // Scan TOUTES les lignes, pas seulement la première candidate : un
      // doublon décalé peut coexister avec la ligne correcte (le `username`
      // décalé contient legacy_uid, donc FIND par id/T LIMIT 1 pouvait
      // déclarer « déjà correct » en ignorant le doublon décalé).
      const rows = await this.listMysqlUserRows();
      const associatedById = new Map();
      for (const row of rows) {
        const mapped = mysqlUserRowToVaultUser(row);
        const isCanonical = mysqlTextEqual(mapped.id, expected.legacyUid, true)
          || mysqlTextEqual(mapped.username, expected.username, true);
        const score = shiftedMysqlUserScore(row, expected);
        if (!isCanonical && score < 2) continue;
        associatedById.set(Number(row.id), { row, mapped, isCanonical, score, mismatches: mysqlUserMismatchCount(mapped, expected) });
      }
      const associated = [...associatedById.values()];
      const canonical = associated.filter((entry) => entry.isCanonical)
        .sort((a, b) => (a.mismatches - b.mismatches) || (b.score - a.score) || (a.mapped.mysqlId - b.mapped.mysqlId))[0] || null;
      const target = canonical || associated.sort((a, b) => (b.score - a.score) || (a.mismatches - b.mismatches) || (a.mapped.mysqlId - b.mapped.mysqlId))[0] || null;
      if (!target) {
        const created = await this.insertMysqlUser({ ...account, password: undefined });
        if (mysqlUserMismatchCount(created, expected) !== 0) throw Error(`Import MySQL incomplet pour « ${expected.username} » : le compte créé ne correspond pas au coffre.`);
        stats.imported += 1;
        continue;
      }
      // Supprimer d'abord les doublons associés (décalés ou candidats en
      // conflit d'unicité), puis réparer la ligne cible par son id brut.
      for (const entry of associated) {
        if (Number(entry.row.id) === Number(target.row.id)) continue;
        await this.deleteMysqlUserById(entry.row.id);
        stats.duplicatesRemoved += 1;
      }
      if (target.mismatches > 0) {
        const repairFields = { ...expected };
        if (target.score >= 2) {
          // La ligne décalée a aussi pollué les colonnes horaires : les
          // normaliser pour qu'elles ne ressemblent plus à des données décalées.
          if (expected.hash && mysqlTextEqual(target.row.last_login_at, expected.hash)) repairFields.lastLoginAt = null;
          if (expected.salt && mysqlTextEqual(target.row.created_at, expected.salt)) repairFields.createdAtNow = true;
          if (expected.role && mysqlTextEqual(target.row.updated_at, expected.role, true)) repairFields.updatedAtNow = true;
        }
        const repaired = await this.updateMysqlUserById(target.row.id, repairFields);
        if (mysqlUserMismatchCount(repaired, expected) !== 0) throw Error(`Réparation MySQL incomplète pour « ${expected.username} » : les colonnes restent incohérentes après UPDATE (vérifiez que la table ciblée est bien celle affichée).`);
        stats.repaired += 1;
      } else {
        stats.skipped += 1;
      }
    }
    return stats;
  }

  async reportingQuery(sql, params = []) {
    if (this.effectiveConfig().type !== 'mysql') throw Error('Reporting query is currently available for MySQL repositories');
    if (!/^\s*SELECT\b/i.test(sql) || /;\s*\S/.test(sql)) throw Error('Reporting repository accepts a single SELECT statement only');
    const [rows] = await this.getMySqlPool(true).execute(sql, params);
    return rows;
  }

  async close() {
    await Promise.all([...this.mysqlPools.values()].map((pool) => pool.end()).concat([...this.pgPools.values()].map((pool) => pool.end())));
    this.mysqlPools.clear(); this.pgPools.clear(); this.columns.clear(); this.usersTableReady = false;
    if (this.mongoClient) { await this.mongoClient.close(); this.mongoClient = null; }
  }
}

module.exports = { ExternalDatabaseManager, STORE_TABLES, snakeToCamel, sourceValue, relationalSourceValue, databaseValue, connectionError, withTimeout };
