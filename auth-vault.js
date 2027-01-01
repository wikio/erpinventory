'use strict';

const fs=require('fs');const path=require('path');const crypto=require('crypto');
const { resolveRuntimeFile } = require('./storage-paths');
const SCRYPT_TARGET={N:65536,r:8,p:1,maxmem:128*1024*1024};
const SCRYPT_LEGACY={N:16384,r:8,p:1,maxmem:64*1024*1024};
const DUMMY_SALT='sari-dummy-salt-0000';
function hashPassword(password,salt=crypto.randomBytes(16).toString('hex')){return{salt,hash:crypto.scryptSync(String(password),salt,64,SCRYPT_TARGET).toString('hex')};}
function verifyPassword(password,salt,hash){
  const expected=Buffer.from(String(hash||''),'hex');
  if(!expected.length||expected.length!==64)return{ok:false,legacy:false};
  const candidate=crypto.scryptSync(String(password||''),String(salt||''),64,SCRYPT_TARGET);
  if(candidate.length===expected.length&&crypto.timingSafeEqual(candidate,expected))return{ok:true,legacy:false};
  const legacyCandidate=crypto.scryptSync(String(password||''),String(salt||''),64,SCRYPT_LEGACY);
  return legacyCandidate.length===expected.length&&crypto.timingSafeEqual(legacyCandidate,expected)?{ok:true,legacy:true}:{ok:false,legacy:false};
}
function burnDummyScrypt(password){try{crypto.scryptSync(String(password||''),DUMMY_SALT,64,SCRYPT_TARGET);}catch(_){}}
function secureToken(){return crypto.randomBytes(32).toString('base64url');}function tokenHash(token){return crypto.createHash('sha256').update(String(token)).digest('hex');}
function securePassword(length=18){const chars='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';let out='';for(let i=0;i<length;i++)out+=chars[crypto.randomInt(chars.length)];return out;}
class AuthVault{
  constructor(root,runtimeRoot=path.join(root,'.runtime')){this.file=resolveRuntimeFile(root,runtimeRoot,'SARI_AUTH_VAULT_FILE','auth-vault.json');const envBootstrap=process.env.SARI_AUTH_BOOTSTRAP_FILE;this.bootstrapFile=envBootstrap?(path.isAbsolute(envBootstrap)?envBootstrap:path.join(root,envBootstrap)):path.join(root,'secure','auth-bootstrap.json');this.bootstrap=this.loadOrCreateBootstrap();if(this.bootstrap.users.some(u=>u&&u.isDemo))console.warn('[AuthVault] Attention : le fichier d’amorçage contient des comptes démo (ancienne version). Ne les activez pas en production et préférez les supprimer définitivement.');this.data=this.load();this.fileMtime=this.mtime();}
  loadOrCreateBootstrap(){
    try{const parsed=JSON.parse(fs.readFileSync(this.bootstrapFile,'utf8'));if(parsed&&Array.isArray(parsed.users)&&parsed.users.some(u=>u&&u.username==='admin'&&u.salt&&u.hash))return parsed;throw Error('Invalid bootstrap file');}
    catch(error){
      // First run (or bootstrap file removed): generate ONE administrator account
      // with a random password. The plaintext is written once to a 0600 runtime
      // file — never committed to Git, never a published default (audit C2).
      const password=securePassword(20),credentials=hashPassword(password);
      const bootstrap={users:[{id:'usr-admin',username:'admin',name:'Administrateur',role:'admin',isDemo:false,...credentials}]};
      try{fs.mkdirSync(path.dirname(this.bootstrapFile),{recursive:true});const tmp=`${this.bootstrapFile}.${process.pid}.tmp`;fs.writeFileSync(tmp,JSON.stringify(bootstrap,null,2),{mode:0o600});fs.renameSync(tmp,this.bootstrapFile);try{fs.chmodSync(this.bootstrapFile,0o600);}catch(_){}}catch(writeError){console.warn('[AuthVault] Impossible de persister le fichier d’amorçage:',writeError?.message||writeError);}
      try{const noteFile=path.join(path.dirname(this.file),'initial-admin-password.txt');fs.mkdirSync(path.dirname(noteFile),{recursive:true});fs.writeFileSync(noteFile,`SARI ERP — mot de passe initial du compte « admin »\nUtilisateur : admin\nMot de passe : ${password}\n\nÀ utiliser une seule fois pour la première connexion, puis SUPPRIMER ce fichier et changer le mot de passe (Comptes utilisateurs → votre profil).\n`,{mode:0o600});console.warn(`[AuthVault] Premier démarrage : compte administrateur créé. Son mot de passe initial a été écrit dans ${noteFile} — supprimez ce fichier après la première connexion.`);}catch(_){}
      return bootstrap;
    }
  }
  defaults(){return{version:1,settings:{showDemoAccounts:false,demoAccountsEnabled:false,activationQrSize:190},users:this.bootstrapUsers(),requests:[],tokens:[]};}
  contentHash(raw){return crypto.createHash('sha256').update(raw||'').digest('hex');}
  bootstrapUsers(){return this.bootstrap.users.map(user=>({...user,isActive:true,email:'',employeeId:'',permissionOverrides:[],createdAt:new Date().toISOString()}));}
  // NOTE (audit C2): bootstrap accounts are ONLY seeded when the vault file is
  // first created (see load()). Deleting an account from the vault is permanent:
  // it is never resurrected from the bootstrap file on later loads. Restoring
  // missing bootstrap accounts is an explicit manual action (scripts/repair-auth-vault.js).
  load(){
    const defaults=this.defaults();
    let raw;
    try{raw=fs.readFileSync(this.file,'utf8');}catch(error){
      if(error&&error.code==='ENOENT'){this.persist(defaults);return defaults;}
      // Unreadable vault (lock, antivirus, disk glitch): serve the bootstrap
      // accounts from memory but NEVER overwrite the file — the real accounts
      // on disk must survive until a later load or the repair script reads them.
      console.warn('[AuthVault] auth-vault.json illisible au démarrage, comptes d’amorçage restaurés en mémoire sans écraser le fichier:',error?.message||error);
      return defaults;
    }
    try{
      const stored=JSON.parse(raw);
      const data={...defaults,...stored,settings:{...defaults.settings,...(stored.settings||{})}};
      this.fileHash=this.contentHash(raw);
      return data;
    }catch(error){
      this.fileHash=this.contentHash(raw);
      console.warn('[AuthVault] auth-vault.json illisible au démarrage, comptes d’amorçage restaurés en mémoire sans écraser le fichier:',error?.message||error);
      return defaults;
    }
  }
  mtime(){try{return fs.statSync(this.file).mtimeMs;}catch(_){return 0;}}
  // Content-based change detection (mtime granularity is unreliable on some
  // filesystems): an externally repaired vault is picked up at the next
  // login or accounts listing, without restarting the server.
  reloadIfChanged(){
    let raw;
    try{raw=fs.readFileSync(this.file,'utf8');}catch(_){return false;}
    const hash=this.contentHash(raw);
    if(hash===this.fileHash)return false;
    try{
      const defaults=this.defaults(),stored=JSON.parse(raw);
      const data={...defaults,...stored,settings:{...defaults.settings,...(stored.settings||{})}};
      this.data=data;this.fileHash=hash;
      return true;
    }catch(_){return false;}
  }
  persist(value=this.data){
    fs.mkdirSync(path.dirname(this.file),{recursive:true});
    const tmp=`${this.file}.${process.pid}.tmp`;
    const serialized=JSON.stringify(value,null,2);
    fs.writeFileSync(tmp,serialized,{mode:0o600});
    // Windows/antivirus transiently lock the target file (EPERM on
    // rename-over): retry briefly, then fall back to a direct write.
    const sleepSync=(ms)=>{try{Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);}catch(_){}};
    let renamed=false,lastError=null;
    for(let attempt=0;attempt<15&&!renamed;attempt++){
      try{fs.renameSync(tmp,this.file);renamed=true;}
      catch(error){
        lastError=error;
        if(!['EPERM','EBUSY','EACCES'].includes(error?.code))throw error;
        sleepSync(200);
      }
    }
    if(!renamed){
      try{
        fs.writeFileSync(this.file,serialized,{mode:0o600});
        try{fs.unlinkSync(tmp);}catch(_){}
      }catch(fallbackError){throw lastError||fallbackError;}
    }
    try{fs.chmodSync(this.file,0o600);}catch(_){}
    this.data=value;this.fileHash=this.contentHash(serialized);this.fileMtime=this.mtime();
  }
  public(user){if(!user)return null;const{salt,hash,totpSecret,totpPendingSecret,backupCodeHashes,...safe}=user;return{...safe,twoFactorEnabled:Boolean((user.totpEnabled&&user.totpSecret)||user.twoFactorEnabled)};}
  list(){return this.data.users.map(user=>this.public(user));}find(value){return this.data.users.find(user=>user.id===value||user.username===String(value).toLowerCase()||user.email&&user.email.toLowerCase()===String(value).toLowerCase());}
  verify(username,password){this.reloadIfChanged();const user=this.find(String(username).toLowerCase());if(!user||!user.isActive||(user.isDemo&&!this.data.settings.demoAccountsEnabled)){burnDummyScrypt(password);return null;}const check=verifyPassword(password,user.salt,user.hash);if(!check.ok)return null;if(check.legacy){Object.assign(user,hashPassword(password));user.updatedAt=new Date().toISOString();try{this.persist();}catch(_){}}return user;}
  create(input){if(this.find(input.username))throw Error('Username already exists');const password=input.password||securePassword(),credentials=hashPassword(password),user={id:`usr-${crypto.randomUUID()}`,username:String(input.username).trim().toLowerCase(),name:String(input.name||input.username),email:String(input.email||''),description:String(input.description||''),role:input.role||'readonly',employeeId:input.employeeId||'',permissionOverrides:input.permissionOverrides||[],isDemo:false,isActive:input.isActive!==false,activationRequired:Boolean(input.activationRequired),...credentials,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};this.data.users.push(user);this.persist();return{user:this.public(user),temporaryPassword:password};}
  update(id,input){const user=this.find(id);if(!user)throw Error('User not found');for(const field of ['name','email','description','role','employeeId','permissionOverrides','isActive'])if(input[field]!==undefined)user[field]=input[field];if(input.username&&input.username!==user.username){if(this.find(input.username))throw Error('Username already exists');user.username=String(input.username).toLowerCase();}if(input.password)Object.assign(user,hashPassword(input.password));user.updatedAt=new Date().toISOString();this.persist();return this.public(user);}
  updateTotp(id,fields={}){
    const user=this.find(id);
    if(!user)throw Error('User not found');
    // null/undefined clears the stored field (disable/reset); other values are set.
    for(const field of ['totpSecret','totpPendingSecret','totpEnabled','totpConfirmedAt','backupCodeHashes']){
      if(!(field in fields))continue;
      if(fields[field]===null||fields[field]===undefined)delete user[field];
      else user[field]=fields[field];
    }
    user.updatedAt=new Date().toISOString();
    this.persist();
    return this.public(user);
  }
  changePassword(id,currentPassword,newPassword){this.reloadIfChanged();const user=this.find(id);if(!user){const error=Error('User not found');error.code='USER_NOT_FOUND';throw error;}if(!this.verify(user.username,currentPassword)){const error=Error('Current password is incorrect');error.code='CURRENT_PASSWORD_INCORRECT';throw error;}const password=String(newPassword||'');if(password.length<10){const error=Error('New password must contain at least 10 characters');error.code='PASSWORD_TOO_SHORT';throw error;}if(String(currentPassword)===password){const error=Error('New password must be different from current password');error.code='PASSWORD_UNCHANGED';throw error;}Object.assign(user,hashPassword(password),{activationRequired:false,passwordChangedAt:new Date().toISOString(),updatedAt:new Date().toISOString()});this.data.tokens.filter(token=>token.userId===user.id&&!token.usedAt).forEach(token=>{token.usedAt=new Date().toISOString();});this.persist();return this.public(user);}
  delete(id){const user=this.find(id);if(!user)throw Error('User not found');if(user.username==='admin')throw Error('The primary Administrator cannot be deleted');this.data.users=this.data.users.filter(item=>item.id!==user.id);this.persist();return{deleted:true,id:user.id};}
  touchLogin(id){const user=this.find(id);if(user){user.lastLoginAt=new Date().toISOString();this.persist();}}
  settings(input){if(input){Object.assign(this.data.settings,input);this.data.settings.showDemoAccounts=false;this.persist();}return{...this.data.settings,showDemoAccounts:false};}
  requestReset(identifier,requestMeta={}){const user=this.find(identifier),existing=this.data.requests.find(item=>item.status==='pending'&&((user&&item.userId===user.id)||(!user&&item.username===String(identifier))));if(existing)return{id:existing.id,status:'pending'};const request={id:`reset-${crypto.randomUUID()}`,userId:user?.id||'',username:user?.username||String(identifier),email:user?.email||'',status:'pending',requestedAt:new Date().toISOString(),requestMeta};this.data.requests.push(request);this.persist();return{id:request.id,status:'pending'};}
  requests(){return this.data.requests.map(request=>({...request}));}
  issueToken(userId,purpose='reset'){const raw=secureToken(),entry={id:`token-${crypto.randomUUID()}`,userId,purpose,hash:tokenHash(raw),createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+24*60*60*1000).toISOString(),usedAt:null};this.data.tokens.push(entry);this.persist();return{raw,entry};}
  rejectRequest(id){const request=this.data.requests.find(item=>item.id===id);if(!request)throw Error('Request not found');request.status='rejected';request.processedAt=new Date().toISOString();request.processedBy='admin';this.persist();return{...request};}
  approveRequest(id,baseUrl){const request=this.data.requests.find(item=>item.id===id);if(!request)throw Error('Request not found');if(!request.userId)throw Error('No user matches this request');const issued=this.issueToken(request.userId,'reset');request.status='approved';request.processedAt=new Date().toISOString();request.processedBy='admin';this.persist();return{request:{...request},link:`${baseUrl}/?reset=${encodeURIComponent(issued.raw)}`};}
  issueActivation(userId,baseUrl){const issued=this.issueToken(userId,'activation');return{link:`${baseUrl}/?activation=${encodeURIComponent(issued.raw)}`};}
  validateToken(raw){const hash=tokenHash(raw),entry=this.data.tokens.find(item=>item.hash===hash&&!item.usedAt&&new Date(item.expiresAt)>new Date());return entry?{valid:true,purpose:entry.purpose,userId:entry.userId,expiresAt:entry.expiresAt}:{valid:false};}
  consumeToken(raw,password){const status=this.validateToken(raw);if(!status.valid)throw Error('Invalid or expired activation/reset link');const entry=this.data.tokens.find(item=>item.hash===tokenHash(raw));const user=this.find(entry.userId);Object.assign(user,hashPassword(password),{isActive:true,activationRequired:false,updatedAt:new Date().toISOString()});entry.usedAt=new Date().toISOString();this.persist();return this.public(user);}
}
module.exports={AuthVault,hashPassword,verifyPassword,securePassword,tokenHash};
