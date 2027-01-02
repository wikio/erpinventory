import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ExternalDatabaseManager, STORE_TABLES, snakeToCamel, sourceValue, relationalSourceValue, connectionError, withTimeout } = require('../external-db.js');
const temporaryRoots: string[] = [];

afterEach(() => {
  for (const root of temporaryRoots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('normalized external repository', () => {
  it('maps only allowlisted stores and rejects identifier injection', () => {
    const root = mkdtempSync(join(tmpdir(), 'sari-db-'));
    temporaryRoots.push(root);
    const repository = new ExternalDatabaseManager(root);
    expect(repository.tableFor('products')).toBe('products');
    expect(() => repository.tableFor('products; DROP TABLE users')).toThrow(/no normalized repository mapping/);
  });

  it('maps camel-case records to normalized and JSON columns', () => {
    expect(snakeToCamel('linked_product_ids_json')).toBe('linkedProductIdsJson');
    const row = { id: 'product-1', linkedProductIds: ['a', 'b'], name: { fr: 'Nom' } };
    expect(sourceValue(row, 'legacy_uid')).toBe('product-1');
    expect(sourceValue(row, 'linked_product_ids_json')).toEqual(['a', 'b']);
    expect(sourceValue(row, 'name_json')).toEqual({ fr: 'Nom' });
    expect(sourceValue({ value:'inspection-est', order:3 }, 'option_value')).toBe('inspection-est');
    expect(sourceValue({ value:'inspection-est', order:3 }, 'sort_order')).toBe(3);
    expect(sourceValue({ id:'prod-1', order:12 }, 'display_order')).toBe(12);
  });

  it('normalizes coupons, sequence counters and roles for relational constraints', () => {
    const coupon={id:'coupon-welcome',code:'SARI10',label:'Remise partenaire',discountType:'percentage',value:10,validFrom:'2026-01-01',validTo:'2026-12-31'};
    expect(relationalSourceValue('coupons',coupon,'name_json')).toEqual({fr:'Remise partenaire',ar:'Remise partenaire',en:'Remise partenaire'});
    expect(relationalSourceValue('coupons',coupon,'discount_expression')).toBe('10%');
    expect(relationalSourceValue('coupons',coupon,'effective_date')).toBe('2026-01-01');
    const counter={id:'CLI:preview:01:::',code:'CLI',value:4};
    expect(relationalSourceValue('sequence_counters',counter,'document_code')).toBe('CLI');
    expect(relationalSourceValue('sequence_counters',counter,'period_key')).toBe('preview:01:::');
    expect(relationalSourceValue('sequence_counters',counter,'counter_value')).toBe(4);
    expect(relationalSourceValue('roles',{id:'admin',name:'Administrateur',permissions:['*']},'code')).toBe('admin');
  });

  it('covers every external IndexedDB entity mapping', () => {
    expect(Object.keys(STORE_TABLES)).toHaveLength(99);
    expect(new Set(Object.values(STORE_TABLES)).size).toBeGreaterThan(60);
  });

  it('enforces a hard deadline even when a driver never settles', async () => {
    await expect(withTimeout(new Promise(()=>{}),20,'Test connector')).rejects.toMatchObject({code:'ETIMEDOUT'});
  });

  it('explains that a successful test must still be saved before preflight', async () => {
    const root=mkdtempSync(join(tmpdir(),'sari-db-'));temporaryRoots.push(root);const repository=new ExternalDatabaseManager(root);
    repository.config={type:'indexeddb',active:false};
    await expect(repository.migrationPreflight()).rejects.toMatchObject({code:'DB_NOT_CONFIGURED'});
  });

  it('classifies actionable connection failures', () => {
    expect(connectionError({code:'ECONNREFUSED',message:'connect failed'},{type:'mysql',host:'db',port:3306}).message).toMatch(/Connexion refusée/);
    expect(connectionError({code:'28P01',message:'password authentication failed'},{type:'postgresql'}).message).toMatch(/mot de passe PostgreSQL/);
    expect(connectionError({name:'MongoServerSelectionError',message:'timed out'},{type:'mongodb'}).message).toMatch(/MongoDB/);
  });

  it('keeps live UI secrets in server memory and exposes diagnostics safely', () => {
    const root=mkdtempSync(join(tmpdir(),'sari-db-'));temporaryRoots.push(root);const repository=new ExternalDatabaseManager(root);
    repository.sessionSecrets.set('mysql','memory-only');repository.config={type:'mysql',host:'db',port:3306,database:'sari',username:'erp',active:true};
    expect(repository.effectiveConfig().password).toBe('memory-only');
    repository.log('info','connection.attempt','Testing',{host:'db'});
    expect(repository.diagnosticLog(0)[0]).toMatchObject({event:'connection.attempt',message:'Testing'});
    expect(repository.publicConfig()).toMatchObject({hasPassword:true,secretsSource:'server-memory'});
  });

  it('suspends a persisted active backend after restart when its secret is unavailable',()=>{const root=mkdtempSync(join(tmpdir(),'sari-db-'));temporaryRoots.push(root);const previous=process.env.SARI_DB_PASSWORD;delete process.env.SARI_DB_PASSWORD;try{const repository=new ExternalDatabaseManager(root);repository.config={type:'mysql',host:'db',database:'sari',username:'erp',active:true};expect(repository.publicConfig()).toMatchObject({requestedActive:true,active:false,credentialsReady:false,credentialError:'DB_SECRET_REQUIRED'});expect(()=>repository.effectiveConfig()).toThrow(/mot de passe/);}finally{if(previous===undefined)delete process.env.SARI_DB_PASSWORD;else process.env.SARI_DB_PASSWORD=previous;}});

  it('reports the same env-first target that effectiveConfig connects to',()=>{
    const root=mkdtempSync(join(tmpdir(),'sari-db-'));temporaryRoots.push(root);
    const keys=['SARI_DB_TYPE','SARI_DB_HOST','SARI_DB_PORT','SARI_DB_NAME','SARI_DB_USER','SARI_DB_PASSWORD'];
    const previous=Object.fromEntries(keys.map((key)=>[key,process.env[key]]));
    try{
      process.env.SARI_DB_TYPE='mysql';process.env.SARI_DB_HOST='env-host';process.env.SARI_DB_PORT='3307';process.env.SARI_DB_NAME='env-db';process.env.SARI_DB_USER='env-user';process.env.SARI_DB_PASSWORD='env-password';
      const repository=new ExternalDatabaseManager(root);
      repository.config={type:'postgresql',host:'file-host',port:5432,database:'file-db',username:'file-user',active:true};
      expect(repository.publicConfig()).toMatchObject({type:'mysql',host:'env-host',port:'3307',database:'env-db',username:'env-user'});
      expect(repository.effectiveConfig()).toMatchObject({type:'mysql',host:'env-host',port:3307,database:'env-db',username:'env-user'});
    }finally{
      for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}
    }
  });

  it('pauses queued external-only mutations instead of hammering migrate-batch without a backend',()=>{const sync=readFileSync(join(process.cwd(),'js','sync.js'),'utf8');expect(sync).toContain('externalSyncUnavailable()');expect(sync).toContain('if (this.externalSyncUnavailable()) { paused++; continue; }');expect(sync).toContain('result.failed[0].reason');expect(sync).toContain("err?.code==='DB_SECRET_REQUIRED'");expect(sync).toContain('Queue pass completed:');});

  it('never persists passwords in runtime metadata', () => {
    const root = mkdtempSync(join(tmpdir(), 'sari-db-'));
    temporaryRoots.push(root);
    const repository = new ExternalDatabaseManager(root);
    repository.save({ type: 'mysql', host: 'db', database: 'sari', username: 'erp', password: 'secret', active: false });
    const stored = readFileSync(join(root, '.runtime', 'external-db.json'), 'utf8');
    expect(stored).not.toContain('secret');
    expect(JSON.parse(stored)).not.toHaveProperty('password');
  });

  it('honours SARI_EXTERNAL_DB_CONFIG_FILE outside the runtime directory', () => {
    const root = mkdtempSync(join(tmpdir(), 'sari-db-'));
    temporaryRoots.push(root);
    const custom = join(root, 'outside', 'external-db.json');
    const previous = process.env.SARI_EXTERNAL_DB_CONFIG_FILE;
    try {
      process.env.SARI_EXTERNAL_DB_CONFIG_FILE = custom;
      const repository = new ExternalDatabaseManager(root);
      expect(repository.configFile).toBe(custom);
      repository.save({ type: 'mysql', host: 'db', database: 'sari', username: 'erp', password: 'secret', active: false });
      expect(existsSync(custom)).toBe(true);
      expect(existsSync(join(root, '.runtime', 'external-db.json'))).toBe(false);
      expect(readFileSync(custom, 'utf8')).not.toContain('secret');
    } finally {
      if (previous === undefined) delete process.env.SARI_EXTERNAL_DB_CONFIG_FILE; else process.env.SARI_EXTERNAL_DB_CONFIG_FILE = previous;
    }
  });
});

describe('tender requested items / bid lines MySQL JSON columns', () => {
  it('maps requested_items and bid_lines columns to the camel-case record fields', () => {
    const row = { requestedItems: [{ designation: 'Moniteur', quantity: 2, remarks: '' }], bidLines: [{ productId: 'p1', priceMode: 'manual', unitPrice: 100 }] };
    expect(relationalSourceValue('tenders', row, 'requested_items')).toEqual(row.requestedItems);
    expect(relationalSourceValue('tenders', row, 'bid_lines')).toEqual(row.bidLines);
    expect(sourceValue(row, 'requested_items')).toEqual(row.requestedItems);
    expect(sourceValue(row, 'bid_lines')).toEqual(row.bidLines);
  });

  it('adds missing JSON columns to the MySQL tenders table and refreshes the column cache', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sari-db-'));
    temporaryRoots.push(root);
    const repository = new ExternalDatabaseManager(root);
    const queries: string[] = [];
    let columnRows: Array<{ name: string; dataType: string }> = [{ name: 'id', dataType: 'bigint' }, { name: 'reference_code', dataType: 'varchar' }];
    const connection = {
      execute: async () => [columnRows],
      query: async (sql: string) => {
        queries.push(sql);
        if (/ADD COLUMN `requested_items`/.test(sql)) columnRows = [...columnRows, { name: 'requested_items', dataType: 'json' }];
        if (/ADD COLUMN `bid_lines`/.test(sql)) columnRows = [...columnRows, { name: 'bid_lines', dataType: 'json' }];
      }
    };
    await repository.ensureMySqlTenderJsonColumns(connection);
    expect(queries.some(q => q.includes('ADD COLUMN `requested_items` JSON NULL'))).toBe(true);
    expect(queries.some(q => q.includes('ADD COLUMN `bid_lines` JSON NULL'))).toBe(true);
    const names = (await repository.mysqlColumns(connection, 'tenders')).map((c: { name: string }) => c.name);
    expect(names).toContain('requested_items');
    expect(names).toContain('bid_lines');
    queries.length = 0;
    await repository.ensureMySqlTenderJsonColumns(connection);
    expect(queries).toHaveLength(0);
  });
});

describe('tender parent code / lot MySQL columns', () => {
  it('maps tender_code, lot_number and lot_label columns to the camel-case record fields', () => {
    const row = { tenderCode: 'AO-2026-CHU-01', lotNumber: 2, lotLabel: 'Lot 2' };
    expect(relationalSourceValue('tenders', row, 'tender_code')).toBe('AO-2026-CHU-01');
    expect(relationalSourceValue('tenders', row, 'lot_number')).toBe(2);
    expect(relationalSourceValue('tenders', row, 'lot_label')).toBe('Lot 2');
    expect(sourceValue(row, 'tender_code')).toBe('AO-2026-CHU-01');
  });

  it('adds missing tender_code / lot_number / lot_label columns to the MySQL tenders table', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sari-db-'));
    temporaryRoots.push(root);
    const repository = new ExternalDatabaseManager(root);
    const queries: string[] = [];
    let columnRows: Array<{ name: string; dataType: string }> = [{ name: 'id', dataType: 'bigint' }, { name: 'reference_code', dataType: 'varchar' }];
    const connection = {
      execute: async () => [columnRows],
      query: async (sql: string) => {
        queries.push(sql);
        const added = sql.match(/ADD COLUMN `(\w+)`/);
        if (added && !columnRows.some(c => c.name === added[1])) {
          columnRows = [...columnRows, { name: added[1], dataType: sql.includes('VARCHAR') ? 'varchar' : 'json' }];
        }
      }
    };
    await repository.ensureMySqlTenderLotColumns(connection);
    expect(queries.some(q => q.includes('ADD COLUMN `tender_code` VARCHAR(100) NULL'))).toBe(true);
    expect(queries.some(q => q.includes('ADD COLUMN `lot_number` VARCHAR(50) NULL'))).toBe(true);
    expect(queries.some(q => q.includes('ADD COLUMN `lot_label` VARCHAR(255) NULL'))).toBe(true);
    const names = (await repository.mysqlColumns(connection, 'tenders')).map((c: { name: string }) => c.name);
    expect(names).toContain('tender_code');
    expect(names).toContain('lot_number');
    expect(names).toContain('lot_label');
    queries.length = 0;
    await repository.ensureMySqlTenderLotColumns(connection);
    expect(queries).toHaveLength(0);
  });
});

