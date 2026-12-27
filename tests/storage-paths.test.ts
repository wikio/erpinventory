import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { StoragePathManager } = require('../storage-paths.js');
const roots: string[] = [];
const envKeys = ['SARI_DATA_ROOT','SARI_RUNTIME_DIR','SARI_GED_DIR','SARI_CONTENT_DIR','SARI_PUBLIC_IMAGES_DIR','SARI_STORAGE_PATHS_FILE','SARI_SMTP_CONFIG_FILE','SARI_AUTH_VAULT_FILE','SARI_SESSIONS_FILE','SARI_EXTERNAL_DB_CONFIG_FILE','SARI_EMAIL_TEMPLATES_FILE','SARI_API_TOKENS_FILE'];
function root(){const value=mkdtempSync(join(tmpdir(),'sari-storage-'));roots.push(value);mkdirSync(join(value,'content','config'),{recursive:true});writeFileSync(join(value,'content','config','site.json'),'{}');return value;}
afterEach(()=>{for(const key of envKeys)delete process.env[key];roots.splice(0).forEach(value=>rmSync(value,{recursive:true,force:true}));});

describe('configurable secure storage paths',()=>{
  it('derives persistent Coolify folders from SARI_DATA_ROOT and seeds portable content',()=>{const app=root(),data=root();mkdirSync(join(app,'GED','invoice'),{recursive:true});writeFileSync(join(app,'GED','invoice','legacy.pdf'),'legacy');process.env.SARI_DATA_ROOT=data;const storage=new StoragePathManager(app);expect(storage.get('ged')).toBe(join(data,'private','ged'));expect(storage.runtimeRoot).toBe(join(data,'runtime'));expect(existsSync(join(data,'content','config','site.json'))).toBe(true);expect(readFileSync(join(data,'private','ged','invoice','legacy.pdf'),'utf8')).toBe('legacy');});
  it('gives individual environment variables priority and marks them immutable',()=>{const app=root(),data=root(),ged=join(data,'custom-ged');process.env.SARI_DATA_ROOT=data;process.env.SARI_GED_DIR=ged;const storage=new StoragePathManager(app),description=storage.describe();expect(storage.get('ged')).toBe(ged);expect(description.paths.ged.source).toBe('environment');storage.update({ged:join(data,'ignored')});expect(storage.get('ged')).toBe(ged);});
  it('copies files before switching a configurable directory and persists only server paths',()=>{const app=root(),storage=new StoragePathManager(app),old=storage.get('ged'),next=join(app,'external-ged');mkdirSync(join(old,'invoice'),{recursive:true});writeFileSync(join(old,'invoice','FAC-1.pdf'),'pdf');const result=storage.update({ged:next},{migrate:true});expect(readFileSync(join(next,'invoice','FAC-1.pdf'),'utf8')).toBe('pdf');expect(result.migration[0].files).toBe(1);expect(JSON.parse(readFileSync(storage.configFile,'utf8')).paths.ged).toBe(next);});
  it('rejects relative paths, protected roots and public traversal',()=>{const app=root(),storage=new StoragePathManager(app);expect(()=>storage.update({ged:'../escape'})).toThrow(/absolute/i);expect(()=>storage.update({ged:join(app,'dist')})).toThrow(/protected/i);expect(()=>storage.safeFile('publicImages','../../secret')).toThrow(/invalid|escape/i);});
  it('resolves individual runtime files from environment (Docker volume outside the app folder)',()=>{const app=root(),data=root(),runtime=join(data,'runtime'),external=join(data,'external-config');mkdirSync(external,{recursive:true});writeFileSync(join(external,'smtp.json'),JSON.stringify({host:'smtp.example.test'}));process.env.SARI_RUNTIME_DIR=runtime;process.env.SARI_STORAGE_PATHS_FILE=join(external,'storage-paths.json');process.env.SARI_SMTP_CONFIG_FILE=external;const storage=new StoragePathManager(app);expect(storage.configFile).toBe(join(external,'storage-paths.json'));expect(storage.runtimeFiles.smtpConfig).toBe(join(external,'smtp.json'));expect(storage.runtimeFiles.authVault).toBe(join(runtime,'auth-vault.json'));expect(storage.describe().runtimeFiles.smtpConfig).toMatchObject({envName:'SARI_SMTP_CONFIG_FILE',source:'environment',exists:true});});
});
