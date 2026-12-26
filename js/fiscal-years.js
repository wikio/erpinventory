/**
 * FiscalYearManager — central fiscal-year context for the whole application.
 *
 * Design (see docs/fiscal-years.md):
 * - one database, logical separation through `fiscalYearId` on every piece;
 * - the fiscal year of a piece is resolved from its business date
 *   (documentDate / period / transactionDate), never from createdAt alone;
 * - a global selector switches between a single fiscal year and the
 *   consolidated "all fiscal years" view without any database split.
 */
const FiscalYearManager = {
  years: [],
  selection: null, // fiscalYearId | 'all'
  _promise: null,
  _loadedAt: 0,

  core() { return window.SariCore?.fiscal || null; },

  async init(force = false) {
    if (this._promise && !force) return this._promise;
    this._promise = (async () => {
      try {
        this.years = await window.sariDB.getAll('fiscalYears');
      } catch (error) {
        console.warn('[FiscalYears] fiscalYears store indisponible:', error);
        this.years = [];
      }
      if (!this.years?.length && window.sariDB?.ensureFiscalYears) {
        // Self-heal: seed the fiscal-year chain (at least the current year) if empty.
        try {
          await window.sariDB.ensureFiscalYears();
          this.years = await window.sariDB.getAll('fiscalYears');
        } catch (error) {
          console.warn('[FiscalYears] auto-création des exercices impossible:', error);
        }
      }
      this.years = [...(this.years || [])].sort((a, b) => String(b.code || '').localeCompare(String(a.code || '')));
      this.selection = this.resolveInitialSelection();
      this._loadedAt = Date.now();
      try { this.refreshSelectorUi(); } catch (error) { /* DOM not ready yet */ }
      return this.years;
    })();
    try { return await this._promise; } finally { this._promise = null; }
  },

  async reload() { return this.init(true); },

  resolveInitialSelection() {
    const saved = localStorage.getItem('sari_active_fiscal_year');
    if (saved === 'all') return 'all';
    if (saved && this.years.some(year => year.id === saved)) return saved;
    const today = new Date().toISOString().slice(0, 10);
    const containing = this.years.find(year => year.startDate <= today && today <= year.endDate && year.status === 'open');
    if (containing) return containing.id;
    const firstOpen = this.years.find(year => year.status === 'open');
    return firstOpen ? firstOpen.id : (this.years[0]?.id || 'all');
  },

  get isAll() { return !this.selection || this.selection === 'all'; },
  get activeYear() { return this.isAll ? null : (this.years.find(year => year.id === this.selection) || null); },

  selectionLabel() {
    if (this.isAll) return i18n.t('allFiscalYears', 'Tous les exercices (vue consolidée)');
    const year = this.activeYear;
    return year ? `${i18n.t('fiscalYear', 'Exercice')} ${year.code}` : i18n.t('allFiscalYears', 'Tous les exercices (vue consolidée)');
  },

  yearForDate(dateStr = '') {
    const core = this.core();
    if (!core) return null;
    return core.resolveFiscalYear(this.years, String(dateStr || '').slice(0, 10));
  },

  fiscalYearIdForDate(dateStr = '') { return this.yearForDate(dateStr)?.id || null; },

  yearOfRecord(record = {}, storeName = '') {
    const core = this.core();
    return core ? core.resolveRecordFiscalYear(record, this.years, storeName) : null;
  },

  fiscalYearIdOf(record = {}, storeName = '') { return this.yearOfRecord(record, storeName)?.id || null; },

  matches(record = {}, storeName = '') {
    if (this.isAll) return true;
    const core = this.core();
    if (!core) return true;
    return core.matchesFiscalYearSelection(record, this.years, this.selection, storeName);
  },

  filter(records = [], storeName = '') {
    if (this.isAll) return [...records];
    const core = this.core();
    return core ? core.filterByFiscalYearSelection(records, this.years, this.selection, storeName) : [...records];
  },

  /** Privileged users (financial managers / admins) may correct soft-closed years. */
  isPrivileged() {
    try {
      return Boolean(window.auth?.can('fiscalYears', 'reopen') || window.auth?.can('fiscalYears', 'close'));
    } catch (error) { return false; }
  },

  canModifyYear(year) {
    const core = this.core();
    if (!core || !year) return true;
    return core.canModifyFiscalYear(year, this.isPrivileged());
  },

  /** Can a piece dated `dateStr` still be created/edited under the current locks? */
  canEditDate(dateStr = '') {
    const year = this.yearForDate(dateStr);
    return !year || this.canModifyYear(year);
  },

  canEditRecord(existing = {}, storeName = '', incoming = null) {
    const existingYear = existing?.id ? this.yearOfRecord(existing, storeName) : null;
    if (existingYear && !this.canModifyYear(existingYear)) return false;
    if (incoming) {
      const targetYear = this.yearOfRecord(incoming, storeName);
      if (targetYear && targetYear.id !== existingYear?.id && !this.canModifyYear(targetYear)) return false;
    }
    return true;
  },

  lockMessage(year) {
    if (!year) return '';
    return `Exercice fiscal ${year.code} verrouillé (${this.statusLabel(year.status)}). Réouverture réservée aux administrateurs financiers (fiscalYears.reopen).`;
  },

  statusLabel(status) {
    const labels = {
      preparation: i18n.t('fiscalYearPreparation', 'Préparation'),
      open: i18n.t('fiscalYearOpen', 'Ouvert'),
      closing: i18n.t('fiscalYearClosing', 'En cours de clôture'),
      closed_provisional: i18n.t('fiscalYearClosedProvisional', 'Clôturé provisoirement'),
      closed: i18n.t('fiscalYearClosed', 'Clôturé définitivement'),
      archived: i18n.t('fiscalYearArchived', 'Archivé')
    };
    return labels[status] || status || '—';
  },

  statusBadgeClass(status) {
    return {
      preparation: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
      open: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
      closing: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
      closed_provisional: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300',
      closed: 'bg-sari-blue/10 text-sari-blue',
      archived: 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300'
    }[status] || 'bg-slate-200 text-slate-700';
  },

  optionsHtml(selected = this.selection) {
    const allSelected = !selected || selected === 'all';
    const emptyOption = this.years.length ? '' : `<option value="" disabled>${SariUtils.escapeHtml(i18n.t('noFiscalYearConfigured', 'Aucun exercice configuré'))}</option>`;
    return `<option value="all" ${allSelected ? 'selected' : ''}>${SariUtils.escapeHtml(i18n.t('allFiscalYears', 'Tous les exercices (vue consolidée)'))}</option>` + emptyOption +
      this.years.map(year => `<option value="${SariUtils.escapeHtml(year.id)}" ${selected === year.id ? 'selected' : ''}>${SariUtils.escapeHtml(year.code)} — ${SariUtils.escapeHtml(this.statusLabel(year.status))}</option>`).join('');
  },

  /** Quick-add entry point used by the sidebar selector: open the module editor directly. */
  async openNewYear() {
    if (window.app?.navigate) await window.app.navigate('fiscalYears');
    const mod = window.FiscalYearsModule;
    if (mod?.openEditor) await mod.openEditor();
  },

  /** Reusable selector markup for module headers. `onChangeExpr` is inline JS (e.g. "SalesModule.render()"). */
  selectorHtml(onChangeExpr = 'FiscalYearManager.setSelection(this.value)') {
    return `<label class="doc-label fiscal-year-selector">${i18n.t('activeFiscalYear', 'Exercice actif')}
      <select class="doc-input fiscal-year-select" onchange="${onChangeExpr}">${this.optionsHtml()}</select>
    </label>`;
  },

  async setSelection(value) {
    this.selection = value || 'all';
    try { localStorage.setItem('sari_active_fiscal_year', this.selection); } catch (error) { /* private mode */ }
    this.refreshSelectorUi();
    const activeModule = window.app?.activeModule;
    if (activeModule && typeof window.app.navigate === 'function') {
      await window.app.navigate(activeModule, false);
    }
  },

  refreshSelectorUi() {
    document.querySelectorAll('.fiscal-year-select').forEach(select => { select.value = this.selection || 'all'; });
    const label = document.getElementById('sari-fiscal-year-current-label');
    if (label) label.textContent = this.selectionLabel();
  },

  /** Mount the global selector in the sidebar placeholder (#sari-fiscal-year-selector). */
  async mountSelector() {
    const root = document.getElementById('sari-fiscal-year-selector');
    if (!root) return;
    await this.init().catch(() => []);
    const canCreate = (() => { try { return Boolean(window.auth?.can('fiscalYears', 'create')); } catch (error) { return false; } })();
    root.innerHTML = `<label class="doc-label !mb-0">${i18n.t('activeFiscalYear', 'Exercice actif')}</label>
      <select class="doc-input fiscal-year-select mt-1" onchange="FiscalYearManager.setSelection(this.value)" aria-label="${SariUtils.escapeHtml(i18n.t('activeFiscalYear', 'Exercice actif'))}">${this.optionsHtml()}</select>
      <p id="sari-fiscal-year-current-label" class="text-[11px] text-slate-500 mt-1">${SariUtils.escapeHtml(this.selectionLabel())}</p>
      ${canCreate ? `<button type="button" onclick="FiscalYearManager.openNewYear()" class="text-[11px] font-bold text-sari-blue hover:underline mt-0.5">+ ${SariUtils.escapeHtml(i18n.t('newFiscalYear', 'Nouvel exercice'))}</button>` : ''}
      ${this.years.length ? '' : `<p class="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5">${SariUtils.escapeHtml(i18n.t('noFiscalYearHint', 'Enregistrez une pièce datée d\'une nouvelle année ou créez un exercice ci-dessus.'))}</p>`}`;
  },

  /** Create the calendar fiscal year covering a date when missing (year rollover). */
  async ensureYearForDate(dateStr = '') {
    const day = String(dateStr || '').slice(0, 10);
    const match = day.match(/^(\d{4})-/);
    if (!match) return null;
    await this.init();
    const existing = this.yearForDate(day);
    if (existing) return existing;
    const core = this.core();
    if (!core) return null;
    const previous = [...this.years]
      .filter(year => String(year.endDate) < `${match[1]}-01-01`)
      .sort((a, b) => String(b.endDate).localeCompare(String(a.endDate)))[0];
    const year = core.createFiscalYear(match[1], {
      previousFiscalYearId: previous?.id || null,
      openedAt: new Date().toISOString(),
      openedBy: window.auth?.currentUser?.id || 'system',
      history: [{ toStatus: 'open', at: new Date().toISOString(), by: window.auth?.currentUser?.name || 'system', reason: 'Ouverture automatique au premier rattachement (date métier hors exercice configuré).' }]
    });
    await window.sariDB.save('fiscalYears', year);
    await this.reload();
    return this.years.find(item => item.id === year.id) || year;
  }
};
window.FiscalYearManager = FiscalYearManager;

export {};
