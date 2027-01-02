/**
 * SARI Système - Offline-First Synchronization & Queue Manager
 * Manages Online/Offline connectivity states, simulated network drops,
 * and background IndexedDB sync queue processing.
 */

class SyncController {
  constructor() {
    this.isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    this.simulatedOffline = false;
    this.syncing = false;
    this._activeSyncOperation = null;
  }

  // Cancellation token shared by a backfill + queue run: the "Arrêter"
  // button flips `stopped` and aborts the HTTP call in flight; loops check
  // it between records/chunks and bail out cleanly (nothing is lost: unsent
  // queue items stay queued, a stopped backfill simply does not set its
  // completion flag and will be relaunched later).
  beginSyncOperation() {
    if (this._activeSyncOperation) return this._activeSyncOperation;
    const operation = { stopped: false, abortController: null };
    this._activeSyncOperation = operation;
    return operation;
  }

  endSyncOperation(operation) {
    if (operation && this._activeSyncOperation === operation) this._activeSyncOperation = null;
  }

  requestSyncStop() {
    const operation = this._activeSyncOperation;
    if (!operation) return false;
    operation.stopped = true;
    try { operation.abortController?.abort(); } catch (_) {}
    return true;
  }

  async init() {
    window.addEventListener('online', () => this.handleNetworkChange(true));
    window.addEventListener('offline', () => this.handleNetworkChange(false));
    
    // Check initial queue
    await this.updateSyncBadge();
    // Resume anything left waiting by a previous session (paused items,
    // half-processed queue) now that the adapter knows the server status.
    try { await this.processSyncQueue(); } catch (_) {}
  }

  getOnlineStatus() {
    if (this.simulatedOffline) return false;
    return this.isOnline;
  }

  setSimulatedOffline(offline) {
    this.simulatedOffline = !!offline;
    this.handleNetworkChange(!this.simulatedOffline);
  }

  async handleNetworkChange(online) {
    const actualStatus = this.simulatedOffline ? false : online;
    this.isOnline = actualStatus;
    
    const indicatorEl = document.getElementById('sari-network-badge');
    const indicatorText = document.getElementById('sari-network-text');
    const indicatorDot = document.getElementById('sari-network-dot');

    if (indicatorEl) {
      if (actualStatus) {
        indicatorEl.classList.remove('border-sari-amber', 'text-sari-amber');
        indicatorEl.classList.add('border-sari-lime', 'text-sari-lime');
        if (indicatorText) indicatorText.textContent = i18n ? i18n.t('online') : 'Online';
        if (indicatorDot) indicatorDot.className = 'w-2 h-2 rounded-full bg-sari-lime mr-1 animate-pulse';
        
        // When restored to online, refresh the external DB status first
        // (it may have become active/unavailable while we were offline).
        await window.dbAdapter?.refreshServerStatus?.().catch(() => {});
        // When restored to online, automatically process queue!
        await this.processSyncQueue();
      } else {
        indicatorEl.classList.remove('border-sari-lime', 'text-sari-lime');
        indicatorEl.classList.add('border-sari-amber', 'text-sari-amber');
        if (indicatorText) indicatorText.textContent = i18n ? i18n.t('offline') : 'Offline';
        if (indicatorDot) indicatorDot.className = 'w-2 h-2 rounded-full bg-sari-amber mr-1';
      }
    }

    await this.updateSyncBadge();
    window.dispatchEvent(new CustomEvent('sari-network-status-changed', { detail: { online: actualStatus } }));
  }

