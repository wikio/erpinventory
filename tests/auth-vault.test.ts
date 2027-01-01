import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);const{AuthVault,hashPassword}=require('../auth-vault.js');const{resetAdministrator}=require('../scripts/reset-admin-password.js');const roots:string[]=[];
// Test-only bootstrap fixture generated in-code (audit C2): the production
// bootstrap file is generated locally at first run and never committed, so
// tests build their own throwaway identities with the historical test password.
function writeBootstrapFixture(root:string){
  const identities:[string,string,string,boolean][]=[['usr-admin','admin','admin',false],['usr-stock','stock','inventory',true],['usr-import','import','import_export',true],['usr-tenders','tenders','tenders',true],['usr-sales','sales','sales',true],['usr-viewer','viewer','readonly',true]];
  const users=identities.map(([id,username,role,isDemo])=>({id,username,name:username,role,isDemo,...hashPassword('Sari@2026')}));
  mkdirSync(join(root,'secure'),{recursive:true});
  writeFileSync(join(root,'secure','auth-bootstrap.json'),JSON.stringify({users},null,2));
}
function createRoot(){const root=mkdtempSync(join(tmpdir(),'sari-auth-'));roots.push(root);writeBootstrapFixture(root);return root;}
afterEach(()=>roots.splice(0).forEach(root=>rmSync(root,{recursive:true,force:true})));
describe('private authentication vault',()=>{
 it('stores only password hashes in a mode-protected runtime file',()=>{const root=createRoot(),vault=new AuthVault(root),raw=readFileSync(join(root,'.runtime','auth-vault.json'),'utf8');expect(raw).not.toContain('Sari@2026');expect(vault.verify('admin','Sari@2026')?.role).toBe('admin');});
 it('supports administrator-created users, activation tokens and manual reset queue',()=>{const root=createRoot(),vault=new AuthVault(root),created=vault.create({username:'newuser',name:'New User',description:'Institutional sales account',role:'sales',employeeId:'emp-1'});expect(created.user.description).toBe('Institutional sales account');expect(created.temporaryPassword).toHaveLength(18);const activation=vault.issueActivation(created.user.id,'http://localhost:3000');const token=new URL(activation.link).searchParams.get('activation')!;expect(vault.validateToken(token).valid).toBe(true);vault.consumeToken(token,'NewSecure!2026');expect(vault.verify('newuser','NewSecure!2026')).toBeTruthy();expect(vault.requestReset('newuser').status).toBe('pending');});
 it('can hide and deactivate all demo accounts without disabling the primary admin',()=>{const root=createRoot(),vault=new AuthVault(root);vault.settings({showDemoAccounts:true,demoAccountsEnabled:false});expect(vault.settings().showDemoAccounts).toBe(false);expect(vault.verify('sales','Sari@2026')).toBeNull();expect(vault.verify('admin','Sari@2026')).toBeTruthy();});
 it('honours SARI_AUTH_VAULT_FILE outside the runtime directory',()=>{const root=createRoot(),custom=join(root,'outside','auth-vault.json'),previous=process.env.SARI_AUTH_VAULT_FILE;try{process.env.SARI_AUTH_VAULT_FILE=custom;const vault=new AuthVault(root);expect(vault.file).toBe(custom);const raw=readFileSync(custom,'utf8');expect(raw).not.toContain('Sari@2026');expect(vault.verify('admin','Sari@2026')?.role).toBe('admin');expect(existsSync(join(root,'.runtime','auth-vault.json'))).toBe(false);}finally{if(previous===undefined)delete process.env.SARI_AUTH_VAULT_FILE;else process.env.SARI_AUTH_VAULT_FILE=previous;}});
 it('resets only the Administrator password and live servers reload the changed vault',()=>{const root=createRoot(),liveVault=new AuthVault(root);liveVault.settings({demoAccountsEnabled:true});const before=liveVault.list().length,result=resetAdministrator(root,'RecoveryPassword!2026'),vault=new AuthVault(root),raw=readFileSync(join(root,'.runtime','auth-vault.json'),'utf8');expect(result.generated).toBe(false);expect(vault.verify('admin','RecoveryPassword!2026')).toBeTruthy();expect(liveVault.verify('admin','RecoveryPassword!2026')).toBeTruthy();expect(vault.verify('sales','Sari@2026')).toBeTruthy();expect(vault.list()).toHaveLength(before);expect(raw).not.toContain('RecoveryPassword!2026');});
 it('lets the authenticated user change their own password and invalidates pending links',()=>{const root=createRoot(),vault=new AuthVault(root);vault.settings({demoAccountsEnabled:true});const activation=vault.issueActivation('usr-sales','http://localhost'),token=new URL(activation.link).searchParams.get('activation')!;expect(()=>vault.changePassword('usr-sales','wrong','NewSecure!2026')).toThrow(/incorrect/i);vault.changePassword('usr-sales','Sari@2026','NewSecure!2026');expect(vault.verify('sales','Sari@2026')).toBeNull();expect(vault.verify('sales','NewSecure!2026')).toBeTruthy();expect(vault.validateToken(token).valid).toBe(false);});
});
