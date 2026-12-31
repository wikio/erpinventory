/**
 * SARI Système - Notification Center.
 * Dedicated page listing the current user's notifications with filters,
 * importance-based icons/colors, per-item actions (mark read/unread,
 * delete, open the linked module/piece) and permission-aware visibility:
 * a notification linked to a module the current user cannot view is
 * hidden entirely (title, message and link included).
 */

const NotificationsModule = {
  state: { notifications: [], query: '', statusFilter: 'all', importanceFilter: 'all', typeFilter: 'all', moduleFilter: 'all', config: null, showConfig: false, _generating: false },

  SEED_TEXT: {
    'notif-01': { title: { ar: 'تنبيه قرب الانتهاء - المستهلكات', en: 'Near-expiry alert - Consumables' }, message: { ar: 'المنتج [CON-SER-005] محاقن معقمة 5مل (الدفعة LOT-SER-2026-A) ينتهي في أقل من 30 يوماً!', en: 'Product [CON-SER-005] Sterile Syringes 5ml (Lot LOT-SER-2026-A) expires in less than 30 days!' } },
    'notif-02': { title: { ar: 'اقتراب أجل المناقصة', en: 'Tender deadline approaching' }, message: { ar: 'يجب تقديم المناقصة [AO-2026-DSP-04] DSP البليدة قبل 30/08/2026.', en: 'Tender [AO-2026-DSP-04] DSP Blida must be submitted before 30/08/2026.' } },
    'notif-03': { title: { ar: 'شحنة في الجمرك - ميناء الجزائر', en: 'Shipment in customs - Port of Algiers' }, message: { ar: 'وصلت الشحنة [SHIP-2026-002] BioMed Diagnostics إلى الجمرك. وثائق D10 مطلوبة.', en: 'Shipment [SHIP-2026-002] BioMed Diagnostics has arrived in customs. D10 documents required.' } }
  },

  t(key, fallback) { return i18n.t(key, fallback); },
  can(module, action = 'view') { return window.auth ? window.auth.can(module, action) : true; },
  currentUserId() { return window.auth?.currentUser?.id || null; },

  titleOf(n) { const lang = i18n.currentLang; const v = n.titleI18n?.[lang] || (this?.SEED_TEXT || NotificationsModule.SEED_TEXT)[n.id]?.title?.[lang]; if (v && !(lang !== 'fr' && v === (n.title || ''))) return v; return n.titleI18n?.fr || n.title || ''; },
  messageOf(n) { const lang = i18n.currentLang; const v = n.messageI18n?.[lang] || (this?.SEED_TEXT || NotificationsModule.SEED_TEXT)[n.id]?.message?.[lang]; if (v && !(lang !== 'fr' && v === (n.message || ''))) return v; return n.messageI18n?.fr || n.message || ''; },

  /* ─────────────── Linked module / piece resolution ─────────────── */
  resolveTarget(n) {
    const docType = n.documentType || n.recordType || '';
    const entityId = n.documentId || n.recordId || n.entityId || '';
    const byDocumentType = {
      order: 'sales', salesDocument: 'sales', sales_order: 'sales',
      purchaseDocument: 'purchases', purchase_document: 'purchases',
      tender: 'tenders',
      shipment: 'importExport', shipmentImport: 'importExport', shipmentExport: 'importExport',
      taxRecord: 'taxes', g50: 'taxes', fiscalDeclaration: 'taxes',
      employee: 'hr', employmentContract: 'contracts', workCertificate: 'contracts', contract: 'contracts',
      cnasDeclaration: 'cnas', casnosDeclaration: 'casnos', fiscalDeadline: 'taxes', taxRecord: 'taxes',
      cnasDeadline: 'cnas', casnosDeadline: 'casnos', socialDeadline: 'companyMinutes', bilanDeadline: 'taxes',
      product: 'inventory', customer: 'customers', supplier: 'suppliers',
      leaveRequest: 'leaves', payslip: 'payslips', task: 'tasks', document: 'ged', gedDocument: 'ged'
    };
    let module = n.module || n.targetModule || byDocumentType[docType] || null;
    if (!module) {
      const byType = {
        contract: 'contracts', leave: 'leaves', message: 'portal',
        near_expiry: 'inventory', stock: 'inventory', stock_alert: 'inventory',
        tender_deadline: 'tenders', tender: 'tenders', shipment: 'importExport',
        process: 'settings', payment: 'reports', invoice_due: 'sales', invoice_overdue: 'sales', supplier_due: 'purchases',
        payment_due: 'purchases', quote_expiry: 'sales', delivery_unbilled: 'sales', fiscal_deadline: 'taxes',
        cnas_deadline: 'cnas', casnos_deadline: 'casnos', social_deadline: 'companyMinutes', bilan_deadline: 'taxes'
      };
      module = byType[n.type] || null;
    }
    if (!module) return null;
    return { module, entityType: docType || n.type || '', entityId };
  },

  moduleLabel(module) {
    const labels = {
      sales: this.t('salesModuleLabel', 'Ventes'), purchases: this.t('purchasesModuleLabel', 'Achats'),
      inventory: this.t('stockModuleLabel', 'Stock'), tenders: this.t('tendersModuleLabel', 'Appels d’offres'),
      importExport: this.t('importExportModuleLabel', 'Import / Export'), taxes: this.t('taxesModuleLabel', 'Fiscalité'),
      hr: this.t('hrModuleLabel', 'Ressources Humaines'), contracts: this.t('contractsModuleLabel', 'Contrats'),
      leaves: this.t('leavesModuleLabel', 'Congés'), cnas: 'CNAS', casnos: 'CASNOS',
      customers: this.t('customersModuleLabel', 'Clients'), suppliers: this.t('suppliersModuleLabel', 'Fournisseurs'),
      tasks: this.t('tasksModuleLabel', 'Tâches'), ged: 'GED', payslips: this.t('payslipsModuleLabel', 'Paie'),
      portal: this.t('portalModuleLabel', 'Espace collaborateur'), settings: this.t('settingsModuleLabel', 'Paramètres'),
      reports: this.t('reportsModuleLabel', 'Rapports'), dashboard: this.t('dashboardModuleLabel', 'Tableau de bord')
    };
    return labels[module] || module;
  },

  /* ─────────────── Importance (explicit field, else derived) ─────────────── */
  importanceOf(n) {
    const raw = String(n.priority || n.severity || n.level || n.importance || '').trim().toLowerCase();
    if (['critical', 'critique', 'urgent', 'high', 'haute', 'élevée', 'elevee'].includes(raw)) return 'high';
    if (['medium', 'moyenne', 'normal', 'moderate'].includes(raw)) return 'medium';
    if (['low', 'basse', 'info', 'information'].includes(raw)) return 'low';
    if (n.dueDate) { const left = this.daysUntil(n.dueDate); if (left <= 2) return 'high'; if (left <= 7) return 'medium'; }
    if (n.status === 'failed' || ['near_expiry', 'tender_deadline', 'stock_alert', 'alert', 'invoice_overdue'].includes(n.type)) return 'high';
    if (['contract', 'leave', 'shipment', 'payment', 'process', 'invoice_due', 'supplier_due', 'payment_due', 'quote_expiry', 'delivery_unbilled', 'fiscal_deadline', 'cnas_deadline', 'casnos_deadline', 'social_deadline', 'bilan_deadline'].includes(n.type)) return n.channel === 'external' ? 'low' : 'medium';
    return 'low';
  },
  importanceMeta(level) {
    const metas = {
      high: { label: this.t('importanceHigh', 'Importante'), bar: '#ef4444', chip: 'bg-red-500/10 text-red-600 border-red-500/40' },
      medium: { label: this.t('importanceMedium', 'Moyenne'), bar: '#ebb51a', chip: 'bg-sari-amber/15 text-sari-amber border-sari-amber/50' },
      low: { label: this.t('importanceLow', 'Info'), bar: '#009cc5', chip: 'bg-sari-blue/10 text-sari-blue border-sari-blue/30' }
    };
    return metas[level] || metas.low;
  },
  typeIcon(n) {
    const icons = {
      contract: 'file-signature', leave: 'calendar-clock', message: 'message-square',
      near_expiry: 'triangle-alert', tender_deadline: 'file-check', shipment: 'ship',
      stock: 'layers-3', stock_alert: 'layers-3', payment: 'coins', process: 'bell',
      invoice_due: 'receipt-text', invoice_overdue: 'receipt-text', supplier_due: 'coins', payment_due: 'coins',
      quote_expiry: 'file-check', delivery_unbilled: 'truck', fiscal_deadline: 'landmark', bilan_deadline: 'scale',
      cnas_deadline: 'calendar-clock', casnos_deadline: 'calendar-clock', social_deadline: 'scroll-text'
    };
    if (this.importanceOf(n) === 'high' && n.type === 'process') return 'triangle-alert';
    return icons[n.type] || 'bell';
  },
  typeLabel(n) {
    const labels = {
      contract: this.t('notifTypeContract', 'Contrat'), leave: this.t('notifTypeLeave', 'Congé'),
      message: this.t('notifTypeMessage', 'Message'), near_expiry: this.t('notifTypeNearExpiry', 'Péremption proche'),
      tender_deadline: this.t('notifTypeDeadline', 'Échéance AO'), shipment: this.t('notifTypeShipment', 'Expédition'),
      stock: this.t('notifTypeStock', 'Stock'), stock_alert: this.t('notifTypeStock', 'Stock'),
      process: this.t('notifTypeProcess', 'Processus'), payment: this.t('notifTypePayment', 'Paiement'),
      system: this.t('notifTypeSystem', 'Système'), info: this.t('notifTypeInfo', 'Information'),
      invoice_due: this.t('notifTypeInvoiceDue', 'Facture à régler'), invoice_overdue: this.t('notifTypeInvoiceOverdue', 'Facture en retard'),
      supplier_due: this.t('notifTypeSupplierDue', 'Échéance fournisseur'), payment_due: this.t('notifTypePaymentDue', 'Échéance de paiement'),
      quote_expiry: this.t('notifTypeQuoteExpiry', 'Devis expirant'), delivery_unbilled: this.t('notifTypeDeliveryUnbilled', 'Livraison non facturée'),
      fiscal_deadline: this.t('notifTypeFiscalDeadline', 'Échéance fiscale'), bilan_deadline: this.t('notifTypeBilanDeadline', 'Échéance bilan'),
      cnas_deadline: this.t('notifTypeCnasDeadline', 'Échéance CNAS'), casnos_deadline: this.t('notifTypeCasnosDeadline', 'Échéance CASNOS'),
      social_deadline: this.t('notifTypeSocialDeadline', 'Comptes sociaux')
    };
    return labels[n.type] || n.type || this.t('notifTypeInfo', 'Information');
  },

  /* ─────────────── Visibility (rights-aware) ─────────────── */
  visibleNotifications(rows) {
    const mine = (rows || []).filter((n) => !n.targetUserId || n.targetUserId === this.currentUserId());
    return mine.filter((n) => {
      const target = this.resolveTarget(n);
      return !target?.module || this.can(target.module, 'view');
    });
  },
  filteredNotifications() {
    const q = String(this.state.query || '').trim().toLowerCase();
    return this.visibleNotifications(this.state.notifications)
      .filter((n) => {
        if (this.state.statusFilter === 'unread' && n.isRead) return false;
        if (this.state.statusFilter === 'read' && !n.isRead) return false;
        if (this.state.importanceFilter !== 'all' && this.importanceOf(n) !== this.state.importanceFilter) return false;
        if (this.state.typeFilter !== 'all' && (n.type || '') !== this.state.typeFilter) return false;
        if (this.state.moduleFilter !== 'all' && (this.resolveTarget(n)?.module || '') !== this.state.moduleFilter) return false;
        if (q) {
          const hay = `${this.titleOf(n)} ${this.messageOf(n)} ${n.referenceCode || ''} ${n.type || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  },

  /* ─────────────── Actions ─────────────── */
  async markRead(id, value = true, opts = {}) {
    const n = this.state.notifications.find((x) => x.id === id) || await window.sariDB.getById('notifications', id).catch(() => null);
    if (!n) return;
    const updated = { ...n, isRead: Boolean(value), readAt: value ? new Date().toISOString() : null };
    await window.sariDB.save('notifications', updated);
    this.state.notifications = this.state.notifications.map((x) => x.id === id ? updated : x);
    await window.app?.updateNotificationsBadge?.();
    if (!opts.silent) await this.render();
  },
  async markAllRead() {
    const targets = this.visibleNotifications(this.state.notifications).filter((n) => !n.isRead);
    for (const n of targets) {
      const updated = { ...n, isRead: true, readAt: new Date().toISOString() };
      await window.sariDB.save('notifications', updated);
      this.state.notifications = this.state.notifications.map((x) => x.id === n.id ? updated : x);
    }
    await window.app?.updateNotificationsBadge?.();
    window.app?.showToast?.(this.t('allMarkedRead', 'Toutes les notifications ont été marquées comme lues'), 'success');
    await this.render();
  },
  async remove(id) {
    const confirmFn = window.DialogManager?.confirm?.bind(window.DialogManager);
    if (confirmFn && !await confirmFn(this.t('confirmDeleteNotification', 'Supprimer cette notification ?'))) return;
    await window.sariDB.delete('notifications', id);
    this.state.notifications = this.state.notifications.filter((x) => x.id !== id);
    await window.app?.updateNotificationsBadge?.();
    await this.render();
  },
  async openTarget(id) {
    const n = this.state.notifications.find((x) => x.id === id) || await window.sariDB.getById('notifications', id).catch(() => null);
    if (!n) return;
    if (!n.isRead) await this.markRead(id, true, { silent: true });
    const target = this.resolveTarget(n);
    if (!target?.module) { window.app?.showToast?.(this.t('noLinkedModule', 'Aucun module lié à cette notification.'), 'warning'); return; }
    if (!this.can(target.module, 'view')) { window.app?.showToast?.(this.t('noAccessModule', 'Accès non autorisé à ce module.'), 'error'); return; }
    await window.app.navigate(target.module);
    const detailTypes = { order: 'order', salesDocument: 'order', sales_order: 'order', purchaseDocument: 'purchaseDocument', purchase_document: 'purchaseDocument' };
    const detailType = detailTypes[n.documentType || n.recordType || ''];
    const entityId = n.documentId || n.recordId || n.entityId || '';
    if (detailType && entityId && window.DocumentDetailModule?.open) {
      try { await window.DocumentDetailModule.open(detailType, entityId); } catch (error) { /* module page already open */ }
    }
  },
  setFilter(field, value) { this.state[field] = value; return this.render(); },
  setQuery(value) { this.state.query = value; return this.render(); },

  /* ─────────────── Rendering ─────────────── */
  async render(containerId = 'sari-main-view') {
    const container = document.getElementById(containerId);
    if (!container) return;
    await this.loadConfig().catch(() => this.state.config || this.defaultConfig());
    await this.generateAlerts().catch(() => 0);
    this.state.notifications = await window.sariDB.getAll('notifications');
    const visible = this.visibleNotifications(this.state.notifications);
    const unread = visible.filter((n) => !n.isRead);
    const importantUnread = unread.filter((n) => this.importanceOf(n) === 'high');
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
    const thisWeek = visible.filter((n) => String(n.createdAt || '') >= weekAgo).length;
    const types = [...new Set(visible.map((n) => n.type).filter(Boolean))].sort();
    const modules = [...new Set(visible.map((n) => this.resolveTarget(n)?.module).filter(Boolean))].sort();
    const rows = this.filteredNotifications();
    const statChip = (label, value, tone, delay) => `<div class="sari-tile p-4 dash-card dash-anim" style="animation-delay:${delay}ms"><b class="block text-2xl font-extrabold font-mono-tech ${tone}">${value}</b><p class="text-[11px] font-bold text-slate-500 uppercase tracking-wide mt-1">${label}</p></div>`;
    const selectOptions = (values, current, allLabel, labelFn) => [`<option value="all" ${current === 'all' ? 'selected' : ''}>${allLabel}</option>`, ...values.map((v) => `<option value="${SariUtils.escapeHtml(v)}" ${current === v ? 'selected' : ''}>${SariUtils.escapeHtml(labelFn ? labelFn(v) : v)}</option>`)].join('');
    container.innerHTML = `
    <div class="space-y-5">
      <section class="sari-tile p-5 sari-grid-pattern flex flex-col md:flex-row justify-between gap-4 dash-anim">
        <div>
          <span class="sari-badge bg-sari-blue/10 text-sari-blue">${this.t('notificationCenterBadge', 'Notifications')}</span>
          <h2 class="text-2xl font-extrabold mt-2 flex gap-2 items-center"><i data-lucide="bell" class="text-sari-blue"></i>${i18n.t('notificationsCenter', 'Centre de notifications')}</h2>
          <p class="text-sm text-slate-500">${this.t('notificationsCenterSub', 'Toutes vos notifications, filtrées selon vos droits d’accès.')}</p>
        </div>
        <div class="flex flex-wrap gap-2 items-start">
          <button onclick="NotificationsModule.setFilter('showConfig',!NotificationsModule.state.showConfig)" class="sari-btn px-4 py-2 bg-sari-amber text-slate-900 text-xs"><i data-lucide="settings-2" class="w-4 h-4"></i>${this.t('alertConfigWord', 'Configuration des alertes')}</button>
          <button onclick="NotificationsModule.generateAlerts().then(()=>NotificationsModule.render())" class="sari-btn px-4 py-2 bg-slate-800 text-white text-xs"><i data-lucide="bell-ring" class="w-4 h-4"></i>${this.t('generateAlertsWord', 'Générer les alertes')}</button>
          <button onclick="NotificationsModule.markAllRead()" class="sari-btn px-4 py-2 bg-sari-blue text-white text-xs ${unread.length ? '' : 'opacity-50 pointer-events-none'}" ${unread.length ? '' : 'disabled'}><i data-lucide="check-check" class="w-4 h-4"></i>${this.t('markAllRead', 'Tout marquer comme lu')}</button>
          <button onclick="NotificationsModule.render()" class="sari-btn px-4 py-2 bg-slate-200 dark:bg-slate-700 text-xs"><i data-lucide="rotate-ccw" class="w-4 h-4"></i>${this.t('refreshWord', 'Actualiser')}</button>
        </div>
      </section>

      <section class="grid grid-cols-2 xl:grid-cols-4 gap-3">
        ${statChip(this.t('totalWord', 'Total'), visible.length, 'text-slate-900 dark:text-white', 0)}
        ${statChip(this.t('unreadWord', 'Non lues'), unread.length, 'text-sari-blue', 60)}
        ${statChip(this.t('importantWord', 'Importantes non lues'), importantUnread.length, 'text-red-500', 120)}
        ${statChip(this.t('thisWeekWord', 'Cette semaine'), thisWeek, 'text-sari-lime-dark', 180)}
      </section>

      <section class="sari-tile p-4 dash-anim" style="animation-delay:120ms">
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
          <div class="relative self-start w-full notif-search-wrap">
            <input id="notif-search" value="${SariUtils.escapeHtml(this.state.query)}" oninput="NotificationsModule.state.query=this.value" onkeydown="if(event.key==='Enter')NotificationsModule.render()" class="doc-input pe-12" placeholder="${this.t('searchNotification', 'Rechercher une notification…')}">
            <button onclick="NotificationsModule.render()" class="sari-search-submit" title="${this.t('searchWord', 'Rechercher')}"><i data-lucide="search" class="w-4 h-4"></i></button>
          </div>
          <label class="doc-label">${this.t('statusWord', 'Statut')}
            <select class="doc-input mt-1" onchange="NotificationsModule.setFilter('statusFilter',this.value)">
              <option value="all" ${this.state.statusFilter === 'all' ? 'selected' : ''}>${this.t('allWord', 'Toutes')}</option>
              <option value="unread" ${this.state.statusFilter === 'unread' ? 'selected' : ''}>${this.t('unreadWord', 'Non lues')}</option>
              <option value="read" ${this.state.statusFilter === 'read' ? 'selected' : ''}>${this.t('readWord', 'Lues')}</option>
            </select></label>
          <label class="doc-label">${this.t('importanceWord', 'Importance')}
            <select class="doc-input mt-1" onchange="NotificationsModule.setFilter('importanceFilter',this.value)">
              <option value="all" ${this.state.importanceFilter === 'all' ? 'selected' : ''}>${this.t('allImportances', 'Toutes les importances')}</option>
              <option value="high" ${this.state.importanceFilter === 'high' ? 'selected' : ''}>${this.t('importanceHigh', 'Importante')}</option>
              <option value="medium" ${this.state.importanceFilter === 'medium' ? 'selected' : ''}>${this.t('importanceMedium', 'Moyenne')}</option>
              <option value="low" ${this.state.importanceFilter === 'low' ? 'selected' : ''}>${this.t('importanceLow', 'Info')}</option>
            </select></label>
          <label class="doc-label">${this.t('typeWord', 'Type')}
            <select class="doc-input mt-1" onchange="NotificationsModule.setFilter('typeFilter',this.value)">${selectOptions(types, this.state.typeFilter, this.t('allTypes', 'Tous les types'), (v) => this.typeLabel({ type: v }))}</select></label>
          <label class="doc-label">${this.t('linkedModuleWord', 'Module lié')}
            <select class="doc-input mt-1" onchange="NotificationsModule.setFilter('moduleFilter',this.value)">${selectOptions(modules, this.state.moduleFilter, this.t('allLinkedModules', 'Tous les modules liés'), (v) => this.moduleLabel(v))}</select></label>
        </div>
      </section>

      ${this.state.showConfig ? this.configHtml() : ''}

      <section class="space-y-3">
        ${rows.length ? rows.map((n, index) => this.itemHtml(n, index)).join('') : `<div class="sari-tile p-8 text-center text-slate-400 dash-anim"><i data-lucide="bell-off" class="w-8 h-8 mx-auto mb-2"></i>${this.t('noNotificationFiltered', 'Aucune notification pour ces filtres.')}</div>`}
      </section>
    </div>`;
    window.SariIcons?.hydrate();
  },

  itemHtml(n, index = 0) {
    const level = this.importanceOf(n);
    const meta = this.importanceMeta(level);
    const target = this.resolveTarget(n);
    const canOpen = Boolean(target?.module && this.can(target.module, 'view'));
    const iconChip = this.typeIcon(n);
    const failed = n.status === 'failed';
    return `<article class="sari-tile p-4 dash-anim ${n.isRead ? 'opacity-75' : ''}" style="animation-delay:${Math.min(index, 10) * 50}ms;border-left:4px solid ${meta.bar}">
      <div class="flex items-start gap-3">
        <span class="relative w-11 h-11 rounded-xl grid place-items-center shrink-0 border ${meta.chip}"><i data-lucide="${iconChip}" class="w-5 h-5"></i>${n.isRead ? '' : '<span class="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-sari-blue border-2 border-white dark:border-slate-900"></span>'}</span>
        <div class="flex-1 min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <b class="text-sm ${n.isRead ? 'text-slate-600 dark:text-slate-300 font-semibold' : 'text-slate-900 dark:text-white'}">${SariUtils.escapeHtml(this.titleOf(n))}</b>
            <span class="sari-badge text-[9px] border ${meta.chip}">${meta.label}</span>
            <span class="sari-badge text-[9px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">${SariUtils.escapeHtml(this.typeLabel(n))}</span>
            ${n.referenceCode ? `<span class="sari-badge text-[9px] bg-sari-blue/10 text-sari-blue font-mono-tech">${SariUtils.escapeHtml(n.referenceCode)}</span>` : ''}
            ${failed ? `<span class="sari-badge text-[9px] bg-red-500/10 text-red-600 border border-red-500/40">${this.t('sendFailed', 'Échec d’envoi')}</span>` : ''}
            <span class="text-[10px] text-slate-400 ml-auto whitespace-nowrap">${i18n.formatDate(n.createdAt)}</span>
          </div>
          ${this.messageOf(n) ? `<p class="text-sm text-slate-600 dark:text-slate-300 mt-1 whitespace-pre-wrap">${SariUtils.escapeHtml(this.messageOf(n))}</p>` : ''}
          <div class="flex flex-wrap items-center gap-2 mt-3">
            ${target?.module ? `<span class="text-[11px] text-slate-400 flex items-center gap-1"><i data-lucide="layout-dashboard" class="w-3.5 h-3.5"></i>${SariUtils.escapeHtml(this.moduleLabel(target.module))}${target.entityId ? ' • <span class="font-mono-tech">' + SariUtils.escapeHtml(target.entityId) + '</span>' : ''}</span>` : ''}
            <span class="flex flex-wrap gap-1.5 ml-auto">
              ${canOpen ? `<button onclick="NotificationsModule.openTarget('${n.id}')" class="doc-action !bg-sari-blue !text-white border-0"><i data-lucide="arrow-up-right" class="w-3.5 h-3.5"></i>${this.t('openWord', 'Ouvrir')}</button>` : ''}
              <button onclick="NotificationsModule.markRead('${n.id}',${n.isRead ? 'false' : 'true'})" class="doc-action" title="${n.isRead ? this.t('markUnread', 'Marquer comme non lue') : this.t('markRead', 'Marquer comme lue')}"><i data-lucide="${n.isRead ? 'mail' : 'mail-open'}" class="w-3.5 h-3.5"></i>${n.isRead ? this.t('markUnreadShort', 'Non lue') : this.t('markReadShort', 'Lue')}</button>
              <button onclick="NotificationsModule.remove('${n.id}')" class="doc-action !text-red-500" title="${this.t('deleteWord', 'Supprimer')}"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
            </span>
          </div>
        </div>
      </div>
    </article>`;
  },

  configHtml() {
    const cfg = this.state.config || this.defaultConfig();
    const toggle = (key, label) => `<label class="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" id="cfg-on-${key}" ${cfg.alerts[key] ? 'checked' : ''} class="w-4 h-4 accent-[#009cc5]">${label}</label>`;
    const lead = (key, label) => `<label class="doc-label">${label}<input type="number" min="0" max="365" id="cfg-lead-${key}" value="${cfg.leadDays[key] ?? ''}" class="doc-input mt-1"></label>`;
    const md = (id, label, value, help) => `<label class="doc-label">${label}<input type="text" placeholder="MM-DD" id="${id}" value="${SariUtils.escapeHtml(value || '')}" class="doc-input mt-1 font-mono-tech">${help ? `<span class="field-helper">${help}</span>` : ''}</label>`;
    return `<section class="sari-tile p-5 dash-anim">
      <div class="flex flex-wrap items-center gap-2 justify-between">
        <h3 class="font-extrabold flex items-center gap-2"><i data-lucide="settings-2" class="text-sari-blue"></i>${this.t('alertConfigTitle', 'Configuration des alertes et délais')}</h3>
        <span class="sari-badge bg-sari-blue/10 text-sari-blue">${this.t('officialDeadlinesWord', 'Délais officiels DZ par défaut')}</span>
      </div>
      <p class="text-sm text-slate-500 mt-1">${this.t('alertConfigSub', 'Les dates par défaut suivent le calendrier officiel algérien (DGI, CNAS, CASNOS, Code de commerce). Vous pouvez les ajuster : les alertes seront régénérées immédiatement, sans doublon.')}</p>
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-5 mt-4">
        <div>
          <label class="doc-label">${this.t('taxRegimeWord', 'Régime fiscal')}
            <select id="cfg-regime" class="doc-input mt-1">
              <option value="reel" ${cfg.taxRegime === 'reel' ? 'selected' : ''}>${this.t('regimeReel', 'Bénéfice réel')}</option>
              <option value="reel_simplifie" ${cfg.taxRegime === 'reel_simplifie' ? 'selected' : ''}>${this.t('regimeReelSimplifie', 'Réel simplifié (professions non commerciales)')}</option>
              <option value="forfaitaire" ${cfg.taxRegime === 'forfaitaire' ? 'selected' : ''}>${this.t('regimeForfaitaire', 'Forfaitaire (IFU)')}</option>
            </select>
            <span class="field-helper">${this.t('regimeHelp', 'Réel : G50 mensuelle le 20 + acomptes IBS + bilan/solde au 30/04. Forfaitaire : IFU G12 au 30/06, tranches sept./déc., définitive au 20/01.')}</span></label>
          <h4 class="font-bold text-sm mt-4 mb-2">${this.t('alertCategoriesWord', 'Catégories d’alertes')}</h4>
          <div class="space-y-2">
            ${toggle('customerInvoices', this.t('cfgCustomerInvoices', 'Factures clients (échéances / retards)'))}
            ${toggle('supplierInvoices', this.t('cfgSupplierInvoices', 'Factures fournisseurs à payer'))}
            ${toggle('quotes', this.t('cfgQuotes', 'Devis expirants (vente & achat)'))}
            ${toggle('deliveryUnbilled', this.t('cfgDeliveryUnbilled', 'Bons de livraison non facturés'))}
            ${toggle('tenders', this.t('cfgTenders', 'Échéances appels d’offres'))}
            ${toggle('stockExpiry', this.t('cfgStockExpiry', 'Péremption des lots'))}
            ${toggle('fiscal', this.t('cfgFiscal', 'Échéances fiscales (G50, IBS, IFU, bilan)'))}
            ${toggle('cnas', this.t('cfgCnas', 'Échéances CNAS (DAS, cotisations)'))}
            ${toggle('casnos', this.t('cfgCasnos', 'Échéances CASNOS (assiette, cotisation)'))}
            ${toggle('socialAccounts', this.t('cfgSocial', 'Comptes sociaux (AG, dépôt CNRC)'))}
          </div>
        </div>
        <div>
          <h4 class="font-bold text-sm mb-2">${this.t('leadDaysWord', 'Délai d’alerte (jours avant échéance)')}</h4>
          <div class="grid grid-cols-2 gap-3">
            ${lead('customerInvoice', this.t('cfgLeadCustomer', 'Facture client'))}
            ${lead('supplierInvoice', this.t('cfgLeadSupplier', 'Facture fournisseur'))}
            ${lead('quote', this.t('cfgLeadQuote', 'Devis'))}
            ${lead('deliveryUnbilled', this.t('cfgLeadDelivery', 'Livraison non facturée (âge min.)'))}
            ${lead('tender', this.t('cfgLeadTender', 'Appel d’offres'))}
            ${lead('stockExpiry', this.t('cfgLeadStock', 'Péremption lot'))}
            ${lead('fiscal', this.t('cfgLeadFiscal', 'Fiscalité'))}
            ${lead('cnas', this.t('cfgLeadCnas', 'CNAS'))}
            ${lead('casnos', this.t('cfgLeadCasnos', 'CASNOS'))}
            ${lead('social', this.t('cfgLeadSocial', 'Comptes sociaux'))}
          </div>
          <div class="grid grid-cols-2 gap-3 mt-3">
            <label class="doc-label">${this.t('cfgG50Day', 'G50 — jour du mois')}
              <input type="number" min="1" max="28" id="cfg-g50-day" value="${cfg.fiscalDates.g50Day}" class="doc-input mt-1">
              <span class="field-helper">${this.t('cfgG50Help', 'Officiel : le 20 du mois suivant (art. 76 CTCA) ; réel simplifié : 20 du mois suivant le trimestre (art. 78 bis).')}</span></label>
            <label class="doc-label">${this.t('cfgCnasDays', 'CNAS cotisations — jours après le mois')}
              <input type="number" min="1" max="60" id="cfg-cnas-days" value="${cfg.cnasDates.monthlyDueDays}" class="doc-input mt-1">
              <span class="field-helper">${this.t('cfgCnasDaysHelp', 'Officiel : dans les 30 jours suivant le mois (≥10 salariés ; sinon trimestriel, décr. 15-236).')}</span></label>
            <label class="doc-label">${this.t('cfgCnrcMonths', 'Dépôt CNRC — mois après l’AG')}
              <input type="number" min="1" max="6" id="cfg-social-cnrc" value="${cfg.socialDates.cnrcDepositMonths}" class="doc-input mt-1">
              <span class="field-helper">${this.t('cfgCnrcHelp', 'Officiel : dans le mois suivant l’adoption (art. 717 al. 3, Code de commerce).')}</span></label>
          </div>
        </div>
        <div>
          <h4 class="font-bold text-sm mb-2">${this.t('officialDatesWord', 'Dates limites officielles (MM-DD)')}</h4>
          <div class="grid grid-cols-2 gap-3">
            ${md('cfg-ibs1', this.t('cfgIbs1', '1er acompte IBS'), cfg.fiscalDates.ibs1, '20/03')}
            ${md('cfg-ibs2', this.t('cfgIbs2', '2e acompte IBS'), cfg.fiscalDates.ibs2, '20/06')}
            ${md('cfg-ibs3', this.t('cfgIbs3', '3e acompte IBS'), cfg.fiscalDates.ibs3, '20/10–20/11 → 20/11')}
            ${md('cfg-bilan', this.t('cfgBilan', 'Bilan + solde IBS'), cfg.fiscalDates.bilan, '30/04')}
            ${md('cfg-ifu', this.t('cfgIfu', 'IFU G12 prévisionnelle'), cfg.fiscalDates.ifu, '30/06')}
            ${md('cfg-ifu-t1', this.t('cfgIfuT1', 'IFU tranche 1'), cfg.fiscalDates.ifuTranche1, '15/09')}
            ${md('cfg-ifu-t2', this.t('cfgIfuT2', 'IFU tranche 2'), cfg.fiscalDates.ifuTranche2, '15/12')}
            ${md('cfg-ifu-def', this.t('cfgIfuDef', 'IFU définitive G12 bis'), cfg.fiscalDates.ifuDefinitive, '20/01 N+1')}
            ${md('cfg-cnas-das', this.t('cfgCnasDas', 'CNAS DAS annuelle'), cfg.cnasDates.das, '31/01')}
            ${md('cfg-casnos-base', this.t('cfgCasnosBase', 'CASNOS déclaration assiette'), cfg.casnosDates.base, '01/03')}
            ${md('cfg-casnos-pay', this.t('cfgCasnosPay', 'CASNOS cotisation annuelle'), cfg.casnosDates.payment, '30/06')}
            ${md('cfg-social-ag', this.t('cfgSocialAg', 'AG comptes sociaux'), cfg.socialDates.ag, '30/06 (6 mois après clôture)')}
          </div>
        </div>
      </div>
      <div class="flex flex-wrap gap-2 justify-end mt-5">
        <button onclick="NotificationsModule.setFilter('showConfig',false)" class="sari-btn px-4 py-2 bg-slate-200 dark:bg-slate-700 text-xs">${this.t('cancelWord2', 'Fermer')}</button>
        <button onclick="NotificationsModule.saveConfig()" class="sari-btn px-5 py-2 bg-sari-blue text-white text-xs"><i data-lucide="save" class="w-4 h-4"></i>${this.t('saveAlertConfig', 'Enregistrer la configuration')}</button>
      </div>
    </section>`;
  },

  /* ─────────────── Alert configuration (official DZ deadlines) ─────────────── */
  defaultConfig() {
    return {
      taxRegime: 'reel',
      alerts: { customerInvoices: true, supplierInvoices: true, quotes: true, deliveryUnbilled: true, tenders: true, stockExpiry: true, fiscal: true, cnas: true, casnos: true, socialAccounts: true },
      leadDays: { customerInvoice: 7, supplierInvoice: 5, quote: 3, deliveryUnbilled: 15, tender: 7, stockExpiry: 30, fiscal: 10, cnas: 10, casnos: 15, social: 15 },
      fiscalDates: { g50Day: 20, ibs1: '03-20', ibs2: '06-20', ibs3: '11-20', bilan: '04-30', ifu: '06-30', ifuTranche1: '09-15', ifuTranche2: '12-15', ifuDefinitive: '01-20' },
      cnasDates: { das: '01-31', monthlyDueDays: 30 },
      casnosDates: { base: '03-01', payment: '06-30' },
      socialDates: { ag: '06-30', cnrcDepositMonths: 1 }
    };
  },
  mergeConfig(stored) {
    const base = this.defaultConfig(); const cfg = stored || {};
    return { ...base, ...cfg, alerts: { ...base.alerts, ...(cfg.alerts || {}) }, leadDays: { ...base.leadDays, ...(cfg.leadDays || {}) }, fiscalDates: { ...base.fiscalDates, ...(cfg.fiscalDates || {}) }, cnasDates: { ...base.cnasDates, ...(cfg.cnasDates || {}) }, casnosDates: { ...base.casnosDates, ...(cfg.casnosDates || {}) }, socialDates: { ...base.socialDates, ...(cfg.socialDates || {}) } };
  },
  async loadConfig() {
    let stored = null; try { stored = await window.sariDB.getById('settings', 'notification-alert-config'); } catch (e) { /* ignore */ }
    if (!stored?.taxRegime) { try { const appSettings = await window.sariDB.getById('settings', 'app-settings'); if (appSettings?.taxRegime) stored = { ...(stored || {}), taxRegime: appSettings.taxRegime }; } catch (e) { /* ignore */ } }
    this.state.config = this.mergeConfig(stored); return this.state.config;
  },
  cfgValue(id, fallback = '') { const el = document.getElementById(id); return el ? el.value : fallback; },
  cfgChecked(id, fallback = false) { const el = document.getElementById(id); return el ? el.checked : fallback; },
  cfgNumber(id, fallback = 0) { const v = Number(this.cfgValue(id, '')); return Number.isFinite(v) && this.cfgValue(id, '') !== '' ? v : fallback; },
  async saveConfig() {
    const current = this.state.config || this.defaultConfig();
    const next = {
      id: 'notification-alert-config', taxRegime: this.cfgValue('cfg-regime', current.taxRegime),
      alerts: Object.fromEntries(Object.keys(current.alerts).map((k) => [k, this.cfgChecked(`cfg-on-${k}`, current.alerts[k])])),
      leadDays: Object.fromEntries(Object.keys(current.leadDays).map((k) => [k, this.cfgNumber(`cfg-lead-${k}`, current.leadDays[k])])),
      fiscalDates: { g50Day: this.cfgNumber('cfg-g50-day', current.fiscalDates.g50Day), ibs1: this.cfgValue('cfg-ibs1', current.fiscalDates.ibs1), ibs2: this.cfgValue('cfg-ibs2', current.fiscalDates.ibs2), ibs3: this.cfgValue('cfg-ibs3', current.fiscalDates.ibs3), bilan: this.cfgValue('cfg-bilan', current.fiscalDates.bilan), ifu: this.cfgValue('cfg-ifu', current.fiscalDates.ifu), ifuTranche1: this.cfgValue('cfg-ifu-t1', current.fiscalDates.ifuTranche1), ifuTranche2: this.cfgValue('cfg-ifu-t2', current.fiscalDates.ifuTranche2), ifuDefinitive: this.cfgValue('cfg-ifu-def', current.fiscalDates.ifuDefinitive) },
      cnasDates: { das: this.cfgValue('cfg-cnas-das', current.cnasDates.das), monthlyDueDays: this.cfgNumber('cfg-cnas-days', current.cnasDates.monthlyDueDays) },
      casnosDates: { base: this.cfgValue('cfg-casnos-base', current.casnosDates.base), payment: this.cfgValue('cfg-casnos-pay', current.casnosDates.payment) },
      socialDates: { ag: this.cfgValue('cfg-social-ag', current.socialDates.ag), cnrcDepositMonths: this.cfgNumber('cfg-social-cnrc', current.socialDates.cnrcDepositMonths) },
      updatedAt: new Date().toISOString()
    };
    await window.sariDB.save('settings', next);
    try { const appSettings = await window.sariDB.getById('settings', 'app-settings'); if (appSettings) await window.sariDB.save('settings', { ...appSettings, taxRegime: next.taxRegime }); } catch (e) { /* ignore */ }
    this.state.config = this.mergeConfig(next);
    const created = await this.generateAlerts().catch(() => 0);
    window.app?.showToast?.(`${this.t('alertConfigSaved', 'Configuration des alertes enregistrée.')} ${created ? `(${created} ${this.t('newAlertsWord', 'nouvelle(s) alerte(s)')})` : ''}`, 'success');
    await this.render();
  },

  /* ─────────────── Date helpers ─────────────── */
  startOfDay(d) { const x = d instanceof Date ? new Date(d) : new Date(d); x.setHours(0, 0, 0, 0); return x; },
  daysUntil(dateValue, from = new Date()) { const target = this.startOfDay(dateValue); if (Number.isNaN(target.getTime())) return 9999; return Math.round((target - this.startOfDay(from)) / 86400000); },
  isoDate(d) { const x = this.startOfDay(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; },
  addDays(dateValue, days) { const x = this.startOfDay(dateValue); x.setDate(x.getDate() + Number(days || 0)); return this.isoDate(x); },
  addMonths(dateValue, months) { const x = this.startOfDay(dateValue); x.setMonth(x.getMonth() + Number(months || 0)); return this.isoDate(x); },
  monthDayDate(year, monthDay) { const [m, d] = String(monthDay || '').split('-').map(Number); if (!m || !d) return ''; return `${year}-${String(m).padStart(2, '0')}-${String(Math.min(d, 28)).padStart(2, '0')}`; },
  prevMonthPeriod(from = new Date()) { const x = new Date(from.getFullYear(), from.getMonth() - 1, 1); return { year: x.getFullYear(), month: x.getMonth() + 1, period: `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}` }; },
  docDateOf(doc) { return doc?.documentDate || doc?.date || doc?.createdAt || ''; },
  parsePaymentDays(doc, fallback = 30) {
    const raw = String(doc?.paymentTerms || doc?.paymentCondition || '');
    const match = raw.match(/(\d+)\s*(?:jour|jours|يوم|day|days)/i);
    if (match) return Number(match[1]);
    const daysField = Number(doc?.paymentDays || doc?.paymentTermDays || 0);
    return daysField > 0 ? daysField : fallback;
  },
  dueDateOf(doc, fallbackDays = 30) {
    const explicit = doc?.dueDate || doc?.paymentDueDate || doc?.deadline || '';
    if (explicit) return String(explicit).slice(0, 10);
    const base = this.docDateOf(doc); if (!base) return '';
    return this.addDays(base, this.parsePaymentDays(doc, fallbackDays));
  },
  isFiled(rec) { return Boolean(rec?.filingDate) || ['filed', 'submitted', 'paid', 'validated', 'closed', 'approved', 'deposited'].includes(String(rec?.status || '').toLowerCase()); },
  tri(fr, ar, en) { return { fr, ar, en }; },

  /* ─────────────── Alert generation engine ─────────────── */
  async generateAlerts() {
    if (this.state._generating || !window.sariDB) return 0;
    this.state._generating = true;
    try {
      const cfg = this.state.config || await this.loadConfig();
      const now = new Date(); const year = now.getFullYear(); const prevYear = year - 1;
      const load = async (store) => { try { return await window.sariDB.getAll(store) || []; } catch (e) { return []; } };
      const [existing, orders, purchases, tenders, lots, products, taxRecords, cnasDecls, cnasPayments, casnosDecls, casnosPayments, minutes, socialAccounts, customers, suppliers] = await Promise.all(['notifications', 'orders', 'purchaseDocuments', 'tenders', 'productLots', 'products', 'taxRecords', 'cnasDeclarations', 'cnasPayments', 'casnosDeclarations', 'casnosPayments', 'companyMinutes', 'socialAccounts', 'customers', 'suppliers'].map(load));
      const known = new Set(existing.map((n) => n.alertKey).filter(Boolean));
      const created = [];
      const push = async (n) => { if (!n.alertKey || known.has(n.alertKey)) return; known.add(n.alertKey); created.push(n); await window.sariDB.save('notifications', n); };
      const base = (type, alertKey, titleI18n, messageI18n, extra = {}) => ({ id: `notif-alert-${crypto.randomUUID()}`, type, alertKey, title: titleI18n.fr, message: messageI18n.fr, titleI18n, messageI18n, targetUserId: null, isRead: false, createdAt: new Date().toISOString(), ...extra });
      const money = (doc) => { const amount = Number(doc?.totalTTC ?? doc?.grandTotal ?? doc?.total ?? doc?.amountDue ?? 0); return amount > 0 ? ` — ${i18n.formatCurrency(amount, doc?.currency || 'DZD')}` : ''; };
      const dmy = (v) => { const s = String(v || '').slice(0, 10); const [y, m, d] = s.split('-'); return y && m && d ? `${d}/${m}/${y}` : s; };
      const prio = (due) => { const left = this.daysUntil(due, now); return left <= 2 ? 'high' : 'medium'; };
      const custName = (id) => customers.find((c) => c.id === id)?.name || customers.find((c) => c.id === id)?.legalName || '';
      const suppName = (id) => suppliers.find((s2) => s2.id === id)?.name || suppliers.find((s2) => s2.id === id)?.legalName || '';
      const unpaid = (doc) => !['paid', 'closed', 'cancelled', 'canceled', 'void'].includes(String(doc?.status || '').toLowerCase());

      if (cfg.alerts.customerInvoices) {
        for (const o of orders.filter((x) => (x.documentType || '') === 'invoice' && unpaid(x))) {
          const due = this.dueDateOf(o, 30); if (!due || this.daysUntil(due, now) > cfg.leadDays.customerInvoice) continue;
          const ref = o.referenceCode || o.id; const overdue = this.daysUntil(due, now) < 0;
          await push(base(overdue ? 'invoice_overdue' : 'invoice_due', `invoice:customer:${o.id}:${due}`, this.tri(overdue ? 'Facture client en retard' : 'Facture client à régler', overdue ? 'فاتورة زبون متأخرة' : 'فاتورة زبون للسداد', overdue ? 'Overdue customer invoice' : 'Customer invoice due'), this.tri(`${ref}${custName(o.customerId) ? ` — ${custName(o.customerId)}` : ''}${money(o)} — échéance ${dmy(due)} (${overdue ? 'en retard' : `dans ${this.daysUntil(due, now)} j`})`, `${ref}${custName(o.customerId) ? ` — ${custName(o.customerId)}` : ''}${money(o)} — الاستحقاق ${dmy(due)} (${overdue ? 'متأخرة' : `بعد ${this.daysUntil(due, now)} يوم`})`, `${ref}${custName(o.customerId) ? ` — ${custName(o.customerId)}` : ''}${money(o)} — due ${dmy(due)} (${overdue ? 'overdue' : `in ${this.daysUntil(due, now)} d`})`), { priority: prio(due), dueDate: due, module: 'sales', documentType: 'order', documentId: o.id, referenceCode: ref }));
        }
      }
      if (cfg.alerts.supplierInvoices) {
        for (const d of purchases.filter((x) => (x.documentType || '') === 'purchase_invoice' && unpaid(x))) {
          const due = this.dueDateOf(d, 30); if (!due || this.daysUntil(due, now) > cfg.leadDays.supplierInvoice) continue;
          const ref = d.referenceCode || d.id; const overdue = this.daysUntil(due, now) < 0;
          await push(base('supplier_due', `invoice:supplier:${d.id}:${due}`, this.tri(overdue ? 'Facture fournisseur échue' : 'Facture fournisseur à payer', overdue ? 'فاتورة مورد مستحقة' : 'فاتورة مورد للدفع', overdue ? 'Supplier invoice due' : 'Supplier invoice to pay'), this.tri(`${ref}${suppName(d.supplierId) ? ` — ${suppName(d.supplierId)}` : ''}${money(d)} — échéance ${dmy(due)} (${overdue ? 'échue' : `dans ${this.daysUntil(due, now)} j`})`, `${ref}${suppName(d.supplierId) ? ` — ${suppName(d.supplierId)}` : ''}${money(d)} — الاستحقاق ${dmy(due)}`, `${ref}${suppName(d.supplierId) ? ` — ${suppName(d.supplierId)}` : ''}${money(d)} — due ${dmy(due)}`), { priority: prio(due), dueDate: due, module: 'purchases', documentType: 'purchaseDocument', documentId: d.id, referenceCode: ref }));
        }
      }
      if (cfg.alerts.quotes) {
        const quoteDue = (doc) => doc.validUntil || doc.validTo || doc.expiryDate || this.addDays(this.docDateOf(doc), 30);
        for (const o of orders.filter((x) => (x.documentType || '') === 'quote' && ['quoted', 'draft', 'pending', ''].includes(String(x.status || '').toLowerCase()))) {
          const due = String(quoteDue(o)).slice(0, 10); if (!due || this.daysUntil(due, now) > cfg.leadDays.quote) continue;
          const ref = o.referenceCode || o.id;
          await push(base('quote_expiry', `quote:sales:${o.id}:${due}`, this.tri('Devis vente expirant', 'عرض بيع قريب الانتهاء', 'Expiring sales quote'), this.tri(`${ref}${custName(o.customerId) ? ` — ${custName(o.customerId)}` : ''} — validité jusqu’au ${dmy(due)}`, `${ref} — الصلاحية إلى ${dmy(due)}`, `${ref} — valid until ${dmy(due)}`), { priority: prio(due), dueDate: due, module: 'sales', documentType: 'order', documentId: o.id, referenceCode: ref }));
        }
        for (const d of purchases.filter((x) => (x.documentType || '') === 'purchase_quote' && unpaid(x))) {
          const due = String(quoteDue(d)).slice(0, 10); if (!due || this.daysUntil(due, now) > cfg.leadDays.quote) continue;
          const ref = d.referenceCode || d.id;
          await push(base('quote_expiry', `quote:purchase:${d.id}:${due}`, this.tri('Devis fournisseur expirant', 'عرض مورد قريب الانتهاء', 'Expiring supplier quote'), this.tri(`${ref}${suppName(d.supplierId) ? ` — ${suppName(d.supplierId)}` : ''} — validité jusqu’au ${dmy(due)}`, `${ref} — الصلاحية إلى ${dmy(due)}`, `${ref} — valid until ${dmy(due)}`), { priority: prio(due), dueDate: due, module: 'purchases', documentType: 'purchaseDocument', documentId: d.id, referenceCode: ref }));
        }
      }
      if (cfg.alerts.deliveryUnbilled) {
        for (const o of orders.filter((x) => (x.documentType || '') === 'delivery_note' && !['invoiced', 'closed', 'cancelled'].includes(String(x.status || '').toLowerCase()))) {
          const age = -this.daysUntil(this.docDateOf(o), now); if (age < cfg.leadDays.deliveryUnbilled) continue;
          const ref = o.referenceCode || o.id;
          await push(base('delivery_unbilled', `delivery:${o.id}`, this.tri('Bon de livraison non facturé', 'إيصال تسليم غير مفوتر', 'Uninvoiced delivery note'), this.tri(`${ref}${custName(o.customerId) ? ` — ${custName(o.customerId)}` : ''} — livré depuis ${age} j sans facture`, `${ref} — تم التسليم منذ ${age} يوم دون فاتورة`, `${ref} — delivered ${age} d ago, not invoiced`), { priority: 'medium', module: 'sales', documentType: 'order', documentId: o.id, referenceCode: ref }));
        }
      }
      if (cfg.alerts.tenders) {
        for (const t of tenders.filter((x) => x.submissionDeadline && !['awarded', 'won', 'lost', 'cancelled', 'closed'].includes(String(x.status || '').toLowerCase()))) {
          const due = String(t.submissionDeadline).slice(0, 10); if (this.daysUntil(due, now) > cfg.leadDays.tender) continue;
          const ref = t.referenceCode || t.id;
          await push(base('tender_deadline', `tender:${t.id}:${due}`, this.tri('Échéance appel d’offres proche', 'اقتراب أجل المناقصة', 'Tender deadline approaching'), this.tri(`L’appel d’offres ${ref} doit être soumissionné avant le ${dmy(due)}.`, `يجب تقديم المناقصة ${ref} قبل ${dmy(due)}.`, `Tender ${ref} must be submitted before ${dmy(due)}.`), { priority: prio(due), dueDate: due, module: 'tenders', documentType: 'tender', documentId: t.id, referenceCode: ref }));
        }
      }
      if (cfg.alerts.stockExpiry) {
        for (const lot of lots.filter((x) => x.expiryDate)) {
          const due = String(lot.expiryDate).slice(0, 10); if (this.daysUntil(due, now) > cfg.leadDays.stockExpiry) continue;
          const product = products.find((pr) => pr.id === lot.productId);
          const ref = product?.referenceCode || product?.sku || lot.productId || '';
          const overdue = this.daysUntil(due, now) < 0;
          await push(base('near_expiry', `lot:${lot.id}:${due}`, this.tri(overdue ? 'Lot expiré' : 'Péremption proche', overdue ? 'دفعة منتهية' : 'قرب الانتهاء', overdue ? 'Expired lot' : 'Near expiry'), this.tri(`Produit [${ref}] ${product?.name?.fr || product?.name || ''} (Lot ${lot.lotNumber || lot.referenceCode || lot.id}) ${overdue ? `expiré depuis le ${dmy(due)}` : `expire le ${dmy(due)} (dans ${this.daysUntil(due, now)} j)`} !`, `المنتج [${ref}] (الدفعة ${lot.lotNumber || lot.id}) ${overdue ? `منتهٍ منذ ${dmy(due)}` : `ينتهي في ${dmy(due)}`} !`, `Product [${ref}] (Lot ${lot.lotNumber || lot.id}) ${overdue ? `expired on ${dmy(due)}` : `expires on ${dmy(due)}`} !`), { priority: prio(due), dueDate: due, module: 'inventory', documentType: 'product', documentId: lot.productId || '', referenceCode: ref }));
        }
      }

      /* Fiscal deadlines — official DZ calendar, regime-aware */
      if (cfg.alerts.fiscal) {
        const regime = cfg.taxRegime;
        const fiscalPush = async (kind, key, due, titles, messages, extra = {}) => { if (this.daysUntil(due, now) > cfg.leadDays.fiscal) return; await push(base(kind, key, titles, messages, { priority: prio(due), dueDate: due, module: 'taxes', documentType: 'fiscalDeadline', ...extra })); };
        if (regime === 'forfaitaire') {
          const ifuDue = this.monthDayDate(year, cfg.fiscalDates.ifu);
          if (!taxRecords.some((r) => /ifu/i.test(String(r.type || '')) && String(r.period || '').includes(String(year)) && this.isFiled(r))) {
            await fiscalPush('fiscal_deadline', `fiscal:ifu-g12:${year}`, ifuDue, this.tri('IFU — Déclaration G12 prévisionnelle', 'الضريبة الجزافية الوحيدة — التصريح G12 التقديري', 'IFU — G12 forecast declaration'), this.tri(`Déclaration prévisionnelle IFU (G12) au plus tard le ${dmy(ifuDue)} (paiement intégral ou 1ère tranche 50 %).`, `التصريح التقديري للضريبة الجزافية (G12) في أجل أقصاه ${dmy(ifuDue)}.`, `IFU forecast declaration (G12) due by ${dmy(ifuDue)}.`));
          }
          for (const [chip, md] of [['t1', cfg.fiscalDates.ifuTranche1], ['t2', cfg.fiscalDates.ifuTranche2]]) {
            const due = this.monthDayDate(year, md);
            await fiscalPush('fiscal_deadline', `fiscal:ifu-${chip}:${year}`, due, this.tri('IFU — Tranche de paiement', 'الضريبة الجزافية — قسط الدفع', 'IFU — Payment instalment'), this.tri(`Versement de la tranche IFU au plus tard le ${dmy(due)} (1er au 15 du mois).`, `دفع قسط الضريبة الجزافية في أجل أقصاه ${dmy(due)}.`, `IFU instalment due by ${dmy(due)}.`));
          }
          const defDue = this.monthDayDate(year, cfg.fiscalDates.ifuDefinitive);
          await fiscalPush('fiscal_deadline', `fiscal:ifu-def:${prevYear}`, defDue, this.tri('IFU — Déclaration définitive G12 bis', 'الضريبة الجزافية — التصريح النهائي', 'IFU — Final G12 bis declaration'), this.tri(`Déclaration définitive IFU (G12 bis) de ${prevYear} au plus tard le ${dmy(defDue)}.`, `التصريح النهائي للضريبة الجزافية لسنة ${prevYear} في أجل أقصاه ${dmy(defDue)}.`, `Final IFU declaration (G12 bis) for ${prevYear} due by ${dmy(defDue)}.`));
        } else {
          const prev = this.prevMonthPeriod(now);
          const g50Due = `${year}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(Math.min(Number(cfg.fiscalDates.g50Day) || 20, 28)).padStart(2, '0')}`;
          if (regime === 'reel_simplifie') {
            const quarterEndMonth = Math.floor((now.getMonth()) / 3) * 3; // last completed quarter end month index handled by deadline below
            const lastQ = quarterEndMonth === 0 ? { qYear: prevYear, q: 4, months: [10, 11, 12], dueYear: year, dueMonth: 1 } : { qYear: year, q: quarterEndMonth / 3, months: [quarterEndMonth - 2, quarterEndMonth - 1, quarterEndMonth], dueYear: year, dueMonth: quarterEndMonth + 1 };
            const due = `${lastQ.dueYear}-${String(lastQ.dueMonth).padStart(2, '0')}-${String(Math.min(Number(cfg.fiscalDates.g50Day) || 20, 28)).padStart(2, '0')}`;
            const g50Filed = taxRecords.some((r) => r.type === 'G50' && lastQ.months.some((m) => String(r.period || '') === `${lastQ.qYear}-${String(m).padStart(2, '0')}`) && this.isFiled(r));
            if (!g50Filed) await fiscalPush('fiscal_deadline', `fiscal:g50q:${lastQ.qYear}-Q${lastQ.q}`, due, this.tri('G50 trimestrielle (réel simplifié)', 'التصريح G50 الفصلي (النظام المبسط)', 'Quarterly G50 (simplified regime)'), this.tri(`Déclaration G50 du ${lastQ.q}e trimestre ${lastQ.qYear} au plus tard le ${dmy(due)} (20 du mois suivant le trimestre, art. 78 bis CTCA).`, `تصريح G50 للفصل ${lastQ.q} لسنة ${lastQ.qYear} في أجل أقصاه ${dmy(due)}.`, `Q${lastQ.q} ${lastQ.qYear} G50 due by ${dmy(due)}.`));
          } else if (!taxRecords.some((r) => r.type === 'G50' && r.period === prev.period && this.isFiled(r))) {
            await fiscalPush('fiscal_deadline', `fiscal:g50:${prev.period}`, g50Due, this.tri('G50 mensuelle à déposer', 'التصريح الشهري G50', 'Monthly G50 to file'), this.tri(`Déclaration G50 de ${prev.period} au plus tard le ${dmy(g50Due)} (20 du mois suivant, art. 76 CTCA).`, `تصريح G50 لشهر ${prev.period} في أجل أقصاه ${dmy(g50Due)}.`, `G50 for ${prev.period} due by ${dmy(g50Due)}.`));
          }
          if (regime === 'reel' || regime === 'reel_simplifie') {
            for (const [chip, md] of [['ibs1', cfg.fiscalDates.ibs1], ['ibs2', cfg.fiscalDates.ibs2], ['ibs3', cfg.fiscalDates.ibs3]]) {
              const due = this.monthDayDate(year, md);
              const advancePaid = taxRecords.some((r) => r.type === 'G50' && String(r.period || '').slice(5) === due.slice(5, 7) && Number(r.ibsAdvanceAmount || 0) > 0);
              if (!advancePaid) await fiscalPush('fiscal_deadline', `fiscal:${chip}:${year}`, due, this.tri('Acompte IBS à verser', 'قسط مسبق للضريبة على أرباح الشركات', 'IBS instalment due'), this.tri(`Versement de l’acompte IBS au plus tard le ${dmy(due)} (30 % de l’IBS du dernier exercice clos).`, `دفع القسط المسبق للضريبة على الأرباح في أجل أقصاه ${dmy(due)}.`, `IBS instalment due by ${dmy(due)}.`));
            }
            const bilanDue = this.monthDayDate(year, cfg.fiscalDates.bilan);
            if (!taxRecords.some((r) => (r.type === 'BILAN' || r.type === 'IBS') && String(r.period || '').includes(String(prevYear)) && this.isFiled(r))) {
              await fiscalPush('bilan_deadline', `fiscal:bilan:${prevYear}`, bilanDue, this.tri('Bilan fiscal et solde IBS', 'الميزانية الجبائية ورصيد الضريبة على الأرباح', 'Tax balance sheet & IBS balance'), this.tri(`Dépôt du bilan fiscal ${prevYear} et paiement du solde IBS au plus tard le ${dmy(bilanDue)} (art. 151 CIDTA).`, `إيداع الميزانية الجبائية لسنة ${prevYear} ودفع رصيد الضريبة في أجل أقصاه ${dmy(bilanDue)}.`, `Tax balance sheet ${prevYear} & IBS balance due by ${dmy(bilanDue)}.`));
            }
          }
        }
      }

      if (cfg.alerts.cnas) {
        const dasDue = this.monthDayDate(year, cfg.cnasDates.das);
        if (!cnasDecls.some((r) => String(r.period || '').includes(String(prevYear)) && this.isFiled(r))) {
          if (this.daysUntil(dasDue, now) <= cfg.leadDays.cnas) await push(base('cnas_deadline', `cnas:das:${prevYear}`, this.tri('CNAS — Déclaration annuelle des salaires (DAS)', 'الضمان الاجتماعي — التصريح السنوي بالأجور', 'CNAS — Annual wage declaration (DAS)'), this.tri(`DAS ${prevYear} à déposer au plus tard le ${dmy(dasDue)} (30 jours après la fin de l’année civile, loi 83-14 art. 14).`, `التصريح السنوي بالأجور ${prevYear} في أجل أقصاه ${dmy(dasDue)}.`, `DAS ${prevYear} due by ${dmy(dasDue)}.`), { priority: prio(dasDue), dueDate: dasDue, module: 'cnas', documentType: 'cnasDeadline' }));
        }
        const prev = this.prevMonthPeriod(now);
        const cotDue = this.addDays(`${year}-${String(now.getMonth() + 1).padStart(2, '0')}-01`, cfg.cnasDates.monthlyDueDays);
        const cotFiled = cnasDecls.some((r) => String(r.period || '') === prev.period && this.isFiled(r)) || cnasPayments.some((r) => String(r.period || r.paymentDate || '').startsWith(prev.period));
        if (!cotFiled && this.daysUntil(cotDue, now) <= cfg.leadDays.cnas) await push(base('cnas_deadline', `cnas:cotisations:${prev.period}`, this.tri('CNAS — Cotisations du mois', 'الضمان الاجتماعي — اشتراكات الشهر', 'CNAS — Monthly contributions'), this.tri(`Versement des cotisations CNAS de ${prev.period} au plus tard le ${dmy(cotDue)} (dans les 30 jours suivant le mois, décr. 15-236).`, `دفع اشتراكات الضمان الاجتماعي لشهر ${prev.period} في أجل أقصاه ${dmy(cotDue)}.`, `CNAS contributions for ${prev.period} due by ${dmy(cotDue)}.`), { priority: prio(cotDue), dueDate: cotDue, module: 'cnas', documentType: 'cnasDeadline' }));
      }

      if (cfg.alerts.casnos) {
        const baseDue = this.monthDayDate(year, cfg.casnosDates.base);
        if (!casnosDecls.some((r) => String(r.period || '').includes(String(year)) && this.isFiled(r)) && this.daysUntil(baseDue, now) <= cfg.leadDays.casnos) {
          await push(base('casnos_deadline', `casnos:assiette:${year}`, this.tri('CASNOS — Déclaration de l’assiette', 'التقاعد لغير الأجراء — تصريح الوعاء', 'CASNOS — Contribution base declaration'), this.tri(`Déclaration de l’assiette de cotisation ${year} au plus tard le ${dmy(baseDue)}.`, `تصريح وعاء الاشتراك لسنة ${year} في أجل أقصاه ${dmy(baseDue)}.`, `Contribution base declaration ${year} due by ${dmy(baseDue)}.`), { priority: prio(baseDue), dueDate: baseDue, module: 'casnos', documentType: 'casnosDeadline' }));
        }
        const payDue = this.monthDayDate(year, cfg.casnosDates.payment);
        const paidYear = casnosDecls.some((r) => String(r.period || '').includes(String(year)) && (r.status === 'paid' || this.isFiled(r))) || casnosPayments.some((r) => String(r.paymentDate || '').startsWith(String(year)));
        if (!paidYear && this.daysUntil(payDue, now) <= cfg.leadDays.casnos) {
          await push(base('casnos_deadline', `casnos:cotisation:${year}`, this.tri('CASNOS — Cotisation annuelle', 'التقاعد لغير الأجراء — الاشتراك السنوي', 'CASNOS — Annual contribution'), this.tri(`Paiement de la cotisation CASNOS ${year} au plus tard le ${dmy(payDue)}.`, `دفع اشتراك التقاعد لغير الأجراء لسنة ${year} في أجل أقصاه ${dmy(payDue)}.`, `CASNOS contribution ${year} due by ${dmy(payDue)}.`), { priority: prio(payDue), dueDate: payDue, module: 'casnos', documentType: 'casnosDeadline' }));
        }
      }

      if (cfg.alerts.socialAccounts) {
        const agLabel = (m) => `${m.type || ''} ${m.title || ''} ${m.label || ''}`.toLowerCase();
        const agMinute = minutes.filter((m) => m.meetingDate && String(m.meetingDate).startsWith(String(year)) && /ag|assembl|ordinaire|approbation/.test(agLabel(m))).sort((a, b) => String(a.meetingDate).localeCompare(String(b.meetingDate)))[0];
        const agApproved = Boolean(agMinute) || socialAccounts.some((r) => String(r.fiscalYear || r.period || '').includes(String(prevYear)) && ['approved', 'filed', 'deposited', 'validated'].includes(String(r.status || '').toLowerCase()));
        const agDue = this.monthDayDate(year, cfg.socialDates.ag);
        if (!agApproved && this.daysUntil(agDue, now) <= cfg.leadDays.social) {
          await push(base('social_deadline', `social:ag:${prevYear}`, this.tri('Comptes sociaux — Assemblée générale', 'الحسابات الاجتماعية — الجمعية العامة', 'Annual accounts — General meeting'), this.tri(`Approbation des comptes ${prevYear} en assemblée générale au plus tard le ${dmy(agDue)} (dans les 6 mois de la clôture, art. 584-676 C. commerce).`, `المصادقة على حسابات ${prevYear} في الجمعية العامة في أجل أقصاه ${dmy(agDue)}.`, `Approve ${prevYear} accounts at the general meeting by ${dmy(agDue)}.`), { priority: prio(agDue), dueDate: agDue, module: 'companyMinutes', documentType: 'socialDeadline' }));
        }
        if (agMinute) {
          const cnrcDue = this.addMonths(agMinute.meetingDate, cfg.socialDates.cnrcDepositMonths);
          const deposited = socialAccounts.some((r) => String(r.fiscalYear || r.period || '').includes(String(prevYear)) && ['deposited', 'filed'].includes(String(r.status || '').toLowerCase()));
          if (!deposited && this.daysUntil(cnrcDue, now) <= cfg.leadDays.social) {
            await push(base('social_deadline', `social:cnrc:${prevYear}`, this.tri('Comptes sociaux — Dépôt au CNRC', 'الحسابات الاجتماعية — الإيداع لدى السجل التجاري', 'Annual accounts — CNRC filing'), this.tri(`Dépôt des comptes ${prevYear} approuvés au CNRC au plus tard le ${dmy(cnrcDue)} (dans le mois suivant l’AG, art. 717 al. 3).`, `إيداع حسابات ${prevYear} لدى السجل التجاري في أجل أقصاه ${dmy(cnrcDue)}.`, `File ${prevYear} accounts with CNRC by ${dmy(cnrcDue)}.`), { priority: prio(cnrcDue), dueDate: cnrcDue, module: 'companyMinutes', documentType: 'socialDeadline' }));
          }
        }
      }
      return created.length;
    } finally { this.state._generating = false; }
  }

};
window.NotificationsModule = NotificationsModule;

export {};