  async enqueueExternalOnly(storeName, action, payload) {
    if(!window.sariDB||['syncQueue','recordSequences'].includes(storeName))return;
    const item={id:`sync-ext-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,storeName,action,payload,externalOnly:true,createdAt:new Date().toISOString(),status:'pending'};await window.sariDB.save('syncQueue',item);await this.updateSyncBadge();if(this.getOnlineStatus())setTimeout(()=>this.processSyncQueue(),100);
  }

  async enqueueMutation(storeName, action, payload) {
    const before = payload?.id && window.sariDB ? await window.sariDB.getById(storeName,payload.id) : null;
    const after = action === 'save' ? payload : null;
    const keys = [...new Set([...Object.keys(before||{}),...Object.keys(after||{})])].filter(key=>!['data','photo','logo'].includes(key));
    const changes = keys.filter(key=>JSON.stringify(before?.[key])!==JSON.stringify(after?.[key])).map(key=>({field:key,before:before?.[key],after:after?.[key]}));
    if(window.sariDB && window.auth?.currentUser && !['auditLogs','syncQueue'].includes(storeName)) await window.sariDB.save('auditLogs',{id:`audit-${crypto.randomUUID()}`,user:window.auth.currentUser.name,role:window.auth.currentRole,actingUserId:window.auth.currentUser.id,action:action==='delete'?'DELETE_RECORD':before?'UPDATE_RECORD':'CREATE_RECORD',module:storeName,affectedRecordId:payload?.id||'',recordType:storeName,changes,beforeSummary:before?JSON.stringify(before).slice(0,500):'',afterSummary:after?JSON.stringify(after).slice(0,500):'',description:`${action} ${storeName} ${payload?.id||''} • ${changes.length} champ(s) modifié(s)`,timestamp:new Date().toISOString()});

    // Apply the mutation to local IndexedDB immediately so list views refresh right after a save
    // (without a page reload); the queue entry below still drives the external DB migration / offline replay.
    let appliedPayload = payload;
    if (typeof window !== 'undefined' && window.sariDB && !['auditLogs','syncQueue','recordSequences'].includes(storeName)) {
      this.suppressBridge = true;
      try {
        if (action === 'save') appliedPayload = await window.sariDB.save(storeName, payload);
        else if (action === 'delete') await window.sariDB.delete(storeName, payload.id);
      } finally {
        this.suppressBridge = false;
      }
    }

    const item = {
      id: `sync-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      storeName,
      action, // 'save' | 'delete'
      payload: appliedPayload,
      numericId: before?.numericId ?? appliedPayload?.numericId,
      createdAt: new Date().toISOString(),
      status: 'pending'
    };

    if (typeof window !== 'undefined' && window.sariDB) {
      await window.sariDB.save('syncQueue', item);
      await this.updateSyncBadge();
    }

    if (this.getOnlineStatus()) {
      // Process immediately if online
      setTimeout(() => this.processSyncQueue(), 500);
    }
  }

  // True when an external database is expected but currently unreachable
  // (configured server-side but inactive, e.g. password lost on restart, or
  // status not yet known). Queue items are then PAUSED — kept for later —
  // instead of being silently dropped as if they had been synced.
  externalSyncUnavailable() {
    const adapter = window.dbAdapter;
    if (!adapter) return false;
    if (adapter.driverConfig?.serverManaged) return false;
    if (adapter.serverStatus?.requestedActive) return true;
    if (adapter.currentDriver && adapter.currentDriver !== 'indexeddb') return true;
    if (adapter.serverStatus && adapter.serverStatus.known === false) return true;
    return false;
  }

