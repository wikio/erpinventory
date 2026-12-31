/**
 * SARI Système - Role-based Dashboard (Section 305).
 * Every block/widget is gated by the roles & permissions system (Section 7/82):
 * a user only sees the KPIs, charts and alerts belonging to the modules their
 * role explicitly grants. The page also personalizes each user's workspace
 * (their tasks, pending items, notifications and relevant KPIs).
 */

const DashboardModule = {
  state: {},
  t(key, fallback) { return i18n.t(key, fallback); },
  can(module, action = 'view') { return window.auth ? window.auth.can(module, action) : true; },

  /** Fetches only the stores required by the union of the user's permissions. */
  async loadScopedData() {
    const wanted = new Set(['notifications', 'tasks', 'employees', 'tradeRegisters']);
    if (this.can('inventory', 'view')) ['products', 'stockMovements'].forEach((store) => wanted.add(store));
    if (this.can('sales', 'view') || this.can('reports', 'view')) wanted.add('orders');
    if (this.can('purchases', 'view') || this.can('reports', 'view')) wanted.add('purchaseDocuments');
    if (this.can('ged', 'view') || this.can('documents', 'view')) wanted.add('documents');
    wanted.add('fiscalYears');
    if (this.can('importExport', 'view')) wanted.add('shipments');
    if (this.can('tenders', 'view')) wanted.add('tenders');
    if (this.can('hr', 'view') || this.can('leaves', 'view')) ['leaveRequests', 'leaveTypes', 'publicHolidays', 'payslips'].forEach((store) => wanted.add(store));
    if (this.can('hr', 'view')) wanted.add('attendance');
    const entries = await Promise.all([...wanted].map(async (store) => [store, await window.sariDB.getAll(store)]));
    this.state.data = Object.fromEntries(entries);
    this.state.appSettings = await window.sariDB.getById('settings', 'app-settings').catch(() => null) || {};
    // Register / fiscal-year / date-range filters run on scoped copies (scopedDocs) so the raw data stays intact for switching filters without reload.
    this.state.employee = this.state.data.employees?.find((employee) => employee.userId === window.auth?.currentUser?.id) || null;
    return this.state.data;
  },

  async render(containerId = 'sari-main-view') {
    const container = document.getElementById(containerId);
    if (!container) return;
    await this.loadScopedData();
    const role = window.auth?.currentRole || 'readonly';
    const roleName = i18n.getRoleName(role);
    const isAdmin = role === 'admin';
    const sections = [
      this.headerHtml(roleName, isAdmin),
      this.filtersHtml(),
      this.workspaceSummaryHtml(),
      this.alertHtml(),
      this.kpiHtml(),
      this.commerceStatsHtml(),
      this.chartsHtml(),
      this.listsHtml(),
      this.notificationsHtml(),
    ].filter(Boolean).join('');
    container.innerHTML = `<div class="space-y-6">${sections}</div>`;
    this.afterRender();
    window.SariIcons?.hydrate();
  },

  headerHtml(roleName, isAdmin) {
    const quick = [];
    if (this.can('sales', 'create') || isAdmin) quick.push(`<button onclick="window.app.navigate('sales')" class="sari-btn px-4 py-2 bg-sari-blue hover:bg-sari-blue/90 text-white shadow-sm text-sm"><i data-lucide="plus"></i><span data-i18n="newOrder">${i18n.t('newOrder', 'Nouvelle commande')}</span></button>`);
    if (this.can('inventory', 'view')) quick.push(`<button onclick="window.app.navigate('inventory')" class="sari-btn px-4 py-2 bg-sari-lime hover:bg-sari-lime/90 text-slate-900 shadow-sm text-sm"><i data-lucide="package"></i><span data-i18n="inventory">${i18n.t('inventory')}</span></button>`);
    if (this.can('hr', 'view')) quick.push(`<button onclick="window.app.navigate('hr')" class="sari-btn px-4 py-2 bg-slate-800 text-white shadow-sm text-sm"><i data-lucide="users-round"></i><span>${this.t('hrShort', 'Ressources Humaines')}</span></button>`);
    if (this.can('leaves', 'view')) quick.push(`<button onclick="window.app.navigate('leaves')" class="sari-btn px-4 py-2 bg-white border text-sm"><i data-lucide="calendar-clock"></i><span>${this.t('leavesShort', 'Congés')}</span></button>`);
    if (this.can('portal', 'view')) quick.push(`<button onclick="window.app.navigate('portal')" class="sari-btn px-4 py-2 bg-white border text-sm"><i data-lucide="contact-round"></i><span>${this.t('mySpace', 'Mon espace')}</span></button>`);
    return `<div class="sari-tile p-6 sari-grid-pattern relative overflow-hidden flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
      <div class="sari-corner-accent"></div>
      <div>
        <div class="flex items-center gap-2 mb-1"><span class="sari-badge bg-sari-blue/10 text-sari-blue border-sari-blue">ERP Médical Algérie</span>
          <span class="text-xs text-slate-500 dark:text-slate-400 font-mono-tech">v1.0.0 PWA</span></div>
        <h1 class="text-2xl md:text-3xl font-extrabold text-slate-900 dark:text-white" data-i18n="appName">${i18n.t('appName')}</h1>
        <p class="text-sm text-slate-600 dark:text-slate-300 mt-1">${this.t('welcomeBack', 'Bienvenue')} <b>${SariUtils.escapeHtml(window.auth?.currentUser?.name || '')}</b> — ${this.t('roleScope', 'votre tableau de bord')} <b>${SariUtils.escapeHtml(roleName)}</b>. ${this.t('scopedDashboard', 'Seuls les blocs autorisés pour votre rôle sont affichés.')}</p>
      </div>
      <div class="flex flex-wrap gap-2">${quick.join('')}</div>
    </div>`;
  },

  /* ─────────────── Personal workspace summary (tasks / pending / KPI) ─────────────── */
  workspaceSummaryHtml() {
    const employeeId = this.state.employee?.id;
    const tasks = this.state.data.tasks || [];
    const myTasks = employeeId ? tasks.filter((task) => task.assigneeId === employeeId) : [];
    const openTasks = myTasks.filter((task) => !['done', 'completed'].includes(String(task.stageId || '')) && task.status !== 'done');
    const notifications = (this.state.data.notifications || []).filter((notification) => !notification.targetUserId || notification.targetUserId === window.auth?.currentUser?.id);
    const unread = notifications.filter((notification) => !notification.isRead);
    const leaves = this.state.data.leaveRequests || [];
    const myPendingLeave = employeeId ? leaves.filter((record) => record.employeeId === employeeId && ['submitted', 'approved', 'taken'].includes(record.status)) : [];
    const approvals = this.can('leaves', 'view') ? leaves.filter((record) => record.status === 'submitted') : [];
    const cards = [];
    cards.push({ icon: 'square-kanban', label: this.t('myOpenTasks', 'Mes tâches ouvertes'), value: employeeId ? openTasks.length : '—', sub: employeeId ? `${myTasks.length} ${this.t('tasksTotal', 'tâche(s) au total')}` : this.t('noLinkedEmployee', 'Compte non lié à un dossier employé'), action: `window.app.navigate('tasks')` });
    cards.push({ icon: 'bell', label: this.t('unreadNotifications', 'Notifications non lues'), value: unread.length, sub: this.t('openNotificationsDrawer', 'Ouvrir le tiroir de notifications'), action: `window.app.openNotificationsModal()` });
    if (employeeId) cards.push({ icon: 'calendar-clock', label: this.t('myUpcomingLeave', 'Mes congés en cours / à venir'), value: myPendingLeave.length, sub: myPendingLeave[0] ? `${i18n.formatDate(myPendingLeave[0].startDate)} → ${i18n.formatDate(myPendingLeave[0].endDate)}` : this.t('none', 'Aucun'), action: `window.app.navigate('portal')` });
    if (this.can('leaves', 'view')) cards.push({ icon: 'inbox', label: this.t('leaveApprovals', 'Demandes de congé à traiter'), value: approvals.length, sub: this.t('reviewInLeaves', 'Consulter le module Congés'), action: `window.app.navigate('leaves')` });
    if (this.can('hr', 'view')) {
      const active = (this.state.data.employees || []).filter((employee) => employee.status === 'active').length;
      cards.push({ icon: 'users-round', label: this.t('activeHeadcount', 'Effectif actif'), value: active, sub: this.t('hrKpi', 'Indicateur Ressources Humaines'), action: `window.app.navigate('hr')` });
    }
    if (this.can('sales', 'view') || this.can('reports', 'view')) {
      const today = new Date().toISOString().slice(0, 10);
      const orders = this.scopedDocs(this.state.data.orders || []);
      const todayOrders = orders.filter((order) => String(order.createdAt).slice(0, 10) === today && order.documentType !== 'quote').length;
      cards.push({ icon: 'shopping-cart', label: this.t('ordersToday', 'Commandes du jour'), value: todayOrders, sub: this.t('salesKpi', 'Indicateur commercial'), action: `window.app.navigate('sales')` });
    }
    if (this.can('inventory', 'view')) {
      const products = this.state.data.products || [];
      const low = products.filter((product) => Number(product.stock) <= Number(product.minimumStock)).length;
      cards.push({ icon: 'layers-3', label: this.t('lowStockAlerts', 'Alertes stock faible'), value: low, sub: this.t('inventoryKpi', 'Indicateur stock'), action: `window.app.navigate('inventory')` });
    }
    return `<section class="sari-tile p-5"><div class="flex justify-between items-center mb-4"><div><h3 class="font-extrabold text-base flex gap-2"><i data-lucide="layout-dashboard" class="text-sari-blue"></i>${this.t('myWorkspace', 'Mon espace de travail')}</h3>
      <p class="text-xs text-slate-500">${this.t('myWorkspaceHelp', 'Vos tâches, vos éléments en attente et vos indicateurs personnels — synthèse propre à votre rôle.')}</p></div>
      <span class="sari-badge">${SariUtils.escapeHtml(i18n.getRoleName(window.auth?.currentRole || 'readonly'))}</span></div>
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">${cards.map((card) => `<button onclick="${card.action}" class="p-4 rounded-xl border text-left hover:border-sari-blue bg-white dark:bg-slate-800/60 transition"><div class="flex justify-between items-start"><span class="w-9 h-9 rounded-lg grid place-items-center bg-sari-blue/10 text-sari-blue"><i data-lucide="${card.icon}" class="w-4 h-4"></i></span><b class="text-2xl font-mono-tech">${card.value}</b></div><p class="text-[11px] font-bold text-slate-600 dark:text-slate-300 mt-2">${card.label}</p><small class="text-[10px] text-slate-400">${card.sub}</small></button>`).join('')}</div></section>`;
  },

  alertHtml() {
    const alerts = [];
    if (this.can('inventory', 'view')) {
      const products = this.state.data.products || [];
      const now = new Date(); const in30 = new Date(now.getTime() + 30 * 86400000);
      const nearExpiry = products.filter((product) => product.expirationDate && new Date(product.expirationDate) <= in30 && new Date(product.expirationDate) >= now).length;
      const lowStock = products.filter((product) => Number(product.stock) <= Number(product.minimumStock)).length;
      if (nearExpiry) alerts.push({ tone: 'amber', icon: 'triangle-alert', title: `${nearExpiry} ${i18n.t('expiringProducts', 'péremptions < 30 jours')}`, text: this.t('expiryAlertText', 'Consommables proches de la date de péremption (traçabilité des lots).'), action: `window.app.navigate('inventory')` });
      if (lowStock) alerts.push({ tone: 'red', icon: 'layers-3', title: `${lowStock} ${i18n.t('lowStockAlerts', 'alertes stock faible')}`, text: this.t('lowStockAlertText', 'Produits sous le seuil minimum de stock.'), action: `window.app.navigate('inventory')` });
    }
    if (this.can('leaves', 'view')) {
      const leaves = this.state.data.leaveRequests || [];
      const today = window.SariCore.leave.isoDate(new Date());
      const awayNow = leaves.filter((record) => ['approved', 'taken'].includes(record.status) && today >= record.startDate && today <= record.endDate).length;
      if (awayNow) alerts.push({ tone: 'blue', icon: 'calendar-clock', title: `${awayNow} ${this.t('onLeaveToday', 'salarié(s) en congé aujourd’hui')}`, text: this.t('leaveTodayAlertText', 'Vérifiez la couverture des équipes et les remplacements.'), action: `window.app.navigate('leaves')` });
    }
    if (this.state.employee) {
      alerts.push({ tone: 'amber', icon: 'list-checks', title: this.t('onboardingCheckTitle', 'Votre parcours d’intégration'), text: this.t('onboardingCheckText', 'Vérifiez dans votre espace collaborateur que le règlement, les CGU, le contrat et la déclaration sont complétés.'), action: `window.app.navigate('portal')` });
    }
    if (!alerts.length) return '';
    return `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">${alerts.map((alert) => `<div class="sari-tile p-4 bg-${alert.tone === 'amber' ? 'sari-amber/10 border-sari-amber' : alert.tone === 'red' ? 'red-500/10 border-red-500' : 'sari-blue/10 border-sari-blue'} flex items-center justify-between border">
      <div class="flex items-center gap-3"><div class="w-10 h-10 rounded flex items-center justify-center text-lg ${alert.tone === 'amber' ? 'bg-sari-amber text-slate-900' : alert.tone === 'red' ? 'bg-red-500 text-white' : 'bg-sari-blue text-white'}"><i data-lucide="${alert.icon}"></i></div>
      <div><h4 class="text-sm font-bold text-slate-900 dark:text-white">${alert.title}</h4><p class="text-xs text-slate-600 dark:text-slate-300">${alert.text}</p></div></div>
      <button onclick="${alert.action}" class="text-xs font-bold underline hover:opacity-80 ${alert.tone === 'amber' ? 'text-sari-amber' : alert.tone === 'red' ? 'text-red-500' : 'text-sari-blue'}">${i18n.t('view', 'Voir')} →</button></div>`).join('')}</div>`;
  },

  kpiTile(label, value, sub, icon, tone = 'blue') {
    const tones = { blue: 'bg-sari-blue/10 text-sari-blue', lime: 'bg-sari-lime/20 text-sari-lime-dark', amber: 'bg-sari-amber/15 text-sari-amber', red: 'bg-red-500/10 text-red-500', green: 'bg-green-500/10 text-green-700' };
    const accents = { blue: '', lime: '', amber: 'amber', red: 'red' };
    return `<div class="sari-tile p-5 relative overflow-hidden"><div class="sari-corner-accent ${accents[tone] || ''}"></div>
      <div class="flex justify-between items-start"><div><p class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">${label}</p>
      <h3 class="text-2xl font-extrabold text-slate-900 dark:text-white mt-2 font-mono-tech">${value}</h3>
      <p class="text-xs font-semibold mt-1 ${tones[tone]}">${sub}</p></div>
      <div class="w-10 h-10 rounded ${tones[tone]} flex items-center justify-center text-xl"><i data-lucide="${icon}"></i></div></div></div>`;
  },
  kpiHtml() {
    const blocks = [];
    if (this.can('inventory', 'view')) {
      const products = this.state.data.products || [];
      let stockValue = 0;
      products.forEach((product) => { stockValue += (Number(product.stock) || 0) * (Number(product.purchasePrice) || 0); });
      const low = products.filter((product) => Number(product.stock) <= Number(product.minimumStock)).length;
      blocks.push(this.kpiTile(i18n.t('totalProducts', 'Total produits'), products.length, this.t('productsSub', 'Équipements & consommables'), 'boxes', 'blue'));
      blocks.push(this.kpiTile(i18n.t('totalStockValue', 'Valeur stock (DZD)'), i18n.formatCurrency(stockValue, 'DZD'), this.t('valuationSub', 'Valuation des dépôts'), 'coins', 'lime'));
      blocks.push(this.kpiTile(i18n.t('lowStockAlerts', 'Alertes stock faible'), low, this.t('lowStockSub', 'Sous le seuil minimum'), 'layers-3', 'red'));
    }
    if (this.can('sales', 'view') || this.can('reports', 'view')) {
      const orders = this.scopedDocs(this.state.data.orders || []);
      const revenue = orders.filter((order) => order.documentType !== 'quote').reduce((sum, order) => sum + (Number(order.total) || 0), 0);
      const receivables = orders.filter((order) => order.documentType !== 'quote' && order.status !== 'paid').reduce((sum, order) => sum + (Number(order.total) || 0), 0);
      blocks.push(this.kpiTile(i18n.t('globalRevenue', 'Chiffre d’affaires global'), i18n.formatCurrency(revenue), this.t('revenueSub', 'Factures & commandes'), 'trending-up', 'blue'));
      blocks.push(this.kpiTile(i18n.t('outstandingReceivables', 'Créances clients'), i18n.formatCurrency(receivables), this.t('receivablesSub', 'En attente de règlement'), 'hourglass', 'amber'));
    }
    if (this.can('importExport', 'view')) {
      const shipments = this.state.data.shipments || [];
      const active = shipments.filter((shipment) => shipment.status === 'inTransit' || shipment.status === 'customsClearance');
      const costs = shipments.reduce((sum, shipment) => sum + (Number(shipment.totalLandedCostDZD) || 0), 0);
      blocks.push(this.kpiTile(i18n.t('activeShipments', 'Expéditions en cours'), active.length, this.t('shipmentsSub', 'Transit & dédouanement'), 'ship', 'amber'));
      blocks.push(this.kpiTile(i18n.t('cumulativeImportCosts', 'Coûts import cumulés'), i18n.formatCurrency(costs), this.t('importCostsSub', 'Achat + douane + fret'), 'anchor', 'lime'));
    }
    if (this.can('tenders', 'view')) {
      const tenders = this.state.data.tenders || [];
      const active = tenders.filter((tender) => ['inPreparation', 'submitted', 'underEvaluation'].includes(tender.status));
      blocks.push(this.kpiTile(i18n.t('activeTenders', 'Appels d’offres actifs'), active.length, this.t('tendersSub', 'CHU & DSP wilayas'), 'file-check', 'blue'));
    }
    if (this.can('hr', 'view') || this.can('leaves', 'view')) {
      const employees = this.state.data.employees || [];
      const leaves = this.state.data.leaveRequests || [];
      blocks.push(this.kpiTile(this.t('activeHeadcount', 'Effectif actif'), employees.filter((employee) => employee.status === 'active').length, this.t('headcountSub', 'Salariés sous contrat'), 'users-round', 'blue'));
      blocks.push(this.kpiTile(this.t('pendingLeaveRequests', 'Demandes de congé en attente'), leaves.filter((record) => record.status === 'submitted').length, this.t('pendingLeaveSub', 'À traiter par le service RH'), 'inbox', 'amber'));
    }
    return blocks.length ? `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">${blocks.join('')}</div>` : `<div class="sari-tile p-5 text-center text-sm text-slate-500"><i data-lucide="shield-check" class="w-8 h-8 text-sari-blue mx-auto mb-2"></i>${this.t('noKpiForRole', 'Votre rôle ne donne accès à aucun indicateur métier : seuls les blocs autorisés apparaissent ici.')}</div>`;
  },

  chartTile(title, badge, canvasId) {
    return `<div class="sari-tile p-5"><div class="flex justify-between items-center mb-4"><h3 class="font-bold text-base text-slate-900 dark:text-white">${title}</h3><span class="sari-badge bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">${badge}</span></div><div class="h-64 relative"><canvas id="${canvasId}"></canvas></div></div>`;
  },
  chartsHtml() {
    const charts = [];
    if (this.can('inventory', 'view')) charts.push(this.chartTile(this.t('stockMovementsChart', 'Mouvements stock (entrées / sorties)'), this.t('last6Months', '6 derniers mois'), 'chart-inventory-movement'));
    if (this.can('sales', 'view') || this.can('reports', 'view')) charts.push(this.chartTile(this.t('monthlySalesChart', 'Évolution du chiffre d’affaires (DZD)'), this.t('algerOranConstantine', 'Alger / Oran / Constantine'), 'chart-monthly-sales'));
    if (this.can('inventory', 'view')) charts.push(this.chartTile(this.t('categoryChart', 'Répartition par catégorie'), this.t('catalogSub', 'Catalogue médical'), 'chart-category-dist'));
    if (this.can('importExport', 'view')) charts.push(this.chartTile(this.t('sourcingChart', 'Sourcing import vs local'), this.t('sourcingSub', 'Comparaison'), 'chart-import-ratio'));
    if (this.can('tenders', 'view')) charts.push(this.chartTile(this.t('tenderPipelineChart', 'Pipeline appels d’offres'), this.t('pipelineSub', 'Gagnés / perdus / en cours'), 'chart-tender-pipeline'));
    if (!charts.length) return '';
    return `<div class="grid grid-cols-1 lg:grid-cols-2 gap-6">${charts.join('')}</div>`;
  },

  listsHtml() {
    const sections = [];
    if (this.can('tenders', 'view')) {
      const tenders = (this.state.data.tenders || []).filter((tender) => ['inPreparation', 'submitted', 'underEvaluation'].includes(tender.status)).sort((a, b) => new Date(a.submissionDeadline) - new Date(b.submissionDeadline)).slice(0, 4);
      sections.push({ title: this.t('activeTendersList', 'Appels d’offres en cours & échéances'), rows: tenders.map((tender) => `<button onclick="window.app.navigate('tenders')" class="flex justify-between items-center p-3 border-b hover:bg-slate-50 dark:hover:bg-slate-800/60 w-full text-left"><div><b class="text-sm">${SariUtils.escapeHtml(tender.tenderReference || tender.referenceCode || tender.id)}</b><p class="text-[11px] text-slate-500">${SariUtils.escapeHtml(tender.title || tender.hospital || '')}</p></div><span class="font-mono-tech text-[11px] text-sari-amber">${i18n.formatDate(tender.submissionDeadline)}</span></button>`) });
    }
    if (this.can('importExport', 'view')) {
      const shipments = (this.state.data.shipments || []).filter((shipment) => shipment.status === 'inTransit' || shipment.status === 'customsClearance').slice(0, 4);
      sections.push({ title: this.t('shipmentsList', 'Expéditions en transit'), rows: shipments.map((shipment) => `<button onclick="window.app.navigate('importExport')" class="flex justify-between items-center p-3 border-b hover:bg-slate-50 dark:hover:bg-slate-800/60 w-full text-left"><div><b class="text-sm">${SariUtils.escapeHtml(shipment.referenceCode || shipment.id)}</b><p class="text-[11px] text-slate-500">${SariUtils.escapeHtml(shipment.supplierName || '')}</p></div><span class="sari-badge text-[9px] bg-sari-amber/15 text-sari-amber">${SariUtils.escapeHtml(shipment.status || '')}</span></button>`) });
    }
    if (this.can('leaves', 'view') || this.can('hr', 'view')) {
      const leaves = (this.state.data.leaveRequests || []);
      const employees = this.state.data.employees || [];
      const today = window.SariCore.leave.isoDate(new Date());
      const upcoming = leaves.filter((record) => ['approved', 'taken'].includes(record.status) && record.endDate >= today).sort((a, b) => String(a.startDate).localeCompare(String(b.startDate))).slice(0, 4);
      sections.push({ title: this.t('upcomingLeavesList', 'Congés à venir'), rows: upcoming.map((record) => `<button onclick="window.app.navigate('leaves')" class="flex justify-between items-center p-3 border-b hover:bg-slate-50 dark:hover:bg-slate-800/60 w-full text-left"><div><b class="text-sm">${SariUtils.escapeHtml(record.employeeName || (employees.find((employee) => employee.id === record.employeeId)?.firstName || record.employeeId))}</b><p class="text-[11px] text-slate-500">${i18n.formatDate(record.startDate)} → ${i18n.formatDate(record.endDate)}</p></div><span class="text-[11px]">${SariUtils.escapeHtml((this.state.data.leaveTypes || []).find((type) => type.id === record.typeId)?.name?.[i18n.currentLang] || (this.state.data.leaveTypes || []).find((type) => type.id === record.typeId)?.name?.fr || '')}</span></button>`) });
    }
    if (!sections.length) return '';
    return `<div class="grid grid-cols-1 lg:grid-cols-3 gap-6">${sections.map((section) => `<div class="sari-tile p-5"><h3 class="font-bold text-base text-slate-900 dark:text-white mb-2">${section.title}</h3>${section.rows.join('') || `<p class="text-xs text-slate-400 p-3">${this.t('nothingHere', 'Rien à afficher pour le moment.')}</p>`}</div>`).join('')}</div>`;
  },

  notificationsHtml() {
    const notifications = (this.state.data.notifications || []).filter((notification) => !notification.targetUserId || notification.targetUserId === window.auth?.currentUser?.id).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5);
    return `<div class="sari-tile p-5"><div class="flex justify-between items-center mb-3"><h3 class="font-bold text-base flex gap-2"><i data-lucide="bell" class="text-sari-blue"></i>${this.t('myNotifications', 'Mes notifications')}</h3>
      <button onclick="window.app.openNotificationsModal()" class="text-xs font-bold text-sari-blue">${this.t('seeAll', 'Tout voir')} →</button></div>
      ${notifications.map((notification) => `<div class="flex gap-3 p-3 border-b last:border-0 items-start"><span class="w-8 h-8 rounded-lg grid place-items-center shrink-0 ${notification.isRead ? 'bg-slate-100 text-slate-400' : 'bg-sari-blue/10 text-sari-blue'}"><i data-lucide="${notification.type === 'message' ? 'message-square' : notification.type === 'contract' ? 'file-signature' : notification.type === 'leave' ? 'calendar-clock' : 'bell'}"></i></span>
      <div class="min-w-0"><b class="text-sm ${notification.isRead ? 'text-slate-500' : ''}">${SariUtils.escapeHtml(notification.titleI18n?.[i18n.currentLang] || notification.titleI18n?.fr || notification.title || '')}</b>
      <p class="text-[11px] text-slate-500 truncate">${SariUtils.escapeHtml(notification.message || '')}</p><time class="text-[9px] text-slate-400">${new Date(notification.createdAt).toLocaleString()}</time></div></div>`).join('') || `<p class="text-xs text-slate-400 p-3">${this.t('noNotifications', 'Aucune notification.')}</p>`}
    </div>`;
  },

  /* ─────────────── Filters (trade register / fiscal year / date range) ─────────────── */
  ensureFilters() {
    if (!this.state.filters) this.state.filters = { register: this.state.appSettings?.selectedTradeRegisterId || 'all', year: 'all', from: '', to: '' };
    return this.state.filters;
  },
  async setFilter(field, value) { this.ensureFilters(); this.state.filters[field] = value; await this.render(); },
  async resetFilters() { this.state.filters = { register: 'all', year: 'all', from: '', to: '' }; await this.render(); },
  docDate(rec) { return String(rec?.documentDate || rec?.date || rec?.createdAt || '').slice(0, 10); },
  effectiveRange() {
    const f = this.ensureFilters();
    if (f.from || f.to) return { from: f.from || '', to: f.to || '' };
    if (f.year && f.year !== 'all') {
      const year = (this.state.data?.fiscalYears || []).find((row) => row.id === f.year);
      if (year) return { from: year.startDate || '', to: year.endDate || '' };
    }
    return { from: '', to: '' };
  },
  rangeLabel() {
    const f = this.ensureFilters();
    const { from, to } = this.effectiveRange();
    if (from || to) return `${from || '…'} → ${to || '…'}`;
    if (f.year && f.year !== 'all') {
      const year = (this.state.data?.fiscalYears || []).find((row) => row.id === f.year);
      if (year) return `${this.t('fiscalYear', 'Exercice')} ${year.code || year.id}`;
    }
    return this.t('allPeriods', 'Toutes périodes');
  },
  rangeFiltered(docs) {
    const { from, to } = this.effectiveRange();
    let rows = [...(docs || [])];
    if (from || to) rows = rows.filter((row) => { const d = this.docDate(row); return d && (!from || d >= from) && (!to || d <= to); });
    return rows;
  },
  scopedDocs(docs) {
    let rows = [...(docs || [])];
    const f = this.ensureFilters();
    if (f.register && f.register !== 'all' && window.SariCore?.commerce?.filterByRegister) {
      rows = window.SariCore.commerce.filterByRegister(rows, this.state.data?.tradeRegisters || [], f.register);
    }
    return this.rangeFiltered(rows);
  },

  filtersHtml() {
    const f = this.ensureFilters();
    const registers = this.state.data?.tradeRegisters || [];
    const years = this.state.data?.fiscalYears || [];
    const registerOptions = [`<option value="all" ${f.register === 'all' ? 'selected' : ''}>${this.t('allRegisters', 'Tous les registres')}</option>`,
      ...registers.map((r) => { const label = [r.registerNumber, r.legalName].filter(Boolean).join(' — ') || r.id; return `<option value="${r.id}" ${f.register === r.id ? 'selected' : ''}>${SariUtils.escapeHtml(label)}</option>`; })].join('');
    const yearOptions = [`<option value="all" ${(!f.year || f.year === 'all') ? 'selected' : ''}>${this.t('allFiscalYears', 'Tous les exercices')}</option>`,
      ...years.map((y) => `<option value="${y.id}" ${f.year === y.id ? 'selected' : ''}>${SariUtils.escapeHtml(y.code || y.id)}${y.status ? ' • ' + SariUtils.escapeHtml(y.status) : ''}</option>`)].join('');
    const activeRegister = f.register && f.register !== 'all' ? registers.find((r) => r.id === f.register) : null;
    return `<section class="sari-tile p-4 dash-anim">
      <div class="flex flex-wrap justify-between items-center gap-3 mb-3">
        <h3 class="font-extrabold text-sm flex items-center gap-2"><i data-lucide="landmark" class="w-4 h-4 text-sari-blue"></i>${this.t('dashboardFilters', 'Filtrer le tableau de bord')}</h3>
        <div class="flex flex-wrap gap-2 items-center">
          <span class="sari-badge bg-sari-blue/10 text-sari-blue">${this.t('period', 'Période')} : ${SariUtils.escapeHtml(this.rangeLabel())}</span>
          ${activeRegister ? `<span class="sari-badge bg-sari-lime/20 text-sari-lime-dark">${SariUtils.escapeHtml(activeRegister.registerNumber || activeRegister.legalName || activeRegister.id)}</span>` : ''}
          <button onclick="DashboardModule.resetFilters()" class="sari-btn px-3 py-1.5 bg-slate-200 dark:bg-slate-700 text-xs"><i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>${this.t('resetFilters', 'Réinitialiser les filtres')}</button>
        </div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <label class="doc-label">${this.t('docTradeRegister', 'Registre de commerce')}
          <select class="doc-input mt-1" onchange="DashboardModule.setFilter('register',this.value)">${registerOptions}</select></label>
        <label class="doc-label">${this.t('fiscalYear', 'Exercice fiscal')}
          <select class="doc-input mt-1" onchange="DashboardModule.setFilter('year',this.value)">${yearOptions}</select></label>
        <label class="doc-label">${this.t('fromDate', 'Du')}
          <input type="date" class="doc-input mt-1" value="${SariUtils.escapeHtml(f.from || '')}" onchange="DashboardModule.setFilter('from',this.value)"></label>
        <label class="doc-label">${this.t('toDate', 'Au')}
          <input type="date" class="doc-input mt-1" value="${SariUtils.escapeHtml(f.to || '')}" onchange="DashboardModule.setFilter('to',this.value)"></label>
      </div>
      <p class="text-[11px] text-slate-400 mt-2">${this.t('filtersHelp', 'Une plage de dates explicite prime sur l’exercice. Sans filtre, la vue est consolidée sur tous les registres et toutes les périodes.')}</p>
    </section>`;
  },

  /* ─────────────── Commercial statistics (sales / purchases / pieces / missions / GED) ─────────────── */
  distBy(docs, keyFn) {
    const map = new Map();
    for (const doc of docs || []) { const key = keyFn(doc); if (!key) continue; map.set(key, (map.get(key) || 0) + 1); }
    return [...map.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  },
  recognizedSales(docs) { return (docs || []).filter((d) => d.documentType !== 'quote'); },
  recognizedPurchases(docs) { return (docs || []).filter((d) => d.documentType !== 'purchase_quote'); },
  monthlyEvolution(salesDocs, purchaseDocs) {
    const keyOf = (d) => this.docDate(d).slice(0, 7);
    const salesRec = this.recognizedSales(salesDocs), purchRec = this.recognizedPurchases(purchaseDocs);
    const months = [...new Set([...salesRec, ...purchRec].map(keyOf).filter((m) => /^\d{4}-\d{2}$/.test(m)))].sort().slice(-6);
    const sumBy = (docs, m) => docs.filter((d) => keyOf(d) === m).reduce((s, d) => s + (Number(d.total) || 0), 0);
    return months.map((month) => ({ month, sales: sumBy(salesRec, month), purchases: sumBy(purchRec, month) }));
  },
  topPartners(docs, field, limit = 5) {
    const map = new Map();
    for (const doc of docs || []) {
      const name = doc[field] || '—';
      const row = map.get(name) || { name, total: 0, count: 0 };
      row.total += Number(doc.total) || 0; row.count++; map.set(name, row);
    }
    return [...map.values()].sort((a, b) => b.total - a.total).slice(0, limit);
  },
  salesTypeLabel(type) {
    return { quote: this.t('quoteDoc', 'Devis vente'), invoice: this.t('salesInvoiceDoc', 'Factures vente'), delivery_note: this.t('docDeliveryNote', 'Bons de livraison'), route_invoice: this.t('docRouteInvoice', 'Factures de route'), order: this.t('salesOrderDoc', 'Commandes vente') }[type] || type || '—';
  },
  purchaseTypeLabel(type) {
    return { purchase_quote: this.t('purchaseQuoteDoc', 'Devis achat'), purchase_order: this.t('purchaseOrderDoc', 'Commandes achat'), goods_receipt: this.t('docReceipt', 'Réceptions'), purchase_invoice: this.t('purchaseInvoiceDoc', 'Factures fournisseur') }[type] || type || '—';
  },
  statusDashLabel(status) {
    return { paid: this.t('statusPaid', 'Payé'), sent: this.t('statusSent', 'Envoyé'), draft: this.t('statusDraft', 'Brouillon'), delivered: this.t('statusDelivered', 'Livré'), received: this.t('statusReceived', 'Réceptionné'), closed: this.t('statusClosed', 'Clôturé'), pending: this.t('statusPending', 'En attente'), cancelled: this.t('statusCancelled', 'Annulé'), approved: this.t('statusApproved', 'Approuvé'), partial: this.t('statusPartial', 'Partiel') }[status] || status || '—';
  },
  missionsStats(tasks) {
    const rows = tasks || [];
    const isDone = (t) => ['done', 'completed'].includes(String(t.stageId || '')) || t.status === 'done' || t.status === 'completed';
    const today = new Date().toISOString().slice(0, 10);
    const stageLabels = { todo: this.t('stageTodo', 'À faire'), doing: this.t('stageDoing', 'En cours'), inprogress: this.t('stageDoing', 'En cours'), in_progress: this.t('stageDoing', 'En cours'), review: this.t('stageReview', 'En revue'), done: this.t('stageDone', 'Terminées'), completed: this.t('stageDone', 'Terminées') };
    const priorityLabels = { urgent: this.t('priorityUrgent', 'Urgente'), high: this.t('priorityHigh', 'Haute'), normal: this.t('priorityNormal', 'Normale'), low: this.t('priorityLow', 'Basse') };
    return {
      total: rows.length,
      open: rows.filter((t) => !isDone(t)).length,
      done: rows.filter(isDone).length,
      overdue: rows.filter((t) => !isDone(t) && t.dueDate && String(t.dueDate).slice(0, 10) < today).length,
      byStage: this.distBy(rows, (t) => stageLabels[String(t.stageId || t.status || '')] || String(t.stageId || t.status || '—')),
      byPriority: this.distBy(rows, (t) => priorityLabels[String(t.priority || 'normal')] || String(t.priority || 'normal'))
    };
  },
  gedStats(documents) {
    const rows = documents || [];
    return {
      total: rows.length,
      totalSize: rows.reduce((s, d) => s + (Number(d.size) || 0), 0),
      byType: this.distBy(rows, (d) => d.documentType || d.virtualType || this.t('gedOtherType', 'Autre')),
      byCategory: this.distBy(rows, (d) => d.category || this.t('gedOtherCategory', 'Autre')),
      recent: [...rows].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).slice(0, 4)
    };
  },
  formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} o`;
    const units = ['Ko', 'Mo', 'Go', 'To'];
    let value = n; let i = -1;
    do { value /= 1024; i++; } while (value >= 1024 && i < units.length - 1);
    return `${value.toFixed(1)} ${units[i]}`;
  },
  dashPalette() { return ['#009cc5', '#c6da34', '#ebb51a', '#8b5cf6', '#f97316', '#ef4444', '#14b8a6', '#64748b']; },
  donutHtml(title, parts, delay = 0, unit) {
    const total = parts.reduce((s, p) => s + p.value, 0);
    const palette = this.dashPalette();
    const tile = (inner) => `<div class="sari-tile p-5 dash-anim" style="animation-delay:${delay}ms"><h3 class="font-bold text-sm text-slate-900 dark:text-white mb-4">${title}</h3>${inner}</div>`;
    if (!total) return tile(`<p class="text-xs text-slate-400 p-3">${this.t('noDataPeriod', 'Aucune donnée sur la période.')}</p>`);
    let acc = 0;
    const segs = parts.map((p, i) => { const start = (acc / total) * 360; acc += p.value; const end = (acc / total) * 360; return `${palette[i % palette.length]} ${start.toFixed(1)}deg ${end.toFixed(1)}deg`; }).join(',');
    const legend = parts.map((p, i) => `<div class="flex items-center gap-2 text-xs py-1 border-b last:border-0 border-slate-100 dark:border-slate-800"><span class="dash-legend-dot" style="background:${palette[i % palette.length]}"></span><span class="flex-1 truncate">${SariUtils.escapeHtml(p.label)}</span><b class="font-mono-tech">${p.value}</b><span class="text-slate-400 w-12 text-right">${Math.round((p.value / total) * 100)}%</span></div>`).join('');
    return tile(`<div class="flex flex-col sm:flex-row items-center gap-5"><div class="dash-donut" style="background:conic-gradient(${segs})"><span><b class="block text-xl font-mono-tech">${total}</b><small class="text-[10px] text-slate-400 uppercase">${unit || this.t('piecesWord', 'pièce(s)')}</small></span></div><div class="flex-1 w-full">${legend}</div></div>`);
  },
  hBarsHtml(title, rows, formatValue, delay = 0) {
    const fmt = formatValue || ((v) => String(v));
    const max = Math.max(1, ...rows.map((r) => r.value));
    const palette = this.dashPalette();
    const inner = rows.length ? rows.map((row, i) => `<div class="mb-3 last:mb-0"><div class="flex justify-between items-baseline gap-2 text-xs mb-1"><span class="font-bold truncate">${SariUtils.escapeHtml(row.label)}</span><span class="font-mono-tech text-slate-500 whitespace-nowrap">${fmt(row.value, row)}</span></div><div class="dash-hbar"><i style="width:${Math.max(2, Math.round((row.value / max) * 100))}%;background:${palette[i % palette.length]};animation-delay:${120 + i * 90}ms"></i></div></div>`).join('') : `<p class="text-xs text-slate-400 p-3">${this.t('noDataPeriod', 'Aucune donnée sur la période.')}</p>`;
    return `<div class="sari-tile p-5 dash-anim" style="animation-delay:${delay}ms"><h3 class="font-bold text-sm text-slate-900 dark:text-white mb-4">${title}</h3>${inner}</div>`;
  },
  dashKpiCard(label, value, format, icon, toneClasses, sub, action, delay = 0) {
    const shown = format === 'currency' ? i18n.formatCurrency(value) : Number(value || 0).toLocaleString(i18n.currentLang === 'ar' ? 'ar-DZ' : 'fr-FR');
    return `<button onclick="${action}" class="sari-tile p-4 dash-card dash-anim text-left w-full" style="animation-delay:${delay}ms"><div class="flex justify-between items-start"><span class="w-9 h-9 rounded-lg grid place-items-center ${toneClasses}"><i data-lucide="${icon}" class="w-4 h-4"></i></span></div><b class="block text-xl font-extrabold font-mono-tech mt-2" data-dash-count="${Number(value) || 0}" data-dash-format="${format}">${shown}</b><p class="text-[11px] font-bold text-slate-600 dark:text-slate-300 mt-1">${label}</p><small class="text-[10px] text-slate-400">${sub}</small></button>`;
  },
  commerceStatsHtml() {
    const canSales = this.can('sales', 'view') || this.can('reports', 'view');
    const canPurchases = this.can('purchases', 'view') || this.can('reports', 'view');
    const canTasks = this.can('tasks', 'view');
    const canGed = this.can('ged', 'view') || this.can('documents', 'view');
    if (!canSales && !canPurchases && !canTasks && !canGed) return '';
    const sales = canSales ? this.scopedDocs(this.state.data.orders || []) : [];
    const purchases = canPurchases ? this.scopedDocs(this.state.data.purchaseDocuments || []) : [];
    const salesRec = this.recognizedSales(sales);
    const purchRec = this.recognizedPurchases(purchases);
    const salesTotal = salesRec.reduce((s, d) => s + (Number(d.total) || 0), 0);
    const purchasesTotal = purchRec.reduce((s, d) => s + (Number(d.total) || 0), 0);
    const missions = canTasks ? this.missionsStats(this.state.data.tasks || []) : null;
    const ged = canGed ? this.gedStats(this.rangeFiltered(this.state.data.documents || [])) : null;
    const blocks = [];
    // KPI cards
    const kpis = [];
    if (canSales) kpis.push(this.dashKpiCard(this.t('revenuePeriod', 'Chiffre d’affaires (période)'), salesTotal, 'currency', 'trending-up', 'bg-sari-blue/10 text-sari-blue', `${salesRec.length} ${this.t('piecesWord', 'pièce(s)')} ${this.t('horsDevis', 'hors devis')}`, `window.app.navigate('sales')`, 0));
    if (canPurchases) kpis.push(this.dashKpiCard(this.t('purchasesPeriod', 'Achats (période)'), purchasesTotal, 'currency', 'shopping-cart', 'bg-sari-amber/15 text-sari-amber', `${purchRec.length} ${this.t('piecesWord', 'pièce(s)')} ${this.t('horsQuote', 'hors devis')}`, `window.app.navigate('purchases')`, 60));
    if (canSales || canPurchases) kpis.push(this.dashKpiCard(this.t('commercialPieces', 'Pièces commerciales'), sales.length + purchases.length, 'int', 'scroll-text', 'bg-purple-500/10 text-purple-600', this.t('salesPurchasesPiecesSub', 'Ventes + achats sur la sélection'), `window.app.navigate('sales')`, 120));
    if (missions) kpis.push(this.dashKpiCard(this.t('openMissions', 'Missions ouvertes'), missions.open, 'int', 'list-checks', missions.overdue ? 'bg-red-500/10 text-red-500' : 'bg-sari-lime/20 text-sari-lime-dark', missions.overdue ? `${missions.overdue} ${this.t('overdueMissions', 'en retard')}` : `${missions.done}/${missions.total} ${this.t('missionsDoneWord', 'terminée(s)')}`, `window.app.navigate('tasks')`, 180));
    if (ged) kpis.push(this.dashKpiCard(this.t('gedFiles', 'Fichiers GED'), ged.total, 'int', 'folder-open', 'bg-sky-500/10 text-sky-600', `${this.t('totalVolume', 'Volume total')} : ${this.formatBytes(ged.totalSize)}`, `window.app.navigate('ged')`, 240));
    if (kpis.length) { const kpiCols = { 1: 'xl:grid-cols-1', 2: 'xl:grid-cols-2', 3: 'xl:grid-cols-3', 4: 'xl:grid-cols-4', 5: 'xl:grid-cols-5' }; blocks.push(`<div class="grid grid-cols-2 sm:grid-cols-3 ${kpiCols[Math.min(5, kpis.length)]} gap-3">${kpis.join('')}</div>`); }
    // Monthly evolution (sales vs purchases)
    if (canSales || canPurchases) {
      const evolution = this.monthlyEvolution(sales, purchases);
      const max = Math.max(1, ...evolution.flatMap((m) => [m.sales, m.purchases]));
      const cols = evolution.length ? evolution.map((m, i) => `<div class="dash-col"><div class="dash-bars">
        ${canSales ? `<span class="dash-bar sales" style="height:${m.sales ? Math.max(3, Math.round((m.sales / max) * 100)) : 0}%;animation-delay:${i * 70}ms" title="${this.t('salesWord', 'Ventes')} ${m.month} : ${SariUtils.escapeHtml(i18n.formatCurrency(m.sales))}"></span>` : ''}
        ${canPurchases ? `<span class="dash-bar purchases" style="height:${m.purchases ? Math.max(3, Math.round((m.purchases / max) * 100)) : 0}%;animation-delay:${i * 70 + 35}ms" title="${this.t('purchasesWord', 'Achats')} ${m.month} : ${SariUtils.escapeHtml(i18n.formatCurrency(m.purchases))}"></span>` : ''}
        </div><small class="text-[10px] text-slate-400 font-mono-tech">${m.month}</small></div>`).join('') : `<p class="text-xs text-slate-400 p-3">${this.t('noDataPeriod', 'Aucune donnée sur la période.')}</p>`;
      blocks.push(`<div class="sari-tile p-5 dash-anim" style="animation-delay:120ms"><div class="flex flex-wrap justify-between items-center gap-2 mb-2"><h3 class="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2"><i data-lucide="trending-up" class="w-4 h-4 text-sari-blue"></i>${this.t('monthlyEvolution', 'Évolution mensuelle — Ventes vs Achats')}</h3><div class="flex gap-3 text-[11px] font-bold">${canSales ? `<span class="flex items-center gap-1"><span class="dash-legend-dot" style="background:#009cc5"></span>${this.t('salesWord', 'Ventes')}</span>` : ''}${canPurchases ? `<span class="flex items-center gap-1"><span class="dash-legend-dot" style="background:#ebb51a"></span>${this.t('purchasesWord', 'Achats')}</span>` : ''}</div></div>${cols}</div>`);
    }
    // Status donuts + pieces by type + tops
    const middle = [];
    if (canSales) middle.push(this.donutHtml(this.t('salesByStatus', 'Ventes par statut'), this.distBy(sales, (d) => this.statusDashLabel(d.status)), 160));
    if (canPurchases) middle.push(this.donutHtml(this.t('purchasesByStatus', 'Achats par statut'), this.distBy(purchases, (d) => this.statusDashLabel(d.status)), 220));
    if (middle.length) blocks.push(`<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">${middle.join('')}</div>`);
    if (canSales || canPurchases) {
      const piecesRows = [
        ...(canSales ? this.distBy(sales, (d) => this.salesTypeLabel(d.documentType)) : []),
        ...(canPurchases ? this.distBy(purchases, (d) => this.purchaseTypeLabel(d.documentType)) : [])
      ].sort((a, b) => b.value - a.value).slice(0, 8);
      const tops = [];
      if (canSales) tops.push(this.hBarsHtml(this.t('topCustomers', 'Top clients'), this.topPartners(salesRec, 'customerName').map((p) => ({ label: p.name, value: p.total, display:`${i18n.formatCurrency(p.total)} • ${p.count}` })), (v, row) => row.display, 260));
      if (canPurchases) tops.push(this.hBarsHtml(this.t('topSuppliers', 'Top fournisseurs'), this.topPartners(purchRec, 'supplierName').map((p) => ({ label: p.name, value: p.total, display:`${i18n.formatCurrency(p.total)} • ${p.count}` })), (v, row) => row.display, 300));
      blocks.push(`<div class="grid grid-cols-1 lg:grid-cols-3 gap-4">${this.hBarsHtml(this.t('piecesByType', 'Pièces commerciales par type'), piecesRows, (v) => `${v}`, 240)}${tops.join('')}</div>`);
    }
    // Missions + GED
    const bottom = [];
    if (missions) {
      const overdueChip = missions.overdue ? `<div class="mt-3 flex items-center gap-2 text-xs font-bold text-red-500 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2"><i data-lucide="triangle-alert" class="w-4 h-4"></i>${missions.overdue} ${this.t('overdueMissions', 'mission(s) en retard')}</div>` : '';
      bottom.push(`<div class="sari-tile p-5 dash-anim" style="animation-delay:320ms"><h3 class="font-bold text-sm text-slate-900 dark:text-white mb-1 flex items-center gap-2"><i data-lucide="list-checks" class="w-4 h-4 text-sari-blue"></i>${this.t('missionsStatsTitle', 'Missions')}</h3><p class="text-[11px] text-slate-400 mb-4">${missions.open} ${this.t('openWord', 'ouverte(s)')} • ${missions.done} ${this.t('missionsDoneWord', 'terminée(s)')} • ${missions.total} ${this.t('totalWord', 'au total')}</p><div class="grid md:grid-cols-2 gap-5"><div>${this.donutHtml(this.t('missionsByStatus', 'Missions par statut'), missions.byStage, 0, this.t('missionsUnit', 'mission(s)')).replace(/^<div class="sari-tile p-5 dash-anim"[^>]*><h3 class="font-bold text-sm text-slate-900 dark:text-white mb-4">([^<]*)<\/h3>/, '<div class="dash-anim"><h4 class="font-bold text-xs uppercase tracking-wide text-slate-500 mb-3">$1</h4>')}</div><div>${this.hBarsHtml(this.t('missionsByPriority', 'Missions par priorité'), missions.byPriority, (v) => `${v}`, 0).replace(/^<div class="sari-tile p-5 dash-anim"[^>]*><h3 class="font-bold text-sm text-slate-900 dark:text-white mb-4">([^<]*)<\/h3>/, '<div class="dash-anim"><h4 class="font-bold text-xs uppercase tracking-wide text-slate-500 mb-3">$1</h4>')}</div></div>${overdueChip}</div>`);
    }
    if (ged) {
      const recent = ged.recent.map((d) => `<button onclick="window.app.navigate('ged')" class="flex justify-between items-center gap-2 w-full text-left py-2 border-b last:border-0 border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded px-1"><span class="text-xs truncate font-bold">${SariUtils.escapeHtml(d.name || d.id)}</span><span class="text-[10px] text-slate-400 whitespace-nowrap">${i18n.formatDate(d.createdAt)}</span></button>`).join('');
      bottom.push(`<div class="sari-tile p-5 dash-anim" style="animation-delay:360ms"><h3 class="font-bold text-sm text-slate-900 dark:text-white mb-1 flex items-center gap-2"><i data-lucide="folder-open" class="w-4 h-4 text-sky-600"></i>${this.t('gedStatsTitle', 'GED — fichiers et documents')}</h3><p class="text-[11px] text-slate-400 mb-4">${ged.total} ${this.t('filesWord', 'fichier(s)')} • ${this.t('totalVolume', 'Volume total')} : <b>${this.formatBytes(ged.totalSize)}</b> • ${ged.byCategory.length} ${this.t('categoriesWord', 'catégorie(s)')}</p>${this.hBarsHtml(this.t('gedFilesByType', 'GED — fichiers par type'), ged.byType.slice(0, 6), (v) => `${v}`, 0).replace(/^<div class="sari-tile p-5 dash-anim"[^>]*><h3 class="font-bold text-sm text-slate-900 dark:text-white mb-4">([^<]*)<\/h3>/, '<div class="dash-anim"><h4 class="font-bold text-xs uppercase tracking-wide text-slate-500 mb-3">$1</h4>')}${recent ? `<div class="mt-4"><p class="text-[11px] font-bold uppercase text-slate-400 mb-1">${this.t('recentFiles', 'Fichiers récents')}</p>${recent}</div>` : ''}</div>`);
    }
    if (bottom.length) blocks.push(`<div class="grid grid-cols-1 xl:grid-cols-2 gap-4">${bottom.join('')}</div>`);
    if (!blocks.length) return '';
    return `<section class="space-y-4"><div class="flex items-center gap-2 dash-anim"><span class="w-9 h-9 rounded-xl grid place-items-center bg-gradient-to-br from-sari-blue to-sari-lime text-white shadow"><i data-lucide="chart-no-axes-combined" class="w-4 h-4"></i></span><div><h2 class="font-extrabold text-lg text-slate-900 dark:text-white">${this.t('commercialStats', 'Statistiques commerciales')}</h2><p class="text-[11px] text-slate-400">${this.rangeLabel()}</p></div></div>${blocks.join('')}</section>`;
  },

  animateCounters() {
    if (typeof document === 'undefined' || !document.querySelectorAll) return;
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.querySelectorAll('[data-dash-count]').forEach((el) => {
      const target = Number(el.dataset.dashCount) || 0;
      const format = (v) => el.dataset.dashFormat === 'currency' ? i18n.formatCurrency(v) : Math.round(v).toLocaleString(i18n.currentLang === 'ar' ? 'ar-DZ' : 'fr-FR');
      if (reduce || typeof requestAnimationFrame === 'undefined') { el.textContent = format(target); return; }
      const start = performance.now(); const duration = 750;
      const step = (now) => { const p = Math.min(1, (now - start) / duration); const eased = 1 - Math.pow(1 - p, 3); el.textContent = format(target * eased); if (p < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  },

  afterRender() {
    this.animateCounters();
    if (window.sariCharts) {
      if (this.can('inventory', 'view')) window.sariCharts.renderInventoryMovement('chart-inventory-movement');
      if (this.can('sales', 'view') || this.can('reports', 'view')) window.sariCharts.renderMonthlySales('chart-monthly-sales');
      if (this.can('inventory', 'view')) window.sariCharts.renderCategoryDistribution('chart-category-dist');
      if (this.can('importExport', 'view')) window.sariCharts.renderImportRatio('chart-import-ratio');
      if (this.can('tenders', 'view')) window.sariCharts.renderTenderPipeline('chart-tender-pipeline');
    }
  },
};
window.DashboardModule = DashboardModule;
export {};
