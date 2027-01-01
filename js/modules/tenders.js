/**
 * SARI Système - Tenders & Consultations (Appels d'Offres) Module
 * Manage Algerian public/private hospital tenders, required documents checklist,
 * Cahier des charges, and interactive Bid Preparation Workspace (Pricing Worksheet).
 */

const TendersModule = {
  state: {
    tenders: [],
    products: [],
    filterStatus: 'all',
    searchQuery: '',
    editingId: null,
    activeBidTenderId: null,
    checklistItems: [],
    checklistTemplates: [],
    documents: [],
    vatRates: [],
    activeChecklistTenderId: null,
    activeItemsTenderId: null,
    groupedView: false,
    collapsedTenderGroups: {}
  },

  tenderStatusIds: ['watching', 'inPreparation', 'submitted', 'underEvaluation', 'won', 'lost'],

  /** Status <option>s labelled in the current interface language (list filter & editor form). */
  statusOptions(selected = '') {
    return this.tenderStatusIds.map(status => `<option value="${status}" ${status === selected ? 'selected' : ''}>${SariUtils.escapeHtml(i18n.t(status))}</option>`).join('');
  },

  /** Translated status label: configurable document statuses first, then the UI dictionary. */
  statusLabel(status) {
    if (!status) return '';
    const catalogLabel = window.OptionCatalog?.label('documentStatus', status);
    if (catalogLabel && catalogLabel !== status) return catalogLabel;
    const translated = i18n.t(status);
    return translated === status ? status : translated;
  },

  /** Colour family of a status badge (traceability sheet & tender detail). */
  traceStatusClass(status) {
    if (['won', 'paid', 'delivered', 'invoiced', 'confirmed', 'approved', 'done'].includes(status)) return 'st-lime';
    if (['lost', 'cancelled', 'rejected'].includes(status)) return 'st-red';
    if (['inPreparation', 'received', 'orderPlaced'].includes(status)) return 'st-blue';
    if (['submitted', 'quoted', 'inTransit', 'customsClearance'].includes(status)) return 'st-amber';
    if (status === 'underEvaluation') return 'st-violet';
    return 'st-slate';
  },

  traceStatusBadge(status) {
    return `<span class="trace-status ${this.traceStatusClass(status)}">${SariUtils.escapeHtml(this.statusLabel(status))}</span>`;
  },

  /** Normalised grouping fragment: accents/case/punctuation do not create separate tender groups. */
  normalizeTenderGroupValue(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '');
  },

  /** Extracts a trailing lot suffix such as `-L2`, `_LOT-2` or ` Lot 2` from a code. */
  tenderLotSuffix(value) {
    const text = String(value || '').trim();
    const match = text.match(/(?:^|[\s\-_/]+)(?:lot|l)\s*(?:n°|no\.?|num(?:éro)?)?\s*[-#:]?\s*(\d+)\s*$/i);
    if (!match) return null;
    return { number: Number(match[1]), base: text.slice(0, match.index).replace(/[\s\-_/]+$/, '') };
  },

  /** Parent tender code shared by every lot; legacy codes ending in -L1/-LOT1 are reduced to their base. */
  tenderCodeOf(tender = {}) {
    const explicit = String(tender.tenderCode || tender.parentTenderCode || tender.appelOffreCode || '').trim();
    if (explicit) return explicit;
    const id = String(tender.id || '').trim();
    const suffix = this.tenderLotSuffix(id);
    if (suffix?.base) return suffix.base;
    if (id && !/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(id)) return id;
    return String(tender.referenceCode || id || '').trim();
  },

  /** Numeric lot number from explicit fields, the consultation code, then its title. */
  tenderLotNumberOf(tender = {}) {
    const explicitNumber = String(tender.lotNumber ?? '').trim();
    if (/^\d+$/.test(explicitNumber)) return Number(explicitNumber);
    const explicitText = `${tender.lotNumber || ''} ${tender.lotLabel || ''}`.trim();
    const explicitMatch = explicitText.match(/lot\s*(?:n°|no\.?|num(?:éro)?)?\s*[-#:]?\s*(\d+)/i);
    if (explicitMatch) return Number(explicitMatch[1]);
    const suffix = this.tenderLotSuffix(tender.id);
    if (suffix) return suffix.number;
    const titleMatch = String(tender.title || '').match(/lot\s*(?:n°|no\.?|num(?:éro)?)?\s*[-#:]?\s*(\d+)/i);
    return titleMatch ? Number(titleMatch[1]) : null;
  },

  tenderLotLabelOf(tender = {}) {
    const explicit = String(tender.lotLabel || '').trim();
    if (explicit) return explicit;
    const number = this.tenderLotNumberOf(tender);
    if (number !== null && number !== undefined) return `Lot ${number}`;
    return String(tender.lotNumber || '').trim();
  },

  /** One consultation = one lot; the parent group is keyed by tender code + establishment. */
  tenderGroupKey(tender = {}) {
    const code = this.normalizeTenderGroupValue(this.tenderCodeOf(tender));
    const organization = this.normalizeTenderGroupValue(tender.issuingOrganization);
    return `${code || this.normalizeTenderGroupValue(tender.id)}::${organization}`;
  },

  tenderStatusBadgeClass(status) {
    if (status === 'watching') return 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white';
    if (status === 'inPreparation') return 'bg-sari-blue/10 text-sari-blue border-sari-blue';
    if (status === 'submitted') return 'bg-sari-amber/10 text-sari-amber border-sari-amber';
    if (status === 'underEvaluation' || status === 'mixedResults') return 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-300';
    if (status === 'partialWon' || status === 'won') return 'bg-sari-lime/20 text-sari-lime-dark border-sari-lime-dark font-bold';
    if (status === 'partialLost' || status === 'lost') return 'bg-red-500/10 text-red-600 dark:text-red-400';
    if (String(status || '').startsWith('partial:')) return this.tenderStatusBadgeClass(String(status).slice(8));
    return 'bg-slate-100 text-slate-700';
  },

  /** Overall submission status derived from all lots of a parent tender. */
  aggregateTenderStatus(tenders = []) {
    const counts = {};
    (tenders || []).forEach(t => { const status = t.status || 'watching'; counts[status] = (counts[status] || 0) + 1; });
    const ordered = [...this.tenderStatusIds.filter(status => counts[status]), ...Object.keys(counts).filter(status => !this.tenderStatusIds.includes(status)).sort()];
    const summary = ordered.map(status => `${counts[status]} × ${this.statusLabel(status) || status}`).join(' • ');
    if (!ordered.length) return { status: 'watching', label: this.statusLabel('watching'), badgeClass: this.tenderStatusBadgeClass('watching'), summary: '', counts };
    if (ordered.length === 1) {
      const status = ordered[0];
      return { status, label: this.statusLabel(status) || status, badgeClass: this.tenderStatusBadgeClass(status), summary, counts };
    }
    const won = counts.won || 0;
    const lost = counts.lost || 0;
    if (won && lost) return { status: 'mixedResults', label: i18n.t('mixedTenderResults', 'Résultats mixtes'), badgeClass: this.tenderStatusBadgeClass('mixedResults'), summary, counts };
    if (won) return { status: 'partialWon', label: i18n.t('partiallyWon', 'Gain partiel'), badgeClass: this.tenderStatusBadgeClass('partialWon'), summary, counts };
    if (lost) return { status: 'partialLost', label: i18n.t('partiallyLost', 'Perte partielle'), badgeClass: this.tenderStatusBadgeClass('partialLost'), summary, counts };
    const priority = ['underEvaluation', 'submitted', 'inPreparation', 'watching'];
    const status = priority.find(item => counts[item]) || ordered[0];
    return { status: `partial:${status}`, label: `${this.statusLabel(status) || status} (${i18n.t('partial', 'partiel')})`, badgeClass: this.tenderStatusBadgeClass(status), summary, counts };
  },

  compareTenderLots(a, b) {
    const aNumber = this.tenderLotNumberOf(a);
    const bNumber = this.tenderLotNumberOf(b);
    if (aNumber !== null && bNumber !== null && aNumber !== bNumber) return aNumber - bNumber;
    if (aNumber !== null && bNumber === null) return -1;
    if (aNumber === null && bNumber !== null) return 1;
    const orderDiff = (Number(a.order) || 0) - (Number(b.order) || 0);
    if (orderDiff) return orderDiff;
    const aTime = Date.parse(a.submissionDeadline || '');
    const bTime = Date.parse(b.submissionDeadline || '');
    if (Number.isFinite(aTime) && Number.isFinite(bTime) && aTime !== bTime) return aTime - bTime;
    return String(a.title || '').localeCompare(String(b.title || ''));
  },

  /** Groups lot-consultations by parent tender code + establishment with dashboard aggregates. */
  groupTendersByTender(tenders = []) {
    const groups = new Map();
    for (const tender of tenders || []) {
      const key = this.tenderGroupKey(tender);
      if (!groups.has(key)) groups.set(key, { key, tenderCode: this.tenderCodeOf(tender), issuingOrganization: String(tender.issuingOrganization || '').trim(), tenders: [] });
      groups.get(key).tenders.push(tender);
    }
    return [...groups.values()].map(group => {
      const lots = [...group.tenders].sort((a, b) => this.compareTenderLots(a, b));
      const dated = lots.map(t => ({ tender: t, time: Date.parse(t.submissionDeadline || '') })).filter(item => Number.isFinite(item.time)).sort((a, b) => a.time - b.time);
      const checklistItems = (this.state.checklistItems || []).filter(item => lots.some(t => t.id === item.tenderId));
      const checklistCompleted = checklistItems.filter(item => item.status === 'done' || item.status === 'not_applicable').length;
      const docsCount = lots.reduce((sum, tender) => sum + (this.state.documents || []).filter(d => (d.links || []).some(link => link.recordType === 'tender' && link.recordId === tender.id)).length, 0);
      return {
        ...group,
        tenders: lots,
        tenderCode: group.tenderCode || this.tenderCodeOf(lots[0] || group),
        issuingOrganization: String(group.issuingOrganization || lots[0]?.issuingOrganization || '').trim(),
        lotCount: lots.length,
        earliestDeadline: dated[0]?.tender.submissionDeadline || '',
        latestDeadline: dated.length ? dated[dated.length - 1].tender.submissionDeadline : '',
        totalEstimatedValue: lots.reduce((sum, tender) => sum + (Number(tender.estimatedValue) || 0), 0),
        categoryCount: new Set(lots.map(tender => tender.category).filter(Boolean)).size,
        statusAggregate: this.aggregateTenderStatus(lots),
        checklistCompleted,
        checklistTotal: checklistItems.length,
        docsCount
      };
    });
  },

  async toggleGroupedView() {
    this.state.groupedView = !this.state.groupedView;
    await this.render();
  },

  async toggleTenderGroup(target) {
    const key = typeof target === 'string' ? target : target?.dataset?.groupKey || '';
    if (!key) return;
    this.state.collapsedTenderGroups = { ...(this.state.collapsedTenderGroups || {}), [key]: !this.state.collapsedTenderGroups?.[key] };
    await this.render();
  },

  renderTenderRow(t, canWrite = false, grouped = false) {
    const badgeClass = this.tenderStatusBadgeClass(t.status);
    const docsCount = this.state.documents.filter(d => (d.links || []).some(l => l.recordType === 'tender' && l.recordId === t.id)).length;
    const checklist = this.state.checklistItems.filter(item => item.tenderId === t.id);
    const completed = checklist.filter(item => item.status === 'done' || item.status === 'not_applicable').length;
    const progress = checklist.length ? Math.round(completed / checklist.length * 100) : 0;
    const productsCount = Array.isArray(t.linkedProductIds) ? t.linkedProductIds.length : 0;
    const tenderCode = this.tenderCodeOf(t);
    const lotLabel = this.tenderLotLabelOf(t);
    return `
      <tr class="border-b border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 ${grouped ? 'tender-lot-row bg-slate-50/60 dark:bg-slate-800/20' : ''}">${BatchSelect.cell('tenders',t.id,'TendersModule.render()')}
        <td class="p-3 font-mono-tech font-bold text-sari-blue">${grouped ? '<i data-lucide="corner-down-right" class="w-3.5 h-3.5 inline -mt-0.5 mr-1 text-sari-blue"></i>' : ''}${t.order || '—'}</td>
        <td class="p-3 font-mono-tech font-bold text-sari-blue">
          ${SariUtils.escapeHtml(tenderCode || '—')}
          <div class="text-[9px] text-slate-400">Code AO parent</div>
        </td>
        <td class="p-3">
          ${lotLabel ? `<span class="px-2 py-0.5 rounded bg-sari-blue/10 text-sari-blue border border-sari-blue/20 text-xs font-bold inline-flex items-center gap-1"><i data-lucide="layers" class="w-3.5 h-3.5"></i>${SariUtils.escapeHtml(lotLabel)}</span>` : '<span class="text-slate-400">—</span>'}
        </td>
        <td class="p-3 font-mono-tech font-bold text-sari-blue">
          ${SariUtils.escapeHtml(t.referenceCode || t.id)}
          <div class="text-[9px] text-slate-400">${SariUtils.escapeHtml(t.id)}</div>
        </td>
        <td class="p-3">
          <div class="font-bold text-slate-900 dark:text-white" ${DynamicI18n.attributes('tenders', t.id, 'title', t.title)}>${SariUtils.escapeHtml(DynamicI18n.get('tenders', t.id, 'title', t.title))}</div>
          <div class="text-xs text-slate-500 mt-0.5">
            <i data-lucide="hospital" class="text-sari-blue"></i> ${SariUtils.escapeHtml(t.issuingOrganization || '')}
          </div>
        </td>
        <td class="p-3 text-xs">
          <span class="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
            ${i18n.getCategoryName(t.category)}
          </span>
        </td>
        <td class="p-3 font-mono-tech font-bold text-slate-800 dark:text-slate-200">
          ${i18n.formatCurrency(t.estimatedValue)}
        </td>
        <td class="p-3 font-mono-tech font-semibold ${new Date(t.submissionDeadline) <= new Date() ? 'text-red-500' : 'text-slate-700 dark:text-slate-300'}">
          ${i18n.formatDate(t.submissionDeadline)}
        </td>
        <td class="p-3">
          <span class="sari-badge ${badgeClass}">${SariUtils.escapeHtml(this.statusLabel(t.status) || t.status || '')}</span>
        </td>
        <td class="p-3">
          <button onclick="TendersModule.openDocsModal('${t.id}')" class="text-xs font-bold text-sari-blue flex items-center gap-1">
            <i data-lucide="list-checks" class="w-3.5 h-3.5"></i> ${completed}/${checklist.length} éléments terminés
          </button>
          <div class="w-32 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mt-1 overflow-hidden"><div class="h-full bg-sari-lime-dark" style="width:${progress}%"></div></div>
          <button onclick="DocumentManager.open('tender','${t.id}','${SariUtils.escapeHtml(t.id)}')" class="text-[10px] text-slate-500 mt-1 flex items-center gap-1"><i data-lucide="paperclip" class="w-3 h-3"></i>${docsCount} documents • ${productsCount} produits</button>
        </td>
        <td class="p-3 text-right tender-actions-cell">
          <div class="tender-row-actions">
            <button type="button" onclick="TendersModule.openDetail('${t.id}')" title="Consulter" aria-label="Consulter" class="tender-action-btn text-sari-blue"><i data-lucide="eye" class="w-5 h-5"></i></button>
            <button type="button" onclick="TendersModule.openDocumentChain('${t.id}')" title="Chaîne documentaire" aria-label="Chaîne documentaire" class="tender-action-btn text-sari-amber"><i data-lucide="git-branch" class="w-5 h-5"></i></button>
            <button type="button" onclick="TendersModule.openBidWorkspace('${t.id}')" title="Espace Préparation Offre (Devis)" aria-label="Espace Préparation Offre (Devis)" class="tender-action-btn text-sari-lime-dark"><i data-lucide="calculator" class="w-5 h-5"></i></button>
            <button type="button" onclick="TendersModule.openRequestedItemsModal('${t.id}')" title="Articles demandés (grille Excel)" aria-label="Articles demandés (grille Excel)" class="tender-action-btn text-sari-blue"><i data-lucide="table-2" class="w-5 h-5"></i></button>
            ${canWrite ? `
              <button type="button" onclick="TendersModule.openModal('${t.id}')" title="Modifier" aria-label="Modifier" class="tender-action-btn text-sari-blue"><i data-lucide="pencil" class="w-5 h-5"></i></button>
              <button type="button" onclick="TendersModule.deleteTender('${t.id}')" title="Supprimer" aria-label="Supprimer" class="tender-action-btn text-red-500"><i data-lucide="trash-2" class="w-5 h-5"></i></button>
            ` : ''}
          </div>
        </td>
      </tr>
    `;
  },

  renderTenderGroupRow(group) {
    const collapsed = !!this.state.collapsedTenderGroups?.[group.key];
    const aggregate = group.statusAggregate || this.aggregateTenderStatus(group.tenders || []);
    const progress = group.checklistTotal ? Math.round((group.checklistCompleted || 0) / group.checklistTotal * 100) : 0;
    const deadlineClass = group.earliestDeadline && new Date(group.earliestDeadline) <= new Date() ? 'text-red-500' : 'text-slate-700 dark:text-slate-300';
    const toggleLabel = collapsed ? 'Développer les lots' : 'Réduire les lots';
    return `
      <tr class="tender-group-row border-b-2 border-slate-300 dark:border-slate-700 bg-sari-blue/5 dark:bg-sari-blue/10 hover:bg-sari-blue/10 dark:hover:bg-sari-blue/20"><td class="batch-select-td"></td>
        <td class="p-3">
          <button type="button" data-group-key="${SariUtils.escapeHtml(group.key)}" onclick="TendersModule.toggleTenderGroup(this)" aria-expanded="${!collapsed}" title="${toggleLabel} — ${SariUtils.escapeHtml(group.tenderCode || '')}" class="tender-group-toggle text-sari-blue">
            <i data-lucide="${collapsed ? 'chevron-down' : 'chevron-up'}" class="w-5 h-5"></i>
          </button>
        </td>
        <td class="p-3 font-mono-tech font-bold text-sari-blue">
          <span class="flex items-center gap-1.5"><i data-lucide="folder-tree" class="w-4 h-4"></i>${SariUtils.escapeHtml(group.tenderCode || '—')}</span>
          <div class="text-[9px] text-slate-500">Appel d'offre parent</div>
        </td>
        <td class="p-3"><span class="px-2 py-0.5 rounded bg-sari-blue text-white text-xs font-bold inline-flex items-center gap-1"><i data-lucide="layers" class="w-3.5 h-3.5"></i>${group.lotCount} lot(s)</span></td>
        <td class="p-3 text-xs"><span class="font-bold text-slate-800 dark:text-slate-100">${group.lotCount} consultation(s)</span><div class="text-[9px] text-slate-400">lots présentés</div></td>
        <td class="p-3">
          <div class="font-bold text-slate-900 dark:text-white flex items-center gap-1"><i data-lucide="hospital" class="text-sari-blue"></i>${SariUtils.escapeHtml(group.issuingOrganization || '—')}</div>
          <div class="text-xs text-slate-500 mt-0.5">Regroupement code AO + établissement</div>
        </td>
        <td class="p-3 text-xs"><span class="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">${group.categoryCount || 0} catégorie(s)</span></td>
        <td class="p-3 font-mono-tech font-bold text-slate-800 dark:text-slate-200">${i18n.formatCurrency(group.totalEstimatedValue || 0)}<div class="text-[9px] font-normal text-slate-400">Total estimatif des lots</div></td>
        <td class="p-3 font-mono-tech font-semibold ${deadlineClass}">${group.earliestDeadline ? i18n.formatDate(group.earliestDeadline) : '—'}${group.earliestDeadline ? '<div class="text-[9px] font-normal">Échéance la plus proche</div>' : ''}</td>
        <td class="p-3"><span class="sari-badge ${aggregate.badgeClass}">${SariUtils.escapeHtml(aggregate.label || '')}</span>${aggregate.summary ? `<div class="text-[10px] text-slate-500 mt-1">${SariUtils.escapeHtml(aggregate.summary)}</div>` : ''}</td>
        <td class="p-3">
          <div class="text-xs font-bold text-sari-blue">${group.checklistCompleted || 0}/${group.checklistTotal || 0} éléments terminés</div>
          <div class="w-32 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full mt-1 overflow-hidden"><div class="h-full bg-sari-lime-dark" style="width:${progress}%"></div></div>
          <div class="text-[10px] text-slate-500 mt-1">${group.docsCount || 0} documents</div>
        </td>
        <td class="p-3 text-right">
          <button type="button" data-group-key="${SariUtils.escapeHtml(group.key)}" onclick="TendersModule.toggleTenderGroup(this)" aria-expanded="${!collapsed}" title="${toggleLabel}" class="tender-group-toggle text-sari-blue"><i data-lucide="${collapsed ? 'chevron-down' : 'chevron-up'}" class="w-5 h-5"></i></button>
        </td>
      </tr>
    `;
  },

  /** Opens the corresponding record sheet (fiche) from the documentary traceability. */
  traceOpenRecord(kind, id) {
    app.closeModalRoot();
    if (kind === 'purchase') {
      if (!document.getElementById('purchase-modal')) {
        const root = document.createElement('div');
        root.id = 'purchase-modal';
        document.body.appendChild(root);
      }
      return PurchasesModule.openDetail(id);
    }
    if (kind === 'sale') return SalesModule.viewOrder(id);
    return this.openDetail(id);
  },

  /** Opens the GED files attached to a traceability document. */
  traceOpenGed(kind, id, label) {
    const recordType = kind === 'purchase' ? 'purchaseDocument' : kind === 'sale' ? 'order' : 'tender';
    return DocumentManager.open(recordType, id, label);
  },

  async render(containerId = 'sari-main-view') {
    const container = document.getElementById(containerId);
    if (!container) return;

    [this.state.tenders, this.state.products, this.state.checklistItems, this.state.checklistTemplates, this.state.documents, this.state.vatRates] = await Promise.all([
      window.sariDB.getAll('tenders'), window.sariDB.getAll('products'), window.sariDB.getAll('checklistItems'),
      window.sariDB.getAll('checklistTemplates'), window.sariDB.getAll('documents'), window.sariDB.getAll('vatRates')
    ]);

    this.state.tenders = this.state.tenders.map(tender => {
      const lotNumber = this.tenderLotNumberOf(tender);
      return {
        ...tender,
        tenderCode: this.tenderCodeOf(tender),
        lotNumber: lotNumber ?? tender.lotNumber ?? '',
        lotLabel: this.tenderLotLabelOf(tender)
      };
    });

    this.renderView(container);
    window.SariIcons?.hydrate();
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  renderView(container) {
    const canWrite = window.auth && window.auth.canWrite('tenders');
    TableSort.ensure('tenders','order');
    const filtered = TableSort.apply('tenders',this.getFilteredTenders(),'order');
    const tenderGroups = this.state.groupedView ? this.groupTendersByTender(filtered) : [];

    // Stats
    let wonCount = 0;
    let submittedCount = 0;
    let totalWonValueDZD = 0;
    let pipelineValueDZD = 0;

    this.state.tenders.forEach(t => {
      if (t.status === 'won') {
        wonCount++;
        totalWonValueDZD += Number(t.estimatedValue) || 0;
      }
      if (t.status === 'submitted' || t.status === 'inPreparation' || t.status === 'underEvaluation') {
        submittedCount++;
        pipelineValueDZD += Number(t.estimatedValue) || 0;
      }
    });

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Header & Action Toolbar -->
        <div class="sari-tile p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h2 class="text-xl md:text-2xl font-extrabold text-slate-900 dark:text-white" data-i18n="tenders">
              ${i18n.t('tenders')}
            </h2>
            <p class="text-xs md:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
              ${i18n.t('tendersDescription')}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            ${canWrite ? `
              <button onclick="TendersModule.openModal()" class="sari-btn px-4 py-2 bg-sari-blue hover:bg-sari-blue/90 text-white shadow-sm text-sm">
                <i data-lucide="plus"></i>
                <span data-i18n="addTender">${i18n.t('addTender')}</span>
              </button>
            ` : ''}
            <button type="button" onclick="TendersModule.toggleGroupedView()" aria-pressed="${this.state.groupedView}" title="Afficher les consultations regroupées par appel d'offre (code AO + établissement), chaque consultation étant un lot" class="sari-btn px-3 py-2 text-sm ${this.state.groupedView ? 'bg-sari-blue text-white shadow-sm font-bold' : 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white'}">
              <i data-lucide="list-tree"></i>
              <span>Grouper par AO</span>
            </button>
            <button onclick="TendersModule.openBidWorkspace('${this.state.tenders[0] ? this.state.tenders[0].id : ''}')" class="sari-btn px-4 py-2 bg-sari-lime hover:bg-sari-lime/90 text-slate-900 text-sm font-bold">
              <i data-lucide="pencil"></i>
              <span>${i18n.t('bidCalculator')}</span>
            </button>
            <button onclick="TendersModule.exportCSV()" class="sari-btn px-3 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white text-sm">
              <i data-lucide="file-up"></i>
              <span>${i18n.t('exportCSV')}</span>
            </button>
          </div>
        </div>

        <!-- Tender KPI Cards -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div class="sari-tile p-4 flex items-center justify-between border-l-4 border-l-sari-blue">
            <div>
              <p class="text-xs font-bold text-slate-500 uppercase">Appels d'Offres Actifs (Pipeline)</p>
              <h4 class="text-2xl font-extrabold font-mono-tech text-slate-900 dark:text-white mt-1">${submittedCount}</h4>
            </div>
            <div class="text-xs font-bold bg-sari-blue/10 text-sari-blue px-2 py-1 rounded">
              CHU & DSP Algérie
            </div>
          </div>
          <div class="sari-tile p-4 flex items-center justify-between border-l-4 border-l-sari-lime">
            <div>
              <p class="text-xs font-bold text-slate-500 uppercase">Marchés Remportés (Won)</p>
              <h4 class="text-2xl font-extrabold font-mono-tech text-slate-900 dark:text-white mt-1">${wonCount}</h4>
            </div>
            <div class="text-xs font-bold bg-sari-lime/20 text-sari-lime-dark px-2 py-1 rounded">
              Contrats Actifs
            </div>
          </div>
          <div class="sari-tile p-4 flex items-center justify-between border-l-4 border-l-sari-amber">
            <div>
              <p class="text-xs font-bold text-slate-500 uppercase">Valeur Pipeline en Soumission</p>
              <h4 class="text-xl font-extrabold font-mono-tech text-slate-900 dark:text-white mt-1">${i18n.formatCurrency(pipelineValueDZD)}</h4>
            </div>
            <div class="text-xs font-bold bg-sari-amber/10 text-sari-amber px-2 py-1 rounded font-mono-tech">
              Estimatif DA
            </div>
          </div>
        </div>

        <!-- Filter & Search Bar -->
        <div class="sari-tile p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Rechercher un Appel d'Offres</label>
            <input 
              type="text" 
              value="${this.state.searchQuery}"
              oninput="TendersModule.state.searchQuery=this.value" onkeydown="SariUtils.searchKeyHandler(event,()=>TendersModule.render())"
              placeholder="Ex: CHU Mustapha, DSP Blida, EHS, Moniteurs, AO-2026..."
              class="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-sm focus:outline-none focus:border-sari-blue"
            />
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Filtrer par Statut de Soumission</label>
            <select 
              onchange="TendersModule.handleStatusFilter(this.value)"
              class="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-sm focus:outline-none focus:border-sari-blue font-semibold"
            >
              <option value="all">${i18n.t('allStatuses', 'Tous les statuts')}</option>
              ${this.statusOptions(this.state.filterStatus)}
            </select>
          </div>
        </div>

        <!-- Tenders Table -->
        <div class="sari-tile overflow-x-auto">
          ${BatchSelect.toolbar('tenders','TendersModule',[{id:'export',label:'Exporter CSV',icon:'download'},{id:'delete',label:'Supprimer',icon:'trash-2',danger:true}])}<table class="w-full text-left border-collapse sari-table text-sm">
            <thead>
              <tr class="border-b-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-xs font-bold uppercase text-slate-500 dark:text-slate-400">
                ${BatchSelect.header('tenders',filtered.map(t=>t.id),'TendersModule.render()')}${TableSort.th('tenders','order',i18n.t('tenderColOrder','Ordre'),'TendersModule.render()')}
                ${TableSort.th('tenders','tenderCode',i18n.t('tenderColCode','Code AO'),'TendersModule.render()')}
                ${TableSort.th('tenders','lotNumber',i18n.t('tenderColLot','Lot'),'TendersModule.render()')}
                ${TableSort.th('tenders','referenceCode',i18n.t('tenderColRef','Réf. ERP'),'TendersModule.render()')}
                ${TableSort.th('tenders','title',i18n.t('tenderColTitle','Objet du Marché & Institution'),'TendersModule.render()')}
                ${TableSort.th('tenders','category',i18n.t('tenderColCategory','Catégorie'),'TendersModule.render()')}
                ${TableSort.th('tenders','estimatedValue',i18n.t('tenderColAmount','Montant Estimatif (DA)'),'TendersModule.render()')}
                ${TableSort.th('tenders','submissionDeadline',i18n.t('tenderColDeadline','Échéance Dépôt'),'TendersModule.render()')}
                ${TableSort.th('tenders','status',i18n.t('tenderColStatus','Statut Soumission'),'TendersModule.render()')}
                <th class="p-3">${i18n.t('tenderColDocs','Cahier des Charges & Docs')}</th>
                <th class="p-3 text-right tender-actions-head">${i18n.t('actions','Actions')}</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0 ? `
                <tr>
                  <td colspan="12" class="p-8 text-center text-slate-500">
                    <i data-lucide="file-check" class="text-2xl mb-2 block"></i>
                    Aucun appel d'offres ne correspond à vos filtres.
                  </td>
                </tr>
              ` : this.state.groupedView ? tenderGroups.map(group => `${this.renderTenderGroupRow(group)}${this.state.collapsedTenderGroups?.[group.key] ? '' : group.tenders.map(t => this.renderTenderRow(t, canWrite, true)).join('')}`).join('') : filtered.map(t => this.renderTenderRow(t, canWrite)).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Modal Container for Add/Edit Tender -->
      <div id="tender-modal-container"></div>
      <!-- Modal Container for Bid Preparation Workspace -->
      <div id="tender-workspace-modal"></div>
      <!-- Modal Container for Documents Checklist -->
      <div id="tender-docs-modal"></div>
      <!-- Modal Container for Requested Items Grid -->
      <div id="tender-items-modal"></div>
    `;
  },

  getFilteredTenders() {
    return this.state.tenders.filter(t => {
      if (this.state.filterStatus !== 'all' && t.status !== this.state.filterStatus) {
        return false;
      }
      if (!SariUtils.matchesAdvancedSearch(t,this.state.searchQuery,['referenceCode','id','tenderCode','lotNumber','lotLabel','title','issuingOrganization','extendedDescription','status'])) return false;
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

  async openModal(tenderId = null) {
    this.state.editingId = tenderId;
    const ten = tenderId ? await window.sariDB.getById('tenders', tenderId) : {
      id: `AO-${new Date().getFullYear()}-CHU-${Math.floor(10 + Math.random() * 90)}`,
      title: '',
      issuingOrganization: 'CHU Mustapha Pacha - Alger',
      category: 'diagnostic',
      estimatedValue: 5000000,
      submissionDeadline: new Date().toISOString().split('T')[0],
      openingDate: new Date().toISOString().split('T')[0],
      status: 'inPreparation',
      tenderCode: '',
      lotNumber: '',
      lotLabel: '',
      linkedProductIds: [],
      documents: [
        { name: 'Cahier des Charges Original.pdf', status: 'ready' },
        { name: 'Offre Technique SARI.pdf', status: 'in_progress' },
        { name: 'Offre Financière & Soumission.pdf', status: 'in_progress' }
      ],
      notes: '',
      extendedDescription: ''
    };
    const previewReference = ten.referenceCode || await ReferenceCodeManager.preview('CON', { date: ten.submissionDeadline });

    const modalEl = document.getElementById('tender-modal-container');
    if (!modalEl) return;

    modalEl.innerHTML = `
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4 sari-modal-backdrop">
        <div class="sari-tile w-full max-w-6xl bg-white dark:bg-slate-900 p-6 shadow-2xl relative max-h-[94vh] overflow-y-auto">
          <div class="flex justify-between items-center border-b pb-3 mb-4">
            <h3 class="font-bold text-lg text-slate-900 dark:text-white">
              ${i18n.t(tenderId?'tenderEditTitle':'tenderNewTitle',tenderId?'Modifier l’Appel d’Offres / Consultation':'Nouvel Appel d’Offres Médical')}
            </h3>
            <button onclick="TendersModule.closeModal()" class="text-slate-400 hover:text-slate-600">
              <i data-lucide="x"></i>
            </button>
          </div>

          <form onsubmit="TendersModule.saveTender(event)" class="space-y-4 text-sm"><div class="grid md:grid-cols-2 gap-3"><label class="doc-label">ID technique (immuable)<input value="${ten.numericId||i18n.t('assignedToRecord','Attribué à l’enregistrement')}" readonly class="doc-input bg-slate-100"></label><label class="doc-label">Ordre / séquence métier<input id="ten-order" type="number" min="1" value="${ten.order||this.state.tenders.length+1}" class="doc-input"></label></div>
            <div class="p-3 rounded-xl bg-sari-blue/5 border border-sari-blue/20"><label class="doc-label">Référence ERP automatique</label><input value="${previewReference}" readonly class="doc-input font-mono-tech font-bold text-sari-blue"><p class="text-[10px] text-slate-500 mt-1">La séquence définitive est réservée lors de l’enregistrement.</p></div>
            <div class="grid md:grid-cols-3 gap-4 p-3 rounded-xl bg-sari-lime/5 border border-sari-lime/20">
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Code AO parent (regroupement des lots)</label>
                <input type="text" id="ten-tender-code" list="ten-code-options" value="${SariUtils.escapeHtml(this.tenderCodeOf(ten))}" placeholder="Ex: AO-2026-CHU-01" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech font-bold" />
                <datalist id="ten-code-options">${[...new Set(this.state.tenders.map(t => this.tenderCodeOf(t)).filter(Boolean))].map(code => `<option value="${SariUtils.escapeHtml(code)}"></option>`).join('')}</datalist>
                <p class="text-[10px] text-slate-500 mt-1">Même code + même institution pour tous les lots d’un même appel d'offre.</p>
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">N° du lot</label>
                <input type="text" inputmode="numeric" id="ten-lot-number" value="${SariUtils.escapeHtml(ten.lotNumber ?? this.tenderLotNumberOf(ten) ?? '')}" placeholder="1, 2, 3…" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Intitulé du lot</label>
                <input type="text" id="ten-lot-label" value="${SariUtils.escapeHtml(ten.lotLabel || '')}" placeholder="Ex: Lot 1 — Moniteurs" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800" />
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Réf / Code Appel d'Offres *</label>
                <input type="text" id="ten-id" required value="${ten.id}" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech font-bold" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Institution Émettrice *</label>
                <input type="text" id="ten-org" required value="${ten.issuingOrganization}" placeholder="Ex: CHU Mustapha Pacha, DSP Blida, EHS CPMC" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800" />
              </div>
            </div>

            <div>
              <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Objet du Marché / Titre de la Consultation *</label>
              <input type="text" id="ten-title" required value="${ten.title}" placeholder="Ex: Acquisition de 20 Moniteurs Patients & Lits d'Hospitalisation" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800" />
            </div>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Catégorie Médicale</label>
                <select id="ten-category" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800">
                  ${SARI_CONFIG.PRODUCT_CATEGORIES.map(c => `
                    <option value="${c.id}" ${ten.category === c.id ? 'selected' : ''}>${i18n.getCategoryName(c.id)}</option>
                  `).join('')}
                </select>
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Budget Estimé (DZD) *</label>
                <input type="number" step="0.01" id="ten-value" required value="${ten.estimatedValue}" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Statut Soumission *</label>
                <select id="ten-status" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-semibold">
                  ${this.statusOptions(ten.status)}
                </select>
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Date Limite de Dépôt des Offres *</label>
                <input type="date" id="ten-deadline" required value="${ten.submissionDeadline}" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Date d'Ouverture des Plis</label>
                <input type="date" id="ten-opening" required value="${ten.openingDate}" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800" />
              </div>
            </div>

            ${!tenderId ? `<div><label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Modèle de checklist à appliquer</label><select id="ten-template" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800"><option value="">Aucun modèle</option>${this.state.checklistTemplates.map(tpl => `<option value="${tpl.id}">${SariUtils.escapeHtml(tpl.name)} (${tpl.items.length} éléments)</option>`).join('')}</select><p class="text-[10px] text-slate-500 mt-1">Une copie indépendante sera créée pour cet appel d’offres.</p></div>` : ''}

            <div>
              <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Notes Internes / Concurrence</label>
              <input type="text" id="ten-notes" value="${ten.notes || ''}" placeholder="Ex: Soumission déposée au bureau des marchés, Caution de 1% prête" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800" />
            </div>

            ${RichTextEditor.html('ten-rich-description', ten.extendedDescription || '', 'Description détaillée de la consultation / exigences techniques')}

            <div class="flex justify-end gap-2 pt-4 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onclick="TendersModule.closeModal()" class="sari-btn px-4 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white">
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

  closeModal() {
    const modalEl = document.getElementById('tender-modal-container');
    if (modalEl) modalEl.innerHTML = '';
    this.state.editingId = null;
  },

  async saveTender(e) {
    if (!auth.can('tenders', this.state.editingId ? 'edit' : 'create')) return window.app.showToast('Action non autorisée', 'error');
    e.preventDefault();
    const id = document.getElementById('ten-id').value.trim();
    const orig = this.state.editingId ? await window.sariDB.getById('tenders', this.state.editingId) : {};

    const referenceCode = orig.referenceCode || await ReferenceCodeManager.generate('CON', { date: document.getElementById('ten-deadline').value });
    const tenderCode = document.getElementById('ten-tender-code')?.value.trim() || this.tenderCodeOf({ id, referenceCode });
    const lotNumberInput = document.getElementById('ten-lot-number')?.value.trim() || '';
    const lotLabelInput = document.getElementById('ten-lot-label')?.value.trim() || '';
    const derivedLotNumber = this.tenderLotNumberOf({ id, lotNumber: lotNumberInput, lotLabel: lotLabelInput, title: document.getElementById('ten-title')?.value || '' });
    const lotNumber = lotNumberInput || (derivedLotNumber !== null && derivedLotNumber !== undefined ? String(derivedLotNumber) : '');
    const lotLabel = lotLabelInput || (lotNumber ? `Lot ${lotNumber}` : '');
    const payload = {
      ...orig,
      id,
      referenceCode,
      tenderCode,
      lotNumber,
      lotLabel,
      order: Number(document.getElementById('ten-order').value),
      issuingOrganization: document.getElementById('ten-org').value.trim(),
      title: document.getElementById('ten-title').value.trim(),
      category: document.getElementById('ten-category').value,
      estimatedValue: Number(document.getElementById('ten-value').value),
      status: document.getElementById('ten-status').value,
      submissionDeadline: document.getElementById('ten-deadline').value,
      openingDate: document.getElementById('ten-opening').value,
      notes: document.getElementById('ten-notes').value.trim(),
      extendedDescription: RichTextEditor.value('ten-rich-description'),
      linkedProductIds: orig.linkedProductIds || ['prod-001'],
      documents: orig.documents || [
        { name: 'Cahier des Charges Original.pdf', status: 'ready' },
        { name: 'Offre Technique SARI.pdf', status: 'ready' },
        { name: 'Offre Financière & Soumission.pdf', status: 'ready' },
        { name: 'Caution de Soumission (1%).pdf', status: 'ready' }
      ]
    };

    await window.syncController.enqueueMutation('tenders', 'save', payload);
    if (!this.state.editingId) {
      const templateId = document.getElementById('ten-template')?.value;
      const template = this.state.checklistTemplates.find(item => item.id === templateId);
      if (template) {
        const deadline = new Date(payload.submissionDeadline);
        for (const templateItem of template.items) {
          const due = new Date(deadline);
          due.setDate(due.getDate() + Number(templateItem.dueOffsetDays || 0));
          await window.sariDB.save('checklistItems', { id: `chk-${crypto.randomUUID()}`, tenderId: id, label: templateItem.label, status: 'todo', dueDate: due.toISOString().split('T')[0], notes: '', createdAt: new Date().toISOString() });
        }
      }
    }
    this.closeModal();
    window.app.showToast(i18n.t('savedSuccessfully'), 'success');
    await this.render();
  },

  async batchAction(action) {
     const ids = BatchSelect.ids('tenders');
     if (!ids.length) return;
     if (action === 'export') return BatchSelect.exportCsv('sari-appels-offres-selection.csv', this.state.tenders.filter(r => ids.includes(r.id)));
     if (action === 'delete') {
       if (!auth.can('tenders','delete')) return window.app.showToast('Action non autorisée', 'error');
       if (!await BatchSelect.confirmDelete(ids.length)) return;
       const checklist = await sariDB.getAll('checklistItems');
       let done = 0;
       for (const id of ids) { await window.syncController.enqueueMutation('tenders', 'delete', { id }); for (const item of checklist.filter(row => row.tenderId === id)) await sariDB.delete('checklistItems', item.id); done++; }
       BatchSelect.clear('tenders');
       window.app.showToast(`${done} appel(s) d’offres supprimé(s).`, 'info');
       await this.render();
     }
   },
   async deleteTender(id) {
    if (!auth.can('tenders','delete')) return window.app.showToast('Action non autorisée', 'error');
    if (!await DialogManager.confirm('Supprimer cet appel d\'offres ?')) return;
    await window.syncController.enqueueMutation('tenders', 'delete', { id });
    const checklist = await sariDB.getAll('checklistItems');
    for (const item of checklist.filter(row => row.tenderId === id)) await sariDB.delete('checklistItems', item.id);
    window.app.showToast(i18n.t('deletedSuccessfully'), 'info');
    await this.render();
  },

  async openDetail(id){const t=await sariDB.getById('tenders',id),items=(await sariDB.getAll('checklistItems')).filter(x=>x.tenderId===id),root=document.getElementById('sari-modal-root');root.innerHTML=`<div class="fixed inset-0 z-50 sari-modal-backdrop flex items-center justify-center p-3"><div class="sari-tile w-full max-w-5xl max-h-[94vh] overflow-y-auto p-6"><header class="flex justify-between border-b pb-3"><div><span class="sari-badge trace-status ${this.traceStatusClass(t.status)}">${SariUtils.escapeHtml(this.statusLabel(t.status))}</span><h3 class="text-xl font-extrabold mt-2" ${DynamicI18n.attributes('tenders',t.id,'title',t.title)}>${SariUtils.escapeHtml(DynamicI18n.get('tenders',t.id,'title',t.title))}</h3><p class="font-mono-tech text-sari-blue">${t.referenceCode||t.id} • Code AO ${SariUtils.escapeHtml(this.tenderCodeOf(t) || '—')}${this.tenderLotLabelOf(t) ? ` • ${SariUtils.escapeHtml(this.tenderLotLabelOf(t))}` : ''} • Ordre ${t.order||'—'} • ID technique ${t.numericId||'—'}</p></div><button onclick="app.closeModalRoot()"><i data-lucide="x"></i></button></header><div class="grid md:grid-cols-3 gap-3 my-4"><div class="p-3 border rounded"><small>Institution</small><b class="block">${SariUtils.escapeHtml(t.issuingOrganization)}</b></div><div class="p-3 border rounded"><small>Échéance</small><b class="block">${i18n.formatDate(t.submissionDeadline)}</b></div><div class="p-3 border rounded"><small>Checklist</small><b class="block">${items.filter(x=>x.status==='done').length}/${items.length}</b></div></div><div class="rich-content">${RichTextEditor.sanitize(t.extendedDescription||t.notes||'')}</div><footer class="flex justify-end gap-2 mt-5"><button onclick="app.closeModalRoot();TendersModule.openDocsModal('${id}')" class="sari-btn px-4 bg-slate-800 text-white">Checklist</button><button onclick="app.closeModalRoot();TendersModule.openDocumentChain('${id}')" class="sari-btn px-4 bg-sari-amber">Traçabilité</button>${auth.can('tenders','edit')?`<button onclick="app.closeModalRoot();TendersModule.openModal('${id}')" class="sari-btn px-4 bg-sari-blue text-white">Modifier</button>`:''}</footer></div></div>`;if(typeof lucide!=='undefined')lucide.createIcons();},
  /** One traceability document: colour-coded code, translated status badge, record sheet + GED files. */
  traceDocumentCard(item, kind) {
    const code = item.referenceCode || item.id;
    const party = item.supplierName || item.customerName || item.issuingOrganization || '';
    const date = item.documentDate || item.createdAt || '';
    return `<div class="trace-document trace-${kind}">
      <button type="button" class="trace-doc-main" title="${i18n.t('openRecordSheet', 'Ouvrir la fiche')}" onclick="TendersModule.traceOpenRecord('${kind}','${item.id}')">
        <span class="trace-code">${SariUtils.escapeHtml(code)}</span>
        <span class="trace-meta">${this.traceStatusBadge(item.status || 'active')}${party ? `<span class="trace-party">${SariUtils.escapeHtml(party)}</span>` : ''}${date ? `<span class="trace-party">${i18n.formatDate(date)}</span>` : ''}</span>
      </button>
      <button type="button" class="trace-doc-ged" title="${i18n.t('openGedFiles', 'Fichiers GED')} • ${SariUtils.escapeHtml(code)}" aria-label="${i18n.t('openGedFiles', 'Fichiers GED')}" onclick="TendersModule.traceOpenGed('${kind}','${item.id}','${SariUtils.escapeHtml(code)}')"><i data-lucide="paperclip"></i></button>
    </div>`;
  },

  async openDocumentChain(tenderId) {
    const tender = await sariDB.getById('tenders', tenderId);
    if (!tender) return;
    const orders = (await sariDB.getAll('orders')).filter(o => o.linkedTenderId === tenderId);
    const purchases = (await sariDB.getAll('purchaseDocuments')).filter(d => d.linkedTenderId === tenderId);
    const root = document.getElementById('sari-modal-root');
    const stages = [
      { title: i18n.t('traceStepConsultation', 'Consultation'), icon: 'file-check-2', items: [{ ...tender, _kind: 'tender' }] },
      { title: i18n.t('traceStepSupply', 'Approvisionnement'), icon: 'shopping-cart', items: purchases.map(d => ({ ...d, _kind: 'purchase' })) },
      { title: i18n.t('traceStepSalesDelivery', 'Vente & livraison'), icon: 'truck', items: orders.map(o => ({ ...o, _kind: 'sale' })) },
      { title: i18n.t('traceStepClosing', 'Clôture'), icon: 'badge-check', items: [...purchases.map(d => ({ ...d, _kind: 'purchase' })), ...orders.map(o => ({ ...o, _kind: 'sale' }))].filter(x => ['paid', 'closed'].includes(x.status)) }
    ];
    root.innerHTML = `<div class="fixed inset-0 z-50 sari-modal-backdrop flex items-center justify-center p-3"><div class="sari-tile w-full max-w-6xl max-h-[94vh] overflow-y-auto p-6"><header class="flex justify-between border-b pb-4"><div><span class="sari-badge bg-sari-blue/10 text-sari-blue">${i18n.t('documentaryTraceability', 'Traçabilité documentaire')}</span><h3 class="text-xl font-extrabold mt-2">${SariUtils.escapeHtml(tender.title)}</h3><p class="trace-code">${SariUtils.escapeHtml(tender.referenceCode || tender.id)}</p></div><button onclick="app.closeModalRoot()"><i data-lucide="x"></i></button></header><div class="trace-flow mt-6">${stages.map((stage, index) => `<section class="trace-step" style="animation-delay:${index * .08}s"><div class="trace-node"><i data-lucide="${stage.icon}"></i><span>${index + 1}</span></div><div class="trace-content"><h4>${stage.title}</h4>${stage.items.length ? stage.items.map(item => this.traceDocumentCard(item, item._kind)).join('') : `<p class="text-xs text-slate-400">${i18n.t('noDocumentAtThisStage', 'Aucun document à cette étape')}</p>`}</div></section>`).join('')}</div></div></div>`;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  exportCSV() {
    const rows = this.state.tenders.map(t => ({
      ...t,
      tenderCode: this.tenderCodeOf(t),
      lotNumber: this.tenderLotNumberOf(t) ?? t.lotNumber ?? '',
      lotLabel: this.tenderLotLabelOf(t)
    }));
    SariUtils.exportToCSV(rows, 'sari-systeme-appels-offres.csv');
  },

  /**
   * Bid Preparation Workspace (Pricing Worksheet linked to Inventory/Cost Data)
   */
  async openBidWorkspace(tenderId) {
    let t = null;
    if (tenderId) {
      t = await window.sariDB.getById('tenders', tenderId);
    }
    if (!t) {
      t = this.state.tenders[0];
    }
    if (!t) return;

    this.state.activeBidTenderId = t.id;
    if (!this.state.vatRates?.length) this.state.vatRates = await window.sariDB.getAll('vatRates');
    const modalEl = document.getElementById('tender-workspace-modal');
    if (!modalEl) return;

    modalEl.innerHTML = `
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4 sari-modal-backdrop">
        <div class="sari-tile w-full max-w-4xl bg-white dark:bg-slate-900 p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
          <div class="flex justify-between items-center border-b pb-3 mb-4">
            <div>
              <span class="text-xs font-bold text-sari-blue uppercase">Fiche de Calcul Marchés Publics / Privés</span>
              <h3 class="font-extrabold text-lg text-slate-900 dark:text-white">
                Espace de Préparation de l'Offre (Bordereau des Prix Unitaires BPU) - ${t.id}
              </h3>
            </div>
            <button onclick="TendersModule.closeBidWorkspace()" class="text-slate-400 hover:text-slate-600">
              <i data-lucide="x"></i>
            </button>
          </div>

          <div class="p-4 bg-slate-50 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700 mb-4 flex justify-between items-center">
            <div>
              <h4 class="font-bold text-slate-900 dark:text-white">${t.title}</h4>
              <p class="text-xs text-slate-500">${t.issuingOrganization} • Budget estimatif: <strong class="font-mono-tech">${i18n.formatCurrency(t.estimatedValue)}</strong></p>
            </div>
            <span class="sari-badge bg-sari-blue/10 text-sari-blue">${i18n.t(t.status)}</span>
          </div>

          <!-- Product Picker to add items to BPU -->
          <div class="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
            <div class="md:col-span-2">
              <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Sélectionner un produit du catalogue SARI :</label>
              <div class="flex gap-2"><input id="bpu-add-select" list="bpu-product-options" class="doc-input" placeholder="Code, SKU ou nom…" autocomplete="off"><datalist id="bpu-product-options">${this.state.products.map(p=>`<option value="${p.referenceCode||p.sku}">${p.sku} • ${p.name}</option>`).join('')}</datalist><button onclick="CatalogPicker.open(p=>{document.getElementById('bpu-add-select').value=p.referenceCode||p.sku})" class="sari-btn px-3 bg-slate-800 text-white">Catalogue</button></div>
            </div>
            <div class="flex items-end">
              <button onclick="TendersModule.addItemToBidWorkspace()" class="sari-btn w-full px-4 py-2 bg-sari-blue text-white font-bold text-sm">
                <i data-lucide="plus"></i> Ajouter au Devis
              </button>
            </div>
          </div>

          <!-- BPU Table -->
          <div class="border rounded overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs">
              <thead class="bg-slate-100 dark:bg-slate-800 font-bold uppercase text-slate-500">
                <tr>
                  <th class="p-2.5">Produit / Ligne</th>
                  <th class="p-2.5">Coût Achat (DA)</th>
                  <th class="p-2.5">Marge (%)</th>
                  <th class="p-2.5">Prix Offre Unitaire (DA)</th>
                  <th class="p-2.5">TVA (%)</th>
                  <th class="p-2.5">Quantité (Pcs)</th>
                  <th class="p-2.5">Total Ligne HT (DA)</th>
                  <th class="p-2.5">Total Ligne TTC (DA)</th>
                  <th class="p-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody id="bpu-table-body"></tbody>
            </table>
          </div>

          <!-- Bid Total Summary Banner -->
          <div id="bpu-summary-box" class="mt-4 p-4 bg-sari-lime/20 rounded border-2 border-sari-lime-dark flex justify-between items-center"></div>

          <div class="mt-5 flex justify-end gap-2">
            <button onclick="TendersModule.exportBPUWord()" class="sari-btn px-4 py-2 bg-sky-700 text-white font-bold">
              <i data-lucide="file-text"></i> Word
            </button>
            <button onclick="TendersModule.exportBPUExcel()" class="sari-btn px-4 py-2 bg-emerald-600 text-white font-bold">
              <i data-lucide="file-spreadsheet"></i> Excel
            </button>
            <button onclick="TendersModule.printBPU()" class="sari-btn px-4 py-2 bg-slate-800 text-white font-bold">
              <i data-lucide="printer"></i> Imprimer / PDF
            </button>
            <button onclick="TendersModule.closeBidWorkspace()" class="sari-btn px-4 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white">
              Fermer
            </button>
            <button onclick="TendersModule.saveBidWorkspace()" class="sari-btn px-5 py-2 bg-sari-blue text-white font-bold">
              <i data-lucide="save"></i> Enregistrer l'Offre Financière
            </button>
          </div>
        </div>
      </div>
    `;

    this.renderBPUItems(t);
  },

  /** Unit-price cell of a BPU row: computed from purchase cost + margin (auto) or freely fixed (manual). */
  bpuPriceCellHtml(mode, unitOffer) {
    if (mode === 'manual') {
      return `<div class="flex items-center gap-1.5"><input type="number" min="0" step="1" value="${unitOffer}" oninput="TendersModule.recalculateBPU()" class="bpu-unit-price-input w-28 px-2 py-1 border-2 border-sari-amber rounded text-right font-mono-tech font-bold text-sari-blue" title="Prix unitaire fixé manuellement, sans marge sur le coût d'achat"><span class="sari-badge bg-sari-amber/15 text-sari-amber">Manuel</span><button type="button" onclick="TendersModule.setBPUPriceMode(this,'auto')" title="Revenir au prix calculé : coût d'achat + marge" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:border-sari-blue hover:text-sari-blue text-[10px] font-bold whitespace-nowrap"><i data-lucide="calculator" class="w-3.5 h-3.5"></i>Calcul auto</button></div>`;
    }
    return `<div class="flex flex-wrap items-center gap-1.5"><span class="bpu-unit-price font-mono-tech font-bold text-sari-blue">${i18n.formatCurrency(unitOffer)}</span><button type="button" onclick="TendersModule.setBPUPriceMode(this,'manual')" title="Fixer le prix unitaire manuellement, sans marge sur le coût d'achat" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-sari-amber/70 text-sari-amber hover:bg-sari-amber/10 text-[10px] font-bold whitespace-nowrap"><i data-lucide="pencil-line" class="w-3.5 h-3.5"></i>Fixer le prix</button></div>`;
  },

  /** Switches one BPU line between computed price (purchase cost + margin) and manually fixed price. */
  setBPUPriceMode(el, mode) {
    const row = el.closest('tr');
    if (!row) return;
    const cost = Number(row.getAttribute('data-cost')) || 0;
    const margin = Number(row.querySelector('.bpu-margin')?.value) || 0;
    const computed = Math.round(cost * (1 + margin / 100));
    row.setAttribute('data-price-mode', mode);
    const priceCell = row.querySelector('.bpu-price-cell');
    if (priceCell) priceCell.innerHTML = this.bpuPriceCellHtml(mode, computed);
    const marginInput = row.querySelector('.bpu-margin');
    if (marginInput) {
      marginInput.disabled = mode === 'manual';
      marginInput.classList.toggle('opacity-40', mode === 'manual');
    }
    this.recalculateBPU();
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  /** Default VAT rate (%) of a BPU line: the product rate (vatRates store), else the default rate, else 19%. */
  bpuDefaultVatPercent(product) {
    const rates = (this.state.vatRates || []).filter(rate => rate.isActive !== false);
    const byProduct = rates.find(rate => rate.id === product?.vatRateId);
    if (byProduct) return Number(byProduct.percentage) || 0;
    const byDefault = rates.find(rate => rate.isDefault) || rates[0];
    if (byDefault) return Number(byDefault.percentage) || 0;
    return 19;
  },

  renderBPUItems(t) {
    const tbody = document.getElementById('bpu-table-body');
    if (!tbody) return;

    const savedLines = Array.isArray(t.bidLines) ? t.bidLines : [];
    const savedByPid = Object.fromEntries(savedLines.map(line => [line.productId, line]));
    const linkedIds = savedLines.length ? savedLines.map(line => line.productId) : (t.linkedProductIds || ['prod-001', 'prod-002']);
    const rowsHtml = linkedIds.map((pid, idx) => {
      const p = this.state.products.find(x => x.id === pid) || this.state.products[0];
      if (!p) return '';
      const saved = savedByPid[p.id] || {};
      const margin = saved.margin != null ? Number(saved.margin) : 24; // 24% default target profit margin
      const unitCost = Number(saved.cost ?? p.purchasePrice) || 10000;
      const mode = saved.priceMode === 'manual' ? 'manual' : 'auto';
      const computed = Math.round(unitCost * (1 + margin / 100));
      const unitOffer = mode === 'manual' ? (Number(saved.unitPrice) || computed) : computed;
      const qty = saved.qty != null ? Number(saved.qty) : (idx === 0 ? 10 : 5);
      const vatPercent = saved.vatRate != null ? Number(saved.vatRate) : this.bpuDefaultVatPercent(p);
      const totalLine = unitOffer * qty;

      return `
        <tr class="border-t border-slate-200 dark:border-slate-800 bpu-row" data-pid="${p.id}" data-cost="${unitCost}" data-price-mode="${mode}">
          <td class="p-2.5 font-bold">
            ${p.sku} - ${p.name}
          </td>
          <td class="p-2.5 font-mono-tech">
            ${i18n.formatCurrency(unitCost)}
          </td>
          <td class="p-2.5">
            <input type="number" value="${margin}" oninput="TendersModule.recalculateBPU()" class="bpu-margin w-16 px-2 py-1 border rounded text-center font-bold" ${mode === 'manual' ? 'disabled title="Marge inactive : prix fixé manuellement"' : ''} /> %
          </td>
          <td class="p-2.5 bpu-price-cell">
            ${this.bpuPriceCellHtml(mode, unitOffer)}
          </td>
          <td class="p-2.5">
            <input type="number" min="0" step="any" value="${vatPercent}" oninput="TendersModule.recalculateBPU()" class="bpu-vat w-16 px-2 py-1 border rounded text-center font-mono-tech font-bold" title="Taux de TVA (%) de la ligne — par défaut celui du produit, modifiable manuellement" /> %
          </td>
          <td class="p-2.5">
            <input type="number" value="${qty}" oninput="TendersModule.recalculateBPU()" class="bpu-qty w-16 px-2 py-1 border rounded text-center font-mono-tech font-bold" />
          </td>
          <td class="p-2.5 font-mono-tech font-extrabold text-sari-blue">
            <span class="bpu-line-total-amount">${i18n.formatCurrency(totalLine)}</span>
            <div class="bpu-line-vat text-[10px] font-normal text-slate-400">dont TVA : ${i18n.formatCurrency(Math.round(totalLine * vatPercent / 100))}</div>
          </td>
          <td class="p-2.5 font-mono-tech font-extrabold text-sari-lime-dark">
            <span class="bpu-line-ttc-amount">${i18n.formatCurrency(totalLine + Math.round(totalLine * vatPercent / 100))}</span>
          </td>
          <td class="p-2.5 text-right">
            <button onclick="this.closest('tr').remove(); TendersModule.recalculateBPU();" class="text-red-500 hover:text-red-700">
              <i data-lucide="trash-2"></i>
            </button>
          </td>
        </tr>
      `;
    }).join('');

    tbody.innerHTML = rowsHtml;
    this.recalculateBPU();
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  addItemToBidWorkspace() {
    const sel = document.getElementById('bpu-add-select');
    if (!sel) return;
    const query=sel.value.trim().toLowerCase();
    const p=this.state.products.find(x=>[x.id,x.referenceCode,x.sku,x.barcode].some(v=>String(v||'').toLowerCase()===query)||x.name.toLowerCase().includes(query));
    if (!p) return;

    const tbody = document.getElementById('bpu-table-body');
    const unitCost = Number(p.purchasePrice) || 5000;
    const margin = 25;
    const unitOffer = Math.round(unitCost * (1 + margin / 100));
    const vatPercent = this.bpuDefaultVatPercent(p);

    const tr = document.createElement('tr');
    tr.className = 'border-t border-slate-200 dark:border-slate-800 bpu-row';
    tr.setAttribute('data-pid', p.id);
    tr.setAttribute('data-cost', unitCost);
    tr.setAttribute('data-price-mode', 'auto');
    tr.innerHTML = `
      <td class="p-2.5 font-bold">${p.sku} - ${p.name}</td>
      <td class="p-2.5 font-mono-tech">${i18n.formatCurrency(unitCost)}</td>
      <td class="p-2.5"><input type="number" value="${margin}" oninput="TendersModule.recalculateBPU()" class="bpu-margin w-16 px-2 py-1 border rounded text-center font-bold" /> %</td>
      <td class="p-2.5 bpu-price-cell">${this.bpuPriceCellHtml('auto', unitOffer)}</td>
      <td class="p-2.5"><input type="number" min="0" step="any" value="${vatPercent}" oninput="TendersModule.recalculateBPU()" class="bpu-vat w-16 px-2 py-1 border rounded text-center font-mono-tech font-bold" title="Taux de TVA (%) de la ligne — par défaut celui du produit, modifiable manuellement" /> %</td>
      <td class="p-2.5"><input type="number" value="10" oninput="TendersModule.recalculateBPU()" class="bpu-qty w-16 px-2 py-1 border rounded text-center font-mono-tech font-bold" /></td>
      <td class="p-2.5 font-mono-tech font-extrabold text-sari-blue"><span class="bpu-line-total-amount">${i18n.formatCurrency(unitOffer * 10)}</span><div class="bpu-line-vat text-[10px] font-normal text-slate-400">dont TVA : ${i18n.formatCurrency(Math.round(unitOffer * 10 * vatPercent / 100))}</div></td>
      <td class="p-2.5 font-mono-tech font-extrabold text-sari-lime-dark"><span class="bpu-line-ttc-amount">${i18n.formatCurrency(unitOffer * 10 + Math.round(unitOffer * 10 * vatPercent / 100))}</span></td>
      <td class="p-2.5 text-right"><button onclick="this.closest('tr').remove(); TendersModule.recalculateBPU();" class="text-red-500 hover:text-red-700"><i data-lucide="trash-2"></i></button></td>
    `;
    tbody.appendChild(tr);
    this.recalculateBPU();
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  recalculateBPU() {
    const rows = document.querySelectorAll('.bpu-row');
    let htTotalDZD = 0;
    let vatTotalDZD = 0;
    let totalCostDZD = 0;
    let manualCount = 0;

    rows.forEach(r => {
      const cost = Number(r.getAttribute('data-cost')) || 0;
      const qty = Number(r.querySelector('.bpu-qty')?.value) || 1;
      const vatPercent = Number(r.querySelector('.bpu-vat')?.value) || 0;
      let unitOffer;
      if (r.getAttribute('data-price-mode') === 'manual') {
        manualCount++;
        unitOffer = Math.round(Number(r.querySelector('.bpu-unit-price-input')?.value) || 0);
      } else {
        const margin = Number(r.querySelector('.bpu-margin')?.value) || 0;
        unitOffer = Math.round(cost * (1 + margin / 100));
        const priceEl = r.querySelector('.bpu-unit-price');
        if (priceEl) priceEl.textContent = i18n.formatCurrency(unitOffer);
      }
      const lineTotal = unitOffer * qty;
      const lineVat = Math.round(lineTotal * vatPercent / 100);
      const lineCost = cost * qty;

      const totalEl = r.querySelector('.bpu-line-total-amount');
      if (totalEl) totalEl.textContent = i18n.formatCurrency(lineTotal);
      const vatEl = r.querySelector('.bpu-line-vat');
      if (vatEl) vatEl.textContent = `dont TVA : ${i18n.formatCurrency(lineVat)}`;
      const ttcEl = r.querySelector('.bpu-line-ttc-amount');
      if (ttcEl) ttcEl.textContent = i18n.formatCurrency(lineTotal + lineVat);

      htTotalDZD += lineTotal;
      vatTotalDZD += lineVat;
      totalCostDZD += lineCost;
    });

    const ttcTotalDZD = htTotalDZD + vatTotalDZD;
    const totalProfitDZD = htTotalDZD - totalCostDZD;
    const profitMarginPercent = totalCostDZD > 0 ? ((totalProfitDZD / totalCostDZD) * 100).toFixed(1) : 0;

    const summaryBox = document.getElementById('bpu-summary-box');
    if (summaryBox) {
      summaryBox.innerHTML = `
        <div class="flex flex-col gap-2 w-full">
          <div class="flex flex-wrap justify-between items-end gap-4">
            <div>
              <span class="text-xs text-slate-700 dark:text-slate-300 font-bold uppercase">Total HT (hors TVA)</span>
              <h3 class="text-xl font-extrabold font-mono-tech mt-0.5">${i18n.formatCurrency(htTotalDZD)}</h3>
            </div>
            <div class="text-center">
              <span class="text-xs text-slate-700 dark:text-slate-300 font-bold uppercase">Montant TVA</span>
              <b class="block text-lg font-mono-tech mt-0.5">${i18n.formatCurrency(vatTotalDZD)}</b>
            </div>
            <div class="text-right">
              <span class="text-xs text-slate-700 dark:text-slate-300 font-bold uppercase">Montant Total TTC</span>
              <h3 class="text-2xl font-extrabold font-mono-tech text-sari-lime-dark mt-0.5">${i18n.formatCurrency(ttcTotalDZD)}</h3>
            </div>
          </div>
          <div class="flex flex-wrap justify-between items-center gap-2">
            <span class="sari-badge bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono-tech">
              Marge Globale Estimée : ${i18n.formatCurrency(totalProfitDZD)} (+${profitMarginPercent}%)
            </span>
            <div class="text-right">
              <p class="text-[11px] text-slate-600 dark:text-slate-300">
                Conforme au barème des marchés publics algériens
              </p>
              ${manualCount ? `<p class="text-[11px] text-sari-amber mt-0.5">dont ${manualCount} ligne(s) à prix unitaire fixé manuellement (sans marge sur le coût d'achat)</p>` : ''}
            </div>
          </div>
        </div>
      `;
    }
  },

  async saveBidWorkspace() {
    if (!this.state.activeBidTenderId) return;
    const rows = document.querySelectorAll('.bpu-row');
    const pids = [];
    const bidLines = [];
    rows.forEach(r => {
      const pid = r.getAttribute('data-pid');
      if (!pid) return;
      pids.push(pid);
      const mode = r.getAttribute('data-price-mode') === 'manual' ? 'manual' : 'auto';
      const cost = Number(r.getAttribute('data-cost')) || 0;
      const margin = Number(r.querySelector('.bpu-margin')?.value) || 0;
      const qty = Number(r.querySelector('.bpu-qty')?.value) || 1;
      const vatRate = Number(r.querySelector('.bpu-vat')?.value) || 0;
      const unitPrice = mode === 'manual'
        ? Math.round(Number(r.querySelector('.bpu-unit-price-input')?.value) || 0)
        : Math.round(cost * (1 + margin / 100));
      bidLines.push({ productId: pid, cost, margin, qty, priceMode: mode, unitPrice, vatRate });
    });

    const t = await window.sariDB.getById('tenders', this.state.activeBidTenderId);
    if (t) {
      t.linkedProductIds = pids;
      t.bidLines = bidLines;
      await window.syncController.enqueueMutation('tenders', 'save', t);
      window.app.showToast('Offre financière (BPU) enregistrée avec succès !', 'success');
      this.closeBidWorkspace();
      await this.render();
    }
  },

  /** Configured currency code for BPU amounts in words (app settings currency, else DZD). */
  async bpuCurrencyCode() {
    const settings = await window.sariDB.getById('settings', 'app-settings').catch(() => null);
    const code = settings?.currency || settings?.mainCurrency || 'DZD';
    return SARI_CONFIG?.CURRENCIES?.[code] ? code : 'DZD';
  },

  /** Amount spelled out in letters, in the interface language (fr/ar/en), with its currency name. */
  bpuAmountWords(amount, currencyCode) {
    return SariUtils.amountInWords(amount, currencyCode, i18n.currentLang);
  },

  /** Current BPU editor lines with computed HT/VAT/TTC amounts (shared by print and Excel export). */
  collectBPUEditorLines() {
    return [...document.querySelectorAll('.bpu-row')].map(r => {
      const product = this.state.products.find(x => x.id === r.getAttribute('data-pid')) || {};
      const mode = r.getAttribute('data-price-mode') === 'manual' ? 'manual' : 'auto';
      const cost = Number(r.getAttribute('data-cost')) || 0;
      const margin = Number(r.querySelector('.bpu-margin')?.value) || 0;
      const qty = Number(r.querySelector('.bpu-qty')?.value) || 1;
      const vatPercent = Number(r.querySelector('.bpu-vat')?.value) || 0;
      const unitPrice = mode === 'manual'
        ? Math.round(Number(r.querySelector('.bpu-unit-price-input')?.value) || 0)
        : Math.round(cost * (1 + margin / 100));
      const ht = unitPrice * qty;
      const vat = Math.round(ht * vatPercent / 100);
      return { name: product.sku ? `${product.sku} - ${product.name}` : (product.name || r.getAttribute('data-pid') || '—'), cost, margin, mode, unitPrice, vatPercent, qty, ht, vat, ttc: ht + vat };
    });
  },

  /** Builds an .xlsx blob from sheet rows (array of arrays); CSV fallback if generation fails. */
  async sheetFileBlob(sheetRows) {
    try {
      const writeExcelFile = (await import('write-excel-file/browser')).default;
      const blob = await writeExcelFile(sheetRows).toBlob();
      if (blob instanceof Blob) return { blob, ext: 'xlsx' };
    } catch (error) { console.warn('[AO] Excel generation failed, CSV fallback:', error); }
    const csv = sheetRows.map(row => row.map(value => `"${String(value ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
    return { blob: new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' }), ext: 'csv' };
  },

  async downloadSheetFile(baseName, sheetRows) {
    const { blob, ext } = await this.sheetFileBlob(sheetRows);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${baseName}.${ext}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return ext;
  },

  /** Exports the current Bordereau des Prix Unitaires table as an Excel file. */
  async exportBPUExcel() {
    const t = await window.sariDB.getById('tenders', this.state.activeBidTenderId);
    const currencyCode = await this.bpuCurrencyCode();
    const lines = this.collectBPUEditorLines();
    const htTotal = lines.reduce((sum, l) => sum + l.ht, 0);
    const vatTotal = lines.reduce((sum, l) => sum + l.vat, 0);
    const sheetRows = [
      ['Produit / Ligne', 'Coût Achat (DA)', 'Marge (%)', 'Prix Offre Unitaire (DA)', 'TVA (%)', 'Quantité (Pcs)', 'Total Ligne HT (DA)', 'Total Ligne TTC (DA)'],
      ...lines.map(l => [l.name, l.cost, l.mode === 'manual' ? 'Manuel' : l.margin, l.unitPrice, l.vatPercent, l.qty, l.ht, l.ttc]),
      ['', '', '', '', '', '', '', ''],
      ['Total HT (hors TVA)', '', '', '', '', '', htTotal, ''],
      ['Montant TVA', '', '', '', '', '', vatTotal, ''],
      ['Montant Total TTC', '', '', '', '', '', '', htTotal + vatTotal],
      ['', '', '', '', '', '', '', ''],
      ['Montant total HT en lettres', this.bpuAmountWords(htTotal, currencyCode)],
      ['Montant TVA en lettres', this.bpuAmountWords(vatTotal, currencyCode)],
      ['Montant Total TTC en lettres', this.bpuAmountWords(htTotal + vatTotal, currencyCode)]
    ];
    const ext = await this.downloadSheetFile(`BPU-${t?.referenceCode || t?.id || 'offre'}`, sheetRows);
    app.showToast(`Bordereau des prix exporté en ${ext.toUpperCase()}.`, 'success');
  },

  /** Exports the offer BPU as a Word (.doc) file: per line item, quantity, unit price HT and line total HT in figures and letters, then global amounts in figures and letters with the configured currency. */
  async exportBPUWord() {
    const t = await window.sariDB.getById('tenders', this.state.activeBidTenderId);
    if (!t) return;
    const lines = this.collectBPUEditorLines();
    const currencyCode = await this.bpuCurrencyCode();
    const htTotal = lines.reduce((sum, l) => sum + l.ht, 0);
    const vatTotal = lines.reduce((sum, l) => sum + l.vat, 0);
    const ttcTotal = htTotal + vatTotal;
    const reference = t.referenceCode || t.id;
    const words = amount => SariUtils.escapeHtml(this.bpuAmountWords(amount, currencyCode));
    const money = amount => i18n.formatCurrency(amount, currencyCode);
    const info = [
      ['Objet du marché', t.title],
      ['Institution', t.issuingOrganization],
      ['Référence', reference],
      ['Statut', this.statusLabel(t.status)],
      ['Catégorie', t.category ? i18n.getCategoryName(t.category) : '—'],
      ['Budget estimatif', i18n.formatCurrency(t.estimatedValue)],
      ['Date limite de dépôt', t.submissionDeadline ? i18n.formatDate(t.submissionDeadline) : '—'],
      ["Date d'ouverture des plis", t.openingDate ? i18n.formatDate(t.openingDate) : '—']
    ];
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>BPU ${SariUtils.escapeHtml(reference)}</title><style>body{font-family:Arial,sans-serif;color:#0f172a}h1{color:#2563eb;font-size:20pt;margin:0}table{border-collapse:collapse;width:100%;font-size:10pt}th{background:#e2e8f0;border:1px solid #94a3b8;padding:6px;text-align:left}td{border:1px solid #cbd5e1;padding:6px}.num{text-align:right;font-family:Consolas,monospace}.lbl{color:#64748b;font-size:8pt;text-transform:uppercase}</style></head><body>
    <h1>SARI SYSTÈME</h1>
    <p><b>Bordereau des Prix Unitaires (BPU) — Offre Financière</b></p>
    <p>Référence : <b>${SariUtils.escapeHtml(reference)}</b> — Émis le ${i18n.formatDate(new Date().toISOString())}</p>
    <table>
      ${info.map(([label, value]) => `<tr><td class="lbl" style="width:35%">${label}</td><td><b>${SariUtils.escapeHtml(value || '—')}</b></td></tr>`).join('')}
    </table>
    <br>
    <table>
      <tr><th>N°</th><th>Désignation</th><th>Quantité</th><th>Prix unitaire HT</th><th>Prix unitaire HT (lettres)</th><th>Montant total HT</th><th>Montant total HT (lettres)</th></tr>
      ${lines.map((l, idx) => `<tr><td>${idx + 1}</td><td>${SariUtils.escapeHtml(l.name)}</td><td class="num">${l.qty}</td><td class="num">${money(l.unitPrice)}</td><td>${words(l.unitPrice)}</td><td class="num">${money(l.ht)}</td><td>${words(l.ht)}</td></tr>`).join('') || '<tr><td colspan="7">Aucune ligne</td></tr>'}
    </table>
    <br>
    <p><b>Montants en chiffres et en lettres (${SariUtils.escapeHtml(currencyCode)}) :</b></p>
    <p>Montant total HT : <b>${money(htTotal)}</b> — ${words(htTotal)}</p>
    <p>Montant TVA : <b>${money(vatTotal)}</b> — ${words(vatTotal)}</p>
    <p>Montant total TTC : <b>${money(ttcTotal)}</b> — ${words(ttcTotal)}</p>
    <p style="color:#64748b;font-size:9pt">Conforme au barème des marchés publics algériens — Document généré depuis la fiche de calcul BPU (SARI Système).</p>
    </body></html>`;
    const blob = new Blob(['\ufeff' + html], { type: 'application/msword;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `BPU-${reference}.doc`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    app.showToast('Bordereau des prix exporté en Word.', 'success');
  },

  /** Printable BPU offer sheet (preview + PDF/print), mirroring the list style without buttons; tender details first. */
  async printBPU() {
    const t = await window.sariDB.getById('tenders', this.state.activeBidTenderId);
    if (!t) return;
    const currencyCode = await this.bpuCurrencyCode();
    const lines = this.collectBPUEditorLines();
    const htTotal = lines.reduce((sum, l) => sum + l.ht, 0);
    const vatTotal = lines.reduce((sum, l) => sum + l.vat, 0);
    const ttcTotal = htTotal + vatTotal;
    const costTotal = lines.reduce((sum, l) => sum + l.cost * l.qty, 0);
    const profit = htTotal - costTotal;
    const profitPercent = costTotal > 0 ? ((profit / costTotal) * 100).toFixed(1) : 0;
    const manualCount = lines.filter(l => l.mode === 'manual').length;
    const reference = t.referenceCode || t.id;
    const info = [
      ['Objet du marché', t.title],
      ['Institution', t.issuingOrganization],
      ['Référence', reference],
      ['Statut', this.statusLabel(t.status)],
      ['Catégorie', t.category ? i18n.getCategoryName(t.category) : '—'],
      ['Budget estimatif', i18n.formatCurrency(t.estimatedValue)],
      ['Date limite de dépôt', t.submissionDeadline ? i18n.formatDate(t.submissionDeadline) : '—'],
      ["Date d'ouverture des plis", t.openingDate ? i18n.formatDate(t.openingDate) : '—']
    ];
    const description = RichTextEditor.sanitize(t.extendedDescription || t.notes || '');
    let root = document.getElementById('bpu-print-modal');
    if (!root) { root = document.createElement('div'); root.id = 'bpu-print-modal'; root.dataset.globalPrintRoot = 'true'; document.body.appendChild(root); }
    root.innerHTML = `
      <div class="fixed inset-0 z-50 sari-modal-backdrop flex items-center justify-center p-3">
        <div class="sari-tile max-w-5xl w-full max-h-[95vh] overflow-y-auto p-5">
          <header class="no-print flex justify-between mb-4">
            <b>Aperçu • BPU ${SariUtils.escapeHtml(reference)}</b>
            <div>
              <button onclick="SariUtils.downloadPDF('bpu-print-area','${SariUtils.escapeHtml(reference)}-BPU.pdf')" class="sari-btn px-4 bg-sari-lime text-slate-900">PDF</button>
              <button onclick="SariUtils.openPrintWindow('bpu-print-area','A4','${SariUtils.escapeHtml(reference)} — BPU')" class="sari-btn px-4 bg-sari-blue text-white">Imprimer</button>
              <button onclick="TendersModule.closeBPUPrint()" class="px-3">×</button>
            </div>
          </header>
          <div id="bpu-print-area" class="print-doc-area bg-white text-slate-900 p-8 border" style="width:21cm;min-height:29.7cm;max-width:100%">
            <div class="flex justify-between border-b-2 pb-4">
              <div>
                <h1 class="text-2xl font-black text-sari-blue">SARI SYSTÈME</h1>
                <p class="font-bold">Bordereau des Prix Unitaires (BPU) — Offre Financière</p>
              </div>
              <div class="text-right">
                <b>${SariUtils.escapeHtml(reference)}</b>
                <p class="text-xs">Émis le ${i18n.formatDate(new Date().toISOString())}</p>
              </div>
            </div>
            <section class="grid grid-cols-2 gap-x-6 gap-y-2 mt-5 text-sm">
              ${info.map(([label, value]) => `<div><small class="block text-[10px] font-bold uppercase text-slate-400">${label}</small><b>${SariUtils.escapeHtml(value || '—')}</b></div>`).join('')}
            </section>
            ${description ? `<section class="mt-5"><h3 class="font-bold text-sm uppercase text-slate-500">Description / Notes</h3><div class="rich-content text-sm mt-1">${description}</div></section>` : ''}
            <table class="w-full text-left border-collapse text-xs mt-6">
              <thead class="bg-slate-100 font-bold uppercase text-slate-500">
                <tr>
                  <th class="p-2.5">Produit / Ligne</th>
                  <th class="p-2.5">Coût Achat (DA)</th>
                  <th class="p-2.5">Marge (%)</th>
                  <th class="p-2.5">Prix Offre Unitaire (DA)</th>
                  <th class="p-2.5">TVA (%)</th>
                  <th class="p-2.5">Quantité (Pcs)</th>
                  <th class="p-2.5">Total Ligne HT (DA)</th>
                  <th class="p-2.5">Total Ligne TTC (DA)</th>
                </tr>
              </thead>
              <tbody>
                ${lines.map(l => `<tr class="border-t border-slate-200">
                  <td class="p-2.5 font-bold">${SariUtils.escapeHtml(l.name)}</td>
                  <td class="p-2.5 font-mono-tech">${i18n.formatCurrency(l.cost)}</td>
                  <td class="p-2.5">${l.mode === 'manual' ? '<span class="sari-badge bg-sari-amber/15 text-sari-amber">Manuel</span>' : `${l.margin} %`}</td>
                  <td class="p-2.5 font-mono-tech font-bold text-sari-blue">${i18n.formatCurrency(l.unitPrice)}</td>
                  <td class="p-2.5 font-mono-tech font-bold">${l.vatPercent} %</td>
                  <td class="p-2.5 font-mono-tech font-bold">${l.qty}</td>
                  <td class="p-2.5 font-mono-tech font-extrabold text-sari-blue">${i18n.formatCurrency(l.ht)}<div class="text-[10px] font-normal text-slate-400">dont TVA : ${i18n.formatCurrency(l.vat)}</div></td>
                  <td class="p-2.5 font-mono-tech font-extrabold text-sari-lime-dark">${i18n.formatCurrency(l.ttc)}</td>
                </tr>`).join('') || '<tr><td colspan="8" class="p-4 text-center text-slate-400">Aucune ligne</td></tr>'}
              </tbody>
            </table>
            <section class="mt-6 ml-auto w-80 max-w-full text-sm space-y-1">
              <p class="flex justify-between"><span>Total HT (hors TVA)</span><b class="font-mono-tech">${i18n.formatCurrency(htTotal)}</b></p>
              <p class="flex justify-between"><span>Montant TVA</span><b class="font-mono-tech">${i18n.formatCurrency(vatTotal)}</b></p>
              <p class="flex justify-between border-t-2 pt-2 text-base"><span class="font-bold">Montant Total TTC</span><b class="font-mono-tech text-sari-lime-dark">${i18n.formatCurrency(ttcTotal)}</b></p>
              <p class="flex justify-between text-xs text-slate-500"><span>Marge globale estimée</span><b class="font-mono-tech">${i18n.formatCurrency(profit)} (+${profitPercent}%)</b></p>
              ${manualCount ? `<p class="text-[11px] text-sari-amber">dont ${manualCount} ligne(s) à prix unitaire fixé manuellement (sans marge sur le coût d'achat)</p>` : ''}
              <p class="text-sm"><span class="font-bold">Montant total HT en lettres :</span> ${SariUtils.escapeHtml(this.bpuAmountWords(htTotal, currencyCode))}</p>
              <p class="text-sm"><span class="font-bold">Montant TVA en lettres :</span> ${SariUtils.escapeHtml(this.bpuAmountWords(vatTotal, currencyCode))}</p>
              <p class="text-sm"><span class="font-bold">Montant total TTC en lettres :</span> ${SariUtils.escapeHtml(this.bpuAmountWords(htTotal + vatTotal, currencyCode))}</p>
            </section>
            <p class="text-[11px] text-slate-400 mt-8">Conforme au barème des marchés publics algériens — Document généré depuis la fiche de calcul BPU (SARI Système).</p>
          </div>
        </div>
      </div>`;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  closeBPUPrint() {
    const root = document.getElementById('bpu-print-modal');
    if (!root) return;
    if (root.dataset.globalPrintRoot) root.remove();
    else root.innerHTML = '';
  },

  closeBidWorkspace() {
    const modalEl = document.getElementById('tender-workspace-modal');
    if (modalEl) modalEl.innerHTML = '';
  },

  /**
   * Requested items grid ("articles demandés"): Excel-like sheet per tender
   * with paste from Excel, file import (xlsx/csv), copy to Excel and
   * Excel/PDF/GED exports. Rows are persisted on tender.requestedItems.
   */
  async openRequestedItemsModal(tenderId) {
    const t = await window.sariDB.getById('tenders', tenderId);
    if (!t) return;
    this.state.activeItemsTenderId = tenderId;
    const canWrite = auth.can('tenders', 'edit');
    const modalEl = document.getElementById('tender-items-modal');
    if (!modalEl) return;
    const items = Array.isArray(t.requestedItems) ? t.requestedItems : [];
    modalEl.innerHTML = `<div class="fixed inset-0 z-50 flex items-center justify-center p-3 sari-modal-backdrop"><div class="sari-tile w-full max-w-5xl bg-white dark:bg-slate-900 shadow-2xl max-h-[94vh] overflow-hidden flex flex-col">
      <header class="p-5 border-b sari-grid-pattern flex justify-between items-start gap-3">
        <div>
          <span class="text-[10px] font-black text-sari-blue uppercase tracking-widest">Articles demandés • ${SariUtils.escapeHtml(t.referenceCode || t.id)}</span>
          <h3 class="font-extrabold text-xl">${SariUtils.escapeHtml(t.title)}</h3>
          <p class="text-xs text-slate-500">${SariUtils.escapeHtml(t.issuingOrganization || '')} • ${items.length} article(s) • Échéance : ${t.submissionDeadline ? i18n.formatDate(t.submissionDeadline) : '—'}</p>
        </div>
        <button onclick="TendersModule.closeRequestedItemsModal()" aria-label="Fermer" class="p-2 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700"><i data-lucide="x"></i></button>
      </header>
      <div class="px-5 pt-4 flex flex-wrap gap-2 items-center">
        ${canWrite ? `<label class="sari-btn px-3 py-1.5 bg-slate-800 text-white text-xs cursor-pointer inline-flex items-center gap-1"><i data-lucide="upload" class="w-3.5 h-3.5"></i>Importer Excel / CSV<input type="file" accept=".csv,.xlsx" class="hidden" onchange="TendersModule.handleRequestedItemsFile(this)"></label>` : ''}
        <button onclick="TendersModule.copyRequestedItemsToClipboard()" class="sari-btn px-3 py-1.5 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white text-xs inline-flex items-center gap-1"><i data-lucide="clipboard-copy" class="w-3.5 h-3.5"></i>Copier vers Excel</button>
        <button onclick="TendersModule.exportRequestedItemsExcel()" class="sari-btn px-3 py-1.5 bg-emerald-600 text-white text-xs inline-flex items-center gap-1"><i data-lucide="file-spreadsheet" class="w-3.5 h-3.5"></i>Excel</button>
        <button onclick="TendersModule.printRequestedItems()" class="sari-btn px-3 py-1.5 bg-sari-blue text-white text-xs inline-flex items-center gap-1"><i data-lucide="printer" class="w-3.5 h-3.5"></i>PDF</button>
        <button onclick="TendersModule.saveRequestedItemsToGed()" class="sari-btn px-3 py-1.5 bg-slate-800 text-white text-xs inline-flex items-center gap-1"><i data-lucide="folder-down" class="w-3.5 h-3.5"></i>Mettre dans la GED</button>
      </div>
      <div class="p-5 pt-3 overflow-y-auto">
        ${canWrite ? `<p class="text-[11px] text-slate-400 mb-2 flex items-center gap-1"><i data-lucide="clipboard-paste" class="w-3.5 h-3.5"></i> Astuce : cliquez dans la grille puis collez (Ctrl+V) des lignes copiées depuis Excel — l'en-tête est détecté automatiquement. Vous pouvez aussi importer un fichier .xlsx ou .csv.</p>` : ''}
        <div id="requested-items-paste-zone" tabindex="0" onpaste="TendersModule.handleRequestedItemsPaste(event)" class="border rounded overflow-x-auto focus:outline-none focus:ring-2 ring-sari-blue/40">
          <table class="w-full text-sm border-collapse min-w-[640px]">
            <thead class="bg-slate-100 dark:bg-slate-800 font-bold uppercase text-slate-500 text-xs">
              <tr>
                <th class="p-2.5 w-12 text-center">#</th>
                <th class="p-2.5 text-left">Article / Désignation</th>
                <th class="p-2.5 w-36 text-left">Quantité</th>
                <th class="p-2.5 text-left">Remarques</th>
                ${canWrite ? '<th class="p-2.5 w-12"></th>' : ''}
              </tr>
            </thead>
            <tbody id="requested-items-body"></tbody>
          </table>
        </div>
        ${canWrite ? `<button onclick="TendersModule.addRequestedItemsRow()" class="sari-btn px-3 py-1.5 mt-3 bg-sari-blue/10 text-sari-blue text-xs inline-flex items-center gap-1"><i data-lucide="plus" class="w-3.5 h-3.5"></i>Ajouter une ligne</button>` : ''}
      </div>
      <footer class="p-4 border-t flex justify-end gap-2">
        <button onclick="TendersModule.closeRequestedItemsModal()" class="sari-btn px-4 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white text-xs">Fermer</button>
        ${canWrite ? `<button onclick="TendersModule.saveRequestedItems()" class="sari-btn px-4 py-2 bg-sari-blue text-white text-xs font-bold inline-flex items-center gap-1"><i data-lucide="save" class="w-3.5 h-3.5"></i>Enregistrer la grille</button>` : ''}
      </footer>
    </div></div>`;
    this.renderRequestedItemsGrid(items);
    if (typeof lucide !== 'undefined') lucide.createIcons();
    if (canWrite) setTimeout(() => document.getElementById('requested-items-paste-zone')?.focus({ preventScroll: true }), 60);
  },

  renderRequestedItemsGrid(items) {
    const tbody = document.getElementById('requested-items-body');
    if (!tbody) return;
    const canWrite = auth.can('tenders', 'edit');
    const rows = Array.isArray(items) && items.length ? items : [{ designation: '', quantity: '', remarks: '' }];
    tbody.innerHTML = rows.map((item, idx) => `
      <tr class="items-row border-t border-slate-200 dark:border-slate-800">
        <td class="p-1.5 text-center text-slate-400 font-mono-tech text-xs bg-slate-50 dark:bg-slate-800/60">${idx + 1}</td>
        <td class="p-1.5"><input type="text" value="${SariUtils.escapeHtml(item.designation || '')}" class="items-designation w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-900" placeholder="Article / Désignation" ${canWrite ? '' : 'disabled'}></td>
        <td class="p-1.5"><input type="number" step="any" min="0" value="${SariUtils.escapeHtml(item.quantity ?? '')}" class="items-qty w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-900 text-right font-mono-tech" placeholder="0" ${canWrite ? '' : 'disabled'}></td>
        <td class="p-1.5"><input type="text" value="${SariUtils.escapeHtml(item.remarks || '')}" class="items-remarks w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-900" placeholder="Remarques / observations" ${canWrite ? '' : 'disabled'}></td>
        ${canWrite ? `<td class="p-1.5 text-right"><button onclick="this.closest('tr').remove();TendersModule.renumberRequestedItems()" class="text-red-500 hover:text-red-700 p-1" title="Supprimer la ligne"><i data-lucide="trash-2" class="w-4 h-4"></i></button></td>` : ``}
      </tr>`).join('');
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  renumberRequestedItems() {
    document.querySelectorAll('#requested-items-body .items-row').forEach((row, idx) => { const cell = row.querySelector('td'); if (cell) cell.textContent = idx + 1; });
  },

  addRequestedItemsRow(item = {}) {
    const tbody = document.getElementById('requested-items-body');
    if (!tbody) return;
    this.renderRequestedItemsGrid([...this.collectRequestedItemsGrid(), { designation: item.designation || '', quantity: item.quantity ?? '', remarks: item.remarks || '' }]);
    const inputs = tbody.querySelectorAll('.items-designation');
    inputs[inputs.length - 1]?.focus();
  },

  collectRequestedItemsGrid() {
    return [...document.querySelectorAll('#requested-items-body .items-row')].map(row => ({
      designation: row.querySelector('.items-designation')?.value.trim() || '',
      quantity: row.querySelector('.items-qty')?.value.trim() || '',
      remarks: row.querySelector('.items-remarks')?.value.trim() || ''
    })).filter(item => item.designation || item.quantity || item.remarks);
  },

  appendRequestedItemsRows(rows) {
    this.renderRequestedItemsGrid([...this.collectRequestedItemsGrid(), ...rows]);
    app.showToast(`${rows.length} ligne(s) importée(s) dans la grille.`, 'success');
  },

  /** Maps a spreadsheet matrix to requested items, detecting and skipping a header row when present. */
  requestedItemsFromMatrix(matrix) {
    const rows = (matrix || []).filter(row => Array.isArray(row) && row.some(cell => String(cell ?? '').trim() !== ''));
    if (!rows.length) return [];
    const normalize = value => String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const header = rows[0].map(normalize);
    const findCol = keys => header.findIndex(h => keys.some(key => h.includes(key)));
    const dIdx = findCol(['article', 'designation', 'produit', 'libelle', 'item', 'description']);
    const qIdx = findCol(['quant', 'qty', 'qte']);
    const rIdx = findCol(['remarque', 'observation', 'note', 'comment']);
    const hasHeader = qIdx >= 0 || (dIdx >= 0 && rIdx >= 0);
    const data = hasHeader ? rows.slice(1) : rows;
    return data.map(cells => {
      let designation, quantity, remarks;
      if (hasHeader) {
        designation = dIdx >= 0 ? cells[dIdx] : cells[0];
        quantity = qIdx >= 0 ? cells[qIdx] : cells[1];
        remarks = rIdx >= 0 ? cells[rIdx] : cells.slice(2).join(' | ');
      } else {
        designation = cells[0];
        quantity = cells[1];
        remarks = cells.slice(2).join(' | ');
      }
      return { designation: String(designation ?? '').trim(), quantity: String(quantity ?? '').trim(), remarks: String(remarks ?? '').trim() };
    }).filter(item => item.designation || item.quantity || item.remarks);
  },

  /** Parses Excel clipboard text (TSV) or CSV text (comma/semicolon) into requested items. */
  parseRequestedItemsGridText(text) {
    const clean = String(text || '').replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
    const lines = clean.split('\n').filter(line => line.trim() !== '');
    if (!lines.length) return [];
    const first = lines[0];
    const delimiter = first.includes('\t') ? '\t' : (first.split(';').length >= first.split(',').length ? ';' : ',');
    const splitLine = line => {
      if (delimiter === '\t') return line.split('\t');
      const cells = [];
      let current = '', quoted = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (quoted) {
          if (ch === '"') { if (line[i + 1] === '"') { current += '"'; i++; } else quoted = false; }
          else current += ch;
        } else if (ch === '"' && current === '') quoted = true;
        else if (ch === delimiter) { cells.push(current); current = ''; }
        else current += ch;
      }
      cells.push(current);
      return cells;
    };
    return this.requestedItemsFromMatrix(lines.map(splitLine));
  },

  handleRequestedItemsPaste(event) {
    if (!auth.can('tenders', 'edit')) return;
    const text = event.clipboardData?.getData('text') || '';
    if (!text.trim()) return;
    event.preventDefault();
    const rows = this.parseRequestedItemsGridText(text);
    if (rows.length) this.appendRequestedItemsRows(rows);
    else app.showToast('Aucune ligne détectée dans le collage.', 'warning');
  },

  async handleRequestedItemsFile(input) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    let rows = [];
    if (/\.csv$/i.test(file.name)) {
      rows = this.parseRequestedItemsGridText(await file.text());
    } else {
      try {
        const readXlsxFile = (await import('read-excel-file/browser')).default;
        rows = this.requestedItemsFromMatrix(await readXlsxFile(file));
      } catch (error) {
        console.warn('[AO] Excel import failed:', error);
        return app.showToast('Impossible de lire ce fichier Excel.', 'error');
      }
    }
    if (!rows.length) return app.showToast('Aucune ligne détectée dans le fichier.', 'warning');
    this.appendRequestedItemsRows(rows);
  },

  async copyRequestedItemsToClipboard() {
    const rows = this.collectRequestedItemsGrid();
    const tsv = [['Article / Désignation', 'Quantité', 'Remarques'], ...rows.map(item => [item.designation, item.quantity, item.remarks])].map(row => row.join('\t')).join('\n');
    try {
      await navigator.clipboard.writeText(tsv);
      app.showToast('Grille copiée — collez-la dans Excel.', 'success');
    } catch (error) {
      const area = document.createElement('textarea');
      area.value = tsv;
      document.body.appendChild(area);
      area.select();
      const copied = document.execCommand('copy');
      area.remove();
      app.showToast(copied ? 'Grille copiée — collez-la dans Excel.' : 'Copie impossible dans ce navigateur.', copied ? 'success' : 'error');
    }
  },

  async saveRequestedItems() {
    if (!auth.can('tenders', 'edit')) return app.showToast('Action non autorisée.', 'error');
    const tenderId = this.state.activeItemsTenderId;
    if (!tenderId) return;
    const t = await window.sariDB.getById('tenders', tenderId);
    if (!t) return;
    t.requestedItems = this.collectRequestedItemsGrid().map(item => ({
      designation: item.designation,
      quantity: item.quantity === '' || Number.isNaN(Number(item.quantity)) ? item.quantity : Number(item.quantity),
      remarks: item.remarks
    }));
    await window.syncController.enqueueMutation('tenders', 'save', t);
    app.showToast('Grille des articles demandés enregistrée.', 'success');
    this.closeRequestedItemsModal();
    await this.render();
  },

  async exportRequestedItemsExcel() {
    const t = await window.sariDB.getById('tenders', this.state.activeItemsTenderId);
    const rows = this.collectRequestedItemsGrid();
    const ext = await this.downloadSheetFile(`Articles-demandes-${t?.referenceCode || t?.id || 'AO'}`, [
      ['Article / Désignation', 'Quantité', 'Remarques'],
      ...rows.map(item => [item.designation, item.quantity === '' || Number.isNaN(Number(item.quantity)) ? item.quantity : Number(item.quantity), item.remarks])
    ]);
    app.showToast(`Grille exportée en ${ext.toUpperCase()}.`, 'success');
  },

  async printRequestedItems() {
    const t = await window.sariDB.getById('tenders', this.state.activeItemsTenderId);
    if (!t) return;
    const rows = this.collectRequestedItemsGrid();
    const reference = t.referenceCode || t.id;
    let root = document.getElementById('items-print-modal');
    if (!root) { root = document.createElement('div'); root.id = 'items-print-modal'; root.dataset.globalPrintRoot = 'true'; document.body.appendChild(root); }
    root.innerHTML = `
      <div class="fixed inset-0 z-[70] sari-modal-backdrop flex items-center justify-center p-3">
        <div class="sari-tile max-w-4xl w-full max-h-[95vh] overflow-y-auto p-5">
          <header class="no-print flex justify-between mb-4">
            <b>Aperçu • Articles demandés ${SariUtils.escapeHtml(reference)}</b>
            <div>
              <button onclick="SariUtils.downloadPDF('items-print-area','${SariUtils.escapeHtml(reference)}-Articles-demandes.pdf')" class="sari-btn px-4 bg-sari-lime text-slate-900">PDF</button>
              <button onclick="SariUtils.openPrintWindow('items-print-area','A4','${SariUtils.escapeHtml(reference)} — Articles demandés')" class="sari-btn px-4 bg-sari-blue text-white">Imprimer</button>
              <button onclick="TendersModule.closeItemsPrint()" class="px-3">×</button>
            </div>
          </header>
          <div id="items-print-area" class="print-doc-area bg-white text-slate-900 p-8 border" style="width:21cm;min-height:29.7cm;max-width:100%">
            <div class="flex justify-between border-b-2 pb-4">
              <div>
                <h1 class="text-2xl font-black text-sari-blue">SARI SYSTÈME</h1>
                <p class="font-bold">Articles demandés — Appel d'offre</p>
              </div>
              <div class="text-right">
                <b>${SariUtils.escapeHtml(reference)}</b>
                <p class="text-xs">Émis le ${i18n.formatDate(new Date().toISOString())}</p>
              </div>
            </div>
            <section class="grid grid-cols-2 gap-x-6 gap-y-2 mt-5 text-sm">
              <div><small class="block text-[10px] font-bold uppercase text-slate-400">Objet du marché</small><b>${SariUtils.escapeHtml(t.title || '—')}</b></div>
              <div><small class="block text-[10px] font-bold uppercase text-slate-400">Institution</small><b>${SariUtils.escapeHtml(t.issuingOrganization || '—')}</b></div>
              <div><small class="block text-[10px] font-bold uppercase text-slate-400">Statut</small><b>${SariUtils.escapeHtml(this.statusLabel(t.status))}</b></div>
              <div><small class="block text-[10px] font-bold uppercase text-slate-400">Date limite de dépôt</small><b>${t.submissionDeadline ? i18n.formatDate(t.submissionDeadline) : '—'}</b></div>
            </section>
            <table class="w-full text-left border-collapse text-xs mt-6">
              <thead class="bg-slate-100 font-bold uppercase text-slate-500">
                <tr>
                  <th class="p-2.5 w-12 text-center">#</th>
                  <th class="p-2.5">Article / Désignation</th>
                  <th class="p-2.5">Quantité</th>
                  <th class="p-2.5">Remarques</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map((item, idx) => `<tr class="border-t border-slate-200">
                  <td class="p-2.5 text-center text-slate-400 font-mono-tech">${idx + 1}</td>
                  <td class="p-2.5 font-bold">${SariUtils.escapeHtml(item.designation)}</td>
                  <td class="p-2.5 font-mono-tech font-bold">${SariUtils.escapeHtml(item.quantity)}</td>
                  <td class="p-2.5">${SariUtils.escapeHtml(item.remarks)}</td>
                </tr>`).join('') || '<tr><td colspan="4" class="p-4 text-center text-slate-400">Aucun article</td></tr>'}
              </tbody>
            </table>
            <p class="text-[11px] text-slate-400 mt-8">${rows.length} article(s) demandé(s) — Document généré depuis la grille des articles demandés (SARI Système).</p>
          </div>
        </div>
      </div>`;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  closeItemsPrint() {
    const root = document.getElementById('items-print-modal');
    if (!root) return;
    if (root.dataset.globalPrintRoot) root.remove();
    else root.innerHTML = '';
  },

  /** Saves the current grid as an Excel file into the tender GED (documents linked to the tender). */
  /** Saves the current grid as an Excel file in the tender GED, with an automatic designation, then shows the tender files. */
  async saveRequestedItemsToGed() {
    const tenderId = this.state.activeItemsTenderId;
    const t = await window.sariDB.getById('tenders', tenderId);
    if (!t) return;
    const rows = this.collectRequestedItemsGrid();
    if (!rows.length) return app.showToast('La grille est vide : rien à enregistrer dans la GED.', 'warning');
    const { blob, ext } = await this.sheetFileBlob([
      ['Article / Désignation', 'Quantité', 'Remarques'],
      ...rows.map(item => [item.designation, item.quantity, item.remarks])
    ]);
    const reference = t.referenceCode || t.id;
    const now = new Date();
    const designation = `Articles demandés — ${reference} — ${i18n.formatDate(now.toISOString())}`;
    const gedTypes = await window.sariDB.getAll('gedTypes').catch(() => []);
    const gedType = gedTypes.find(x => x.isActive && /tender/i.test(x.id || '')) || gedTypes.find(x => x.isActive);
    const doc = {
      id: `doc-${crypto.randomUUID()}`,
      name: designation,
      fileName: `Articles-demandes-${reference}.${ext}`,
      fileCode: reference,
      mimeType: blob.type || (ext === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv'),
      size: blob.size,
      data: await SariUtils.fileToDataURL(blob),
      documentType: gedType?.id || '',
      notes: `Grille des articles demandés de l'appel d'offre ${reference} (${rows.length} ligne(s)).`,
      tags: ['articles-demandes'],
      links: [{ recordType: 'tender', recordId: tenderId }],
      version: 1,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      uploaderId: auth.currentUser?.id,
      uploaderName: auth.currentUser?.name
    };
    await window.sariDB.save('documents', doc);
    app.showToast(`« ${designation} » enregistré dans les fichiers associés de l'appel d'offre.`, 'success');
    await DocumentManager.open('tender', tenderId, reference);
  },

  closeRequestedItemsModal() {
    const el = document.getElementById('tender-items-modal');
    if (el) el.innerHTML = '';
    this.state.activeItemsTenderId = null;
  },

  /** Database-backed tender checklist detail. */
  async openDocsModal(tenderId) {
    const t = await window.sariDB.getById('tenders', tenderId); if (!t) return;
    this.state.activeChecklistTenderId = tenderId;
    this.state.checklistItems = await window.sariDB.getAll('checklistItems');
    const items = this.state.checklistItems.filter(item => item.tenderId === tenderId);
    const completed = items.filter(item => ['done','not_applicable'].includes(item.status)).length;
    const progress = items.length ? Math.round(completed / items.length * 100) : 0;
    const canWrite = auth.can('tenders','edit');
    const modalEl = document.getElementById('tender-docs-modal'); if (!modalEl) return;
    modalEl.innerHTML = `<div class="fixed inset-0 z-50 flex items-center justify-center p-3 sari-modal-backdrop"><div class="sari-tile w-full max-w-4xl bg-white dark:bg-slate-900 shadow-2xl max-h-[94vh] overflow-hidden flex flex-col">
      <header class="p-5 border-b sari-grid-pattern flex justify-between"><div><span class="text-[10px] font-black text-sari-blue uppercase tracking-widest">Dossier interactif • ${SariUtils.escapeHtml(t.id)}</span><h3 class="font-extrabold text-xl">${SariUtils.escapeHtml(t.title)}</h3><div class="flex items-center gap-3 mt-2"><div class="w-56 h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden"><div class="h-full bg-sari-lime-dark transition-all" style="width:${progress}%"></div></div><b class="text-xs text-sari-lime-dark">${completed}/${items.length} terminés (${progress}%)</b></div></div><button onclick="TendersModule.closeDocsModal()" aria-label="Fermer"><i data-lucide="x"></i></button></header>
      <div class="p-5 overflow-y-auto space-y-3">${items.length ? items.map(item => this.checklistRow(item, canWrite)).join('') : `<div class="p-8 text-center border-2 border-dashed rounded-xl text-slate-400"><i data-lucide="list-plus" class="w-8 h-8 mx-auto"></i><p class="font-bold mt-2">Checklist vide</p><p class="text-xs">Ajoutez un élément ou appliquez un modèle.</p></div>`}</div>
      <footer class="p-4 border-t flex flex-col sm:flex-row justify-between gap-3">${canWrite?`<form onsubmit="TendersModule.addChecklistItem(event)" class="check-add-form"><input id="check-new-label" class="doc-input check-add-label" placeholder="Nouvel élément…" required><input id="check-new-due" type="date" class="doc-input check-add-date"><button class="sari-btn px-4 bg-sari-blue text-white text-xs"><i data-lucide="plus" class="w-4 h-4"></i>Ajouter</button></form>`:''}<button onclick="DocumentManager.open('tender','${t.id}','${SariUtils.escapeHtml(t.id)}')" class="sari-btn px-4 py-2 bg-slate-800 text-white text-xs"><i data-lucide="folder-open" class="w-4 h-4"></i>Documents du dossier</button></footer>
    </div></div>`;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  checklistRow(item, canWrite) {
    const statuses = ['todo', 'in_progress', 'done', 'not_applicable'].map(id => ({ id, label: i18n.t(id) }));
    const docCount = this.state.documents.filter(d => (d.links||[]).some(l=>l.recordType==='checklistItem'&&l.recordId===item.id)).length;
    return `<article class="p-3 rounded-xl border bg-slate-50 dark:bg-slate-800/60 grid grid-cols-1 md:grid-cols-[1fr_150px_130px_auto] gap-3 items-center"><div><h4 class="font-bold text-sm ${item.status==='done'?'line-through opacity-60':''}">${SariUtils.escapeHtml(item.label)}</h4><p class="text-xs text-slate-500 mt-1">${SariUtils.escapeHtml(item.notes||'Sans notes')}</p></div><select onchange="TendersModule.updateChecklistStatus('${item.id}',this.value)" class="doc-input" ${canWrite?'':'disabled'}>${statuses.map(s=>`<option value="${s.id}" ${s.id===item.status?'selected':''}>${s.label}</option>`).join('')}</select><div class="text-xs"><i data-lucide="calendar" class="w-3 h-3 inline"></i> ${item.dueDate?i18n.formatDate(item.dueDate):'Sans échéance'}</div><div class="flex justify-end gap-1"><button onclick="DocumentManager.open('checklistItem','${item.id}','${SariUtils.escapeHtml(item.label)}')" class="doc-action relative"><i data-lucide="paperclip" class="w-4 h-4"></i>${docCount}</button>${canWrite?`<button onclick="TendersModule.editChecklistItem('${item.id}')" class="doc-action"><i data-lucide="pencil" class="w-4 h-4"></i></button><button onclick="TendersModule.deleteChecklistItem('${item.id}')" class="doc-action text-red-600"><i data-lucide="trash-2" class="w-4 h-4"></i></button>`:''}</div></article>`;
  },

  async addChecklistItem(event) { event.preventDefault(); const label=document.getElementById('check-new-label').value.trim(); if(!label)return; await sariDB.save('checklistItems',{id:`chk-${crypto.randomUUID()}`,tenderId:this.state.activeChecklistTenderId,label,status:'todo',dueDate:document.getElementById('check-new-due').value,notes:'',createdAt:new Date().toISOString()}); await this.openDocsModal(this.state.activeChecklistTenderId); },
  async updateChecklistStatus(id,status) { const item=await sariDB.getById('checklistItems',id); if(!item)return; item.status=status;item.updatedAt=new Date().toISOString();await sariDB.save('checklistItems',item);await this.openDocsModal(item.tenderId); },
  async editChecklistItem(id) { const item=await sariDB.getById('checklistItems',id);if(!item)return;const v=await DialogManager.form('Modifier la ligne de checklist',[{name:'label',label:'Libellé',value:item.label,required:true},{name:'dueDate',label:'Échéance',type:'date',value:item.dueDate||''},{name:'notes',label:'Notes',type:'textarea',value:item.notes||''}]);if(!v)return;Object.assign(item,{...v,updatedAt:new Date().toISOString()});await sariDB.save('checklistItems',item);await this.openDocsModal(item.tenderId); },
  async deleteChecklistItem(id) { const item=await sariDB.getById('checklistItems',id);if(item&&await DialogManager.confirm('Supprimer cet élément de checklist ?')){await sariDB.delete('checklistItems',id);await this.openDocsModal(item.tenderId);} },
  closeDocsModal() { const el=document.getElementById('tender-docs-modal');if(el)el.innerHTML='';this.state.activeChecklistTenderId=null; }

};

if (typeof window !== 'undefined') {
  window.TendersModule = TendersModule;
}

export {};
