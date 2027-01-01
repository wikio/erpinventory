/**
 * SARI Système - Import / Export Management Module
 * Shipment tracking (Order -> In Transit -> Customs -> Received),
 * Multi-currency Landed Cost calculator, Incoterms, and Customs documentation checklist.
 */

const ImportExportModule = {
  state: {
    shipments: [],
    suppliers: [],
    filterStatus: 'all',
    filterType: 'all',
    searchQuery: '',
    editingId: null
  },

  async render(containerId = 'sari-main-view') {
    const container = document.getElementById(containerId);
    if (!container) return;

    this.state.shipments = await window.sariDB.getAll('shipments');
    this.state.suppliers = await window.sariDB.getAll('suppliers');
    this.state.countries = (await sariDB.getAll('countries')).filter(c=>c.isActive);
    [this.state.customers,this.state.tenders,this.state.logisticsStatuses,this.state.incoterms]=await Promise.all(['customers','tenders','logisticsStatuses','incoterms'].map(store=>sariDB.getAll(store)));

    this.renderView(container);
    window.SariIcons?.hydrate();
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  /** Normalised transaction type: anything but explicit "export" is an import. */
  shipmentTypeOf(shipment = {}) {
    return shipment?.type === 'export' ? 'export' : 'import';
  },

  shipmentTypeLabel(type) {
    const value = type === 'export' ? 'export' : 'import';
    const labels = {
      fr: { import: 'Import', export: 'Export' },
      ar: { import: 'استيراد', export: 'تصدير' },
      en: { import: 'Import', export: 'Export' }
    };
    return labels[i18n.currentLang]?.[value] || labels.fr[value];
  },

  /** Translated logistics status: configurable list label first, then UI dictionary. */
  logisticsStatusLabel(status) {
    if (!status) return '';
    const row = (this.state.logisticsStatuses || []).find(item => item.id === status);
    const name = row?.name;
    const localized = typeof name === 'string' ? name : (name?.[i18n.currentLang] || name?.fr || name?.en);
    if (localized) return localized;
    const translated = i18n.t(status);
    return translated === status ? status : translated;
  },

  logisticsStatusOptions(selected = '') {
    const rows = (this.state.logisticsStatuses || []).filter(item => item.isActive !== false);
    const fallback = ['orderPlaced', 'inTransit', 'customsClearance', 'received', 'exported'];
    const source = rows.length ? rows.map(item => ({ id: item.id, label: this.logisticsStatusLabel(item.id) })) : fallback.map(id => ({ id, label: this.logisticsStatusLabel(id) }));
    return source.map(item => `<option value="${item.id}" ${item.id === selected ? 'selected' : ''}>${SariUtils.escapeHtml(item.label)}</option>`).join('');
  },

  /** Translated country name (current language, then fr/en) with its ISO3 code. */
  countryLabel(code) {
    const clean = String(code || '').trim();
    if (!clean) return '—';
    const row = (this.state.countries || []).find(item => item.iso3 === clean || item.iso2 === clean || item.id === clean);
    const name = row?.name;
    const label = typeof name === 'string' ? name : (name?.[i18n.currentLang] || name?.fr || name?.en || '');
    if (!label) return clean;
    return row?.iso3 && row.iso3 !== label ? `${label} (${row.iso3})` : label;
  },

  shipmentStatusBadgeClass(status) {
    if (status === 'inTransit') return 'bg-sari-blue/10 text-sari-blue border-sari-blue';
    if (status === 'customsClearance') return 'bg-sari-amber/10 text-sari-amber border-sari-amber animate-sari-pulse';
    if (status === 'received') return 'bg-sari-lime/20 text-sari-lime-dark border-sari-lime-dark font-bold';
    if (status === 'exported') return 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-300';
    return 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white';
  },

  shipmentStatusBadge(status) {
    return `<span class="sari-badge ${this.shipmentStatusBadgeClass(status)}">${SariUtils.escapeHtml(this.logisticsStatusLabel(status) || status || '')}</span>`;
  },

  shipmentTypeBadge(shipment) {
    const type = this.shipmentTypeOf(shipment);
    const isExport = type === 'export';
    const classes = isExport
      ? 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-300'
      : 'bg-sari-blue/10 text-sari-blue border-sari-blue';
    return `<span class="sari-badge ${classes} inline-flex items-center gap-1"><i data-lucide="${isExport ? 'upload' : 'download'}" class="w-3.5 h-3.5"></i>${SariUtils.escapeHtml(this.shipmentTypeLabel(type))}</span>`;
  },

  renderView(container) {
    const canWrite = window.auth && window.auth.canWrite('importExport');
    TableSort.ensure('shipments','order');
    const filtered = TableSort.apply('shipments',this.getFilteredShipments(),'order');

    // Summary KPIs
    let activeCount = 0;
    let totalLandedDZD = 0;
    let customsPendingCount = 0;

    this.state.shipments.forEach(sh => {
      if (sh.status !== 'received') activeCount++;
      if (sh.status === 'customsClearance') customsPendingCount++;
      totalLandedDZD += Number(sh.totalLandedCostDZD) || 0;
    });

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Header & Action Toolbar -->
        <div class="sari-tile p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h2 class="text-xl md:text-2xl font-extrabold text-slate-900 dark:text-white" data-i18n="importExport">
              ${i18n.t('importExport')}
            </h2>
            <p class="text-xs md:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
              ${i18n.t('importDescription')}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            ${canWrite ? `
              <button onclick="ImportExportModule.openModal()" class="sari-btn px-4 py-2 bg-sari-blue hover:bg-sari-blue/90 text-white shadow-sm text-sm">
                <i data-lucide="plus"></i>
                <span data-i18n="addShipment">${i18n.t('addShipment')}</span>
              </button>
            ` : ''}
            <button onclick="ImportExportModule.openLandedCostModal()" class="sari-btn px-4 py-2 bg-sari-lime hover:bg-sari-lime/90 text-slate-900 text-sm font-bold">
              <i data-lucide="calculator"></i>
              <span>${i18n.t('landedCostCalc')}</span>
            </button>
            <button onclick="ImportExportModule.exportCSV()" class="sari-btn px-3 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white text-sm">
              <i data-lucide="file-up"></i>
              <span>${i18n.t('exportCSV')}</span>
            </button>
          </div>
        </div>

        <!-- KPI Mini Cards -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div class="sari-tile p-4 flex items-center justify-between border-l-4 border-l-sari-blue">
            <div>
              <p class="text-xs font-bold text-slate-500 uppercase">Expéditions en Cours</p>
              <h4 class="text-2xl font-extrabold font-mono-tech text-slate-900 dark:text-white mt-1">${activeCount}</h4>
            </div>
            <div class="text-xs font-bold bg-sari-blue/10 text-sari-blue px-2 py-1 rounded">
              Mer & Air
            </div>
          </div>
          <div class="sari-tile p-4 flex items-center justify-between border-l-4 border-l-sari-amber">
            <div>
              <p class="text-xs font-bold text-slate-500 uppercase">En Dédouanement (Port/Aéroport)</p>
              <h4 class="text-2xl font-extrabold font-mono-tech text-slate-900 dark:text-white mt-1">${customsPendingCount}</h4>
            </div>
            <div class="text-xs font-bold bg-sari-amber/10 text-sari-amber px-2 py-1 rounded animate-sari-pulse">
              Documents D10 Requis
            </div>
          </div>
          <div class="sari-tile p-4 flex items-center justify-between border-l-4 border-l-sari-lime">
            <div>
              <p class="text-xs font-bold text-slate-500 uppercase">Valeur Cumulée Coût Revient</p>
              <h4 class="text-2xl font-extrabold font-mono-tech text-slate-900 dark:text-white mt-1">${i18n.formatCurrency(totalLandedDZD)}</h4>
            </div>
            <div class="text-xs font-bold bg-sari-lime/20 text-sari-lime-dark px-2 py-1 rounded">
              Achat + Douane
            </div>
          </div>
        </div>

        <!-- Filter & Search Bar -->
        <div class="sari-tile p-4 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Recherche Expédition</label>
            <input 
              type="text" 
              value="${this.state.searchQuery}"
              oninput="ImportExportModule.state.searchQuery=this.value" onkeydown="SariUtils.searchKeyHandler(event,()=>ImportExportModule.render())"
              placeholder="Ex: SARI-IMP26DZA-00001, MediCare, CIF, D10…"
              class="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-sm focus:outline-none focus:border-sari-blue"
            />
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Filtrer par Type (Import / Export)</label>
            <select
              onchange="ImportExportModule.handleTypeFilter(this.value)"
              class="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-sm focus:outline-none focus:border-sari-blue font-semibold"
            >
              <option value="all" ${this.state.filterType === 'all' ? 'selected' : ''}>Toutes les opérations (${this.state.shipments.length})</option>
              <option value="import" ${this.state.filterType === 'import' ? 'selected' : ''}>Import (${this.state.shipments.filter(item => this.shipmentTypeOf(item) === 'import').length})</option>
              <option value="export" ${this.state.filterType === 'export' ? 'selected' : ''}>Export (${this.state.shipments.filter(item => this.shipmentTypeOf(item) === 'export').length})</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Filtrer par Statut Logistique</label>
            <select
              onchange="ImportExportModule.handleStatusFilter(this.value)"
              class="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-sm focus:outline-none focus:border-sari-blue"
            >
              <option value="all">Tous les Statuts</option>
              ${this.logisticsStatusOptions(this.state.filterStatus)}
            </select>
          </div>
        </div>

        <!-- Shipments Table -->
        <div class="sari-tile overflow-x-auto">
          ${BatchSelect.toolbar('shipments','ImportExportModule',[{id:'export',label:'Exporter CSV',icon:'download'},{id:'delete',label:'Supprimer',icon:'trash-2',danger:true}])}<table class="w-full text-left border-collapse sari-table text-sm">
            <thead>
              <tr class="border-b-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-xs font-bold uppercase text-slate-500 dark:text-slate-400">
                ${BatchSelect.header('shipments',filtered.map(s=>s.id),'ImportExportModule.render()')}${TableSort.th('shipments','order','Ordre','ImportExportModule.render()')}
                ${TableSort.th('shipments','referenceCode','N° Expédition / Réf','ImportExportModule.render()')}
                ${TableSort.th('shipments','type','Type','ImportExportModule.render()')}
                ${TableSort.th('shipments','supplierName','Fournisseur & Incoterm','ImportExportModule.render()')}
                ${TableSort.th('shipments','status','Statut Logistique','ImportExportModule.render()')}
                ${TableSort.th('shipments','foreignAmount','Montant Devise','ImportExportModule.render()')}
                ${TableSort.th('shipments','purchaseCostDZD',"Coût d'Achat (DA)",'ImportExportModule.render()')}
                <th class="p-3">Douane & Fret (DA)</th>
                ${TableSort.th('shipments','totalLandedCostDZD','Coût de Revient Total (DA)','ImportExportModule.render()')}
                <th class="p-3">Documents & Échéance</th>
                <th class="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0 ? `
                <tr>
                  <td colspan="12" class="p-8 text-center text-slate-500">
                    <i data-lucide="ship" class="text-2xl mb-2 block"></i>
                    Aucune expédition ne correspond à vos filtres.
                  </td>
                </tr>
              ` : filtered.map(s => {
                const statusBadge = this.shipmentStatusBadge(s.status);

                const docsCount = Array.isArray(s.documents) ? s.documents.length : 0;
                const customsTotal = (Number(s.freightCost) || 0) + (Number(s.customsCost) || 0) + (Number(s.insuranceCost) || 0);

                return `
                  <tr class="border-b border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40">${BatchSelect.cell('shipments',s.id,'ImportExportModule.render()')}
                    <td class="p-3 font-mono-tech font-bold text-sari-blue">${s.order||'—'}</td>
                    <td class="p-3 font-mono-tech font-bold text-sari-blue">
                      ${s.referenceCode || s.id}
                      <div class="text-[10px] text-slate-400 font-normal">${s.id}</div>
                    </td>
                    <td class="p-3">${this.shipmentTypeBadge(s)}</td>
                    <td class="p-3">
                      <div class="font-bold text-slate-900 dark:text-white">${s.supplierName}</div>
                      <div class="text-xs text-slate-500">Incoterm: <strong class="text-sari-blue">${s.incoterm || 'CIF'}</strong></div>
                    </td>
                    <td class="p-3">
                      ${statusBadge}
                    </td>
                    <td class="p-3 font-mono-tech font-bold text-slate-800 dark:text-slate-200">
                      ${Number(s.foreignAmount || 0).toLocaleString()} ${s.currency}
                      <div class="text-[10px] text-slate-400">Taux: ${s.exchangeRate} DA</div>
                    </td>
                    <td class="p-3 font-mono-tech text-slate-700 dark:text-slate-300">
                      ${i18n.formatCurrency(s.purchaseCostDZD)}
                    </td>
                    <td class="p-3 font-mono-tech text-sari-amber font-medium">
                      ${i18n.formatCurrency(customsTotal)}
                    </td>
                    <td class="p-3 font-mono-tech font-bold text-sari-blue">
                      ${i18n.formatCurrency(s.totalLandedCostDZD)}
                    </td>
                    <td class="p-3">
                      <button onclick="DocumentManager.open('shipment','${s.id}','${SariUtils.escapeHtml(s.id)}')" class="text-xs font-bold text-sari-blue underline flex items-center gap-1">
                        <i data-lucide="folder-open" class="w-4 h-4"></i> GED documents &rarr;
                      </button>
                      <div class="text-[10px] text-slate-500 mt-0.5">Arrivée: ${i18n.formatDate(s.expectedArrival)}</div>
                    </td>
                    <td class="p-3 text-right">
                      <div class="flex justify-end gap-1">
                        <button onclick="ImportExportModule.openDetail('${s.id}')" title="Consulter" class="p-1.5 text-sari-blue"><i data-lucide="eye" class="w-4 h-4"></i></button>
                        ${canWrite ? `
                          <button onclick="ImportExportModule.openModal('${s.id}')" title="Modifier" class="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-sari-blue">
                            <i data-lucide="pencil"></i>
                          </button>
                          <button onclick="ImportExportModule.deleteShipment('${s.id}')" title="Supprimer" class="p-1.5 rounded hover:bg-red-100 dark:hover:bg-red-900/30 text-red-500">
                            <i data-lucide="trash-2"></i>
                          </button>
                        ` : ''}
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Modal Container for Add/Edit Shipment -->
      <div id="ship-modal-container"></div>
      <!-- Modal Container for Landed Cost Calculator -->
      <div id="ship-landed-modal"></div>
      <!-- Modal Container for Customs Documents Checklist -->
      <div id="ship-docs-modal"></div>
    `;
  },

  getFilteredShipments() {
    return this.state.shipments.filter(s => {
      if (this.state.filterType !== 'all' && this.shipmentTypeOf(s) !== this.state.filterType) {
        return false;
      }
      if (this.state.filterStatus !== 'all' && s.status !== this.state.filterStatus) {
        return false;
      }
      if (!SariUtils.matchesAdvancedSearch(s,this.state.searchQuery,['referenceCode','id','type','partnerName','supplierName','partnerCountryCode','incoterm','status','notes'])) return false;
      return true;
    });
  },

  handleSearch(val) {
    this.state.searchQuery = val;
    this.render();
  },

  handleStatusFilter(val) {
    this.state.filterStatus = val;
    this.render();
  },

  handleTypeFilter(val) {
    this.state.filterType = val;
    this.render();
  },

  /**
   * Open modal to create or edit an import/export shipment
   */
  async openDetail(id) {
    const shipment = await sariDB.getById('shipments', id);
    const root = document.getElementById('sari-modal-root');
    if (!shipment || !root) return;
    this.state.detailId = id;
    const tender = (this.state.tenders || []).find(item => item.id === shipment.linkedTenderId);
    const type = this.shipmentTypeOf(shipment);
    const isExport = type === 'export';
    const tasks = this.normalizeTasks(shipment);
    const doneCount = tasks.filter(task => task.done).length;
    const progress = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;
    const editable = auth.can('importExport', 'edit');
    const documents = Array.isArray(shipment.documents) ? shipment.documents : [];
    const infoCell = (label, value) => `<div class="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"><small class="block text-[11px] font-bold uppercase tracking-wide text-slate-400">${label}</small><span class="block mt-1 font-semibold text-slate-800 dark:text-white">${value}</span></div>`;

    root.innerHTML = `
    <div class="fixed inset-0 z-50 sari-modal-backdrop flex items-start justify-center p-3 overflow-y-auto">
      <div class="sari-tile w-full max-w-6xl shadow-2xl my-4 overflow-hidden !p-0">
        <header class="relative bg-sari-blue text-white p-6">
          <button type="button" onclick="app.closeModalRoot()" aria-label="Fermer" class="absolute top-4 end-4 inline-flex items-center justify-center w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white"><i data-lucide="x" class="w-5 h-5"></i></button>
          <div class="flex items-center gap-4 flex-wrap pe-14">
            <span class="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white/15"><i data-lucide="${isExport ? 'upload' : 'download'}" class="w-7 h-7"></i></span>
            <div>
              <p class="text-xs font-bold uppercase tracking-widest text-white/80">Import / Export • ${SariUtils.escapeHtml(this.shipmentTypeLabel(type))}</p>
              <h3 class="text-2xl font-extrabold">${SariUtils.escapeHtml(shipment.referenceCode || shipment.id)}</h3>
              <p class="text-xs text-white/80">Ordre ${shipment.order || '—'} • ID technique ${shipment.numericId || '—'}</p>
            </div>
            <div class="ms-auto flex items-center gap-2">
              ${this.shipmentTypeBadge(shipment)}
              ${this.shipmentStatusBadge(shipment.status)}
            </div>
          </div>
        </header>

        <div class="p-6 space-y-6">
          <section class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <div class="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-start gap-3">
              <span class="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-sari-blue/10 text-sari-blue"><i data-lucide="${isExport ? 'package' : 'building-2'}" class="w-5 h-5"></i></span>
              <div><small class="block text-[11px] font-bold uppercase text-slate-400">Partenaire</small><b class="block text-slate-800 dark:text-white">${SariUtils.escapeHtml(shipment.partnerName || shipment.supplierName || '—')}</b></div>
            </div>
            <div class="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-start gap-3">
              <span class="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-sari-blue/10 text-sari-blue"><i data-lucide="globe-2" class="w-5 h-5"></i></span>
              <div><small class="block text-[11px] font-bold uppercase text-slate-400">Pays partenaire</small><b class="block text-slate-800 dark:text-white">${SariUtils.escapeHtml(this.countryLabel(shipment.partnerCountryCode))}</b></div>
            </div>
            <div class="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-start gap-3">
              <span class="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-sari-blue/10 text-sari-blue"><i data-lucide="git-branch" class="w-5 h-5"></i></span>
              <div><small class="block text-[11px] font-bold uppercase text-slate-400">Statut logistique</small><span class="mt-1 block">${this.shipmentStatusBadge(shipment.status)}</span></div>
            </div>
            <div class="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-start gap-3">
              <span class="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-sari-blue/10 text-sari-blue"><i data-lucide="coins" class="w-5 h-5"></i></span>
              <div><small class="block text-[11px] font-bold uppercase text-slate-400">Coût rendu total</small><b class="block text-sari-blue">${i18n.formatCurrency(shipment.totalLandedCostDZD || 0)}</b></div>
            </div>
          </section>

          <section class="grid grid-cols-2 xl:grid-cols-4 gap-3">
            ${infoCell('Type de transaction', SariUtils.escapeHtml(this.shipmentTypeLabel(type)))}
            ${infoCell('Devise / Montant', `${SariUtils.escapeHtml(shipment.currency || '—')} • ${SariUtils.escapeHtml(shipment.foreignAmount ?? '—')}`)}
            ${infoCell('Taux de change', SariUtils.escapeHtml(shipment.exchangeRate ?? '—'))}
            ${infoCell('Incoterm', SariUtils.escapeHtml(shipment.incoterm || '—'))}
            ${infoCell('Arrivée prévue', SariUtils.escapeHtml(shipment.expectedArrival || '—'))}
            ${infoCell('Arrivée réelle', SariUtils.escapeHtml(shipment.actualArrival || '—'))}
            ${infoCell('Consultation liée', SariUtils.escapeHtml(tender?.referenceCode || tender?.title || '—'))}
            ${infoCell('Documents joints', documents.length ? documents.length : '0')}
          </section>

          ${documents.length ? `<section><h4 class="text-xs font-bold uppercase tracking-wide text-slate-400 mb-2">Checklist documentaire</h4><div class="flex flex-wrap gap-2">${documents.map(doc => `<span class="sari-badge bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 inline-flex items-center gap-1"><i data-lucide="file-check-2" class="w-3.5 h-3.5"></i>${SariUtils.escapeHtml(doc)}</span>`).join('')}</div></section>` : ''}
          ${shipment.notes ? `<section class="p-4 rounded-2xl bg-amber-50 dark:bg-slate-800 border border-amber-200 dark:border-slate-700"><h4 class="text-xs font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300 mb-1">Notes</h4><p class="text-sm text-slate-700 dark:text-slate-200">${SariUtils.escapeHtml(shipment.notes)}</p></section>` : ''}

          <section>
            <div class="flex items-center gap-2 flex-wrap mb-3">
              <span class="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-sari-blue/10 text-sari-blue"><i data-lucide="list-checks" class="w-5 h-5"></i></span>
              <h4 class="font-extrabold text-slate-800 dark:text-white">Tâches de l'opération</h4>
              <span class="sari-badge bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700">${doneCount}/${tasks.length} terminées</span>
              <span class="text-xs font-bold text-sari-blue">${progress}%</span>
            </div>
            <div class="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden mb-4"><div class="h-full bg-sari-blue rounded-full" style="width:${progress}%"></div></div>
            ${this.renderShipmentTasks(shipment, editable)}
          </section>

          <section>
            <div class="flex items-center gap-2 mb-3">
              <span class="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-sari-blue/10 text-sari-blue"><i data-lucide="history" class="w-5 h-5"></i></span>
              <h4 class="font-extrabold text-slate-800 dark:text-white">Workflow &amp; historique daté</h4>
            </div>
            ${this.renderShipmentWorkflow(shipment)}
          </section>
        </div>

        <footer class="flex flex-wrap justify-end gap-2 border-t border-slate-200 dark:border-slate-700 p-4 bg-slate-50 dark:bg-slate-800/60">
          <button type="button" onclick="app.closeModalRoot()" class="sari-btn px-4 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white">Fermer</button>
          <button type="button" onclick="DocumentManager.open('shipment','${shipment.id}','${shipment.referenceCode || shipment.id}')" class="sari-btn px-4 py-2 bg-slate-800 text-white inline-flex items-center gap-2"><i data-lucide="folder-open" class="w-4 h-4"></i>GED</button>
          ${editable ? `<button type="button" onclick="app.closeModalRoot();ImportExportModule.openModal('${shipment.id}')" class="sari-btn px-4 py-2 bg-sari-blue text-white font-bold inline-flex items-center gap-2"><i data-lucide="pencil" class="w-4 h-4"></i>Modifier</button>` : ''}
        </footer>
      </div>
    </div>`;
    window.SariIcons?.hydrate();
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  /** Tasks carried by a shipment (empty for legacy rows). */
  normalizeTasks(shipment = {}) {
    const rows = Array.isArray(shipment?.tasks) ? shipment.tasks : [];
    return rows.map((task, index) => ({
      id: task.id || `task-${index + 1}`,
      title: String(task.title || '').trim(),
      notes: String(task.notes || ''),
      date: task.date || '',
      done: Boolean(task.done),
      createdAt: task.createdAt || '',
      updatedAt: task.updatedAt || ''
    })).filter(task => task.title);
  },

  /** Dated workflow entries carried by a shipment (empty for legacy rows). */
  normalizeWorkflow(shipment = {}) {
    const rows = Array.isArray(shipment?.workflowHistory) ? shipment.workflowHistory : [];
    return rows.map((entry, index) => ({
      id: entry.id || `wf-${index + 1}`,
      at: entry.at || entry.date || '',
      kind: entry.kind || 'event',
      label: String(entry.label || ''),
      detail: String(entry.detail || '')
    })).filter(entry => entry.label || entry.at);
  },

  workflowEntry(kind, label, detail = '') {
    return {
      id: `wf-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      at: new Date().toISOString(),
      kind,
      label,
      detail
    };
  },

  formatWorkflowDate(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    try {
      return new Intl.DateTimeFormat(i18n.currentLang === 'ar' ? 'ar-DZ' : 'fr-DZ', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
    } catch { return date.toLocaleString(); }
  },

  async persistShipmentPatch(id, patch = {}, workflow = null) {
    const current = await sariDB.getById('shipments', id);
    if (!current) return null;
    const payload = { ...current, ...patch, id: current.id };
    payload.tasks = this.normalizeTasks(payload);
    payload.workflowHistory = this.normalizeWorkflow(payload);
    if (workflow) payload.workflowHistory = [...payload.workflowHistory, workflow];
    await window.syncController.enqueueMutation('shipments', 'save', payload);
    const index = this.state.shipments.findIndex(item => item.id === id);
    if (index >= 0) this.state.shipments[index] = { ...this.state.shipments[index], ...payload };
    return payload;
  },

  renderShipmentTasks(shipment, editable) {
    const tasks = this.normalizeTasks(shipment);
    const editing = tasks.find(task => task.id === this.state.editingTaskId) || null;
    const taskForm = editable ? `
      <div class="p-4 rounded-2xl border border-dashed border-sari-blue/40 bg-sari-blue/5 dark:bg-slate-800/60 mb-4">
        <h5 class="text-xs font-bold uppercase tracking-wide text-sari-blue mb-3">${editing ? 'Modifier la tâche' : 'Ajouter une tâche'}</h5>
        <div class="grid grid-cols-1 md:grid-cols-[2fr_2fr_1fr_auto] gap-3 items-end">
          <label class="doc-label">Titre de la tâche *<input id="sh-task-title" class="doc-input" value="${SariUtils.escapeHtml(editing?.title || '')}" placeholder="Ex : Valider la déclaration D10"></label>
          <label class="doc-label">Notes<input id="sh-task-notes" class="doc-input" value="${SariUtils.escapeHtml(editing?.notes || '')}" placeholder="Détails, responsable, pièce attendue…"></label>
          <label class="doc-label">Date<input id="sh-task-date" type="date" class="doc-input" value="${SariUtils.escapeHtml(editing?.date || '')}"></label>
          <label class="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200 pb-2"><input id="sh-task-done" type="checkbox" ${editing?.done ? 'checked' : ''} style="accent-color:#009CC5" class="h-5 w-5">Terminée</label>
        </div>
        <div class="flex flex-wrap gap-2 mt-3">
          <button type="button" onclick="ImportExportModule.saveShipmentTask('${shipment.id}')" class="sari-btn px-4 py-2 bg-sari-blue text-white font-bold inline-flex items-center gap-2 min-h-[44px]"><i data-lucide="plus" class="w-4 h-4"></i>${editing ? 'Enregistrer les modifications' : 'Ajouter la tâche'}</button>
          ${editing ? `<button type="button" onclick="ImportExportModule.state.editingTaskId=null;ImportExportModule.openDetail('${shipment.id}')" class="sari-btn px-4 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white min-h-[44px]">Annuler l'édition</button>` : ''}
        </div>
      </div>` : '';

    if (!tasks.length) {
      return `${taskForm}<p class="text-sm text-slate-500 dark:text-slate-400 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 text-center">Aucune tâche pour cette opération. Ajoutez la première tâche ci-dessus.</p>`;
    }

    const rows = tasks.map(task => `
      <li class="flex items-start gap-3 p-3 rounded-2xl border border-slate-200 dark:border-slate-700 ${task.done ? 'bg-sari-lime/10' : 'bg-white dark:bg-slate-900'}">
        <input type="checkbox" ${task.done ? 'checked' : ''} ${editable ? '' : 'disabled'} onchange="ImportExportModule.toggleShipmentTask('${shipment.id}','${task.id}')" style="accent-color:#009CC5" class="h-5 w-5 mt-1 shrink-0" title="${task.done ? 'Marquer en cours' : 'Marquer terminée'}">
        <div class="flex-1 min-w-0">
          <p class="font-bold text-sm ${task.done ? 'line-through text-slate-500 dark:text-slate-400' : 'text-slate-800 dark:text-white'}">${SariUtils.escapeHtml(task.title)}</p>
          ${task.notes ? `<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">${SariUtils.escapeHtml(task.notes)}</p>` : ''}
          <div class="flex flex-wrap items-center gap-2 mt-2">
            <span class="sari-badge ${task.done ? 'bg-sari-lime/20 text-sari-lime-dark border-sari-lime-dark' : 'bg-sari-amber/10 text-sari-amber border-sari-amber'}">${task.done ? 'Terminée' : 'En cours'}</span>
            ${task.date ? `<span class="sari-badge bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 inline-flex items-center gap-1"><i data-lucide="calendar-days" class="w-3.5 h-3.5"></i>${SariUtils.escapeHtml(task.date)}</span>` : ''}
            ${task.updatedAt ? `<span class="text-[11px] text-slate-400">MAJ ${SariUtils.escapeHtml(this.formatWorkflowDate(task.updatedAt))}</span>` : ''}
          </div>
        </div>
        ${editable ? `<div class="flex gap-1 shrink-0">
          <button type="button" title="Modifier la tâche" onclick="ImportExportModule.editShipmentTask('${shipment.id}','${task.id}')" class="inline-flex items-center justify-center w-11 h-11 rounded-xl border border-slate-200 dark:border-slate-700 text-sari-blue hover:bg-sari-blue/10"><i data-lucide="pencil" class="w-4 h-4"></i></button>
          <button type="button" title="Supprimer la tâche" onclick="ImportExportModule.deleteShipmentTask('${shipment.id}','${task.id}')" class="inline-flex items-center justify-center w-11 h-11 rounded-xl border border-slate-200 dark:border-slate-700 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
        </div>` : ''}
      </li>`).join('');

    return `${taskForm}<ul class="space-y-2">${rows}</ul>`;
  },

  renderShipmentWorkflow(shipment) {
    const entries = [...this.normalizeWorkflow(shipment)].reverse();
    if (!entries.length) {
      return `<p class="text-sm text-slate-500 dark:text-slate-400 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 text-center">Aucun événement enregistré. Les créations, changements de statut et actions sur les tâches apparaîtront ici avec leur date.</p>`;
    }
    const icons = { created: 'sparkles', status: 'git-branch', type: 'arrow-right-left', task: 'list-checks', 'task-done': 'check-circle-2', event: 'history' };
    return `<ol class="relative border-l-2 border-slate-200 dark:border-slate-700 ms-3 space-y-4">${entries.map(entry => `
      <li class="relative ps-6">
        <span class="absolute -start-[13px] top-0 inline-flex items-center justify-center w-6 h-6 rounded-full bg-sari-blue text-white"><i data-lucide="${icons[entry.kind] || icons.event}" class="w-3.5 h-3.5"></i></span>
        <p class="text-sm font-bold text-slate-800 dark:text-white">${SariUtils.escapeHtml(entry.label)}</p>
        ${entry.detail ? `<p class="text-xs text-slate-500 dark:text-slate-400">${SariUtils.escapeHtml(entry.detail)}</p>` : ''}
        <p class="text-[11px] text-slate-400 mt-0.5 inline-flex items-center gap-1"><i data-lucide="calendar-days" class="w-3.5 h-3.5"></i>${SariUtils.escapeHtml(this.formatWorkflowDate(entry.at))}</p>
      </li>`).join('')}</ol>`;
  },

  editShipmentTask(id, taskId) {
    this.state.editingTaskId = taskId;
    this.openDetail(id);
  },

  async saveShipmentTask(id) {
    if (!auth.can('importExport', 'edit')) return window.app.showToast('Action non autorisée', 'error');
    const title = (document.getElementById('sh-task-title')?.value || '').trim();
    if (!title) return window.app.showToast('Le titre de la tâche est requis.', 'error');
    const notes = (document.getElementById('sh-task-notes')?.value || '').trim();
    const date = document.getElementById('sh-task-date')?.value || '';
    const done = Boolean(document.getElementById('sh-task-done')?.checked);
    const current = await sariDB.getById('shipments', id);
    if (!current) return;
    const tasks = this.normalizeTasks(current);
    const now = new Date().toISOString();
    const editingId = this.state.editingTaskId;
    let savedTitle = title;
    if (editingId && tasks.some(task => task.id === editingId)) {
      for (const task of tasks) if (task.id === editingId) Object.assign(task, { title, notes, date, done, updatedAt: now });
    } else {
      tasks.push({ id: `task-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`, title, notes, date, done, createdAt: now, updatedAt: now });
    }
    this.state.editingTaskId = null;
    const workflow = this.workflowEntry(done ? 'task-done' : 'task', `${editingId ? 'Tâche modifiée' : 'Tâche ajoutée'} : ${savedTitle}`, done ? 'État : terminée' : 'État : en cours');
    await this.persistShipmentPatch(id, { tasks }, workflow);
    window.app.showToast(i18n.t('savedSuccessfully'), 'success');
    await this.openDetail(id);
  },

  async toggleShipmentTask(id, taskId) {
    if (!auth.can('importExport', 'edit')) return window.app.showToast('Action non autorisée', 'error');
    const current = await sariDB.getById('shipments', id);
    if (!current) return;
    const tasks = this.normalizeTasks(current);
    const task = tasks.find(item => item.id === taskId);
    if (!task) return;
    task.done = !task.done;
    task.updatedAt = new Date().toISOString();
    const workflow = this.workflowEntry(task.done ? 'task-done' : 'task', `Tâche ${task.done ? 'terminée' : 'reprise en cours'} : ${task.title}`, `État : ${task.done ? 'terminée' : 'en cours'}`);
    await this.persistShipmentPatch(id, { tasks }, workflow);
    await this.openDetail(id);
  },

  async deleteShipmentTask(id, taskId) {
    if (!auth.can('importExport', 'edit')) return window.app.showToast('Action non autorisée', 'error');
    const current = await sariDB.getById('shipments', id);
    if (!current) return;
    const tasks = this.normalizeTasks(current);
    const task = tasks.find(item => item.id === taskId);
    if (!task) return;
    if (!await DialogManager.confirm(`Supprimer la tâche « ${task.title} » ?`)) return;
    const remaining = tasks.filter(item => item.id !== taskId);
    if (this.state.editingTaskId === taskId) this.state.editingTaskId = null;
    const workflow = this.workflowEntry('task', `Tâche supprimée : ${task.title}`);
    await this.persistShipmentPatch(id, { tasks: remaining }, workflow);
    window.app.showToast(i18n.t('deletedSuccessfully'), 'info');
    await this.openDetail(id);
  },
  async openModal(shipmentId = null) {
    this.state.editingId = shipmentId;
    const sh = shipmentId ? await window.sariDB.getById('shipments', shipmentId) : {
      id: `SHIP-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      supplierId: this.state.suppliers[0] ? this.state.suppliers[0].id : '',
      supplierName: this.state.suppliers[0] ? this.state.suppliers[0].name : '',
      partnerCountryCode: this.state.suppliers[0]?.countryCode || 'DZA',
      type: 'import',
      status: 'inTransit',
      currency: 'USD',
      foreignAmount: 20000,
      exchangeRate: 134.20,
      purchaseCostDZD: 2684000,
      freightCost: 250000,
      customsCost: 350000,
      insuranceCost: 80000,
      totalLandedCostDZD: 3364000,
      incoterm: 'CIF',
      expectedArrival: new Date().toISOString().split('T')[0],
      actualArrival: '',
      documents: ['Facture Pro-forma', 'Packing List', 'Certificat d\'Origine'],
      notes: ''
    };

    const modalEl = document.getElementById('ship-modal-container');
    if (!modalEl) return;

    modalEl.innerHTML = `
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4 sari-modal-backdrop">
        <div class="sari-tile w-full max-w-6xl max-h-[94vh] overflow-y-auto bg-white dark:bg-slate-900 p-6 shadow-2xl relative">
          <div class="flex justify-between items-center border-b pb-3 mb-4">
            <h3 class="font-bold text-lg text-slate-900 dark:text-white">
              ${i18n.t(shipmentId?'shipmentEditTitle':'shipmentNewTitle',shipmentId?'Modifier l’Expédition Import / Export':'Nouvelle Expédition Maritime / Aérienne')}
            </h3>
            <button onclick="ImportExportModule.closeModal()" class="text-slate-400 hover:text-slate-600">
              <i data-lucide="x"></i>
            </button>
          </div>

          <form onsubmit="ImportExportModule.saveShipment(event)" class="space-y-4 text-sm"><div class="grid md:grid-cols-2 gap-3"><label class="doc-label">ID technique (immuable)<input value="${sh.numericId||i18n.t('assignedToRecord','Attribué à l’enregistrement')}" readonly class="doc-input bg-slate-100"></label><label class="doc-label">Ordre / séquence métier<input id="sh-order" type="number" min="1" value="${sh.order||this.state.shipments.length+1}" class="doc-input"></label></div>
            <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">N° Expédition / Dossier *</label>
                <input type="text" id="sh-id" required value="${sh.id}" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech font-bold" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Fournisseur / Expéditeur *</label>
                <input id="sh-partner" list="shipment-partners" value="${sh.partnerId||sh.supplierId||''}" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800" required autocomplete="off"><datalist id="shipment-partners">${this.state.suppliers.map(x=>`<option value="${x.id}">Fournisseur • ${x.name}</option>`).join('')}${this.state.customers.map(x=>`<option value="${x.id}">Client • ${x.name}</option>`).join('')}</datalist>
              </div>
              <div><label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Pays partenaire *</label>${ManagedAutocomplete.html({id:'sh-country',items:this.state.countries,selected:sh.partnerCountryCode||'DZA',valueFor:c=>c.iso3,labelFor:c=>(c.name?.[i18n.currentLang]||c.name?.fr)+' ('+c.iso3+')',className:'w-full px-3 py-2 border rounded bg-white dark:bg-slate-800'})}</div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Statut Logistique *</label>
                <select id="sh-status" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800">${this.state.logisticsStatuses.filter(x=>x.isActive).map(x=>`<option value="${x.id}" ${x.id===sh.status?'selected':''}>${x.name?.[i18n.currentLang]||x.name?.fr}</option>`).join('')}</select>
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4"><label class="doc-label">Type transaction<select id="sh-type" class="doc-input"><option value="import" ${sh.type!=='export'?'selected':''}>Import</option><option value="export" ${sh.type==='export'?'selected':''}>Export</option></select></label><label class="doc-label">Consultation / appel d’offres<select id="sh-tender" class="doc-input"><option value="">Aucune</option>${this.state.tenders.map(t=>`<option value="${t.id}" ${t.id===sh.linkedTenderId?'selected':''}>${t.referenceCode||t.id} • ${t.title}</option>`).join('')}</select></label></div>

            <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Devise *</label>
                <select id="sh-curr" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800">
                  <option value="USD" ${sh.currency === 'USD' ? 'selected' : ''}>USD ($)</option>
                  <option value="EUR" ${sh.currency === 'EUR' ? 'selected' : ''}>EUR (€)</option>
                  <option value="CNY" ${sh.currency === 'CNY' ? 'selected' : ''}>CNY (¥)</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Montant Devise *</label>
                <input type="number" step="0.01" id="sh-foreign" required value="${sh.foreignAmount}" oninput="ImportExportModule.recalculateForm()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Taux Change (DA) *</label>
                <input type="number" step="0.01" id="sh-rate" required value="${sh.exchangeRate}" oninput="ImportExportModule.recalculateForm()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Incoterm *</label>
                <select id="sh-incoterm" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800">${this.state.incoterms.filter(x=>x.isActive).map(x=>`<option value="${x.id}" ${x.id===sh.incoterm?'selected':''}>${x.name?.[i18n.currentLang]||x.code}</option>`).join('')}</select>
              </div>
            </div>

            <!-- Landed Cost Breakdown inputs -->
            <div class="p-4 bg-slate-50 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700">
              <h4 class="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-3">Décomposition Coût de Revient (Dinar Algérien DA)</h4>
              <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <label class="block text-xs text-slate-500 mb-1">Fret Maritime/Aérien (DA)</label>
                  <input type="number" id="sh-freight" value="${sh.freightCost}" oninput="ImportExportModule.recalculateForm()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
                </div>
                <div>
                  <label class="block text-xs text-slate-500 mb-1">Assurance (DA)</label>
                  <input type="number" id="sh-ins" value="${sh.insuranceCost}" oninput="ImportExportModule.recalculateForm()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
                </div>
                <div>
                  <label class="block text-xs text-slate-500 mb-1">Droits de Douane D10 (DA)</label>
                  <input type="number" id="sh-customs" value="${sh.customsCost}" oninput="ImportExportModule.recalculateForm()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
                </div>
                <div>
                  <label class="block text-xs font-bold text-sari-blue mb-1">Coût Revient TOTAL (DA)</label>
                  <input type="number" id="sh-landed" readonly value="${sh.totalLandedCostDZD}" class="w-full px-3 py-2 border rounded bg-slate-200 dark:bg-slate-700 font-mono-tech font-extrabold text-sari-blue" />
                </div>
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Date Arrivée Prévue Port/Dépôt *</label>
                <input type="date" id="sh-arrival" required value="${sh.expectedArrival}" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Notes / Port de Déchargement</label>
                <input type="text" id="sh-notes" value="${sh.notes || ''}" placeholder="Ex: Port d'Alger, Dédouanement par Transit Benali" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800" />
              </div>
            </div>

            <div class="flex justify-end gap-2 pt-4 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onclick="ImportExportModule.closeModal()" class="sari-btn px-4 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white">
                ${i18n.t('cancel')}
              </button>
              <button type="submit" class="sari-btn px-5 py-2 bg-sari-blue text-white font-bold">
                ${i18n.t('save')}
              </button>
            </div>
          </form>
        </div>
      </div>
    `;
  },

  recalculateForm() {
    const foreign = Number(document.getElementById('sh-foreign').value) || 0;
    const rate = Number(document.getElementById('sh-rate').value) || 1;
    const freight = Number(document.getElementById('sh-freight').value) || 0;
    const ins = Number(document.getElementById('sh-ins').value) || 0;
    const customs = Number(document.getElementById('sh-customs').value) || 0;

    const purchaseDZD = foreign * rate;
    const landedDZD = Math.round(purchaseDZD + freight + ins + customs);
    const landedEl = document.getElementById('sh-landed');
    if (landedEl) landedEl.value = landedDZD;
  },

  closeModal() {
    const modalEl = document.getElementById('ship-modal-container');
    if (modalEl) modalEl.innerHTML = '';
    this.state.editingId = null;
  },

  async saveShipment(e) {
    if (!auth.can('importExport', this.state.editingId ? 'edit' : 'create')) return window.app.showToast('Action non autorisée', 'error');
    e.preventDefault();
    const partnerId = document.getElementById('sh-partner').value.trim();
    const supplier = this.state.suppliers.find(item=>item.id===partnerId), customer=this.state.customers.find(item=>item.id===partnerId), partner=supplier||customer;
    if(!partner)return app.showToast('Sélectionnez un fournisseur ou client configuré.','error');
    const transactionType=document.getElementById('sh-type').value;
    const countryInput=document.getElementById('sh-country').value.trim().toUpperCase(),countryRecord=this.state.countries.find(c=>c.iso3===countryInput||c.iso2===countryInput);if(!countryRecord)return app.showToast('Sélectionnez un pays configuré.','error');
    const foreign = Number(document.getElementById('sh-foreign').value) || 0;
    const rate = Number(document.getElementById('sh-rate').value) || 1;
    const freight = Number(document.getElementById('sh-freight').value) || 0;
    const ins = Number(document.getElementById('sh-ins').value) || 0;
    const customs = Number(document.getElementById('sh-customs').value) || 0;

    const purchaseDZD = Math.round(foreign * rate);
    const landedDZD = Math.round(purchaseDZD + freight + ins + customs);
    const recordId = document.getElementById('sh-id').value.trim();
    const original = this.state.editingId ? await sariDB.getById('shipments', this.state.editingId) : {};
    // Workflow: seed + dated status/type transitions; carried tasks are preserved.
    const nextStatus = document.getElementById('sh-status').value;
    const tasks = this.normalizeTasks(original);
    const workflowHistory = this.normalizeWorkflow(original);
    if (this.state.editingId) {
      if (original.status && original.status !== nextStatus) {
        workflowHistory.push(this.workflowEntry('status', `Statut : ${this.logisticsStatusLabel(original.status)} → ${this.logisticsStatusLabel(nextStatus)}`));
      }
      if (this.shipmentTypeOf(original) !== transactionType) {
        workflowHistory.push(this.workflowEntry('type', `Type : ${this.shipmentTypeLabel(this.shipmentTypeOf(original))} → ${this.shipmentTypeLabel(transactionType)}`));
      }
    } else {
      workflowHistory.push(this.workflowEntry('created', `Transaction créée (${this.shipmentTypeLabel(transactionType)})`, `Statut initial : ${this.logisticsStatusLabel(nextStatus)}`));
    }
    const payload = {
      ...original,
      id: recordId,
      referenceCode: original.referenceCode || await ReferenceCodeManager.generate(transactionType==='export'?'EXP':'IMP', { country: countryRecord.iso3 }),
      order: Number(document.getElementById('sh-order').value),
      partnerCountryCode: countryRecord.iso3,
      partnerType: supplier?'supplier':'customer', partnerId:partner.id, partnerName:partner.name,
      supplierId: supplier?.id || '', supplierName: supplier?.name || '', customerId:customer?.id||'', customerName:customer?.name||'',
      linkedTenderId: document.getElementById('sh-tender').value,
      type: transactionType,
      status: document.getElementById('sh-status').value,
      currency: document.getElementById('sh-curr').value,
      foreignAmount: foreign,
      exchangeRate: rate,
      purchaseCostDZD: purchaseDZD,
      freightCost: freight,
      insuranceCost: ins,
      customsCost: customs,
      totalLandedCostDZD: landedDZD,
      incoterm: document.getElementById('sh-incoterm').value,
      expectedArrival: document.getElementById('sh-arrival').value,
      notes: document.getElementById('sh-notes').value.trim(),
      documents: ['Facture Commerciale', 'Packing List', 'Certificat d\'Origine', 'Déclaration en Douane D10'],
      tasks,
      workflowHistory
    };

    await window.syncController.enqueueMutation('shipments', 'save', payload);
    this.closeModal();
    window.app.showToast(i18n.t('savedSuccessfully'), 'success');
    await this.render();
  },

  async batchAction(action) {
     const ids = BatchSelect.ids('shipments');
     if (!ids.length) return;
     if (action === 'export') return BatchSelect.exportCsv('sari-expeditions-selection.csv', this.state.shipments.filter(r => ids.includes(r.id)));
     if (action === 'delete') {
       if (!auth.can('importExport','delete')) return window.app.showToast('Action non autorisée', 'error');
       if (!await BatchSelect.confirmDelete(ids.length)) return;
       let done = 0;
       for (const id of ids) { await window.syncController.enqueueMutation('shipments', 'delete', { id }); done++; }
       BatchSelect.clear('shipments');
       window.app.showToast(`${done} expédition(s) supprimée(s).`, 'info');
       await this.render();
     }
   },
   async deleteShipment(id) {
    if (!auth.can('importExport','delete')) return window.app.showToast('Action non autorisée', 'error');
    if (!await DialogManager.confirm('Supprimer cette expédition ?')) return;
    await window.syncController.enqueueMutation('shipments', 'delete', { id });
    window.app.showToast(i18n.t('deletedSuccessfully'), 'info');
    await this.render();
  },

  exportCSV() {
    SariUtils.exportToCSV(this.state.shipments, 'sari-systeme-shipments-import.csv');
  },

  /**
   * Dedicated Landed Cost Calculator Modal
   */
  openLandedCostModal() {
    const modalEl = document.getElementById('ship-landed-modal');
    if (!modalEl) return;

    modalEl.innerHTML = `
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4 sari-modal-backdrop">
        <div class="sari-tile w-full max-w-2xl bg-white dark:bg-slate-900 p-6 shadow-2xl relative">
          <div class="flex justify-between items-center border-b pb-3 mb-4">
            <div>
              <span class="text-xs font-bold text-sari-blue uppercase">Calculateur DZD SARI</span>
              <h3 class="font-extrabold text-lg text-slate-900 dark:text-white">
                Calculateur de Coût de Revient Unitaire (Landed Cost)
              </h3>
            </div>
            <button onclick="ImportExportModule.closeLandedCostModal()" class="text-slate-400 hover:text-slate-600">
              <i data-lucide="x"></i>
            </button>
          </div>

          <div class="space-y-4 text-sm">
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Montant Achat en Devise (€ / $)</label>
                <input type="number" id="calc-foreign" value="10000" oninput="ImportExportModule.updateLandedCalculator()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech font-bold" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Taux Change Devise/DA</label>
                <input type="number" id="calc-rate" value="145.50" oninput="ImportExportModule.updateLandedCalculator()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Nombre d'Unités / Pcs</label>
                <input type="number" id="calc-units" value="50" oninput="ImportExportModule.updateLandedCalculator()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label class="block text-xs text-slate-500 mb-1">Frais Fret (DA)</label>
                <input type="number" id="calc-freight" value="150000" oninput="ImportExportModule.updateLandedCalculator()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
              </div>
              <div>
                <label class="block text-xs text-slate-500 mb-1">Assurance Transport (DA)</label>
                <input type="number" id="calc-ins" value="45000" oninput="ImportExportModule.updateLandedCalculator()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
              </div>
              <div>
                <label class="block text-xs text-slate-500 mb-1">Droits de Douane D10 (DA)</label>
                <input type="number" id="calc-customs" value="280000" oninput="ImportExportModule.updateLandedCalculator()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
              </div>
            </div>

            <div id="landed-result-box" class="p-5 bg-sari-blue/10 rounded border-2 border-sari-blue"></div>
          </div>

          <div class="mt-4 flex justify-end">
            <button onclick="ImportExportModule.closeLandedCostModal()" class="sari-btn px-4 py-2 bg-sari-blue text-white font-bold">
              Fermer
            </button>
          </div>
        </div>
      </div>
    `;

    this.updateLandedCalculator();
  },

  closeLandedCostModal() {
    const modalEl = document.getElementById('ship-landed-modal');
    if (modalEl) modalEl.innerHTML = '';
  },

  updateLandedCalculator() {
    const foreign = Number(document.getElementById('calc-foreign').value) || 0;
    const rate = Number(document.getElementById('calc-rate').value) || 1;
    const units = Number(document.getElementById('calc-units').value) || 1;
    const freight = Number(document.getElementById('calc-freight').value) || 0;
    const ins = Number(document.getElementById('calc-ins').value) || 0;
    const customs = Number(document.getElementById('calc-customs').value) || 0;

    const res = SariUtils.calculateLandedCost({
      foreignAmount: foreign,
      exchangeRate: rate,
      freightDZD: freight,
      insuranceDZD: ins,
      customsDZD: customs,
      unitsCount: units
    });

    const box = document.getElementById('landed-result-box');
    if (!box) return;

    box.innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-center">
        <div class="p-3 bg-white dark:bg-slate-900 rounded shadow-sm">
          <p class="text-xs text-slate-500 font-bold uppercase">Coût de Revient TOTAL (DZD)</p>
          <h3 class="text-2xl font-extrabold font-mono-tech text-sari-blue mt-1">${i18n.formatCurrency(res.totalLandedDZD)}</h3>
          <p class="text-xs text-slate-500 mt-1">Achat: ${i18n.formatCurrency(res.purchaseDZD)} + Fret/Douane: ${i18n.formatCurrency(res.freightDZD + res.insuranceDZD + res.customsDZD)}</p>
        </div>
        <div class="p-3 bg-sari-lime/20 rounded shadow-sm">
          <p class="text-xs text-slate-700 dark:text-slate-300 font-bold uppercase">Coût Revient par Unité / Pièce</p>
          <h3 class="text-2xl font-extrabold font-mono-tech text-sari-lime-dark mt-1">${i18n.formatCurrency(res.perUnitDZD)}</h3>
          <p class="text-xs text-slate-600 dark:text-slate-300 mt-1">Sur la base de ${units} unités importées</p>
        </div>
      </div>
    `;
  },

  /**
   * Customs documentation checklist modal
   */
  async openDocsModal(shipmentId) {
    const sh = await window.sariDB.getById('shipments', shipmentId);
    if (!sh) return;

    const modalEl = document.getElementById('ship-docs-modal');
    if (!modalEl) return;

    const requiredDocs = [
      { name: 'Facture Commerciale / Pro-forma Originale', req: true },
      { name: 'Packing List (Liste de Colisage Détaillée)', req: true },
      { name: 'Certificat d\'Origine (Visé Chambre de Commerce)', req: true },
      { name: 'Bill of Lading (B/L) / Lettre de Transport Aérien (LTA)', req: true },
      { name: 'Déclaration en Douane D10 (Port d\'Alger/Oran)', req: true },
      { name: 'Certificat de Conformité CE / Agrément MSPRH Algérie', req: true }
    ];

    modalEl.innerHTML = `
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4 sari-modal-backdrop">
        <div class="sari-tile w-full max-w-xl bg-white dark:bg-slate-900 p-6 shadow-2xl relative">
          <div class="flex justify-between items-center border-b pb-3 mb-4">
            <div>
              <span class="text-xs font-bold text-sari-blue uppercase">Dossier Douane Algérie</span>
              <h3 class="font-extrabold text-lg text-slate-900 dark:text-white">
                Checklist Documents : ${sh.id}
              </h3>
            </div>
            <button onclick="ImportExportModule.closeDocsModal()" class="text-slate-400 hover:text-slate-600">
              <i data-lucide="x"></i>
            </button>
          </div>

          <div class="space-y-3 text-sm">
            <p class="text-xs text-slate-500">
              Vérifiez la présence des documents douaniers et sanitaires obligatoires pour le dédouanement.
            </p>
            <div class="space-y-2">
              ${requiredDocs.map((doc, idx) => {
                const checked = idx < 4 ? 'checked' : '';
                return `
                  <label class="flex items-center gap-3 p-3 bg-slate-50 dark:bg-slate-800 rounded border cursor-pointer hover:border-sari-blue">
                    <input type="checkbox" ${checked} class="w-4 h-4 text-sari-blue rounded" />
                    <span class="text-sm font-semibold text-slate-800 dark:text-slate-200">${doc.name}</span>
                    <span class="ml-auto text-[10px] font-bold px-2 py-0.5 rounded ${checked ? 'bg-sari-lime/20 text-sari-lime-dark' : 'bg-sari-amber/20 text-sari-amber'}">
                      ${checked ? 'Présent' : 'À Vérifier'}
                    </span>
                  </label>
                `;
              }).join('')}
            </div>
          </div>

          <div class="mt-5 flex justify-end gap-2">
            <button onclick="ImportExportModule.closeDocsModal()" class="sari-btn px-4 py-2 bg-sari-blue text-white font-bold">
              Valider le Dossier
            </button>
          </div>
        </div>
      </div>
    `;
  },

  closeDocsModal() {
    const modalEl = document.getElementById('ship-docs-modal');
    if (modalEl) modalEl.innerHTML = '';
  }
};

if (typeof window !== 'undefined') {
  window.ImportExportModule = ImportExportModule;
}

export {};