describe('deleteRecord by legacy id (demo purge propagation)', () => {
  function stubManager(calls: any[]) {
    const root = mkdtempSync(join(tmpdir(), 'sari-del-'));
    temporaryRoots.push(root);
    const manager: any = new ExternalDatabaseManager(root);
    manager.publicConfig = () => ({ active: true });
    manager.effectiveConfig = () => ({ type: 'mysql', database: 'sari_test' });
    manager.getMySqlPool = () => ({ execute: async (sql: string, params: any[]) => { calls.push({ sql, params }); return [{}]; } });
    return manager;
  }

  it('deletes by legacy_uid when a recordId is given (even without numericId)', async () => {
    const calls: any[] = [];
    const manager = stubManager(calls);
    const result = await manager.deleteRecord('employees', undefined, 'emp-admin');
    expect(result.deleted).toBe(true);
    expect(result.recordId).toBe('emp-admin');
    expect(calls).toHaveLength(1);
    expect(calls[0].sql).toContain('legacy_uid');
    expect(calls[0].params).toEqual(['emp-admin']);
  });

  it('keeps the numeric-id path unchanged', async () => {
    const calls: any[] = [];
    const manager = stubManager(calls);
    const result = await manager.deleteRecord('employees', 42);
    expect(result.numericId).toBe(42);
    expect(calls[0].sql).toContain('WHERE id = ?');
    expect(calls[0].params).toEqual([42]);
  });

  it('rejects deletions without any identifier', async () => {
    const manager = stubManager([]);
    await expect(manager.deleteRecord('employees')).rejects.toThrow(/numericId|recordId/);
  });
});

