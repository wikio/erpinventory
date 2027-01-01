/**
 * FiscalYearsModule — Exercices fiscaux & clôtures annuelles.
 *
 * Vue d'ensemble des exercices, fiche annuelle (ventes, achats, stock,
 * trésorerie, paie, fiscalité, bilan lié), contrôles de clôture, clôture
 * provisoire/définitive, réouverture motivée, rapports annuels horodatés
 * et comparaison N / N-1. Voir docs/fiscal-years.md.
 */
const FiscalYearsModule = {
  state: {
    tab: 'overview',
    selectedYearId: '',
    compareYearId: '',
    comparePreviousId: '',
    data: {},
    reports: []
  },

  core() { return window.SariCore?.fiscal; },
  manager() { return window.FiscalYearManager; },
  can(action) { try { return Boolean(window.auth?.can('fiscalYears', action)); } catch (error) { return false; } },

  async loadData() {
    const manager = this.manager();
    if (manager) await manager.init().catch(() => []);
    const stores = ['orders', 'purchaseDocuments', 'stockMovements', 'inventoryCounts', 'paymentTransactions', 'taxRecords', 'payslips', 'documents', 'fiscalYearReports', 'tradeRegisters'];
    const rows = await Promise.all(stores.map(store => window.sariDB.getAll(store).catch(() => [])));
    this.state.data = Object.fromEntries(stores.map((store, index) => [store, rows[index] || []]));
    this.state.reports = this.state.data.fiscalYearReports || [];
    this.state.tradeRegisters = this.state.data.tradeRegisters || [];
    this.state.appSettings = await window.sariDB.getById('settings', 'app-settings').catch(() => null) || {};
    const years = manager?.years || [];
    if (!this.state.selectedYearId || !years.some(year => year.id === this.state.selectedYearId)) {
      this.state.selectedYearId = (!manager?.isAll && manager?.activeYear?.id) || years[0]?.id || '';
    }
    if (!this.state.compareYearId && this.state.selectedYearId) this.state.compareYearId = this.state.selectedYearId;
  },

  activeRegisterId() {
    return window.SariCore?.commerce?.resolveActiveRegister(this.state.tradeRegisters || [], this.state.appSettings?.selectedTradeRegisterId)?.id || '';
  },
  scopedData() {
    const commerce = window.SariCore?.commerce;
    const data = this.state.data || {};
    if (!commerce?.filterByRegister || !(this.state.tradeRegisters || []).length) return data;
    const selectedId = this.activeRegisterId() || undefined;
    return {
      ...data,
      orders: commerce.filterByRegister(data.orders || [], this.state.tradeRegisters, selectedId),
      purchaseDocuments: commerce.filterByRegister(data.purchaseDocuments || [], this.state.tradeRegisters, selectedId),
    };
  },
  summaryFor(selection) {
    return this.core().summarizeFiscalYear(this.scopedData(), this.manager()?.years || [], selection || 'all');
  },

  yearById(id) { return (this.manager()?.years || []).find(year => year.id === id) || null; },

  linkedBilan(year) {
    if (!year) return null;
    const records = this.state.data.taxRecords || [];
    const matches = records.filter(record => record.type === 'BILAN' && (record.fiscalYearId === year.id || String(record.period || '').startsWith(String(year.code))));
    const registerId = this.activeRegisterId();
    return matches.find(record => registerId && record.rcId === registerId) || matches[0] || null;
  },

  async render(containerId = 'sari-main-view') {
    const container = document.getElementById(containerId);
    if (!container) return;
    await this.loadData();
    const manager = this.manager();
    const tabs = [
      ['overview', i18n.t('fiscalOverview', 'Vue d’ensemble')],
      ['records', i18n.t('fiscalAnnualFile', 'Fiche annuelle')],
      ['closing', i18n.t('fiscalClosingControls', 'Contrôles & clôture')],
      ['reports', i18n.t('annualReports', 'Rapports annuels')],
      ['compare', i18n.t('fiscalComparison', 'Comparaison N / N-1')]
    ];
    container.innerHTML = `<div class="space-y-5" id="fiscal-years-root">
      <section class="sari-tile p-5 sari-grid-pattern flex flex-col xl:flex-row justify-between gap-4">
        <div>
          <span class="sari-badge bg-sari-blue/10 text-sari-blue">${i18n.t('menuAnalytics', 'Analyse & fiscalité')}</span>
          <h2 class="text-2xl font-extrabold mt-2">${i18n.t('fiscalYears', 'Exercices fiscaux')}</h2>
          <p class="text-sm text-slate-500">${i18n.t('fiscalYearsDescription', 'Séparation logique des pièces par exercice (base unique), clôture annuelle et bilan relié aux justificatifs.')}</p>
          <p class="text-xs text-slate-400 mt-1"><span id="fiscal-years-selection-label">${SariUtils.escapeHtml(manager?.selectionLabel() || '')}</span></p>
        </div>
        <div class="flex flex-wrap items-end gap-2">
          ${manager ? manager.selectorHtml('FiscalYearsModule.onGlobalSelection(this.value)') : ''}
          ${this.can('create') ? `<button onclick="FiscalYearsModule.openEditor()" class="sari-btn px-4 py-2 bg-sari-blue text-white"><i data-lucide="calendar-plus"></i>${i18n.t('newFiscalYear', 'Nouvel exercice')}</button>` : ''}
        </div>
      </section>
      <nav class="sari-tile p-2 flex flex-wrap gap-2">${tabs.map(([id, label]) => `<button onclick="FiscalYearsModule.state.tab='${id}';FiscalYearsModule.render()" class="sari-btn px-4 py-2 ${this.state.tab === id ? 'bg-sari-blue text-white' : ''}">${label}</button>`).join('')}</nav>
      <div id="fiscal-years-tab-body">${this.renderTab()}</div>
    </div>`;
    if (typeof lucide !== 'undefined') lucide.createIcons();
    if (['records', 'reports'].includes(this.state.tab)) this.mountLinkedBilan();
  },

  async onGlobalSelection(value) {
    const manager = this.manager();
    if (manager) {
      manager.selection = value || 'all';
      if (!manager.isAll) this.state.selectedYearId = manager.selection;
      try { localStorage.setItem('sari_active_fiscal_year', manager.selection); } catch (error) { /* ignore */ }
      manager.refreshSelectorUi();
    }
    await this.render();
  },

  renderTab() {
    return { overview: () => this.overviewHtml(), records: () => this.recordsHtml(), closing: () => this.closingHtml(), reports: () => this.reportsHtml(), compare: () => this.compareHtml() }[this.state.tab]?.() || '';
  },

  money(value) { return i18n.formatCurrency(Number(value || 0)); },
  qty(value) { return Number(value || 0).toLocaleString(i18n.currentLang === 'ar' ? 'ar-DZ' : i18n.currentLang === 'en' ? 'en-GB' : 'fr-DZ'); },

  /* ---------------- Vue d'ensemble (tous les exercices) ---------------- */
  overviewHtml() {
    const manager = this.manager();
    const years = manager?.years || [];
    const consolidated = this.summaryFor('all');
    const cards = [
      [i18n.t('consolidatedRevenueHt', 'CA HT consolidé (tous exercices)'), this.money(consolidated.sales.ht)],
      [i18n.t('consolidatedPurchasesHt', 'Achats HT consolidés'), this.money(consolidated.purchases.ht)],
      [i18n.t('consolidatedGrossMargin', 'Marge brute indicative consolidée'), this.money(consolidated.grossMargin)],
      [`${i18n.t('fiscalYears', 'Exercices')}`, years.length]
    ];
    const rows = years.map(year => {
      const summary = this.summaryFor(year.id);
      const pieces = Object.values(summary.documentCounts).reduce((sum, value) => sum + value, 0);
      return `<tr class="border-t hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer" onclick="FiscalYearsModule.openYear('${year.id}')">
        <td class="p-3 font-mono-tech font-bold text-sari-blue">${SariUtils.escapeHtml(year.code)}</td>
        <td>${i18n.formatDate(year.startDate)} → ${i18n.formatDate(year.endDate)}</td>
        <td><span class="sari-badge ${manager.statusBadgeClass(year.status)}">${SariUtils.escapeHtml(manager.statusLabel(year.status))}</span></td>
        <td class="text-right">${this.money(summary.sales.ht)}</td>
        <td class="text-right">${this.money(summary.purchases.ht)}</td>
        <td class="text-right font-bold">${this.money(summary.grossMargin)}</td>
        <td class="text-center">${this.qty(pieces)}</td>
        <td class="text-right"><button class="doc-action" onclick="event.stopPropagation();FiscalYearsModule.openYear('${year.id}')">${i18n.t('consult', 'Consulter')}</button></td>
      </tr>`;
    }).join('');
    return `<div class="space-y-5">
      <section class="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">${cards.map(([label, value]) => `<article class="sari-tile p-4"><small class="text-slate-500 font-bold">${label}</small><b class="block text-xl mt-1">${value}</b></article>`).join('')}</section>
      <section class="sari-tile overflow-x-auto"><table class="w-full sari-table text-sm min-w-[900px]">
        <thead><tr class="text-left text-xs uppercase text-slate-400"><th class="p-3">${i18n.t('fiscalYear', 'Exercice')}</th><th>${i18n.t('period', 'Période')}</th><th>${i18n.t('status', 'Statut')}</th><th class="text-right">CA HT</th><th class="text-right">Achats HT</th><th class="text-right">${i18n.t('grossMargin', 'Marge brute')}</th><th class="text-center">${i18n.t('piecesCount', 'Pièces')}</th><th></th></tr></thead>
        <tbody>${rows || `<tr><td colspan="8" class="p-8 text-center text-slate-400">${i18n.t('noFiscalYear', 'Aucun exercice fiscal. Créez le premier exercice ou enregistrez une pièce : l’année sera ouverte automatiquement.')}</td></tr>`}</tbody>
      </table></section>
    </div>`;
  },

  openYear(id) { this.state.selectedYearId = id; this.state.tab = 'records'; this.render(); },

  yearDisplayName(year) {
    const name = String(year?.name || '').trim();
    const auto = name.match(/^Exercice(?:\s+fiscal)?\s+(\d{4})$/i);
    if (auto) return `${i18n.t('fiscalYear', 'Exercice')} ${auto[1]}`;
    return name || `${i18n.t('fiscalYear', 'Exercice')} ${year?.code || ''}`;
  },

  yearSelectorHtml(field, onchange) {
    const years = this.manager()?.years || [];
    return `<select class="doc-input" onchange="${onchange}">${years.map(year => `<option value="${year.id}" ${this.state[field] === year.id ? 'selected' : ''}>${SariUtils.escapeHtml(year.code)} — ${SariUtils.escapeHtml(this.yearDisplayName(year))}</option>`).join('')}</select>`;
  },

  /* ---------------- Fiche annuelle ---------------- */
  recordsHtml() {
    const year = this.yearById(this.state.selectedYearId);
    if (!year) return `<section class="sari-tile p-8 text-center text-slate-400">${i18n.t('noFiscalYearSelected', 'Sélectionnez d’abord un exercice dans la vue d’ensemble.')}</section>`;
    const summary = this.summaryFor(year.id);
    const bilan = this.linkedBilan(year);
    const manager = this.manager();
    const sectionCard = (title, icon, rows, drillKey) => `<section class="sari-tile p-5">
      <h3 class="font-extrabold flex items-center gap-2"><i data-lucide="${icon}" class="w-4 h-4 text-sari-blue"></i>${title}</h3>
      <div class="mt-3 space-y-2">${rows.map(([label, value]) => `<div class="flex justify-between gap-3 text-sm border-b border-dashed pb-1"><span class="text-slate-500">${label}</span><b>${value}</b></div>`).join('')}</div>
      ${drillKey ? `<button onclick="FiscalYearsModule.openDrill('${drillKey}')" class="sari-btn px-3 py-1.5 bg-sari-blue/10 text-sari-blue text-xs font-bold mt-3"><i data-lucide="paperclip"></i>${i18n.t('viewSupportingPieces', 'Justificatifs')}</button>` : ''}
    </section>`;
    return `<div class="space-y-5">
      <section class="sari-tile p-5 flex flex-col md:flex-row justify-between gap-4">
        <div>
          <span class="sari-badge ${manager.statusBadgeClass(year.status)}">${SariUtils.escapeHtml(manager.statusLabel(year.status))}</span>
          <h3 class="text-xl font-extrabold mt-2">${SariUtils.escapeHtml(this.yearDisplayName(year))}</h3>
          <p class="text-sm text-slate-500">${i18n.formatDate(year.startDate)} → ${i18n.formatDate(year.endDate)} • ${SariUtils.escapeHtml(year.currency || 'DZD')}${year.previousFiscalYearId ? ` • ${i18n.t('previousFiscalYear', 'Exercice précédent')} : ${SariUtils.escapeHtml(this.yearById(year.previousFiscalYearId)?.code || '—')}` : ''}</p>
          ${year.closedAt ? `<p class="text-xs text-slate-400 mt-1">${i18n.t('closedAt', 'Clôturé le')} ${i18n.formatDate(year.closedAt)} ${year.closedBy ? `• ${SariUtils.escapeHtml(year.closedBy)}` : ''}</p>` : ''}
        </div>
        <div class="flex flex-wrap items-end gap-2">
          <label class="doc-label">${i18n.t('fiscalYear', 'Exercice')}${this.yearSelectorHtml('selectedYearId', "FiscalYearsModule.state.selectedYearId=this.value;FiscalYearsModule.render()")}</label>
          ${this.can('edit') ? `<button onclick="FiscalYearsModule.openEditor('${year.id}')" class="sari-btn px-4 py-2 bg-slate-800 text-white"><i data-lucide="pencil"></i>${i18n.t('edit', 'Modifier')}</button>` : ''}
          <button onclick="FiscalYearsModule.state.tab='closing';FiscalYearsModule.render()" class="sari-btn px-4 py-2 bg-sari-amber text-slate-900"><i data-lucide="lock"></i>${i18n.t('closingProcess', 'Clôture')}</button>
          ${(this.can('delete') || this.can('close')) ? `<button title="${SariUtils.escapeHtml(i18n.t('fiscalYearDeletableHint', 'Seuls les exercices sans pièce ni rapport peuvent être supprimés.'))}" onclick="FiscalYearsModule.deleteFiscalYear('${year.id}')" class="sari-btn px-4 py-2 bg-red-50 text-red-700 border border-red-200 dark:bg-red-900/20 dark:text-red-300"><i data-lucide="trash-2"></i>${i18n.t('deleteFiscalYear', "Supprimer l'exercice")}</button>` : ''}
        </div>
      </section>
      <div class="grid xl:grid-cols-2 gap-4">
        ${sectionCard(i18n.t('salesSection', 'Ventes'), 'shopping-bag', [
          ['Chiffre d’affaires HT', this.money(summary.sales.ht)],
          ['TVA collectée (factures)', this.money(summary.sales.tva)],
          ['Chiffre d’affaires TTC', this.money(summary.sales.ttc)],
          [`${i18n.t('invoicesCount', 'Factures commerciales')}`, this.qty(summary.sales.count)],
          [`${i18n.t('creditNotes', 'Avoirs clients')}`, `${this.qty(summary.creditNotes.count)} • ${this.money(summary.creditNotes.ttc)}`],
          [`FAR (exclus des résultats)`, `${this.qty(summary.far.count)} • ${this.money(summary.far.ttc)}`]
        ], 'sales')}
        ${sectionCard(i18n.t('purchasesSection', 'Achats'), 'receipt-text', [
          ['Achats HT', this.money(summary.purchases.ht)],
          ['TVA déductible (factures)', this.money(summary.purchases.tva)],
          ['Achats TTC', this.money(summary.purchases.ttc)],
          [`${i18n.t('purchaseInvoicesCount', 'Factures fournisseurs')}`, this.qty(summary.purchases.count)],
          [`${i18n.t('goodsReceipts', 'Bons de réception')}`, this.qty(summary.purchaseCountsByType.goods_receipt || 0)],
          [`${i18n.t('purchaseOrders', 'Commandes d’achat')}`, this.qty(summary.purchaseCountsByType.purchase_order || 0)]
        ], 'purchases')}
        ${sectionCard(i18n.t('stockSection', 'Stocks'), 'package', [
          [`${i18n.t('stockEntries', 'Entrées (quantités)')}`, this.qty(summary.stock.inQuantity)],
          [`${i18n.t('stockExits', 'Sorties (quantités)')}`, this.qty(summary.stock.outQuantity)],
          [`${i18n.t('movements', 'Mouvements')}`, this.qty(summary.stock.movementCount)],
          [`${i18n.t('physicalInventories', 'Inventaires physiques')}`, this.qty(summary.stock.inventoryCount)]
        ], 'stock')}
        ${sectionCard(i18n.t('treasurySection', 'Trésorerie'), 'landmark', [
          [`${i18n.t('collections', 'Encaissements')}`, this.money(summary.treasury.collected)],
          [`${i18n.t('disbursements', 'Décaissements')}`, this.money(summary.treasury.disbursed)],
          [`${i18n.t('customerReceivables', 'Créances clients (indicatif)')}`, this.money(summary.treasury.customerReceivables)],
          [`${i18n.t('supplierPayables', 'Dettes fournisseurs (indicatif)')}`, this.money(summary.treasury.supplierPayables)],
          [`${i18n.t('grossMargin', 'Marge brute indicative')}`, this.money(summary.grossMargin)]
        ], 'treasury')}
        ${sectionCard(i18n.t('payrollSection', 'Paie & charges sociales'), 'users-round', [
          [`${i18n.t('grossSalaries', 'Salaires bruts')}`, this.money(summary.payroll.gross)],
          [`${i18n.t('netSalaries', 'Salaires nets')}`, this.money(summary.payroll.net)],
          ['CNAS salarié', this.money(summary.payroll.cnasEmployee)],
          ['CNAS employeur', this.money(summary.payroll.cnasEmployer)],
          [`${i18n.t('payslips', 'Fiches de paie')}`, this.qty(summary.payroll.count)]
        ], 'payroll')}
        ${sectionCard(i18n.t('taxSection', 'Fiscalité'), 'scale', [
          ['TVA collectée (déclarations)', this.money(summary.taxes.vatCollected)],
          ['TVA déductible (déclarations)', this.money(summary.taxes.vatDeductible)],
          [`${i18n.t('vatNet', 'TVA nette')}`, this.money(summary.taxes.vatNet)],
          [`${i18n.t('totalAmountDue', 'Montants dus déclarés')}`, this.money(summary.taxes.amountDue)],
          [`${i18n.t('declarations', 'Déclarations')}`, this.qty(summary.taxes.count)]
        ], 'taxes')}
      </div>
      <section class="sari-tile p-5">
        <div class="flex flex-wrap justify-between gap-3">
          <h3 class="font-extrabold flex items-center gap-2"><i data-lucide="book-open-check" class="w-4 h-4 text-sari-blue"></i>${i18n.t('linkedBalanceSheet', 'Bilan annuel associé')}</h3>
          <div class="flex flex-wrap items-center gap-2">
            <button onclick="FiscalYearsModule.openBalanceSheet()" class="sari-btn px-3 py-1.5 bg-slate-800 text-white text-xs font-bold"><i data-lucide="file-text"></i>${i18n.t('completeBalanceSheet', 'Bilan financier complet')}</button>
            ${bilan ? `<button onclick="FiscalYearsModule.openBilan()" class="sari-btn px-3 py-1.5 bg-sari-blue text-white text-xs font-bold">${SariUtils.escapeHtml(bilan.referenceCode || i18n.t('viewBalanceSheet', 'Voir le bilan'))}</button>` : `<span class="text-xs text-slate-400">${i18n.t('noLinkedBalanceSheet', 'Aucun bilan (taxRecords type BILAN) rattaché à cet exercice. Créez-le dans Fiscalité avec la période de l’exercice.')}</span>`}
          </div>
        </div>
        ${bilan ? `<div id="fiscal-linked-bilan" class="mt-4"><p class="text-sm text-slate-500">${i18n.t('balanceSheetLoading', 'Chargement du bilan depuis le module Fiscalité…')}</p></div>` : ''}
      </section>
    </div>`;
  },

  async mountLinkedBilan() {
    const year = this.yearById(this.state.selectedYearId);
    const bilan = year ? this.linkedBilan(year) : null;
    const host = document.getElementById('fiscal-linked-bilan');
    if (!bilan || !host) return;
    try {
      const taxes = window.TaxesModule || await window.SariModuleLoader?.load('taxes');
      const bilanActif = taxes?.bilanTotal?.(bilan, 'actif');
      const bilanPassif = taxes?.bilanTotal?.(bilan, 'passif');
      const sideTable = (side) => `<div class="overflow-x-auto"><table class="w-full sari-table text-sm"><thead><tr class="text-left text-xs uppercase text-slate-400"><th class="p-2">${side === 'actif' ? i18n.t('balanceSheetAssets', 'ACTIF') : i18n.t('balanceSheetLiabilities', 'PASSIF')}</th><th class="text-right">${i18n.t('amount', 'Montant')}</th></tr></thead><tbody>
        ${(taxes?.BILAN_LINES?.[side] || []).map(([code, label, header]) => header
          ? `<tr class="bg-slate-50 dark:bg-slate-800/60"><td colspan="2" class="p-2 font-extrabold text-xs uppercase">${SariUtils.escapeHtml(taxes.lineLabel ? taxes.lineLabel(code, label) : label)}</td></tr>`
          : `<tr class="border-t"><td class="p-2">${SariUtils.escapeHtml(taxes.lineLabel ? taxes.lineLabel(code, label) : label)}</td><td class="p-2 text-right font-mono-tech">${this.money(bilan.bilanLines?.[code] || 0)}</td></tr>`).join('')}
        <tr class="border-t-2 font-extrabold"><td class="p-2">${side === 'actif' ? i18n.t('totalAssets', 'Total actif') : i18n.t('totalLiabilities', 'Total passif')}</td><td class="p-2 text-right font-mono-tech">${this.money(side === 'actif' ? bilanActif : bilanPassif)}</td></tr>
      </tbody></table></div>`;
      host.innerHTML = `<div class="grid sm:grid-cols-3 gap-3 text-sm mb-4">
        <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60"><small class="text-slate-500">${i18n.t('totalAssets', 'Total actif')}</small><b class="block">${this.money(bilanActif)}</b></div>
        <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60"><small class="text-slate-500">${i18n.t('totalLiabilities', 'Total passif')}</small><b class="block">${this.money(bilanPassif)}</b></div>
        <div class="p-3 rounded-xl ${Math.abs(bilanActif - bilanPassif) < .01 ? 'bg-green-50 dark:bg-green-900/20' : 'bg-amber-50 dark:bg-amber-900/20'}"><small class="text-slate-500">${i18n.t('balanceGap', 'Écart actif/passif')}</small><b class="block">${this.money(bilanActif - bilanPassif)}</b></div>
      </div>
      <p class="text-xs text-slate-400 mb-3">${SariUtils.escapeHtml(bilan.referenceCode || bilan.id)} • ${i18n.t('period', 'Période')} ${SariUtils.escapeHtml(bilan.period || '')}</p>
      <div class="grid xl:grid-cols-2 gap-4">${sideTable('actif')}${sideTable('passif')}</div>`;
    } catch (error) {
      host.innerHTML = `<p class="text-sm text-slate-500">${SariUtils.escapeHtml(bilan.referenceCode || bilan.id)} • ${i18n.t('period', 'Période')} ${SariUtils.escapeHtml(bilan.period || '')}</p>`;
    }
  },

  async openBilan() {
    const year = this.yearById(this.state.selectedYearId);
    const bilan = year ? this.linkedBilan(year) : null;
    if (!bilan) return;
    await window.SariModuleLoader?.load('taxes').catch(() => null);
    await window.TaxesModule?.viewRecord?.(bilan.id);
  },

  /* ---------------- Justificatifs drill-down ---------------- */
  drillConfig(key) {
    const summary = this.summaryFor(this.state.selectedYearId);
    const map = {
      sales: { store: 'orders', ids: summary.sales.sourceIds, title: 'Factures de vente & avoirs' },
      purchases: { store: 'purchaseDocuments', ids: summary.purchases.sourceIds, title: 'Factures fournisseurs' },
      stock: { store: 'stockMovements', ids: summary.stock.sourceIds, title: 'Mouvements de stock' },
      treasury: { store: 'paymentTransactions', ids: summary.treasury.sourceIds, title: 'Transactions de trésorerie' },
      taxes: { store: 'taxRecords', ids: summary.taxes.sourceIds, title: 'Déclarations fiscales' },
      payroll: { store: 'payslips', ids: summary.payroll.sourceIds, title: 'Fiches de paie' }
    };
    return map[key] || { store: 'orders', ids: [], title: key };
  },

  sourceLabel(store, record) {
    if (!record) return '—';
    if (store === 'orders') return record.customerName || '—';
    if (store === 'purchaseDocuments') return record.supplierName || '—';
    if (store === 'paymentTransactions') return record.partnerName || record.documentReference || '—';
    if (store === 'payslips') return record.employeeName || '—';
    if (store === 'taxRecords') return `${record.type || ''} • ${record.period || ''}`;
    if (store === 'stockMovements') return record.productName || record.productId || record.referenceCode || '—';
    return record.referenceCode || record.id;
  },

  sourceAmount(store, record) {
    if (store === 'taxRecords') return this.money(record.amountDue);
    if (store === 'payslips') return this.money(record.netPayable);
    if (store === 'stockMovements') return `${record.type === 'out' ? '−' : '+'}${this.qty(record.quantity)}`;
    return record.total !== undefined ? this.money(record.total) : this.money(record.amount);
  },

  governedGedCount(record) {
    const docs = this.state.data.documents || [];
    return docs.filter(doc => (doc.links || []).some(link => link.recordId === record.id)).length;
  },

  openDrill(key) {
    const config = this.drillConfig(key);
    const byId = new Map((this.state.data[config.store] || []).map(row => [row.id, row]));
    const rows = config.ids.map(id => byId.get(id)).filter(Boolean);
    const root = document.getElementById('sari-modal-root');
    root.innerHTML = `<div class="fixed inset-0 z-[115] sari-modal-backdrop flex items-center justify-center p-3"><section class="sari-tile w-full max-w-4xl max-h-[92vh] overflow-y-auto p-6">
      <header class="flex justify-between border-b pb-3"><div><span class="sari-badge bg-sari-blue/10 text-sari-blue">${i18n.t('supportingDocuments', 'Justificatifs')}</span><h3 class="text-xl font-extrabold mt-2">${SariUtils.escapeHtml(config.title)}</h3><p class="text-xs text-slate-500">${rows.length} pièce(s) • exercice ${SariUtils.escapeHtml(this.yearById(this.state.selectedYearId)?.code || '')}</p></div><button onclick="app.closeModalRoot()" class="p-2"><i data-lucide="x"></i></button></header>
      <div class="overflow-x-auto mt-4"><table class="w-full sari-table text-sm min-w-[720px]"><thead><tr class="text-left text-xs uppercase text-slate-400"><th class="p-2">${i18n.t('reference', 'Référence')}</th><th>${i18n.t('date', 'Date')}</th><th>${i18n.t('partner', 'Partenaire')}</th><th class="text-right">${i18n.t('amount', 'Montant')}</th><th>${i18n.t('ged', 'GED')}</th><th></th></tr></thead>
      <tbody>${rows.map(record => `<tr class="border-t"><td class="p-2 font-mono-tech font-bold text-sari-blue">${SariUtils.escapeHtml(record.referenceCode || record.id)}</td><td>${i18n.formatDate(window.SariCore.fiscal.businessDateOf(config.store, record))}</td><td>${SariUtils.escapeHtml(this.sourceLabel(config.store, record))}</td><td class="text-right font-bold">${this.sourceAmount(config.store, record)}</td><td>${this.governedGedCount(record)}</td><td><div class="flex gap-1 justify-end"><button class="doc-action" onclick="FiscalYearsModule.openSource('${config.store}','${record.id}')">${i18n.t('consult', 'Voir')}</button><button class="doc-action" onclick="FiscalYearsModule.openGed('${config.store}','${record.id}')"><i data-lucide="paperclip"></i>GED</button></div></td></tr>`).join('') || `<tr><td colspan="6" class="p-6 text-center text-slate-400">Aucun justificatif.</td></tr>`}</tbody></table></div>
    </section></div>`;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  recordTypeFor(store) {
    return { orders: 'order', purchaseDocuments: 'purchaseDocument', taxRecords: 'taxRecord', payslips: 'payslip', stockMovements: 'stockMovement', inventoryCounts: 'inventoryCount', paymentTransactions: 'paymentTransaction' }[store] || store;
  },

  async openSource(store, id) {
    app.closeModalRoot();
    const record = (this.state.data[store] || []).find(row => row.id === id);
    if (!record) return;
    try {
      if (store === 'orders') return await window.DocumentLifecycle.open('order', id);
      if (store === 'purchaseDocuments') return await window.DocumentLifecycle.open('purchaseDocument', id);
      if (store === 'taxRecords') { await window.SariModuleLoader?.load('taxes').catch(() => null); return await window.TaxesModule?.viewRecord?.(id); }
      if (store === 'stockMovements') { await window.SariModuleLoader?.load('inventoryOps').catch(() => null); return await window.InventoryOpsModule?.viewMovement?.(id); }
      if (store === 'inventoryCounts') { await window.SariModuleLoader?.load('inventoryOps').catch(() => null); return await window.InventoryOpsModule?.viewCount?.(id); }
    } catch (error) { console.warn('[FiscalYears] source opener fallback:', error); }
    this.openGed(store, id);
  },

  openGed(store, id) {
    const record = (this.state.data[store] || []).find(row => row.id === id);
    window.DocumentManager?.open(this.recordTypeFor(store), id, record?.referenceCode || id);
  },

  /* ---------------- Contrôles & clôture ---------------- */
  closingHtml() {
    const year = this.yearById(this.state.selectedYearId);
    if (!year) return `<section class="sari-tile p-8 text-center text-slate-400">${i18n.t('noFiscalYearSelected', 'Sélectionnez d’abord un exercice.')}</section>`;
    const controls = this.core().runClosingControls(this.scopedData(), this.manager()?.years || [], year);
    const errors = controls.filter(control => !control.ok && control.severity === 'error').length;
    const warnings = controls.filter(control => !control.ok && control.severity === 'warning').length;
    const manager = this.manager();
    const transitionButtons = (this.core().FISCAL_YEAR_TRANSITIONS[year.status] || []).map(toStatus => {
      const reopen = toStatus === 'open' && ['closed', 'closed_provisional', 'archived'].includes(year.status);
      const allowed = reopen ? this.can('reopen') : (toStatus === 'open' ? this.can('edit') : this.can('close'));
      const labels = { preparation: 'Passer en préparation', open: reopen ? 'Réouvrir l’exercice' : 'Ouvrir l’exercice', closing: 'Lancer la clôture', closed_provisional: 'Clôturer provisoirement', closed: 'Clôturer définitivement', archived: 'Archiver' };
      return `<button ${allowed ? '' : 'disabled title="Permission requise"'} onclick="FiscalYearsModule.transitionYear('${year.id}','${toStatus}')" class="sari-btn px-4 py-2 ${reopen ? 'bg-red-600 text-white' : toStatus.startsWith('closed') ? 'bg-slate-800 text-white' : 'bg-sari-blue text-white'} disabled:opacity-40">${labels[toStatus] || toStatus}</button>`;
    }).join('');
    return `<div class="space-y-5">
      <section class="sari-tile p-5 flex flex-col md:flex-row justify-between gap-4">
        <div>
          <span class="sari-badge ${manager.statusBadgeClass(year.status)}">${SariUtils.escapeHtml(manager.statusLabel(year.status))}</span>
          <h3 class="text-xl font-extrabold mt-2">Exercice ${SariUtils.escapeHtml(year.code)} — ${i18n.t('closingProcess', 'Processus de clôture')}</h3>
          <p class="text-sm text-slate-500">${errors} erreur(s) • ${warnings} avertissement(s) • ${controls.filter(control => control.ok).length}/${controls.length} contrôles OK</p>
          <p class="text-xs text-slate-400 mt-1">${i18n.t('closingLockNote', 'Après clôture définitive, les pièces deviennent non modifiables et non supprimables ; les corrections passent par des avoirs, factures rectificatives ou régularisations sur l’exercice suivant.')}</p>
        </div>
        <div class="flex flex-wrap items-end gap-2">
          <label class="doc-label">${i18n.t('fiscalYear', 'Exercice')}${this.yearSelectorHtml('selectedYearId', "FiscalYearsModule.state.selectedYearId=this.value;FiscalYearsModule.render()")}</label>
          ${transitionButtons}
          ${this.can('close') ? `<button onclick="FiscalYearsModule.openNextYear('${year.id}')" class="sari-btn px-4 py-2 bg-sari-lime text-slate-900"><i data-lucide="calendar-plus"></i>${i18n.t('openNextFiscalYear', 'Ouvrir l’exercice suivant')}</button>` : ''}
        </div>
      </section>
      <section class="sari-tile p-5 space-y-2">
        ${controls.map(control => `<div class="flex flex-wrap justify-between gap-3 p-3 rounded-xl border ${control.ok ? 'border-green-200 dark:border-green-900/50' : control.severity === 'error' ? 'border-red-300 bg-red-50 dark:bg-red-900/10' : control.severity === 'warning' ? 'border-amber-300 bg-amber-50 dark:bg-amber-900/10' : ''}">
          <div class="flex items-center gap-2"><i data-lucide="${control.ok ? 'check-circle-2' : control.severity === 'info' ? 'info' : 'alert-triangle'}" class="w-4 h-4 ${control.ok ? 'text-green-600' : 'text-amber-600'}"></i><b class="text-sm">${SariUtils.escapeHtml(control.label)}</b></div>
          <div class="flex items-center gap-2"><span class="sari-badge">${this.qty(control.count)}</span>${control.sourceIds.length ? `<button class="doc-action" onclick="FiscalYearsModule.openControlSources('${control.code}')">${i18n.t('viewSupportingPieces', 'Justificatifs')}</button>` : ''}</div>
        </div>`).join('')}
      </section>
      ${(year.history || []).length ? `<section class="sari-tile p-5"><h3 class="font-extrabold mb-3">${i18n.t('fiscalYearHistory', 'Historique des changements de statut')}</h3>${[...year.history].reverse().map(entry => `<div class="text-sm border-b border-dashed py-2 flex flex-wrap justify-between gap-2"><span><b>${SariUtils.escapeHtml(entry.fromStatus || '—')} → ${SariUtils.escapeHtml(entry.toStatus || '')}</b> ${entry.reason ? `• ${SariUtils.escapeHtml(entry.reason)}` : ''}</span><small class="text-slate-400">${i18n.formatDate(entry.at)} • ${SariUtils.escapeHtml(entry.by || '')}</small></div>`).join('')}</section>` : ''}
    </div>`;
  },

  openControlSources(code) {
    const year = this.yearById(this.state.selectedYearId);
    const controls = this.core().runClosingControls(this.scopedData(), this.manager()?.years || [], year);
    const control = controls.find(item => item.code === code);
    if (!control) return;
    const wanted = new Set(control.sourceIds);
    const collect = (store) => (this.state.data[store] || []).filter(row => wanted.has(row.id)).map(row => ({ store, record: row }));
    const rows = [...collect('orders'), ...collect('purchaseDocuments'), ...collect('taxRecords'), ...collect('payslips'), ...collect('paymentTransactions'), ...collect('stockMovements')];
    const root = document.getElementById('sari-modal-root');
    root.innerHTML = `<div class="fixed inset-0 z-[115] sari-modal-backdrop flex items-center justify-center p-3"><section class="sari-tile w-full max-w-3xl max-h-[92vh] overflow-y-auto p-6">
      <header class="flex justify-between border-b pb-3"><div><span class="sari-badge bg-amber-100 text-amber-800">${i18n.t('closingControls', 'Contrôle de clôture')}</span><h3 class="text-lg font-extrabold mt-2">${SariUtils.escapeHtml(control.label)}</h3><p class="text-xs text-slate-500">${rows.length} pièce(s) concernée(s)</p></div><button onclick="app.closeModalRoot()" class="p-2"><i data-lucide="x"></i></button></header>
      <div class="mt-4 space-y-2">${rows.map(({ store, record }) => `<div class="flex justify-between gap-3 p-3 border rounded-xl"><span class="text-sm"><b class="font-mono-tech text-sari-blue">${SariUtils.escapeHtml(record.referenceCode || record.id)}</b> • ${SariUtils.escapeHtml(this.sourceLabel(store, record))}</span><button class="doc-action" onclick="FiscalYearsModule.openSource('${store}','${record.id}')">${i18n.t('consult', 'Voir')}</button></div>`).join('') || '<p class="text-sm text-slate-400">Aucune pièce (contrôle par produit ou global).</p>'}</div>
    </section></div>`;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  async transitionYear(id, toStatus) {
    const year = this.yearById(id);
    if (!year) return;
    const core = this.core();
    if (!core.canTransitionFiscalYear(year.status, toStatus)) return app.showToast(i18n.t('invalidFiscalTransition', 'Transition de statut non autorisée.'), 'error');
    const isReopen = toStatus === 'open' && ['closed', 'closed_provisional', 'archived'].includes(year.status);
    let reason = '';
    if (isReopen) {
      const values = await DialogManager.form(i18n.t('reopenFiscalYear', 'Réouvrir l’exercice'), [
        { name: 'reason', label: i18n.t('reopenReasonRequired', 'Motif obligatoire (journalisé)'), required: true }
      ]);
      if (!values) return;
      reason = values.reason;
    } else if (!await DialogManager.confirm(`${i18n.t('confirmTransition', 'Confirmer le passage')} ${year.code} → ${this.manager().statusLabel(toStatus)} ?`)) return;
    const fromStatus = year.status;
    const actor = window.auth?.currentUser || {};
    year.status = toStatus;
    year.history = [...(year.history || []), { fromStatus, toStatus, at: new Date().toISOString(), by: actor.name || actor.username || 'system', reason: reason || undefined }];
    if (toStatus.startsWith('closed')) { year.closedAt = new Date().toISOString(); year.closedBy = actor.name || actor.username || 'system'; }
    if (isReopen) { year.reopenReason = reason; year.closedAt = null; year.closedBy = null; }
    if (toStatus === 'open' && !year.openedAt) { year.openedAt = new Date().toISOString(); year.openedBy = actor.id || 'system'; }
    year.updatedAt = new Date().toISOString();
    await window.sariDB.save('fiscalYears', year);
    await window.sariDB.save('auditLogs', {
      id: `audit-${crypto.randomUUID()}`, affectedRecordId: year.id, documentId: year.id,
      documentType: 'fiscalYear', referenceCode: year.code, user: actor.name || actor.username || 'SARI Système',
      actingUserId: actor.id || 'system', role: window.auth?.currentRole || 'system',
      action: `FISCAL_YEAR_${toStatus.toUpperCase()}`, module: 'FiscalYears',
      fromStatus, toStatus, description: `Exercice ${year.code} : ${fromStatus} → ${toStatus}${reason ? ` • ${reason}` : ''}`,
      timestamp: new Date().toISOString(), changes: []
    }).catch(() => {});
    await this.manager().reload();
    if (toStatus.startsWith('closed')) await this.generateReport(year.id, { silent: true });
    app.showToast(`${i18n.t('fiscalYear', 'Exercice')} ${year.code} : ${this.manager().statusLabel(toStatus)}`, 'success');
    await this.render();
  },

  async openNextYear(id) {
    const year = this.yearById(id);
    if (!year) return;
    const nextCode = String(Number(year.code) + 1);
    if (this.yearById(this.core().fiscalYearIdForCode(nextCode))) return app.showToast(i18n.t('nextFiscalYearExists', 'L’exercice suivant existe déjà.'), 'info');
    const actor = window.auth?.currentUser || {};
    const next = this.core().createFiscalYear(nextCode, {
      previousFiscalYearId: year.id,
      openedAt: new Date().toISOString(), openedBy: actor.id || 'system',
      history: [{ fromStatus: null, toStatus: 'open', at: new Date().toISOString(), by: actor.name || actor.username || 'system', reason: `Ouverture après clôture de l’exercice ${year.code}. Reports : stocks, soldes clients/fournisseurs, banques et immobilisations sont repris par rattachement à la nouvelle année (voir rapport de clôture).` }]
    });
    await window.sariDB.save('fiscalYears', next);
    await this.manager().reload();
    app.showToast(`${i18n.t('fiscalYearOpened', 'Exercice ouvert')} : ${nextCode}`, 'success');
    this.state.selectedYearId = next.id;
    await this.render();
  },

  /* ---------------- Rapports annuels ---------------- */
  checksum(text) {
    let hash = 2166136261;
    for (let index = 0; index < text.length; index++) { hash ^= text.charCodeAt(index); hash = Math.imul(hash, 16777619); }
    return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
  },

  async generateReport(yearId, { silent = false } = {}) {
    const year = this.yearById(yearId || this.state.selectedYearId);
    if (!year) return null;
    const summary = this.summaryFor(year.id);
    const controls = this.core().runClosingControls(this.scopedData(), this.manager()?.years || [], year);
    const versions = this.state.reports.filter(report => report.fiscalYearId === year.id);
    const version = versions.reduce((max, report) => Math.max(max, Number(report.version || 0)), 0) + 1;
    const bilan = this.linkedBilan(year);
    const actor = window.auth?.currentUser || {};
    const payload = { summary, controls, bilanTaxRecordId: bilan?.id || null };
    const report = {
      id: `fiscal-report-${year.code}-v${version}-${Date.now()}`,
      fiscalYearId: year.id, fiscalYearCode: year.code, version, kind: 'annual',
      statusAtGeneration: year.status,
      generatedAt: new Date().toISOString(),
      generatedBy: actor.name || actor.username || 'system',
      generatedById: actor.id || 'system',
      ...payload,
      carryForward: {
        customerReceivables: summary.treasury.customerReceivables,
        supplierPayables: summary.treasury.supplierPayables,
        stockExitQuantity: summary.stock.outQuantity,
        vatNet: summary.taxes.vatNet
      },
      integrityHash: this.checksum(JSON.stringify(payload))
    };
    await window.sariDB.save('fiscalYearReports', report);
    this.state.reports = [report, ...this.state.reports];
    if (!silent) app.showToast(`${i18n.t('annualReportGenerated', 'Rapport annuel généré')} v${version}`, 'success');
    return report;
  },

  reportsHtml() {
    const year = this.yearById(this.state.selectedYearId);
    const reports = [...this.state.reports].sort((a, b) => String(b.generatedAt || '').localeCompare(String(a.generatedAt || '')));
    const rows = reports.map(report => `<tr class="border-t"><td class="p-3 font-mono-tech font-bold text-sari-blue">${SariUtils.escapeHtml(report.fiscalYearCode || '')}</td><td>v${report.version || 1}</td><td>${i18n.formatDate(report.generatedAt)}</td><td>${SariUtils.escapeHtml(report.generatedBy || '')}</td><td>${SariUtils.escapeHtml(report.statusAtGeneration || '')}</td><td class="font-mono-tech text-xs">${SariUtils.escapeHtml(report.integrityHash || '—')}</td>
      <td><div class="flex gap-1 justify-end"><button class="doc-action" onclick="FiscalYearsModule.downloadReport('${report.id}')"><i data-lucide="download"></i>JSON</button><button class="doc-action" onclick="FiscalYearsModule.exportReportCsv('${report.id}')">CSV</button>${(this.can('delete') || this.can('close')) ? `<button class="doc-action text-red-600" title="${SariUtils.escapeHtml(i18n.t('deleteAnnualReport', 'Supprimer le rapport'))}" onclick="FiscalYearsModule.deleteReport('${report.id}')"><i data-lucide="trash-2"></i></button>` : ''}</div></td></tr>`).join('');
    return `<div class="space-y-5">
      <section class="sari-tile p-5 flex flex-col md:flex-row justify-between gap-4">
        <div><h3 class="font-extrabold text-lg">${i18n.t('annualReports', 'Rapports annuels')}</h3><p class="text-sm text-slate-500">${i18n.t('annualReportsDescription', 'Chaque génération fige une version horodatée du dossier annuel (synthèse, contrôles, bilan associé, empreinte d’intégrité).')}</p></div>
        <div class="flex flex-wrap items-end gap-2">
          <label class="doc-label">${i18n.t('fiscalYear', 'Exercice')}${this.yearSelectorHtml('selectedYearId', "FiscalYearsModule.state.selectedYearId=this.value;FiscalYearsModule.render()")}</label>
          ${this.can('generate') ? `<button onclick="FiscalYearsModule.generateAndRender()" class="sari-btn px-4 py-2 bg-sari-blue text-white"><i data-lucide="file-text"></i>${i18n.t('generateAnnualReport', 'Générer le rapport')}</button>` : ''}
          ${year ? `<button onclick="FiscalYearsModule.exportYearCsv()" class="sari-btn px-4 py-2 bg-slate-800 text-white"><i data-lucide="sheet"></i>${i18n.t('exportCsv', 'Export CSV')}</button>` : ''}
        </div>
      </section>
      <section class="sari-tile overflow-x-auto"><table class="w-full sari-table text-sm min-w-[850px]"><thead><tr class="text-left text-xs uppercase text-slate-400"><th class="p-3">${i18n.t('fiscalYear', 'Exercice')}</th><th>Version</th><th>${i18n.t('generatedAt', 'Généré le')}</th><th>${i18n.t('generatedBy', 'Par')}</th><th>${i18n.t('statusAtGeneration', 'Statut à la génération')}</th><th>${i18n.t('integrityHash', 'Empreinte')}</th><th></th></tr></thead>
      <tbody>${rows || `<tr><td colspan="7" class="p-8 text-center text-slate-400">${i18n.t('noAnnualReport', 'Aucun rapport annuel généré pour le moment.')}</td></tr>`}</tbody></table></section>
      ${year ? `<section class="sari-tile p-5"><div class="flex flex-wrap justify-between gap-3"><h3 class="font-extrabold">${i18n.t('linkedBalanceSheet', 'Bilan annuel associé')}</h3><div class="flex flex-wrap gap-2"><button class="sari-btn px-3 py-1.5 bg-slate-800 text-white text-xs font-bold" onclick="FiscalYearsModule.openBalanceSheet()"><i data-lucide="file-text"></i>${i18n.t('completeBalanceSheet', 'Bilan financier complet')}</button>${this.linkedBilan(year) ? `<button class="doc-action" onclick="FiscalYearsModule.openBilan()">${i18n.t('consult', 'Voir dans Fiscalité')}</button>` : ''}</div></div><div id="fiscal-linked-bilan" class="mt-4">${this.linkedBilan(year) ? `<p class="text-sm text-slate-500">${i18n.t('balanceSheetLoading', 'Chargement du bilan depuis le module Fiscalité…')}</p>` : `<p class="text-sm text-slate-400">${i18n.t('noLinkedBalanceSheet', 'Aucun bilan (taxRecords type BILAN) rattaché à cet exercice. Créez-le dans Fiscalité avec la période de l’exercice.')}</p>`}</div></section>` : ''}
    </div>`;
  },

  async generateAndRender() { await this.generateReport(this.state.selectedYearId); await this.render(); },

  downloadReport(id) {
    const report = this.state.reports.find(item => item.id === id);
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `dossier-annuel-${report.fiscalYearCode}-v${report.version}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  },

  summaryCsvRows(summary) {
    return [
      ['Section', 'Indicateur', 'Montant HT', 'TVA', 'Montant TTC', 'Nombre de pièces'],
      ['Ventes', 'Factures commerciales (avoirs déduits)', summary.sales.ht, summary.sales.tva, summary.sales.ttc, summary.sales.count],
      ['Ventes', 'FAR exclus des résultats', summary.far.ht, summary.far.tva, summary.far.ttc, summary.far.count],
      ['Achats', 'Factures fournisseurs', summary.purchases.ht, summary.purchases.tva, summary.purchases.ttc, summary.purchases.count],
      ['Trésorerie', 'Encaissements', '', '', summary.treasury.collected, summary.treasury.sourceIds.length],
      ['Trésorerie', 'Décaissements', '', '', summary.treasury.disbursed, ''],
      ['Trésorerie', 'Créances clients (indicatif)', '', '', summary.treasury.customerReceivables, ''],
      ['Trésorerie', 'Dettes fournisseurs (indicatif)', '', '', summary.treasury.supplierPayables, ''],
      ['Paie', 'Salaires bruts', summary.payroll.gross, '', summary.payroll.net, summary.payroll.count],
      ['Fiscalité', 'TVA nette déclarée', '', '', summary.taxes.vatNet, summary.taxes.count],
      ['Synthèse', 'Marge brute indicative', summary.grossMargin, '', '', '']
    ];
  },

  exportReportCsv(id) {
    const report = this.state.reports.find(item => item.id === id);
    if (!report?.summary) return;
    if (window.SariUtils?.exportToCSV) SariUtils.exportToCSV(this.summaryCsvRows(report.summary), `dossier-annuel-${report.fiscalYearCode}-v${report.version}.csv`);
  },

  exportYearCsv() {
    const year = this.yearById(this.state.selectedYearId);
    if (!year) return;
    if (window.SariUtils?.exportToCSV) SariUtils.exportToCSV(this.summaryCsvRows(this.summaryFor(year.id)), `exercice-${year.code}.csv`);
  },

  /* ---------------- Suppression d’un rapport annuel généré ---------------- */
  async deleteReport(id) {
    const report = this.state.reports.find(item => item.id === id);
    if (!report) return;
    if (!(this.can('delete') || this.can('close'))) return app.showToast('Permission requise : fiscalYears.delete.', 'error');
    const ok = await DialogManager.confirm(
      `${i18n.t('deleteAnnualReportConfirm', 'Supprimer définitivement ce rapport annuel généré ?')} — ${SariUtils.escapeHtml(report.fiscalYearCode || '')} v${report.version || 1}`,
      { title: i18n.t('deleteAnnualReport', 'Supprimer le rapport'), confirmText: i18n.t('delete', 'Supprimer') }
    );
    if (!ok) return;
    try {
      await window.sariDB.delete('fiscalYearReports', report.id);
      this.state.reports = this.state.reports.filter(item => item.id !== report.id);
      app.showToast(i18n.t('annualReportDeleted', 'Rapport annuel supprimé.'), 'success');
      await this.render();
    } catch (error) {
      app.showToast(error?.message || 'Suppression du rapport impossible.', 'error');
    }
  },

  /* ---------------- Suppression d’un exercice (gardée) ---------------- */
  fiscalYearPieceCount(year) {
    if (!year) return 0;
    const summary = this.summaryFor(year.id);
    return Object.values(summary.documentCounts || {}).reduce((sum, value) => sum + Number(value || 0), 0);
  },

  async deleteFiscalYear(id) {
    const year = this.yearById(id);
    if (!year) return;
    if (!(this.can('delete') || this.can('close'))) return app.showToast('Permission requise : fiscalYears.delete.', 'error');
    const pieces = this.fiscalYearPieceCount(year);
    const reports = this.state.reports.filter(report => report.fiscalYearId === year.id).length;
    const bilan = this.linkedBilan(year);
    if (pieces > 0 || reports > 0 || bilan) {
      await DialogManager.alert(
        `${i18n.t('fiscalYearDeleteBlocked', 'Suppression impossible : des pièces ou des rapports sont encore rattachés à cet exercice. Recommandation : archiver plutôt que supprimer.')} (${pieces} pièce(s) • ${reports} rapport(s)${bilan ? ' • bilan lié' : ''})`,
        { title: i18n.t('deleteFiscalYear', "Supprimer l'exercice") }
      );
      return;
    }
    const ok = await DialogManager.confirm(
      `${i18n.t('deleteFiscalYear', "Supprimer l'exercice")} ${SariUtils.escapeHtml(year.code)} ? ${i18n.t('fiscalYearDeletableHint', 'Seuls les exercices sans pièce ni rapport peuvent être supprimés.')}`,
      { title: i18n.t('deleteFiscalYear', "Supprimer l'exercice"), confirmText: i18n.t('delete', 'Supprimer') }
    );
    if (!ok) return;
    try {
      await window.sariDB.delete('fiscalYears', year.id);
      const manager = this.manager();
      await manager?.reload?.();
      if (this.state.selectedYearId === year.id) this.state.selectedYearId = '';
      if (manager && manager.selection === year.id) {
        manager.selection = 'all';
        try { localStorage.setItem('sari_active_fiscal_year', 'all'); } catch (error) { /* ignore */ }
        manager.refreshSelectorUi?.();
      }
      app.showToast(`${i18n.t('fiscalYearDeleted', 'Exercice supprimé.')} (${year.code})`, 'success');
      await this.render();
    } catch (error) {
      app.showToast(error?.message || 'Suppression de l’exercice impossible.', 'error');
    }
  },

  /* ---------------- Bilan financier complet ---------------- */
  balanceSheetCss() {
    return `.fybs{font-family:Arial,'Plus Jakarta Sans',sans-serif;color:#0f172a;background:#fff;padding:8px}
    .fybs h1{font-size:19px;text-align:center;margin:6px 0 2px}
    .fybs h2{font-size:15px;margin:16px 0 6px;border-bottom:2px solid #334155;padding-bottom:3px}
    .fybs .center{text-align:center}.fybs .muted{color:#475569;font-size:12px}
    .fybs table{border-collapse:collapse;width:100%;margin:8px 0}
    .fybs td,.fybs th{border:1px solid #94a3b8;padding:5px 7px;font-size:12px;text-align:left;vertical-align:top}
    .fybs .r{text-align:right}.fybs .grp td{background:#e2e8f0;font-weight:800;text-transform:uppercase}
    .fybs thead th{background:#f1f5f9;font-weight:700}
    .fybs .sub td{font-weight:700;background:#f1f5f9;border-top:1.5px solid #64748b}
    .fybs .tot td{font-weight:800;border-top:2px solid #334155;background:#f8fafc}
    .fybs .info td:first-child{width:34%;font-weight:700;background:#f8fafc}
    .fybs .sign{margin-top:28px;text-align:right;font-size:12px}.fybs .sign .sign-label{display:block;font-weight:700}.fybs .sign img{display:block;margin:8px 0 0 auto}.fybs .sign .line{display:block;width:240px;border-bottom:1px solid #334155;margin:48px 0 0 auto}`;
  },

  previousBilan(year) {
    if (!year) return null;
    const years = this.manager()?.years || [];
    const previous = year.previousFiscalYearId
      ? this.yearById(year.previousFiscalYearId)
      : years.find(item => String(item.code) === String(Number(year.code) - 1));
    return previous ? this.linkedBilan(previous) : null;
  },

  balanceSheetHtml(year, taxes, settings = {}) {
    // Official Algerian SCF statements (modèles DGI): Bilan Actif with
    // Gross / Depreciation / Net N / Net N-1 columns, Bilan Passif with
    // Net N / Net N-1, roman-numeral subtotals (I, II, III), and an income
    // statement by nature. Amounts: current year from the linked BILAN
    // record, N-1 from the previous fiscal year's linked BILAN.
    const bilan = this.linkedBilan(year);
    const previousBilan = this.previousBilan(year);
    const summary = this.summaryFor(year.id);
    const lines = bilan?.bilanLines || {};
    const amortLines = bilan?.amortLines || {};
    const prevLines = previousBilan?.bilanLines || {};
    const fmt = value => Number(value || 0).toLocaleString(i18n.currentLang === 'ar' ? 'ar-DZ' : i18n.currentLang === 'en' ? 'en-GB' : 'fr-DZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const esc = value => SariUtils.escapeHtml(value ?? '');
    const subtotalLabels = {
      actif_non_courant: 'TOTAL ACTIF NON COURANT (I)',
      actif_courant: 'TOTAL ACTIF COURANT (II)',
      capitaux_propres: 'SITUATION NETTE (TOTAL I)',
      passif_non_courant: 'TOTAL PASSIFS NON-COURANTS (TOTAL II)',
      passif_courant: 'TOTAL PASSIFS COURANTS (TOTAL III)'
    };
    const sideTable = (side) => {
      const isActif = side === 'actif';
      const group = { net: 0, amort: 0, prev: 0 };
      let rows = '';
      const flushGroup = (headerCode) => {
        if (!headerCode) return;
        const label = subtotalLabels[headerCode] || headerCode;
        rows += isActif
          ? `<tr class="sub"><td>${esc(label)}</td><td class="r">${fmt(group.net + group.amort)}</td><td class="r">${fmt(group.amort)}</td><td class="r">${fmt(group.net)}</td><td class="r">${fmt(group.prev)}</td></tr>`
          : `<tr class="sub"><td>${esc(label)}</td><td class="r">${fmt(group.net)}</td><td class="r">${fmt(group.prev)}</td></tr>`;
        group.net = 0; group.amort = 0; group.prev = 0;
      };
      let currentGroup = null;
      for (const [code, label, header] of (taxes.BILAN_LINES[side] || [])) {
        const text = esc(taxes.lineLabel ? taxes.lineLabel(code, label) : label);
        if (header) {
          flushGroup(currentGroup);
          currentGroup = code;
          rows += `<tr class="grp"><td colspan="${isActif ? 5 : 3}">${text}</td></tr>`;
        } else {
          const net = Number(lines[code] || 0);
          const amort = isActif ? Number(amortLines[code] || 0) : 0;
          const prev = Number(prevLines[code] || 0);
          group.net += net; group.amort += amort; group.prev += prev;
          rows += isActif
            ? `<tr><td>${text}</td><td class="r">${fmt(net + amort)}</td><td class="r">${fmt(amort)}</td><td class="r">${fmt(net)}</td><td class="r">${fmt(prev)}</td></tr>`
            : `<tr><td>${text}</td><td class="r">${fmt(net)}</td><td class="r">${fmt(prev)}</td></tr>`;
        }
      }
      flushGroup(currentGroup);
      const total = taxes.bilanTotal({ bilanLines: lines }, side);
      const prevTotal = taxes.bilanTotal({ bilanLines: prevLines }, side);
      const grandLabel = isActif ? 'TOTAL GENERAL ACTIF (I + II)' : 'TOTAL GENERAL PASSIF (I + II + III)';
      const grandRow = isActif
        ? `<tr class="tot"><td>${esc(grandLabel)}</td><td class="r">${fmt(total + Object.values(amortLines).reduce((sum, value) => sum + Number(value || 0), 0))}</td><td class="r">${fmt(Object.values(amortLines).reduce((sum, value) => sum + Number(value || 0), 0))}</td><td class="r">${fmt(total)}</td><td class="r">${fmt(prevTotal)}</td></tr>`
        : `<tr class="tot"><td>${esc(grandLabel)}</td><td class="r">${fmt(total)}</td><td class="r">${fmt(prevTotal)}</td></tr>`;
      const head = isActif
        ? `<thead><tr><th>${isActif ? esc(i18n.t('balanceSheetAssets', 'ACTIF')) : ''}</th><th class="r">${esc(i18n.t('grossAtYearEnd', 'Montant brut au 31/12/N'))}</th><th class="r">${esc(i18n.t('amortProvisions', 'Amortissements & pertes de valeur'))}</th><th class="r">${esc(i18n.t('netAtYearEnd', 'Montant net au 31/12/N'))}</th><th class="r">${esc(i18n.t('netPreviousYear', 'Montant net au 31/12/N−1'))}</th></tr></thead>`
        : `<thead><tr><th>${esc(i18n.t('balanceSheetLiabilities', 'PASSIF'))}</th><th class="r">${esc(i18n.t('netAtYearEnd', 'Montant net au 31/12/N'))}</th><th class="r">${esc(i18n.t('netPreviousYear', 'Montant net au 31/12/N−1'))}</th></tr></thead>`;
      return `<h2>${isActif ? esc(i18n.t('balanceSheetAssets', 'ACTIF')) : esc(i18n.t('balanceSheetLiabilities', 'PASSIF'))}</h2><table>${head}<tbody>${rows}${grandRow}</tbody></table>`;
    };
    const actifTotal = taxes.bilanTotal({ bilanLines: lines }, 'actif');
    const passifTotal = taxes.bilanTotal({ bilanLines: lines }, 'passif');
    const prevActifTotal = taxes.bilanTotal({ bilanLines: prevLines }, 'actif');
    // Compte de résultat par nature (modèle SCF): I Production, II Consommation,
    // III Valeur ajoutée, IV EBE, V Résultat opérationnel, VI Résultat financier,
    // VII Résultat ordinaire avant impôts, VIII Résultat net, X Résultat net.
    const personnel = summary.payroll.gross + summary.payroll.cnasEmployer;
    const impotsTaxes = summary.taxes.vatNet;
    const production = summary.sales.ht;
    const consommation = summary.purchases.ht;
    const valeurAjoutee = production - consommation;
    const ebe = valeurAjoutee - personnel - impotsTaxes;
    const resultatOperationnel = ebe;
    const resultatOrdinaire = resultatOperationnel;
    const ibs = summary.taxes.amountDue;
    const resultatNet = resultatOrdinaire - ibs;
    const incomeRow = (label, value, bold = false) => `<tr${bold ? ' class="tot"' : ''}><td>${esc(label)}</td><td class="r">${fmt(value)}</td></tr>`;
    const incomeRows = [
      incomeRow('Chiffre d’affaires (HT) – Produits des activités courantes', production),
      incomeRow('Variation stocks produits finis et en cours', 0),
      incomeRow('Production immobilisée', 0),
      incomeRow('Subventions d’exploitation', 0),
      incomeRow('I – Production de l’exercice', production, true),
      incomeRow('Achats consommés', consommation),
      incomeRow('Services extérieurs et autres consommations', 0),
      incomeRow('II – Consommation de l’exercice', consommation, true),
      incomeRow('III VALEUR AJOUTEE D’EXPLOITATION (I – II)', valeurAjoutee, true),
      incomeRow('Charges de personnel', personnel),
      incomeRow('Impôts, taxes et versements assimilés', impotsTaxes),
      incomeRow('IV EXCEDENT BRUT D’EXPLOITATION', ebe, true),
      incomeRow('Autres produits opérationnels', 0),
      incomeRow('Autres charges opérationnelles', 0),
      incomeRow('Dotations aux amortissements et aux provisions (DAP)', 0),
      incomeRow('Reprises sur provisions et pertes de valeur', 0),
      incomeRow('V RESULTAT OPERATIONNEL', resultatOperationnel, true),
      incomeRow('Produits financiers', 0),
      incomeRow('Charges financières', 0),
      incomeRow('VI RESULTAT FINANCIER', 0, true),
      incomeRow('VII RESULTAT ORDINAIRE AVANT IMPOTS (V + VI)', resultatOrdinaire, true),
      incomeRow('Impôts exigibles sur résultats ordinaires (IBS)', ibs),
      incomeRow('VIII RESULTAT NET DES ACTIVITES ORDINAIRES', resultatNet, true),
      incomeRow('X RESULTAT NET DE L’EXERCICE', resultatNet, true)
    ].join('');
    const signature = bilan?.signatureDataUrl || settings.companySignature || '';
    const endDateLabel = i18n.formatDate(year.endDate) || year.endDate || '';
    const actor = window.auth?.currentUser || {};
    const hash = this.checksum(JSON.stringify(summary));
    return `<style>${this.balanceSheetCss()}</style><div class="fybs"><div id="fy-part-actif">
      <p class="center" style="font-weight:800;margin:0">${esc(i18n.t('algerianRepublic', 'République Algérienne Démocratique et Populaire'))}</p>
      <p class="center muted" style="margin:2px 0 10px">${esc(i18n.t('ministryOfFinance', 'Ministère des Finances — Direction Générale des Impôts'))}</p>
      <h1>${esc(i18n.t('completeBalanceSheet', 'Bilan financier complet'))}</h1>
      <p class="center muted">${esc(i18n.t('closingDateLabel', 'Exercice clos le'))} ${esc(endDateLabel)} • ${esc(i18n.t('monetaryUnit', 'Unité monétaire'))} : ${esc(year.currency || 'DZD')} • ${esc(i18n.t('fiscalYear', 'Exercice'))} ${esc(year.code)} (${esc(i18n.formatDate(year.startDate) || year.startDate || '')} → ${esc(endDateLabel)})</p>
      <table class="info"><tbody>
        <tr><td>${esc(i18n.t('companyName', 'Dénomination'))}</td><td>${esc(settings.companyName || 'SARI SYSTÈME')}</td></tr>
        <tr><td>NIF</td><td>${esc(settings.nif || '—')}</td></tr>
        <tr><td>RC</td><td>${esc(settings.rc || settings.tradeRegister || settings.companyRc || '—')}</td></tr>
        <tr><td>${esc(i18n.t('address', 'Adresse'))}</td><td>${esc(settings.address || '—')}</td></tr>
        <tr><td>${esc(i18n.t('currency', 'Devise'))}</td><td>${esc(year.currency || 'DZD')}</td></tr>
        ${bilan ? `<tr><td>${esc(i18n.t('linkedBalanceSheet', 'Bilan annuel associé'))}</td><td>${esc(bilan.referenceCode || bilan.id)} • ${esc(bilan.period || '')}</td></tr>` : ''}
      </tbody></table>
      ${sideTable('actif')}</div>
      <div id="fy-part-passif" style="page-break-before:always;break-before:page">${sideTable('passif')}
      <table><tbody><tr class="tot"><td>${esc(i18n.t('balanceGap', 'Écart actif/passif'))} (${fmt(actifTotal)} − ${fmt(passifTotal)})</td><td class="r">${fmt(actifTotal - passifTotal)}</td></tr></tbody></table></div>
      <div id="fy-part-income"><h2>${esc(i18n.t('indicativeIncomeStatement', 'Compte de résultat indicatif (généré depuis les pièces)'))}</h2>
      <p class="muted">${esc(i18n.formatDate(year.startDate) || year.startDate || '')} → ${esc(endDateLabel)} • ${esc(i18n.t('monetaryUnit', 'Unité monétaire'))} : ${esc(year.currency || 'DZD')}</p>
      <table><tbody>${incomeRows}</tbody></table>
      <p class="muted">${esc(i18n.t('generatedAt', 'Généré le'))} ${esc(i18n.formatDate(new Date().toISOString()) || '')} • ${esc(actor.name || actor.username || 'system')} • ${hash}</p>
      <div class="sign"><span class="sign-label">${esc(i18n.t('signature', 'Signature'))}</span>${signature ? `<img src="${signature}" alt="" style="max-height:84px;max-width:280px">` : '<span class="line"></span>'}</div></div>
    </div>`;
  },

  async openBalanceSheet() {
    const year = this.yearById(this.state.selectedYearId);
    if (!year) return app.showToast(i18n.t('noFiscalYearSelected', 'Sélectionnez d’abord un exercice.'), 'info');
    const taxes = window.TaxesModule || await window.SariModuleLoader?.load('taxes').catch(() => null);
    if (!taxes?.BILAN_LINES) return app.showToast('Module Fiscalité indisponible pour le modèle de bilan.', 'error');
    const settings = await window.sariDB.getById('settings', 'app-settings').catch(() => null) || {};
    const activeRegister = window.SariCore?.commerce?.resolveActiveRegister(this.state.tradeRegisters || [], settings.selectedTradeRegisterId);
    if (activeRegister) {
      settings.companyName = settings.companyName || activeRegister.legalName || '';
      settings.nif = settings.nif || activeRegister.nif || '';
      settings.rc = settings.rc || activeRegister.registerNumber || '';
      settings.address = settings.address || activeRegister.address || '';
      settings.nai = settings.nai || activeRegister.nai || '';
      settings.nis = settings.nis || activeRegister.nis || '';
    }
    const bilan = this.linkedBilan(year);
    const lines = bilan?.bilanLines || {};
    const amortLines = bilan?.amortLines || {};
    const signature = bilan?.signatureDataUrl || settings.companySignature || '';
    const esc = value => SariUtils.escapeHtml(value ?? '');
    const editSide = (side) => `<div>
      <h4 class="font-extrabold text-sm mb-2">${side === 'actif' ? esc(i18n.t('balanceSheetAssets', 'ACTIF')) : esc(i18n.t('balanceSheetLiabilities', 'PASSIF'))}</h4>
      <div class="space-y-1.5 max-h-72 overflow-y-auto pr-1">
      ${(taxes.BILAN_LINES[side] || []).map(([code, label, header]) => header
        ? `<p class="text-xs font-extrabold uppercase text-slate-500 pt-2">${esc(taxes.lineLabel ? taxes.lineLabel(code, label) : label)}</p>`
        : `<div class="grid ${side === 'actif' ? 'grid-cols-[1fr_8.5rem_7rem]' : 'grid-cols-[1fr_9rem]'} gap-2 items-center"><span class="text-xs">${esc(taxes.lineLabel ? taxes.lineLabel(code, label) : label)}</span><input type="number" step="0.01" data-fy-bilan-line="${code}" value="${Number(lines[code] || 0)}" class="doc-input !py-1.5"><span>${side === 'actif' ? `<input type="number" step="0.01" title="${esc(i18n.t('amortProvisions', 'Amortissements & pertes de valeur'))}" data-fy-bilan-amort="${code}" value="${Number(amortLines[code] || 0)}" class="doc-input !py-1.5">` : ''}</span></div>`).join('')}
      </div></div>`;
    const root = document.getElementById('sari-modal-root');
    root.innerHTML = `<div class="fixed inset-0 z-[120] sari-modal-backdrop flex items-center justify-center p-3"><section class="sari-tile w-full max-w-5xl max-h-[94vh] overflow-y-auto p-5">
      <header class="flex flex-wrap justify-between gap-3 border-b pb-3">
        <div><span class="sari-badge bg-sari-blue/10 text-sari-blue">${esc(i18n.t('linkedBalanceSheet', 'Bilan annuel associé'))}</span><h3 class="text-xl font-extrabold mt-2">${esc(i18n.t('balanceSheetPreview', 'Aperçu du bilan financier complet'))} — ${esc(year.code)}</h3><p class="text-xs text-slate-500">${bilan ? `${esc(bilan.referenceCode || bilan.id)} • ${esc(bilan.period || '')}` : esc(i18n.t('noLinkedBalanceSheet', 'Aucun bilan (taxRecords type BILAN) rattaché à cet exercice. Créez-le dans Fiscalité avec la période de l’exercice.'))}</p></div>
        <div class="flex flex-wrap items-start gap-2">
          <button onclick="FiscalYearsModule.toggleBalanceEdit()" class="sari-btn sari-btn-secondary px-5 bg-sari-amber text-slate-900"><i data-lucide="pencil-line"></i>${i18n.t('editBalanceInfo', 'Compléter / corriger')}</button>
          <button onclick="FiscalYearsModule.downloadBalancePdf()" class="sari-btn sari-btn-primary px-5 bg-sari-blue text-white"><i data-lucide="file-down"></i>${i18n.t('balanceSheetPdf', 'Bilan complet (PDF)')}</button>
          <button onclick="FiscalYearsModule.downloadBalanceWord()" class="sari-btn sari-btn-secondary px-5 bg-slate-800 text-white"><i data-lucide="file-text"></i>${i18n.t('balanceSheetWord', 'Bilan complet (Word)')}</button>
          <button onclick="app.closeModalRoot()" class="sari-btn sari-btn-secondary px-5 bg-slate-200 text-slate-800"><i data-lucide="x"></i>${i18n.t('close', 'Fermer')}</button>
        </div>
      </header>
      <section id="fy-balance-edit" class="hidden mt-4 p-4 rounded-2xl border border-amber-300 bg-amber-50/60 dark:bg-slate-800/40">
        <p class="text-xs text-slate-500 mb-3">${i18n.t('balanceEditHelp', 'Informations entreprise : reprises automatiquement des Paramètres, modifiables ici. Lignes du bilan : alimentées par le bilan lié (Fiscalité) ou saisies manuellement ici — l’enregistrement met à jour le bilan lié de l’exercice. Le compte de résultat est calculé automatiquement depuis les pièces.')}</p>
        <div class="grid md:grid-cols-2 xl:grid-cols-4 gap-3">
          <label class="doc-label">${esc(i18n.t('companyName', 'Dénomination'))}<input id="fy-company-name" value="${esc(settings.companyName || '')}" class="doc-input"></label>
          <label class="doc-label">NIF<input id="fy-nif" value="${esc(settings.nif || '')}" class="doc-input"></label>
          <label class="doc-label">RC<input id="fy-rc" value="${esc(settings.rc || settings.tradeRegister || settings.companyRc || '')}" class="doc-input"></label>
          <label class="doc-label">${esc(i18n.t('address', 'Adresse'))}<input id="fy-address" value="${esc(settings.address || '')}" class="doc-input"></label>
        </div>
        <div class="grid xl:grid-cols-2 gap-4 mt-4">${editSide('actif')}${editSide('passif')}</div>
        <p class="text-[11px] text-slate-400 mt-2">${esc(i18n.t('amortProvisions', 'Amortissements & pertes de valeur'))} : colonne de droite (Actif uniquement) — montant brut = net + amortissements.</p>
        <div class="flex justify-end gap-2 mt-3">
          <button type="button" onclick="FiscalYearsModule.toggleBalanceEdit()" class="sari-btn sari-btn-secondary px-5 bg-slate-200 text-slate-800"><i data-lucide="x"></i>${i18n.t('cancel', 'Annuler')}</button>
          <button type="button" onclick="FiscalYearsModule.saveBalanceEdits()" class="sari-btn sari-btn-primary px-5 bg-sari-blue text-white"><i data-lucide="save"></i>${i18n.t('save', 'Enregistrer')}</button>
        </div>
      </section>
      <section class="mt-4 p-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-600">
        <div class="flex flex-wrap justify-between gap-2 items-center">
          <p class="text-sm font-bold flex items-center gap-2"><i data-lucide="signature" class="w-4 h-4 text-sari-blue"></i>${esc(i18n.t('signature', 'Signature'))}</p>
          <span class="text-xs text-slate-400">${i18n.t('signatureHelp', 'Dessinez la signature ci-dessous (souris ou tactile) : elle sera intégrée au bilan PDF et Word.')}</span>
        </div>
        <div class="grid md:grid-cols-[1fr_auto] gap-3 mt-2 items-start">
          <canvas id="fy-signature-canvas" width="640" height="180" class="w-full rounded-xl border bg-white cursor-crosshair touch-none" style="max-height:150px"></canvas>
          <div class="flex md:flex-col gap-2">
            <button onclick="FiscalYearsModule.clearBalanceSignature()" class="sari-btn sari-btn-secondary px-4 bg-slate-200 text-slate-800"><i data-lucide="eraser"></i>${i18n.t('clearSignature', 'Effacer')}</button>
            <button onclick="FiscalYearsModule.saveBalanceSignature()" class="sari-btn sari-btn-primary px-4 bg-sari-blue text-white"><i data-lucide="pen-line"></i>${i18n.t('saveSignature', 'Enregistrer la signature')}</button>
          </div>
        </div>
        ${signature ? `<p class="text-[11px] text-slate-400 mt-2 flex items-center gap-2">${esc(i18n.t('signature', 'Signature'))} ✓ <img src="${signature}" alt="" class="h-10 bg-white rounded border px-2"></p>` : ''}
      </section>
      <div id="fy-balance-sheet" class="mt-4">${this.balanceSheetHtml(year, taxes, settings)}</div>
    </section></div>`;
    if (typeof lucide !== 'undefined') lucide.createIcons();
    this.initSignatureCanvas();
  },

  toggleBalanceEdit() {
    document.getElementById('fy-balance-edit')?.classList.toggle('hidden');
  },

  async saveBalanceEdits() {
    const year = this.yearById(this.state.selectedYearId);
    if (!year) return;
    try {
      const settings = await window.sariDB.getById('settings', 'app-settings') || { id: 'app-settings' };
      const read = (id) => document.getElementById(id)?.value?.trim() ?? '';
      settings.companyName = read('fy-company-name') || settings.companyName;
      settings.nif = read('fy-nif') || settings.nif;
      settings.rc = read('fy-rc') || settings.rc;
      settings.address = read('fy-address') || settings.address;
      await window.sariDB.save('settings', settings);
      const bilanLines = Object.fromEntries([...document.querySelectorAll('[data-fy-bilan-line]')].map(input => [input.dataset.fyBilanLine, Number(input.value || 0)]));
      const amortLines = Object.fromEntries([...document.querySelectorAll('[data-fy-bilan-amort]')].map(input => [input.dataset.fyBilanAmort, Number(input.value || 0)]));
      let bilan = this.linkedBilan(year);
      if (!bilan) {
        let referenceCode = '';
        try { referenceCode = await window.ReferenceCodeManager?.generate('RAP', { date: `${year.code}-01-01` }); } catch (error) { referenceCode = ''; }
        bilan = {
          id: `tax-${crypto.randomUUID()}`, type: 'BILAN', status: 'draft', period: String(year.code),
          fiscalYearId: year.id, fiscalYearCode: year.code, referenceCode: referenceCode || `BILAN-${year.code}`,
          taxableRevenue: 0, amountDue: 0, bilanLines: {}, amortLines: {}, notesHtml: '',
          createdAt: new Date().toISOString()
        };
      }
      bilan.bilanLines = { ...(bilan.bilanLines || {}), ...bilanLines };
      bilan.amortLines = { ...(bilan.amortLines || {}), ...amortLines };
      if (window.TaxesModule?.bilanTotal) bilan.taxableRevenue = window.TaxesModule.bilanTotal(bilan, 'actif');
      bilan.updatedAt = new Date().toISOString();
      await window.sariDB.save('taxRecords', bilan);
      await this.loadData();
      app.showToast(i18n.t('balanceEditsSaved', 'Bilan et informations mis à jour.'), 'success');
      await this.openBalanceSheet();
    } catch (error) {
      app.showToast(error?.message || 'Enregistrement impossible.', 'error');
    }
  },

  initSignatureCanvas() {
    const canvas = document.getElementById('fy-signature-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';
    canvas._fyDrawn = false;
    canvas._fyClear = () => { ctx.clearRect(0, 0, canvas.width, canvas.height); canvas._fyDrawn = false; };
    let drawing = false;
    let last = null;
    const position = (event) => {
      const rect = canvas.getBoundingClientRect();
      const touch = event.touches?.[0] || event.changedTouches?.[0];
      const clientX = touch ? touch.clientX : event.clientX;
      const clientY = touch ? touch.clientY : event.clientY;
      return { x: (clientX - rect.left) * canvas.width / Math.max(rect.width, 1), y: (clientY - rect.top) * canvas.height / Math.max(rect.height, 1) };
    };
    const start = (event) => { drawing = true; last = position(event); canvas._fyDrawn = true; event.preventDefault(); };
    const move = (event) => {
      if (!drawing || !last) return;
      const point = position(event);
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(point.x, point.y);
      ctx.stroke();
      last = point;
      canvas._fyDrawn = true;
      event.preventDefault();
    };
    const stop = () => { drawing = false; last = null; };
    canvas.addEventListener('mousedown', start);
    canvas.addEventListener('mousemove', move);
    window.addEventListener('mouseup', stop);
    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', stop);
  },

  clearBalanceSignature() {
    document.getElementById('fy-signature-canvas')?._fyClear?.();
  },

  async saveBalanceSignature() {
    const canvas = document.getElementById('fy-signature-canvas');
    if (!canvas) return;
    if (!canvas._fyDrawn) return app.showToast(i18n.t('drawSignatureFirst', 'Dessinez d’abord la signature sur le canvas.'), 'error');
    const year = this.yearById(this.state.selectedYearId);
    const url = canvas.toDataURL('image/png');
    try {
      const settings = await window.sariDB.getById('settings', 'app-settings') || { id: 'app-settings' };
      settings.companySignature = url;
      await window.sariDB.save('settings', settings);
      const bilan = year ? this.linkedBilan(year) : null;
      if (bilan) {
        bilan.signatureDataUrl = url;
        bilan.updatedAt = new Date().toISOString();
        await window.sariDB.save('taxRecords', bilan);
      }
      await this.loadData();
      app.showToast(i18n.t('signatureSaved', 'Signature enregistrée et intégrée au bilan.'), 'success');
      await this.openBalanceSheet();
    } catch (error) {
      app.showToast(error?.message || 'Enregistrement de la signature impossible.', 'error');
    }
  },

  async downloadBalancePdf() {
    const year = this.yearById(this.state.selectedYearId);
    const sheet = document.getElementById('fy-balance-sheet');
    if (!sheet) return;
    try { await window.SariVendors?.loadPdf(); } catch (error) { console.warn('[FiscalYears] PDF engine load failed', error); }
    if (!window.jspdf?.jsPDF || typeof html2canvas === 'undefined') {
      app.showToast('Moteur PDF indisponible : utilisez le document Word.', 'warning');
      return;
    }
    // Section-aware pagination: Actif on its own pages, Passif starts on a fresh
    // page (the official SCF statements are separate documents), and the income
    // statement flows after the Passif. Capturing per section guarantees the
    // page break instead of relying on fixed-height slicing of the whole sheet.
    const partIds = ['fy-part-actif', 'fy-part-passif', 'fy-part-income'];
    const styleEl = sheet.querySelector('style');
    const parts = [];
    for (const id of partIds) {
      const source = sheet.querySelector(`#${id}`);
      if (!source) continue;
      const wrap = document.createElement('div');
      wrap.className = 'fybs';
      if (styleEl) wrap.appendChild(styleEl.cloneNode(true));
      const clone = source.cloneNode(true);
      clone.removeAttribute('id');
      clone.style.pageBreakBefore = '';
      clone.style.breakBefore = '';
      wrap.appendChild(clone);
      Object.assign(wrap.style, { position: 'fixed', left: '-10000px', top: '0', width: '794px', maxWidth: 'none', background: '#fff', padding: '0', margin: '0' });
      document.body.appendChild(wrap);
      let canvas = null;
      try { canvas = await html2canvas(wrap, { scale: 1.5, useCORS: true, backgroundColor: '#ffffff', windowWidth: wrap.scrollWidth, windowHeight: wrap.scrollHeight }); }
      catch (error) { console.warn('[FiscalYears] balance part capture failed', id, error); }
      wrap.remove();
      if (canvas) parts.push({ id, canvas });
    }
    if (!parts.length) return;
    const pdf = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    const pageW = 210, pageH = 297, marginX = 10, top = 10, bottom = 16;
    const contentW = pageW - marginX * 2;
    const capacity = pageH - top - bottom;
    const segments = [];
    let page = 1, used = 0;
    parts.forEach((part, index) => {
      part.imgH = part.canvas.height * (contentW / part.canvas.width);
      part.img = part.canvas.toDataURL('image/jpeg', 0.95);
      if (part.id === 'fy-part-passif' && used > 0) { page += 1; used = 0; }
      let offset = 0;
      while (offset < part.imgH) {
        const available = capacity - used;
        if (available <= 0.01) { page += 1; used = 0; continue; }
        const height = Math.min(available, part.imgH - offset);
        segments.push({ page, index, y: used, offset, height });
        offset += height;
        used += height;
        if (offset < part.imgH) { page += 1; used = 0; }
      }
    });
    const totalPages = page;
    const byPage = new Map();
    segments.forEach(segment => { if (!byPage.has(segment.page)) byPage.set(segment.page, []); byPage.get(segment.page).push(segment); });
    const reference = `bilan-financier-${year?.code || 'exercice'}`;
    for (let current = 1; current <= totalPages; current += 1) {
      if (current > 1) pdf.addPage('a4', 'portrait');
      const pageSegments = byPage.get(current) || [];
      pageSegments.forEach(segment => {
        const part = parts[segment.index];
        pdf.addImage(part.img, 'JPEG', marginX, top + segment.y - segment.offset, contentW, part.imgH, undefined, 'FAST');
      });
      // Mask everything outside this page's content band BEFORE drawing the
      // running header/footer, so they can never overlap the tables.
      pdf.setFillColor(255, 255, 255);
      pdf.rect(0, 0, pageW, top, 'F');
      const last = pageSegments[pageSegments.length - 1];
      const contentBottom = last ? top + last.y + last.height : top;
      pdf.rect(0, contentBottom, pageW, pageH - bottom - contentBottom, 'F');
      pdf.rect(0, pageH - bottom, pageW, bottom, 'F');
      if (current > 1) {
        pdf.setTextColor(15, 23, 42);
        pdf.setFontSize(9);
        pdf.setFont('helvetica', 'bold');
        pdf.text(`SARI Système — ${reference} — Page ${current}/${totalPages}`, marginX, 7);
        pdf.setDrawColor(0, 156, 197);
        pdf.line(marginX, 8.5, pageW - marginX, 8.5);
      }
      pdf.setFontSize(8);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(100);
      pdf.text(`Page ${current} sur ${totalPages}`, pageW / 2, pageH - 5, { align: 'center' });
    }
    pdf.save(`${reference}.pdf`);
  },

  downloadBalanceWord() {
    const sheet = document.getElementById('fy-balance-sheet');
    if (!sheet) return;
    const year = this.yearById(this.state.selectedYearId);
    const clone = sheet.cloneNode(true);
    clone.querySelectorAll('style').forEach(node => node.remove());
    const doc = `<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>Bilan financier ${SariUtils.escapeHtml(year?.code || '')}</title><style>${this.balanceSheetCss()}body{margin:16px}</style></head><body>${clone.innerHTML}</body></html>`;
    const blob = new Blob(['\ufeff', doc], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `bilan-financier-${year?.code || 'exercice'}.doc`;
    anchor.click();
    URL.revokeObjectURL(url);
  },

  /* ---------------- Comparaison ---------------- */
  compareHtml() {
    const years = this.manager()?.years || [];
    if (!years.length) return `<section class="sari-tile p-8 text-center text-slate-400">${i18n.t('noFiscalYear', 'Aucun exercice fiscal configuré.')}</section>`;
    const currentId = this.state.compareYearId || this.state.selectedYearId;
    let previousId = this.state.comparePreviousId;
    if (!previousId || previousId === currentId) {
      const current = this.yearById(currentId);
      previousId = current?.previousFiscalYearId || years.find(year => year.id !== currentId)?.id || '';
    }
    const current = this.summaryFor(currentId);
    const previous = previousId ? this.summaryFor(previousId) : null;
    const rows = previous ? this.core().compareFiscalSummaries(current, previous) : [];
    const pct = value => value === null || value === undefined ? '—' : `${value > 0 ? '+' : ''}${value}%`;
    return `<div class="space-y-5">
      <section class="sari-tile p-5 flex flex-col md:flex-row gap-3 md:items-end">
        <div><span class="sari-badge bg-sari-blue/10 text-sari-blue">${i18n.t('fiscalComparison', 'Comparaison N / N-1')}</span><h3 class="font-extrabold text-lg mt-2">${i18n.t('compareFiscalYears', 'Comparer deux exercices')}</h3></div>
        <label class="doc-label">${i18n.t('currentFiscalYear', 'Exercice courant')} ${this.yearSelectorHtml('compareYearId', "FiscalYearsModule.state.compareYearId=this.value;FiscalYearsModule.state.comparePreviousId='';FiscalYearsModule.render()")}</label>
        <label class="doc-label">${i18n.t('previousFiscalYear', 'Exercice précédent')} ${this.yearSelectorHtml('comparePreviousId', "FiscalYearsModule.state.comparePreviousId=this.value;FiscalYearsModule.render()")}</label>
      </section>
      <section class="sari-tile overflow-x-auto"><table class="w-full sari-table text-sm min-w-[760px]"><thead><tr class="text-left text-xs uppercase text-slate-400"><th class="p-3">${i18n.t('indicator', 'Indicateur')}</th><th class="text-right">${SariUtils.escapeHtml(this.yearById(currentId)?.code || '')}</th><th class="text-right">${SariUtils.escapeHtml(this.yearById(previousId)?.code || '—')}</th><th class="text-right">${i18n.t('variation', 'Variation')}</th><th class="text-right">%</th></tr></thead>
      <tbody>${rows.map(row => `<tr class="border-t"><td class="p-3">${SariUtils.escapeHtml(row.label)}</td><td class="text-right font-bold">${this.money(row.current)}</td><td class="text-right text-slate-500">${this.money(row.previous)}</td><td class="text-right ${row.delta < 0 ? 'text-red-600' : 'text-green-600'} font-bold">${row.delta > 0 ? '+' : ''}${this.money(row.delta)}</td><td class="text-right ${row.delta < 0 ? 'text-red-600' : 'text-green-600'}">${pct(row.deltaPercent)}</td></tr>`).join('') || `<tr><td colspan="5" class="p-8 text-center text-slate-400">${i18n.t('noComparisonWithoutTwoYears', 'Deux exercices sont nécessaires pour comparer.')}</td></tr>`}</tbody></table></section>
    </div>`;
  },

  /* ---------------- Éditeur d'exercice ---------------- */
  async openEditor(id = '') {
    const years = this.manager()?.years || [];
    const existing = id ? this.yearById(id) : null;
    const root = document.getElementById('sari-modal-root');
    const yearValue = existing?.code || String(new Date().getFullYear());
    root.innerHTML = `<div class="fixed inset-0 z-[120] sari-modal-backdrop flex items-center justify-center p-3"><form onsubmit="FiscalYearsModule.saveEditor(event,'${existing?.id || ''}')" class="sari-tile w-full max-w-2xl p-6 max-h-[94vh] overflow-y-auto">
      <header class="flex justify-between border-b pb-3"><div><span class="sari-badge bg-sari-blue/10 text-sari-blue">${i18n.t('fiscalYears', 'Exercices fiscaux')}</span><h3 class="text-xl font-extrabold mt-2">${existing ? i18n.t('editFiscalYear', 'Modifier l’exercice') : i18n.t('newFiscalYear', 'Nouvel exercice')}</h3></div><button type="button" onclick="app.closeModalRoot()" class="p-2"><i data-lucide="x"></i></button></header>
      <div class="grid md:grid-cols-2 gap-3 mt-5">
        <label class="doc-label">${i18n.t('fiscalYearCode', 'Code / année')} *<input id="fy-code" value="${SariUtils.escapeHtml(yearValue)}" ${existing ? 'readonly' : ''} class="doc-input" placeholder="2026" required></label>
        <label class="doc-label">${i18n.t('name', 'Libellé')}<input id="fy-name" value="${SariUtils.escapeHtml(existing?.name || '')}" class="doc-input" placeholder="${i18n.t('fiscalYear', 'Exercice')} 2026"></label>
        <label class="doc-label">${i18n.t('startDate', 'Date de début')} *<input id="fy-start" type="date" value="${existing?.startDate || `${yearValue}-01-01`}" class="doc-input" required></label>
        <label class="doc-label">${i18n.t('endDate', 'Date de fin')} *<input id="fy-end" type="date" value="${existing?.endDate || `${yearValue}-12-31`}" class="doc-input" required></label>
        <label class="doc-label">${i18n.t('currency', 'Devise')}<select id="fy-currency" class="doc-input">${['DZD', 'EUR', 'USD'].map(code => `<option ${code === (existing?.currency || 'DZD') ? 'selected' : ''}>${code}</option>`).join('')}</select></label>
        <label class="doc-label">${i18n.t('previousFiscalYear', 'Exercice précédent')}<select id="fy-previous" class="doc-input"><option value="">—</option>${years.filter(year => year.id !== existing?.id).map(year => `<option value="${year.id}" ${year.id === existing?.previousFiscalYearId ? 'selected' : ''}>${SariUtils.escapeHtml(year.code)}</option>`).join('')}</select></label>
        <label class="doc-label">${i18n.t('status', 'Statut')}<select id="fy-status" class="doc-input">${['preparation', 'open'].map(status => `<option value="${status}" ${status === (existing?.status || 'open') ? 'selected' : ''}>${SariUtils.escapeHtml(this.manager().statusLabel(status))}</option>`).join('')}</select></label>
      </div>
      <p class="text-xs text-slate-400 mt-3">${i18n.t('fiscalYearRangeHelp', 'Les dates restent configurables (premier exercice incomplet, période exceptionnelle). Les chevauchements entre exercices sont refusés.')}</p>
      <footer class="flex justify-end gap-3 mt-5 pt-5 border-t"><button type="button" onclick="app.closeModalRoot()" class="sari-btn sari-btn-secondary px-6 bg-slate-200 text-slate-800"><i data-lucide="x"></i>${i18n.t('cancel', 'Annuler')}</button><button class="sari-btn sari-btn-primary px-6 bg-sari-blue text-white"><i data-lucide="save"></i>${i18n.t('save', 'Enregistrer')}</button></footer>
    </form></div>`;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  async saveEditor(event, id = '') {
    event.preventDefault();
    const core = this.core();
    const code = document.getElementById('fy-code').value.trim();
    const startDate = document.getElementById('fy-start').value;
    const endDate = document.getElementById('fy-end').value;
    if (!code || !startDate || !endDate || startDate > endDate) return app.showToast(i18n.t('invalidFiscalYearRange', 'Période d’exercice invalide.'), 'error');
    const candidate = { startDate, endDate };
    const overlap = (this.manager()?.years || []).find(year => year.id !== id && core.fiscalYearRangesOverlap(candidate, year));
    if (overlap) return app.showToast(`${i18n.t('fiscalYearOverlap', 'Chevauchement refusé avec l’exercice')} ${overlap.code}.`, 'error');
    const existing = id ? this.yearById(id) : null;
    const actor = window.auth?.currentUser || {};
    const record = {
      ...(existing || {}),
      id: existing?.id || core.fiscalYearIdForCode(code),
      code: existing?.code || code,
      name: document.getElementById('fy-name').value.trim() || `Exercice fiscal ${code}`,
      startDate, endDate,
      currency: document.getElementById('fy-currency').value,
      previousFiscalYearId: document.getElementById('fy-previous').value || null,
      status: existing?.status || document.getElementById('fy-status').value,
      openedAt: existing?.openedAt || new Date().toISOString(),
      openedBy: existing?.openedBy || actor.id || 'system',
      closedAt: existing?.closedAt || null,
      closedBy: existing?.closedBy || null,
      history: existing?.history || [{ toStatus: document.getElementById('fy-status').value, at: new Date().toISOString(), by: actor.name || actor.username || 'system', reason: 'Création manuelle.' }],
      updatedAt: new Date().toISOString()
    };
    await window.sariDB.save('fiscalYears', record);
    await this.manager().reload();
    // Re-stamp pieces so ranges changed by the user take effect immediately.
    await window.sariDB.assignFiscalYearFields?.().catch(() => 0);
    app.closeModalRoot();
    app.showToast(`${i18n.t('fiscalYear', 'Exercice')} ${record.code} ${i18n.t('savedSuccessfully', 'enregistré avec succès.')}`, 'success');
    this.state.selectedYearId = record.id;
    await this.render();
  }
};
window.FiscalYearsModule = FiscalYearsModule;

export {};
