import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const source = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

function loadSyncController(fetchStub: (call: number, opts: any) => Promise<any>) {
  const code = source('js/sync.js').replace('export {};', '');
  const records = Array.from({ length: 100 }, (_, i) => ({ id: `p${i}`, numericId: i + 1 }));
  const storage = new Map<string, string>();
  const sandbox: any = {
    console,
    setTimeout,
    clearTimeout,
    AbortController,
    localStorage: {
      getItem: (k: string) => storage.get(k) || null,
      setItem: (k: string, v: string) => void storage.set(k, v)
    },
    fetch: fetchStub
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.navigator = { onLine: true };
  sandbox.window.sariDB = {
    db: { objectStoreNames: ['products'] },
    getAll: async (name: string) => (name === 'products' ? records : []),
    backfillNumericIdsAndReferences: async () => {},
    count: async () => 0
  };
  sandbox.window.dbAdapter = { currentDriver: 'mysql', driverConfig: { serverManaged: true } };
  vm.createContext(sandbox);
  vm.runInContext(`${code}\n;globalThis.__SyncController = SyncController;`, sandbox);
  return { SyncController: sandbox.__SyncController, storage };
}

const okResponse = (opts: any) => {
  const body = JSON.parse(opts.body);
  return Promise.resolve({
    ok: true,
    json: async () => ({ migrated: body.records.length, verified: body.records.length, failed: [] })
  });
};

describe('SyncController stop token (behavioral)', () => {
  it('stops a running backfill mid-flight without setting the completion flag', async () => {
    let calls = 0;
    const { SyncController, storage } = loadSyncController((_call, opts) => {
      calls++;
      if (calls === 3) {
        // Hang until aborted, like a slow network request.
        return new Promise((_resolve, reject) => {
          opts.signal.addEventListener('abort', () => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            reject(error);
          });
        });
      }
      return okResponse(opts);
    });
    const controller: any = new SyncController();
    const operation = controller.beginSyncOperation();
    expect(controller.beginSyncOperation()).toBe(operation);
    const run = controller.backfillExistingData({ force: true });
    while (calls < 3) await new Promise(resolve => setTimeout(resolve, 5));
    expect(controller.requestSyncStop()).toBe(true);
    expect(operation.stopped).toBe(true);
    const result = await run;
    controller.endSyncOperation(operation);
    expect(result.stopped).toBe(true);
    expect(result.migrated).toBe(50); // two chunks of 25 went through, third aborted
    expect(storage.get('sari_external_backfilled_mysql')).toBeUndefined();
    expect(controller._activeSyncOperation).toBeNull();
    expect(controller.requestSyncStop()).toBe(false); // idle: nothing to stop
  });

  it('completes normally and sets the flag when not stopped', async () => {
    const { SyncController, storage } = loadSyncController((_call, opts) => okResponse(opts));
    const controller: any = new SyncController();
    const result = await controller.backfillExistingData({ force: true });
    expect(result).toMatchObject({ migrated: 100, verified: 100, failed: 0, stopped: false });
    expect(storage.get('sari_external_backfilled_mysql')).toBeTruthy();
  });
});

describe('« Tout synchroniser maintenant » stop button (contracts)', () => {
  it('turns into a stop button and honours a second click as stop', () => {
    const settings = source('js/modules/settings.js');
    const start = settings.indexOf('async syncAllNow(button){');
    const end = settings.indexOf('async restoreFromExternalDB(button){');
    expect(start).toBeGreaterThanOrEqual(0);
    const method = settings.slice(start, end);
    expect(method).toContain('if(this._syncAllRunning)');
    expect(method).toContain('window.syncController?.requestSyncStop?.()');
    expect(method).toContain("i18n.t('dbSyncStopButton','Arrêter')");
    expect(method).toContain('button.disabled=false');
    expect(method).toContain('window.syncController?.beginSyncOperation?.()');
    expect(method).toContain('window.syncController?.endSyncOperation?.(operation)');
    // Stopped backfill: report and do NOT move on to the queue phase.
    const stoppedAt = method.indexOf('result?.stopped||operation?.stopped');
    const queueAt = method.indexOf('processSyncQueue()');
    expect(stoppedAt).toBeGreaterThanOrEqual(0);
    expect(queueAt).toBeGreaterThan(stoppedAt);
    expect(method).toContain("i18n.t('dbSyncStoppedSummary'");
    expect(method).toContain("i18n.t('dbSyncStoppedQueue'");
  });

  it('makes backfill and queue fetches abortable and stop-aware', () => {
    const sync = source('js/sync.js');
    expect(sync).toContain('requestSyncStop()');
    expect(sync).toContain('operation.abortController?.abort()');
    const backfill = sync.slice(sync.indexOf('async backfillExistingData'));
    expect(backfill).toContain('signal:operation.abortController.signal');
    expect(backfill).toContain("if(operation.stopped||error?.name==='AbortError'){stopped=true;break;}");
    expect(backfill).toContain('if(!failed&&!stopped)localStorage.setItem(flag');
    expect(backfill).toContain('return {migrated,verified,failed,stopped};');
    const queue = sync.slice(sync.indexOf('async processSyncQueue'), sync.indexOf('async backfillExistingData'));
    expect(queue.split('signal: operation.abortController.signal').length - 1).toBeGreaterThanOrEqual(3);
    expect(queue).toContain("if (operation.stopped || err?.name === 'AbortError') { stopped = true; break; }");
    expect(queue).toContain('return { processed, paused, failed, stopped };');
  });

  it('translates the stop flow in French, Arabic and English', () => {
    const config = source('js/config.js');
    for (const key of ['dbSyncStopButton', 'dbSyncStopTitle', 'dbSyncStopping', 'dbSyncStoppedSummary', 'dbSyncStoppedQueue']) {
      expect(config.split(`${key}:`).length - 1).toBeGreaterThanOrEqual(3);
    }
  });
});
