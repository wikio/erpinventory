/**
 * SARI Système - Notification Center.
 * Dedicated page listing the current user's notifications with filters,
 * importance-based icons/colors, per-item actions (mark read/unread,
 * delete, open the linked module/piece) and permission-aware visibility:
 * a notification linked to a module the current user cannot view is
 * hidden entirely (title, message and link included).
 */

const NotificationsModule = {
  state: { notifications: [], query: '', statusFilter: 'all', importanceFilter: 'all', typeFilter: 'all', moduleFilter: 'all' },

  t(key, fallback) { return i18n.t(key, fallback); },
  can(module, action = 'view') { return window.auth ? window.auth.can(module, action) : true; },
  currentUserId() { return window.auth?.currentUser?.id || null; },

  titleOf(n) { return n.titleI18n?.[i18n.currentLang] || n.titleI18n?.fr || n.title || ''; },
  messageOf(n) { return n.messageI18n?.[i18n.currentLang] || n.messageI18n?.fr || n.message || ''; },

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
      cnasDeclaration: 'cnas', casnosDeclaration: 'casnos',
      product: 'inventory', customer: 'customers', supplier: 'suppliers',
      leaveRequest: 'leaves', payslip: 'payslips', task: 'tasks', document: 'ged', gedDocument: 'ged'
    };
    let module = n.module || n.targetModule || byDocumentType[docType] || null;
    if (!module) {
      const byType = {
        contract: 'contracts', leave: 'leaves', message: 'portal',
        near_expiry: 'inventory', stock: 'inventory', stock_alert: 'inventory',
        tender_deadline: 'tenders', tender: 'tenders', shipment: 'importExport',
        process: 'settings', payment: 'reports'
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
    if (n.status === 'failed' || ['near_expiry', 'tender_deadline', 'stock_alert', 'alert'].includes(n.type)) return 'high';
    if (['contract', 'leave', 'shipment', 'payment', 'process'].includes(n.type)) return n.channel === 'external' ? 'low' : 'medium';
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
      stock: 'layers-3', stock_alert: 'layers-3', payment: 'coins', process: 'bell'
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
      system: this.t('notifTypeSystem', 'Système'), info: this.t('notifTypeInfo', 'Information')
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
          <div class="relative">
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
  }
};
window.NotificationsModule = NotificationsModule;

export {};
