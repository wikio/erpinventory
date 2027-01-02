import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

describe('MySQL restore into the interface (pull-records)', () => {
  it('exposes an admin-only pull endpoint backed by listRecords', () => {
    const server = source('server.js');
    const routeAt = server.indexOf("'/api/db/pull-records'");
    expect(routeAt).toBeGreaterThanOrEqual(0);
    const route = server.slice(routeAt, routeAt + 700);
    expect(route).toContain('requireAdmin(req)');
    expect(route).toContain('externalDB.listRecords(storeName)');
    expect(route).toContain('result.stores[storeName]={count:records.length,records}');
  });

  it('restores with a newer-local-wins merge and bridge suppression', () => {
    const settings = source('js/modules/settings.js');
    expect(settings).toContain('async restoreFromExternalDB(button)');
    expect(settings).toContain('sariDB.pullExternalRecords()');
    const db = source('js/db.js');
    expect(db).toContain('/api/db/pull-records?stores=');
    expect(db).toContain('data.active');
    // local newer version wins over the remote copy
    expect(db).toContain("String(local.updatedAt || '') > String(remote.updatedAt || '')");
    expect(db).toContain('skipped++');
    // writes during restore do not bounce back to the server
    expect(db).toContain('suppressBridge = true');
    expect(db).toContain('suppressBridge = previousSuppress');
    // alignment also runs automatically at startup so the cache never drifts
    expect(db).toContain('_externalAlignStarted');
    expect(db).toContain('this.pullExternalRecords()');
    // the button sits next to "sync everything"
    expect(settings).toContain("i18n.t('dbRestoreButton','Restaurer depuis MySQL')");
    expect(settings).toContain('SettingsModule.restoreFromExternalDB(this)');
  });

  it('translates the restore flow in French, Arabic and English', () => {
    const config = source('js/config.js');
    for (const key of ['dbRestoreButton', 'dbRestoreConfirm', 'dbRestoreUnavailable', 'dbRestoreSummary']) {
      expect(config.split(`${key}:`).length - 1).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('HR Missions & Recruitment empty states', () => {
  it('shows a message instead of table columns when lists are empty', () => {
    const hr = source('js/modules/hr.js');
    expect(hr).toContain('emptyListHtml(key, fallback)');
    expect(hr).toContain('class="hr-empty-list"');
    // missions table hidden when empty
    expect(hr).toContain("${missions.length?`<table");
    expect(hr).toContain("this.emptyListHtml('hrEmptyMissions','Aucune mission pour le moment.')");
    // jobs grid hidden when empty
    expect(hr).toContain("${jobs.length?`<div class=\"grid md:grid-cols-2 xl:grid-cols-3 gap-3 mt-4\">");
    expect(hr).toContain("this.emptyListHtml('hrEmptyJobs','Aucun poste ouvert pour le moment.')");
    // kanban columns hidden when there is no candidate at all
    expect(hr).toContain("${this.state.candidates.length?`<div class=\"flex gap-3 overflow-x-auto mt-4 pb-2\">");
    // candidates table hidden when the filtered list is empty
    expect(hr).toContain("${visibleCandidates.length?`<table");
    expect(hr).toContain("this.emptyListHtml('hrEmptyCandidates','Aucun candidat pour le moment.')");
    expect(hr).toContain("TableSort.apply('hrCandidates',visibleCandidates,'name')");
  });

  it('translates the empty states and styles them', () => {
    const config = source('js/config.js');
    for (const key of ['hrEmptyMissions', 'hrEmptyJobs', 'hrEmptyCandidates']) {
      expect(config.split(`${key}:`).length - 1).toBeGreaterThanOrEqual(3);
    }
    expect(source('css/styles.css')).toContain('.hr-empty-list');
  });
});
