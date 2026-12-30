/** Sélection multiple (cases à cocher) et actions groupées pour les listes de l'application. */
const BatchSelect = {
  selections: new Map(),
  set(key) { let set = this.selections.get(key); if (!set) { set = new Set(); this.selections.set(key, set); } return set; },
  ids(key) { return [...this.set(key)]; },
  count(key) { return this.set(key).size; },
  isChecked(key, id) { return this.set(key).has(String(id)); },
  toggle(key, id, checked) { const set = this.set(key); if (checked) set.add(String(id)); else set.delete(String(id)); },
  toggleAll(key, ids, checked) { const set = this.set(key); for (const id of ids || []) { if (checked) set.add(String(id)); else set.delete(String(id)); } },
  clear(key) { this.set(key).clear(); },
  prune(key, validIds) { const valid = new Set((validIds || []).map(value => String(value))), set = this.set(key); for (const id of [...set]) if (!valid.has(id)) set.delete(id); },
  jsId(id) { return `'${String(id).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`; },
  header(key, pageIds = [], rerender = '') {
    const ids = (pageIds || []).map(value => String(value));
    const allChecked = ids.length > 0 && ids.every(id => this.isChecked(key, id));
    return `<th class="batch-select-th"><input type="checkbox" ${allChecked ? 'checked' : ''} title="Tout sélectionner (page)" aria-label="Tout sélectionner" onchange="BatchSelect.toggleAll('${this.jsId(key).slice(1, -1)}',[${ids.map(id => this.jsId(id)).join(',')}],this.checked);${rerender}" /></th>`;
  },
  cell(key, id, rerender = '') {
    return `<td class="batch-select-td"><input type="checkbox" ${this.isChecked(key, id) ? 'checked' : ''} aria-label="Sélectionner la ligne" onchange="BatchSelect.toggle('${this.jsId(key).slice(1, -1)}',${this.jsId(id)},this.checked);${rerender}" /></td>`;
  },
  cardCell(key, id, rerender = '') {
    return `<label class="batch-select-card" title="Sélectionner l’élément"><input type="checkbox" ${this.isChecked(key, id) ? 'checked' : ''} aria-label="Sélectionner l'élément" onchange="BatchSelect.toggle('${this.jsId(key).slice(1, -1)}',${this.jsId(id)},this.checked);${rerender}" /></label>`;
  },
  toolbar(key, moduleName, actions = []) {
    const count = this.count(key);
    if (!count) return '';
    const buttons = (actions || []).map(action => `<button type="button" class="sari-btn px-3 py-1.5 text-xs ${action.danger ? 'bg-red-600 text-white' : 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'}" onclick="${moduleName}.batchAction('${this.jsId(action.id).slice(1, -1)}')"><i data-lucide="${action.icon || 'check'}"></i>${SariUtils.escapeHtml(action.label)}</button>`).join('');
    return `<div class="batch-select-toolbar" role="toolbar" aria-label="Actions groupées"><span class="font-bold text-xs flex items-center gap-1"><i data-lucide="check-square"></i>${count} sélectionné(s)</span>${buttons}<button type="button" class="sari-btn px-3 py-1.5 text-xs bg-slate-200 dark:bg-slate-700" onclick="BatchSelect.clear('${this.jsId(key).slice(1, -1)}');${moduleName}.render()"><i data-lucide="x"></i>Effacer la sélection</button></div>`;
  },
  exportCsv(filename, records) {
    if (!records?.length) return window.app?.showToast('Aucun enregistrement sélectionné à exporter.', 'warning');
    SariUtils.exportToCSV(records, filename);
  },
  async confirmDelete(count) {
    return DialogManager.confirm(`Supprimer les ${count} élément(s) sélectionné(s) ? Cette action est définitive et sera aussi appliquée à la base distante synchronisée.`, { title: 'Suppression groupée', confirmText: 'Tout supprimer' });
  }
};
if (typeof window !== 'undefined') window.BatchSelect = BatchSelect;

export {};