  async processSyncQueue() {
    if (this.syncing || !this.getOnlineStatus()) return;
    if (!window.sariDB) return;

    const existingOperation = this._activeSyncOperation;
    const operation = existingOperation || this.beginSyncOperation();
    const ownsOperation = !existingOperation;
    this.syncing = true;
    const badgeCountEl = document.getElementById('sari-sync-count');
    if (badgeCountEl) badgeCountEl.classList.add('animate-spin');

    try {
      const queueItems = await window.sariDB.getAll('syncQueue');
      if (queueItems.length === 0) {
        this.syncing = false;
        await this.updateSyncBadge();
        return;
      }

      console.log(`[Sync] Processing ${queueItems.length} items from offline IndexedDB queue...`);
      let processed=0,failed=0,paused=0,stopped=false;

      for (const item of queueItems) {
        if (operation.stopped) { stopped = true; break; }
        try {
          if (this.externalSyncUnavailable()) { paused++; continue; }
          const managed = window.dbAdapter?.currentDriver !== 'indexeddb' && Boolean(window.dbAdapter?.driverConfig?.serverManaged);
          const excluded = window.SariCore?.db?.isExternalSyncStore?.(item.storeName) === false;
          if (item.externalOnly) {
            if (managed && !excluded) {
              const { endpoint, body } = window.SariCore.sync.externalMutationRequest(item); operation.abortController = new AbortController(); const response = await fetch(endpoint, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: operation.abortController.signal }), result = await response.json(); operation.abortController = null;
              if (!response.ok) { const error = Error(result.error || 'External sync failed'); error.code = result.code; throw error; }
              if (Array.isArray(result.failed) && result.failed.length) { const error = Error(result.failed[0].reason || 'External sync failed'); error.code = result.failed[0].code || result.code; throw error; }
            }
            // Genuine local-only mode: mutation already applied locally, nothing remote to replay.
          } else if (item.action === 'save') {
            this.suppressBridge = true; try { await window.sariDB.save(item.storeName, item.payload); } finally { this.suppressBridge = false; }
            if (managed && !excluded) {
              operation.abortController = new AbortController(); const response = await fetch('/api/db/migrate-batch', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ storeName: item.storeName, records: [item.payload] }), signal: operation.abortController.signal }), result = await response.json(); operation.abortController = null;
              if (!response.ok) { const error = Error(result.error || 'External sync failed'); error.code = result.code; throw error; }
              if (Array.isArray(result.failed) && result.failed.length) { const error = Error(result.failed[0].reason || 'External sync failed'); error.code = result.failed[0].code || result.code; throw error; }
            }
          } else if (item.action === 'delete') {
            const existing = await window.sariDB.getById(item.storeName, item.payload.id);
            const numericId = item.numericId ?? existing?.numericId;
            if (numericId && managed && !excluded) {
              operation.abortController = new AbortController(); const response = await fetch('/api/db/delete-record', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ storeName: item.storeName, numericId }), signal: operation.abortController.signal }), result = await response.json(); operation.abortController = null;
              if (!response.ok) { const error = Error(result.error || 'External delete failed'); error.code = result.code; throw error; }
            }
            this.suppressBridge = true; try { await window.sariDB.delete(item.storeName, item.payload.id); } finally { this.suppressBridge = false; }
          }
          await window.sariDB.delete('syncQueue', item.id); processed++;
        } catch (err) {
          if (operation.stopped || err?.name === 'AbortError') { stopped = true; break; }
          failed++;console.warn('[Sync] Error processing queue item:', item.id, err);
          if(err?.code==='DB_SECRET_REQUIRED'){await window.dbAdapter?.setDriver('indexeddb');paused+=Math.max(1,queueItems.length-processed-failed);break;}
        }
      }

      console.log(`[Sync] Queue pass completed: ${processed} processed, ${paused} paused, ${failed} failed${stopped ? ', stopped by user' : ''}.`);
      return { processed, paused, failed, stopped };
      if (typeof window !== 'undefined' && window.app) {
        if(processed)window.app.showToast(i18n ? i18n.t('syncSuccessMessage') : 'Offline queue synced successfully!', 'success');
        if(paused&&!this.pauseNoticeShown){this.pauseNoticeShown=true;window.app.showToast(i18n?.t('externalSyncPaused','Synchronisation externe suspendue : configurez le mot de passe de la base de données.')||'External synchronization paused.','warning');}
      }
    } catch (e) {
      console.error('[Sync] Fatal queue processing error:', e);
    } finally {
      operation.abortController = null;
      if (ownsOperation) this.endSyncOperation(operation);
      this.syncing = false;
      await this.updateSyncBadge();
    }
  }

  async backfillExistingData({force=false}={}) {
    if (!window.sariDB || window.dbAdapter?.currentDriver==='indexeddb' || !window.dbAdapter?.driverConfig?.serverManaged) return {skipped:true};
    if (this._backfilling) { const started=Date.now(); while(this._backfilling&&Date.now()-started<300000) await new Promise(resolve=>setTimeout(resolve,300)); return {migrated:0,verified:0,failed:0,alreadyRunning:true}; }
    const type=window.dbAdapter.currentDriver, flag=`sari_external_backfilled_${type}`;
    if (!force && localStorage.getItem(flag)) return {skipped:true};
    this._backfilling=true;
    const existingOperation=this._activeSyncOperation;
    const operation=existingOperation||this.beginSyncOperation();
    const ownsOperation=!existingOperation;
    let stopped=false;
    try {
      await window.sariDB.backfillNumericIdsAndReferences?.().catch(()=>{});
      const dependencyOrder=['warehouses','vatRates','documentCodes','sequenceCounters','countries','clientTypes','supplierTypes','bankTypes','productCategories','logisticsStatuses','incoterms','paymentMethods','banks','bankAccounts','suppliers','customers','products','productLots','employees','salaryHistory','shareholders','shareholderHistory','companyRegisters','documentTemplates','cnasDeclarations','casnosDeclarations','socialAccounts','companyMinutes','tradeRegisters','tradeRegisterHistory','commerceRequests','payslips','jobPostings','tenders','shipments','orders','purchaseDocuments'];
      const available=Array.from(window.sariDB.db?.objectStoreNames||[]).filter(name=>!['recordSequences','syncQueue'].includes(name)&&window.SariCore?.db?.isExternalSyncStore(name)!==false);
      const stores=[...dependencyOrder.filter(name=>available.includes(name)),...available.filter(name=>!dependencyOrder.includes(name))];
      let migrated=0,verified=0,failed=0;
      for (const storeName of stores) {
        if(operation.stopped){stopped=true;break;}
        let records=[]; try{records=await window.sariDB.getAll(storeName);}catch(_){continue;}
        if(!records.length)continue;
        const chunkSize=storeName==='documents'?1:25;
        for(let offset=0;offset<records.length;offset+=chunkSize){
          if(operation.stopped){stopped=true;break;}
          const chunk=records.slice(offset,offset+chunkSize);
          const postChunk=async()=>{operation.abortController=new AbortController();try{const response=await fetch('/api/db/migrate-batch',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({storeName,records:chunk}),signal:operation.abortController.signal}),result=await response.json();if(!response.ok)throw new Error(result.error||'External sync failed');return result;}finally{operation.abortController=null;}};
          try{const result=await postChunk();migrated+=result.migrated||0;verified+=result.verified||0;failed+=(result.failed||[]).length;          }catch(error){
            if(operation.stopped||error?.name==='AbortError'){stopped=true;break;}
            const transient=/closed state|ECONNRESET|EPIPE|ETIMEDOUT|PROTOCOL_CONNECTION_LOST/i.test(String(error?.message||error));
            if(transient){
              await new Promise(resolve=>setTimeout(resolve,400));
              if(operation.stopped){stopped=true;break;}
              try{const result=await postChunk();migrated+=result.migrated||0;verified+=result.verified||0;failed+=(result.failed||[]).length;continue;}catch(retryError){if(operation.stopped||retryError?.name==='AbortError'){stopped=true;break;}console.warn('[Sync] Backfill batch failed after retry',storeName,retryError);}
            }
            failed+=chunk.length;if(!transient)console.warn('[Sync] Backfill batch failed',storeName,error);
          }
        }
        if(stopped)break;
      }
      if(!failed&&!stopped)localStorage.setItem(flag,new Date().toISOString());
      if(!stopped&&window.app?.showToast&&!this._suppressBackfillToast)window.app.showToast(window.i18n?.t(failed?'externalBackfillPartial':'externalBackfillSuccess')||(failed?'Synchronisation initiale terminée avec des échecs — relancez la migration depuis Paramètres → Base de données.':'Données locales synchronisées vers la base externe.'),failed?'warning':'success');
      return {migrated,verified,failed,stopped};
    } finally { this._backfilling=false; operation.abortController=null; if(ownsOperation)this.endSyncOperation(operation); }
  }

  async updateSyncBadge() {
    if (!window.sariDB) return;
    try {
      const count = await window.sariDB.count('syncQueue');
      const countBadge = document.getElementById('sari-sync-count');
      const syncBtn = document.getElementById('sari-sync-btn');
      
      if (countBadge) {
        countBadge.textContent = count > 0 ? count : '';
        countBadge.classList.toggle('hidden', count === 0);
      }
      if (syncBtn) {
        syncBtn.classList.toggle('opacity-50', count === 0);
      }
    } catch (e) {
      // ignore
    }
  }
}

const syncController = new SyncController();
if (typeof window !== 'undefined') {
  window.syncController = syncController;
}

export {};