describe('listRecords (remote read used by MySQL restore)', () => {
  it('returns parsed payload records from the external database', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sari-pull-'));
    temporaryRoots.push(root);
    const manager: any = new ExternalDatabaseManager(root);
    manager.publicConfig = () => ({ active: true, type: 'mysql' });
    const queries: string[] = [];
    const connection = {
      execute: async () => [[{ name: 'payload_json' }]],
      query: async (sql: string) => {
        queries.push(sql);
        return [[
          { payload: JSON.stringify({ id: 'emp-1', firstName: 'Amel', updatedAt: '2026-01-01T00:00:00.000Z' }) },
          { payload: JSON.stringify({ id: 'emp-2', firstName: 'Nadir', updatedAt: '2026-01-02T00:00:00.000Z' }) },
          { payload: 'not-json' }
        ]];
      },
      release() {}
    };
    manager.getMySqlPool = () => ({ getConnection: async () => connection });
    const records = await manager.listRecords('employees');
    expect(records).toHaveLength(2);
    expect(records.map((r: any) => r.id)).toEqual(['emp-1', 'emp-2']);
    expect(queries.some(sql => sql.includes('payload_json'))).toBe(true);
  });
});

describe('listRecords pagination and legacy fallback', () => {
  function stubConnection(columns: any[], handler: (sql: string) => any[]) {
    return {
      execute: async () => [columns],
      query: async (sql: string) => [handler(sql)],
      release() {}
    };
  }

  it('pages through all rows instead of stopping at 500', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sari-page-'));
    temporaryRoots.push(root);
    const manager: any = new ExternalDatabaseManager(root);
    manager.publicConfig = () => ({ active: true, type: 'mysql' });
    const makeRows = (from: number, count: number) => Array.from({ length: count }, (_, i) => ({ payload: JSON.stringify({ id: `emp-${from + i}` }) }));
    const connection = stubConnection([{ name: 'payload_json' }], sql => sql.includes('OFFSET 500') ? makeRows(500, 1) : makeRows(0, 500));
    manager.getMySqlPool = () => ({ getConnection: async () => connection });
    const records = await manager.listRecords('employees');
    expect(records).toHaveLength(501);
    expect(records[500].id).toBe('emp-500');
  });

  it('falls back to legacy_uid when the payload has no id', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sari-legacy-'));
    temporaryRoots.push(root);
    const manager: any = new ExternalDatabaseManager(root);
    manager.publicConfig = () => ({ active: true, type: 'mysql' });
    const connection = stubConnection(
      [{ name: 'payload_json' }, { name: 'legacy_uid' }],
      () => [{ legacy_uid: 'emp-9', payload: JSON.stringify({ firstName: 'Sara' }) }]
    );
    manager.getMySqlPool = () => ({ getConnection: async () => connection });
    const records = await manager.listRecords('employees');
    expect(records).toEqual([{ firstName: 'Sara', id: 'emp-9' }]);
  });
});

describe('sync-diagnostics fixes: NOT NULL columns and identity reconciliation', () => {
  const col = (name: string, dataType: string, nullable = 'YES', defaultValue: any = null) => ({ name, dataType, nullable, defaultValue });

  function fakeConnection(columns: any[], onExecute?: (sql: string, params: any[]) => any) {
    const calls: { sql: string; params: any[] }[] = [];
    return {
      calls,
      beginTransaction: async () => {},
      commit: async () => {},
      release: () => {},
      query: async () => [[]],
      execute: async (sql: string, params: any[] = []) => {
        calls.push({ sql, params });
        if (sql.includes('information_schema.COLUMNS')) return [columns];
        if (onExecute) return onExecute(sql, params);
        return [[]];
      }
    };
  }

  function migrationManager(connection: any, validIds: number[] = [1, 7, 5]) {
    const root = mkdtempSync(join(tmpdir(), 'sari-mig-'));
    temporaryRoots.push(root);
    const manager: any = new ExternalDatabaseManager(root);
    manager.publicConfig = () => ({ active: true, type: 'mysql' });
    manager.effectiveConfig = () => ({ type: 'mysql', host: 'h', port: 3306, database: 'db', user: 'u', password: 'p' });
    manager.getMySqlPool = () => ({
      getConnection: async () => connection,
      execute: async (_sql: string, params: any[] = []) => [[{ count: params.filter((id: any) => validIds.includes(Number(id))).length }]]
    });
    return manager;
  }

  const insertParamsByColumn = (connection: any) => {
    const insert = connection.calls.find((c: any) => c.sql.startsWith('INSERT'));
    expect(insert).toBeTruthy();
    const cols = insert.sql.match(/\(([^)]+)\) VALUES/)![1].split(',').map((c: string) => c.trim().replace(/`/g, ''));
    return Object.fromEntries(cols.map((c: string, i: number) => [c, insert.params[i]]));
  };

  it('never sends NULL into the NOT NULL bank_rib column (empty string stays empty)', async () => {
    const columns = [
      col('id', 'bigint', 'NO'), col('legacy_uid', 'varchar'), col('language', 'varchar', 'NO', 'fr'),
      col('bank_rib', 'varchar', 'NO', 'BNA défaut'), col('payload_json', 'json', 'NO')
    ];
    const connection: any = fakeConnection(columns);
    const manager = migrationManager(connection);
    const result = await manager.migrateBatch('settings', [{ id: 'app-settings', numericId: 1, language: 'fr', bankRib: '' }]);
    expect(result.migrated).toBe(1);
    expect(result.failed).toEqual([]);
    expect(insertParamsByColumn(connection).bank_rib).toBe('');
  });

  it('omits an unresolved NOT NULL FK (shipments.supplier_id) instead of sending NULL', async () => {
    const columns = [
      col('id', 'bigint', 'NO'), col('legacy_uid', 'varchar'),
      col('supplier_id', 'bigint', 'NO'), col('supplier_name', 'varchar', 'NO'), col('payload_json', 'json', 'NO')
    ];
    const connection: any = fakeConnection(columns);
    const manager = migrationManager(connection);
    const result = await manager.migrateBatch('shipments', [{ id: 'SHIP-2026-003', numericId: 7, supplierId: 'sup-ghost', supplierName: 'Fournisseur X' }]);
    expect(result.migrated).toBe(1);
    const params = insertParamsByColumn(connection);
    expect(params.supplier_id).toBeUndefined();
    expect(Object.values(params)).not.toContain(null);
    expect(params.supplier_name).toBe('Fournisseur X');
  });

  it('updates the canonical row when legacy_uid already exists under a different numeric id', async () => {
    const columns = [col('id', 'bigint', 'NO'), col('legacy_uid', 'varchar'), col('name', 'varchar', 'NO'), col('payload_json', 'json', 'NO')];
    const connection: any = fakeConnection(columns, sql =>
      sql.includes('WHERE legacy_uid') ? [[{ id: 3 }]] : [[]]);
    const manager = migrationManager(connection, [3]);
    const result = await manager.migrateBatch('documentTemplates', [{ id: 'doc-tpl-sari-total', numericId: 9, name: 'Template X' }]);
    expect(result.failed).toEqual([]);
    expect(result.verified).toBe(1); // le vérificateur ne compte que l'id canonique 3
    expect(connection.calls.some((c: any) => c.sql.startsWith('INSERT'))).toBe(false);
    const update = connection.calls.find((c: any) => c.sql.startsWith('UPDATE'));
    expect(update.sql).toContain('WHERE id = ?');
    expect(update.params[update.params.length - 1]).toBe(3);
    expect(update.params).toContain('Template X');
  });

  it('falls back to an in-place update when INSERT hits a duplicate entry', async () => {
    const columns = [col('id', 'bigint', 'NO'), col('legacy_uid', 'varchar'), col('name', 'varchar', 'NO')];
    const connection: any = fakeConnection(columns, sql => {
      if (sql.startsWith('INSERT')) throw Object.assign(new Error("Duplicate entry '5' for key 'PRIMARY'"), { code: 'ER_DUP_ENTRY' });
      return [[]];
    });
    const manager = migrationManager(connection);
    const result = await manager.migrateBatch('documentTemplates', [{ id: 'tpl-1', numericId: 5, name: 'T1' }]);
    expect(result.migrated).toBe(1);
    expect(result.failed).toEqual([]);
    expect(result.verified).toBe(1);
  });

  it('reconciles payslips by employee+period natural key', async () => {
    const columns = [
      col('id', 'bigint', 'NO'), col('legacy_uid', 'varchar'),
      col('employee_id', 'bigint', 'NO'), col('period', 'varchar', 'NO'), col('payload_json', 'json', 'NO')
    ];
    const connection: any = fakeConnection(columns, sql => {
      if (sql.includes('WHERE legacy_uid')) return [[]];
      if (sql.includes('WHERE employee_id')) return [[{ id: 4 }]];
      return [[]];
    });
    const manager = migrationManager(connection, [4]);
    const result = await manager.migrateBatch('payslips', [{ id: 'payslip-new', numericId: 11, employeeId: 3, period: '2026-09' }]);
    expect(result.failed).toEqual([]);
    expect(result.verified).toBe(1);
    expect(connection.calls.some((c: any) => c.sql.startsWith('INSERT'))).toBe(false);
  });

  it('ships migration 034 relaxing the four NOT NULL columns seen in diagnostics', () => {
    const migration = readFileSync(join(process.cwd(), 'sql/migrations/034_relax_sync_not_null_columns.sql'), 'utf8');
    expect(migration).toContain('ALTER TABLE `app_settings` MODIFY `bank_rib` VARCHAR(200) NULL');
    expect(migration).toContain('ALTER TABLE `shipments` MODIFY `supplier_id` BIGINT UNSIGNED NULL');
    expect(migration).toContain('ALTER TABLE `bank_accounts` MODIFY `bank_id` BIGINT UNSIGNED NULL');
    expect(migration).toContain('ALTER TABLE `product_lots` MODIFY `product_id` BIGINT UNSIGNED NULL');
    const schema = readFileSync(join(process.cwd(), 'sql/schema.sql'), 'utf8');
    expect(schema).toContain('`bank_rib` VARCHAR(200) NULL');
    expect(schema).toContain('`supplier_id` BIGINT UNSIGNED NULL');
  });
});
