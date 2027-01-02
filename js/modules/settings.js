/**
 * SARI Système - Global Configuration, Settings, Themes & Database Agnostic Module
 * Manage 4 native Apple-style themes, company contact & fiscal/tax details (NIF/RC),
 * Database switcher (IndexedDB / MySQL / PostgreSQL / MongoDB), and Data Tools (CSV & JSON Backups).
 */

/**
 * Processus produit & commercial configurable (Paramètres → Processus).
 * Modes par étape : 'manual' | 'auto' | 'auto-create-if-absent'.
 * Hooks utilisés par Achats (réception) et Ventes (BL/facture) via window.ProcessConfig.
 */
const ProcessConfig = {
  defaultSteps() {
    const step = (key, fr, ar, en, color) => ({ key, label: { fr, ar, en }, color, enabled: true, mode: 'manual', notifyInternal: false, notifyExternal: false, externalChannel: 'email', externalRecipients: '', externalUrl: '', externalMethod: 'POST', externalBody: '', emailSubject: '', emailBody: '' });
    return [
      step('purchase_quote', 'Devis achat', 'عرض شراء', 'Purchase quote', '#64748B'),
      step('purchase_order', 'Commande achat', 'طلبية شراء', 'Purchase order', '#EBB51A'),
      step('purchase_reception', 'Bon de réception', 'وصل استلام', 'Goods receipt', '#9BB024'),
      step('purchase_invoice', 'Facture achat', 'فاتورة شراء', 'Purchase invoice', '#009CC5'),
      step('sales_quote', 'Devis vente', 'عرض بيع', 'Sales quote', '#64748B'),
      step('sales_order', 'Commande vente', 'طلبية بيع', 'Sales order', '#EBB51A'),
      step('sales_delivery', 'Bon de livraison', 'وصل تسليم', 'Delivery note', '#9BB024'),
      step('sales_invoice', 'Facture vente', 'فاتورة بيع', 'Sales invoice', '#009CC5'),
      step('payment', 'Paiement', 'دفع', 'Payment', '#8B5CF6')
    ];
  },
  defaults() {
    return {
      version: 1,
      stockOnReception: 'auto',
      receptionRequiresLot: false,
      createLotOnReceptionIfAbsent: true,
      stockOnSale: 'auto',
      lotAllocationOnSale: 'none',
      steps: this.defaultSteps()
    };
  },
  normalize(saved = {}) {
    const base = this.defaults();
    const savedSteps = Array.isArray(saved.steps) ? saved.steps : [];
    const defByKey = new Map(base.steps.map(def => [def.key, def]));
    const savedByKey = new Map(savedSteps.filter(item => item && item.key).map(item => [item.key, item]));
    const migrateActions = (def, savedStep) => {
      if (Array.isArray(savedStep?.actions)) return savedStep.actions;
      const actions = [];
      const stockInAuto = (saved.stockOnReception || 'auto') === 'auto';
      const stockSaleAuto = (saved.stockOnSale || 'auto') === 'auto';
      if (def.key === 'purchase_reception') {
        if (stockInAuto) actions.push({ type: 'stock_in', enabled: true, requireLot: Boolean(saved.receptionRequiresLot), createLotIfAbsent: saved.createLotOnReceptionIfAbsent !== false });
        if (savedByKey.get('purchase_invoice')?.mode === 'auto-create-if-absent') actions.push({ type: 'create_document', enabled: true, targetType: 'purchase_invoice' });
      }
      if ((def.key === 'sales_delivery' || def.key === 'sales_invoice') && stockSaleAuto) actions.push({ type: 'stock_out', enabled: true, allocation: saved.lotAllocationOnSale || 'none' });
      if ((def.key === 'sales_invoice' || def.key === 'sales_order') && savedStep?.mode === 'auto-create-if-absent') actions.push({ type: 'create_document', enabled: true, targetType: 'sales_delivery' });
      if (savedStep?.notifyInternal) actions.push({ type: 'notify_internal', enabled: true, messageTemplate: '' });
      if (savedStep?.notifyExternal) {
        if (savedStep.externalChannel === 'webhook') actions.push({ type: 'notify_webhook', enabled: true, urlTemplate: savedStep.externalUrl || savedStep.externalRecipients || '', method: savedStep.externalMethod || 'POST', bodyTemplate: savedStep.externalBody || '' });
        else actions.push({ type: 'notify_email', enabled: true, recipients: savedStep.externalRecipients || '', subjectTemplate: savedStep.emailSubject || '', bodyTemplate: savedStep.emailBody || '' });
      }
      return actions;
    };
    const ordered = savedSteps
      .filter(item => item && defByKey.has(item.key))
      .map(item => { const def = defByKey.get(item.key); return { ...def, ...item, label: item.label || def.label, actions: migrateActions(def, item) }; });
    const missing = base.steps.filter(def => !ordered.some(item => item.key === def.key)).map(def => ({ ...def, actions: migrateActions(def, null) }));
    const extras = savedSteps.filter(item => item && item.key && !defByKey.has(item.key));
    return { ...base, ...saved, steps: [...ordered, ...missing, ...extras] };
  },
  async get() {
    const settings = await sariDB.getById('settings', 'app-settings').catch(() => null) || {};
    return this.normalize(settings.productProcess || {});
  },
  async save(config) {
    const settings = await sariDB.getById('settings', 'app-settings').catch(() => null) || { id: 'app-settings' };
    settings.productProcess = this.normalize(config);
    await sariDB.save('settings', settings);
    return settings.productProcess;
  },
  step(config, key) { return (config.steps || []).find(item => item.key === key) || null; },
  tokenContext(event = {}) {
    const doc = event.document || {};
    return {
      referenceCode: event.referenceCode || doc.referenceCode || doc.id || '',
      documentType: event.documentType || doc.documentType || '',
      documentId: event.documentId || doc.id || '',
      stepKey: event.stepKey || '',
      date: new Date().toISOString(),
      total: doc.total ?? '',
      currency: doc.currency || '',
      supplierName: doc.supplierName || '',
      customerName: doc.customerName || '',
      status: doc.status || '',
      itemsCount: Array.isArray(doc.items) ? doc.items.length : 0
    };
  },
  substitute(template, context) {
    return String(template || '').replace(/\{\{(\w+)\}\}/g, (match, key) => context[key] ?? '');
  },
  async sendInternalNotification({ title, message, event = {} }) {
    const record = {
      id: `notif-${crypto.randomUUID()}`, type: 'process', channel: 'internal', targetUserId: null,
      title, titleI18n: { fr: title }, message: message || '',
      stepKey: event.stepKey || '', documentType: event.documentType || '', documentId: event.documentId || '',
      referenceCode: event.referenceCode || '', isRead: false, createdAt: new Date().toISOString()
    };
    await sariDB.save('notifications', record);
    return record;
  },
  async sendEmailAction(params = {}, event = {}) {
    const context = this.tokenContext(event);
    const subject = this.substitute(params.subjectTemplate || event.title || 'Notification', context);
    const bodyText = this.substitute(params.bodyTemplate || event.message || '', context);
    const record = {
      id: `notif-${crypto.randomUUID()}`, type: 'process', channel: 'external', externalChannel: 'email',
      targetUserId: null, title: subject, titleI18n: { fr: subject }, message: bodyText,
      stepKey: event.stepKey || '', documentType: event.documentType || '', documentId: event.documentId || '',
      referenceCode: event.referenceCode || '', recipients: params.recipients || '', status: 'queued',
      isRead: false, createdAt: new Date().toISOString()
    };
    await sariDB.save('notifications', record);
    try {
      const response = await window.fetch('/api/process/email', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: params.recipients || '', subject, text: bodyText, html: `<pre style="font-family:sans-serif;white-space:pre-wrap">${bodyText.replace(/</g, '&lt;')}</pre>` })
      });
      const payload = await response.json().catch(() => ({}));
      record.status = response.ok ? 'sent' : 'failed';
      record.detail = response.ok ? '' : (payload.error || `HTTP ${response.status}`);
    } catch (error) { record.status = 'failed'; record.detail = error.message; }
    await sariDB.save('notifications', record);
    return record;
  },
  async sendWebhookAction(params = {}, event = {}) {
    const context = this.tokenContext(event);
    const url = this.substitute(params.urlTemplate || '', context);
    const body = this.substitute(params.bodyTemplate || '', context);
    const record = {
      id: `notif-${crypto.randomUUID()}`, type: 'process', channel: 'external', externalChannel: 'webhook',
      targetUserId: null, title: event.title || 'Webhook', titleI18n: { fr: event.title || 'Webhook' },
      message: event.message || '', stepKey: event.stepKey || '', documentType: event.documentType || '',
      documentId: event.documentId || '', referenceCode: event.referenceCode || '',
      recipients: params.urlTemplate || '', externalUrl: url, status: 'queued',
      isRead: false, createdAt: new Date().toISOString()
    };
    await sariDB.save('notifications', record);
    if (!url) return record;
    const method = String(params.method || 'POST').toUpperCase();
    try {
      const response = await window.fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : (body || undefined) });
      record.status = response.ok ? 'sent' : 'failed';
      record.detail = `HTTP ${response.status}`;
    } catch (error) {
      try {
        await window.fetch(url, { method, mode: 'no-cors', headers: { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : (body || undefined) });
        record.status = 'sent';
        record.detail = 'Envoyé (mode no-cors, réponse opaque)';
      } catch (second) { record.status = 'failed'; record.detail = second.message || error.message; }
    }
    await sariDB.save('notifications', record);
    return record;
  },
  async notify(stepKey, event = {}) {
    try {
      const config = await this.get();
      const step = this.step(config, stepKey);
      if (!step || step.enabled === false) return false;
      const title = event.title || step.label?.fr || stepKey;
      const evt = { ...event, stepKey };
      if (step.notifyInternal) await this.sendInternalNotification({ title, message: event.message || '', event: evt });
      if (step.notifyExternal) {
        if (step.externalChannel === 'webhook') await this.sendWebhookAction({ urlTemplate: step.externalUrl || step.externalRecipients || '', method: step.externalMethod || 'POST', bodyTemplate: step.externalBody || '' }, { ...evt, title, message: event.message || '' });
        else await this.sendEmailAction({ recipients: step.externalRecipients || '', subjectTemplate: step.emailSubject || title, bodyTemplate: step.emailBody || event.message || '' }, { ...evt, title, message: event.message || '' });
      }
      return true;
    } catch { return false; }
  },
  async applyMovement({ type, quantity, productId, lotId = '', warehouseId = '', reason = '', sourceType = '', sourceId = '' }) {
    const qty = Math.abs(Number(quantity || 0));
    const delta = type === 'out' ? -qty : qty;
    const user = window.auth?.currentUser || {};
    const movement = {
      id: `move-${crypto.randomUUID()}`, type, quantity: qty, delta,
      productId, lotId: lotId || '', warehouseId: warehouseId || '',
      reason, sourceType, sourceId,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      userId: user.id || '', userName: user.name || 'Système (processus)'
    };
    if (lotId) {
      const lot = await sariDB.getById('productLots', lotId);
      if (lot) { lot.quantity = Math.max(0, Number(lot.quantity || 0) + delta); await sariDB.save('productLots', lot); }
    }
    const product = await sariDB.getById('products', productId);
    if (product) { product.stock = Math.max(0, Number(product.stock || 0) + delta); await sariDB.save('products', product); }
    await sariDB.save('stockMovements', movement);
    return movement;
  },
  async applyReceptionStock(doc, config = null) {
    if (!doc || doc.documentType !== 'goods_receipt') return [];
    if ((doc.stockMovementIds || []).length) return doc.stockMovementIds;
    config = config || await this.get();
    if (config.stockOnReception !== 'auto') return [];
    const lots = await sariDB.getAll('productLots');
    const applied = [];
    for (const item of doc.items || []) {
      const qty = Number(item.qty || 0);
      if (!(qty > 0) || !item.productId) continue;
      const product = await sariDB.getById('products', item.productId);
      if (!product) continue;
      let lot = null;
      const lotNumber = String(item.lotNumber || '').trim();
      if (lotNumber) {
        lot = lots.find(entry => entry.productId === item.productId && entry.lotNumber === lotNumber) || null;
        if (!lot && config.createLotOnReceptionIfAbsent) {
          lot = {
            id: `lot-${crypto.randomUUID()}`, productId: item.productId, lotNumber,
            warehouseId: item.warehouseId || doc.warehouseId || product.warehouseId || '',
            quantity: 0, manufacturingDate: item.manufacturingDate || doc.documentDate || '',
            expirationDate: item.expirationDate || '', status: 'active',
            createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
          };
          await sariDB.save('productLots', lot);
          lots.push(lot);
        }
      }
      if (!lot && config.receptionRequiresLot) continue;
      const movement = await this.applyMovement({
        type: 'in', quantity: qty, productId: item.productId, lotId: lot?.id || '',
        warehouseId: lot?.warehouseId || item.warehouseId || doc.warehouseId || product.warehouseId || '',
        reason: `Réception ${doc.referenceCode || doc.id}`, sourceType: 'purchaseDocument', sourceId: doc.id
      });
      applied.push(movement.id);
    }
    if (applied.length) {
      doc.stockMovementIds = applied;
      doc.stockAppliedAt = new Date().toISOString();
      await sariDB.save('purchaseDocuments', doc);
    }
    return applied;
  },
  async maybeAutoCreateInvoice(reception, config = null) {
    config = config || await this.get();
    const step = this.step(config, 'purchase_invoice');
    if (!step || step.enabled === false || step.mode !== 'auto-create-if-absent') return null;
    const existing = (await sariDB.getAll('purchaseDocuments')).find(item => item.sourceDocumentId === reception.id && item.documentType === 'purchase_invoice');
    if (existing) return existing;
    const draft = {
      ...JSON.parse(JSON.stringify(reception)),
      id: `pdoc-${crypto.randomUUID()}`, documentType: 'purchase_invoice', status: 'draft',
      purchaseStage: 'invoice', sourceDocumentId: reception.id,
      documentDate: new Date().toISOString().slice(0, 10), createdAt: new Date().toISOString(),
      stockMovementIds: [], stockAppliedAt: '', autoGenerated: true
    };
    delete draft.referenceCode;
    if (window.ReferenceCodeManager) draft.referenceCode = await window.ReferenceCodeManager.generate('FAC');
    await sariDB.save('purchaseDocuments', draft);
    await this.notify('purchase_invoice', { title: 'Facture achat créée automatiquement', message: `${draft.referenceCode || draft.id} (depuis ${reception.referenceCode || reception.id})`, documentType: draft.documentType, documentId: draft.id, referenceCode: draft.referenceCode });
    return draft;
  },
  async afterReceptionValidated(doc) {
    if (!doc) return [];
    const results = await this.executeStepActions('purchase_reception', { document: doc, store: 'purchaseDocuments', documentType: doc.documentType, documentId: doc.id, referenceCode: doc.referenceCode });
    const stock = results.find(item => item.type === 'stock_in' && item.ok);
    return stock?.result || [];
  },
  async applySaleStock(order, items, allocationOverride = null) {
    const config = await this.get();
    if (!allocationOverride && config.stockOnSale !== 'auto') return [];
    const allocationMode = allocationOverride || config.lotAllocationOnSale;
    const lots = await sariDB.getAll('productLots');
    const applied = [];
    for (const item of items || []) {
      let remaining = Number(item.qty || 0);
      if (!(remaining > 0) || !item.productId) continue;
      const product = await sariDB.getById('products', item.productId);
      if (!product) continue;
      const reason = `Vente ${order.documentType || ''} ${order.referenceCode || order.id}`.trim();
      const pushOut = async (qty, lotId) => {
        const movement = await this.applyMovement({ type: 'out', quantity: qty, productId: item.productId, lotId: lotId || '', warehouseId: product.warehouseId || '', reason, sourceType: 'salesDocument', sourceId: order.id });
        applied.push(movement.id);
      };
      if (allocationMode === 'manual') {
        let lot = null;
        if (item.lotId) lot = lots.find(entry => entry.id === item.lotId);
        else if (item.lotNumber) lot = lots.find(entry => entry.productId === item.productId && entry.lotNumber === item.lotNumber);
        if (lot) { await pushOut(remaining, lot.id); remaining = 0; }
      } else if (allocationMode === 'fefo') {
        const candidates = lots
          .filter(entry => entry.productId === item.productId && (entry.status || 'active') === 'active' && Number(entry.quantity || 0) > 0)
          .sort((a, b) => {
            const ea = a.expirationDate || '9999-12-31', eb = b.expirationDate || '9999-12-31';
            return ea < eb ? -1 : ea > eb ? 1 : 0;
          });
        for (const lot of candidates) {
          if (remaining <= 0) break;
          const take = Math.min(remaining, Number(lot.quantity || 0));
          await pushOut(take, lot.id);
          remaining -= take;
        }
      }
      if (remaining > 0) await pushOut(remaining, '');
    }
    const stepKey = order.documentType === 'delivery_note' ? 'sales_delivery' : 'sales_invoice';
    if (!allocationOverride) await this.notify(stepKey, { title: 'Document de vente', message: `${order.referenceCode || order.id} — sortie de stock`, documentType: order.documentType, documentId: order.id, referenceCode: order.referenceCode });
    return applied;
  },
  async maybeAutoDeliveryNote(order) {
    if (!order || order.autoGenerated || !['invoice', 'purchase_order'].includes(order.documentType)) return null;
    const config = await this.get();
    const step = this.step(config, 'sales_delivery');
    if (!step || step.enabled === false || step.mode !== 'auto-create-if-absent') return null;
    const existing = (await sariDB.getAll('orders')).find(item => item.sourceDocumentId === order.id && item.documentType === 'delivery_note');
    if (existing) return existing;
    const draft = {
      ...JSON.parse(JSON.stringify(order)),
      id: `order-${crypto.randomUUID()}`, documentType: 'delivery_note', status: 'draft',
      sourceDocumentId: order.id, autoGenerated: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    };
    delete draft.referenceCode;
    if (window.ReferenceCodeManager) draft.referenceCode = await window.ReferenceCodeManager.generate('LIV');
    await sariDB.save('orders', draft);
    await this.notify('sales_delivery', { title: 'Bon de livraison créé automatiquement', message: `${draft.referenceCode || draft.id} (depuis ${order.referenceCode || order.id})`, documentType: draft.documentType, documentId: draft.id, referenceCode: draft.referenceCode });
    return draft;
  },
  async ensureLotsForDocument(doc) {
    const lots = await sariDB.getAll('productLots');
    const created = [];
    for (const item of doc.items || []) {
      const lotNumber = String(item.lotNumber || '').trim();
      if (!lotNumber || !item.productId) continue;
      if (lots.some(entry => entry.productId === item.productId && entry.lotNumber === lotNumber)) continue;
      const product = await sariDB.getById('products', item.productId);
      const lot = {
        id: `lot-${crypto.randomUUID()}`, productId: item.productId, lotNumber,
        warehouseId: item.warehouseId || doc.warehouseId || product?.warehouseId || '',
        quantity: 0, manufacturingDate: item.manufacturingDate || doc.documentDate || '',
        expirationDate: item.expirationDate || '', status: 'active',
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
      };
      await sariDB.save('productLots', lot);
      lots.push(lot);
      created.push(lot.id);
    }
    return created;
  },
  async createDocumentFrom(targetType, source) {
    const purchaseTargets = ['purchase_quote', 'purchase_order', 'goods_receipt', 'purchase_invoice'];
    const codeMap = { purchase_quote: 'DVA', purchase_order: 'BCA', goods_receipt: 'REC', purchase_invoice: 'FAC', sales_quote: 'DVV', sales_order: 'BCV', sales_delivery: 'LIV', sales_invoice: 'FAV' };
    const isPurchase = purchaseTargets.includes(targetType);
    const store = isPurchase ? 'purchaseDocuments' : 'orders';
    const existing = (await sariDB.getAll(store)).find(item => item.sourceDocumentId === source.id && item.documentType === targetType);
    if (existing) return existing;
    const draft = {
      ...JSON.parse(JSON.stringify(source)),
      id: isPurchase ? `pdoc-${crypto.randomUUID()}` : `order-${crypto.randomUUID()}`,
      documentType: targetType, status: 'draft', sourceDocumentId: source.id, autoGenerated: true,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    };
    if (isPurchase) draft.purchaseStage = { purchase_quote: 'quote', purchase_order: 'order', goods_receipt: 'receipt', purchase_invoice: 'invoice' }[targetType];
    delete draft.referenceCode;
    delete draft.stockMovementIds;
    delete draft.stockAppliedAt;
    if (window.ReferenceCodeManager && codeMap[targetType]) draft.referenceCode = await window.ReferenceCodeManager.generate(codeMap[targetType]);
    await sariDB.save(store, draft);
    return draft;
  },
  async runAction(stepKey, action, event, config) {
    const doc = event.document || {};
    switch (action.type) {
      case 'notify_internal':
        return this.sendInternalNotification({ title: event.title || doc.referenceCode || stepKey, message: this.substitute(action.messageTemplate || event.message || '', this.tokenContext({ ...event, stepKey })), event: { ...event, stepKey } });
      case 'notify_email':
        return this.sendEmailAction({ recipients: action.recipients || '', subjectTemplate: action.subjectTemplate || '', bodyTemplate: action.bodyTemplate || '' }, { ...event, stepKey });
      case 'notify_webhook':
        return this.sendWebhookAction({ urlTemplate: action.urlTemplate || '', method: action.method || 'POST', bodyTemplate: action.bodyTemplate || '' }, { ...event, stepKey });
      case 'stock_in':
        return this.applyReceptionStock(doc, { ...config, stockOnReception: 'auto', receptionRequiresLot: Boolean(action.requireLot), createLotOnReceptionIfAbsent: action.createLotIfAbsent !== false });
      case 'stock_out':
        return this.applySaleStock(doc, doc.items || [], action.allocation || 'none');
      case 'create_lot':
        return this.ensureLotsForDocument(doc);
      case 'create_document':
        return this.createDocumentFrom(action.targetType || 'purchase_invoice', doc);
      case 'set_status': {
        if (!event.store || !doc.id || !action.targetStatus) return null;
        const fresh = await sariDB.getById(event.store, doc.id);
        if (!fresh) return null;
        fresh.status = action.targetStatus;
        fresh.updatedAt = new Date().toISOString();
        await sariDB.save(event.store, fresh);
        return action.targetStatus;
      }
      default: return null;
    }
  },
  async executeStepActions(stepKey, event = {}) {
    const config = await this.get();
    const step = this.step(config, stepKey);
    if (!step || step.enabled === false) return [];
    const results = [];
    for (const action of step.actions || []) {
      if (action.enabled === false) continue;
      try { results.push({ type: action.type, ok: true, result: await this.runAction(stepKey, action, event, config) }); }
      catch (error) { results.push({ type: action.type, ok: false, error: error.message }); }
    }
    return results;
  },
  async onSaleCreated(order) {
    if (!order || order.autoGenerated) return [];
    const key = { delivery_note: 'sales_delivery', invoice: 'sales_invoice', purchase_order: 'sales_order', quote: 'sales_quote' }[order.documentType] || 'sales_invoice';
    return this.executeStepActions(key, { document: order, store: 'orders', documentType: order.documentType, documentId: order.id, referenceCode: order.referenceCode });
  }
};
window.ProcessConfig = ProcessConfig;

const SettingsModule = {
  state: {
    activeTab: 'company', // 'company' | 'database' | 'themes' | 'dataTools' | 'architecture'
    settings: {
      id: 'app-settings',
      language: 'fr',
      theme: 'classic', // 'classic' | 'clinical' | 'sunset' | 'midnight'
      currency: 'DZD',
      taxRate: 0.19,
      companyName: 'SARI SYSTÈMES',
      companySubtitle: 'Distribution Matériel Médical & Consommables Algérie',
      address: 'Lotissement Medical, Bab Ezzouar, 16024 Alger, Algérie',
      phone: '+213 21 24 88 90 / +213 550 99 12 34',
      mobile: '', fax: '', whatsapp: '', linkedin: '', facebook: '', youtube: '', website: '',
      email: 'contact@sarisysteme.dz',
      website: 'www.sarisysteme.dz',
      nif: '001616098765432',
      rc: '16/00-0987654B19',
      ai: '1602409876',
      nis: '001616012345678',
      bankRib: 'BNA Agence 001 - RIB 00100161609876543209'
    },
    dbTestResult: null,
    dbDiagnostics: [],
    dbDiagnosticCursor: 0,
    migrationRunning: false,
    checklistTemplates: [],
    roles: [],
    documentTemplates: [],
    vatRates: [],
    documentCodes: [],
    documentCodeQuery: '',
    documentCodeMaskType: 'all',
    documentCodeReset: 'all',
    paymentMethods: [],
    banks: [],
    bankAccounts: [],
    coupons: [],
    referrals: [], bankTypes: [], countries: [], tradeRegisters: [], barcodeLabelSettings: null, productProcess: null
  },

  async render(containerId = 'sari-main-view') {
    const container = document.getElementById(containerId);
    if (!container) return;

    if(!this._tabRestored){this.state.activeTab=localStorage.getItem('sari_settings_tab')||this.state.activeTab;this._tabRestored=true;}
    try {
      const s = await window.sariDB.getById('settings', 'app-settings');
      if (s) {
        this.state.settings = { ...this.state.settings, ...s };
      }
    } catch (e) {
      // ignore
    }

    [this.state.checklistTemplates, this.state.roles, this.state.documentTemplates, this.state.vatRates, this.state.documentCodes, this.state.paymentMethods, this.state.banks, this.state.bankAccounts, this.state.coupons, this.state.referrals, this.state.bankTypes, this.state.companyTypes, this.state.countries, this.state.tradeRegisters] = await Promise.all([
      'checklistTemplates','roles','documentTemplates','vatRates','documentCodes','paymentMethods','banks','bankAccounts','coupons','referrals','bankTypes','companyTypes','countries','tradeRegisters'
    ].map(store=>sariDB.getAll(store)));
    this.state.barcodeLabelSettings=await sariDB.getById('barcodeLabelSettings','default');
    if(auth.currentRole==='admin'){
      try{const response=await fetch('/api/db/config',{credentials:'same-origin'});if(response.ok)this.state.externalDbConfig=await response.json();}catch(_){this.state.externalDbConfig={configured:false,type:'indexeddb',active:false};}
      try{const response=await fetch('/api/admin/storage',{credentials:'same-origin',cache:'no-store'});if(response.ok)this.state.storageConfig=await response.json();}catch(_){this.state.storageConfig=null;}
    }
    this.renderView(container);
    if(this.state.activeTab==='database'){this.refreshDbDiagnostics();this.startDbDiagnosticPolling();}
    else this.stopDbDiagnosticPolling();
    if (typeof lucide !== 'undefined') {
      lucide.createIcons();
    }
  },

  renderView(container) {
    const canWrite = window.auth && window.auth.canWrite('settings');
    const tab = this.state.activeTab;
    const s = this.state.settings;

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Header -->
        <div class="sari-tile p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <div class="flex items-center gap-2 mb-1">
              <span class="sari-badge bg-sari-blue/10 text-sari-blue border-sari-blue">Administration ERP</span>
              <span class="text-xs text-slate-500 font-mono-tech">${i18n.t('settingsSummary','Config • DB • Thèmes • Sauvegardes')}</span>
            </div>
            <h2 class="text-xl md:text-2xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <i data-lucide="settings" class="w-6 h-6 text-sari-blue"></i>
              Configuration Globale & Administration SARI Système
            </h2>
            <p class="text-xs md:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
              ${i18n.t('generalSettingsDescription','Coordonnées fiscales de l’entreprise, 4 thèmes natifs, connecteurs de bases de données (MySQL/PostgreSQL/MongoDB) et outils d’export.')}
            </p>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="window.app.navigate('translations')" class="sari-btn px-3 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white text-sm">
              <i data-lucide="languages" class="w-4 h-4"></i> ${i18n.t('manageI18n','Gérer i18n')}
            </button>
            <button onclick="SettingsModule.openHelpDoc()" class="sari-btn px-4 py-2 bg-sari-blue text-white font-bold text-sm">
              <i data-lucide="book-open" class="w-4 h-4"></i> ${i18n.t('architectureRoadmap','Architecture & Roadmap')}
            </button>
          </div>
        </div>

        <!-- Navigation Tabs -->
        <div class="sari-tile p-2 flex flex-wrap gap-2 border-b-2 border-sari-blue">
          <button
            onclick="SettingsModule.setTab('company')"
            class="px-4 py-2 rounded text-xs font-bold transition flex items-center gap-1.5 ${tab === 'company' ? 'bg-sari-blue text-white shadow' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'}"
          >
            <i data-lucide="building-2" class="w-4 h-4"></i> Entreprise & Fiscalité (NIF/RC)
          </button>
          <button
            onclick="SettingsModule.setTab('themes')"
            class="px-4 py-2 rounded text-xs font-bold transition flex items-center gap-1.5 ${tab === 'themes' ? 'bg-sari-blue text-white shadow' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'}"
          >
            <i data-lucide="palette" class="w-4 h-4"></i> 4 Thèmes Natifs (Apple Style)
          </button>
          <button
            onclick="SettingsModule.setTab('database')"
            class="px-4 py-2 rounded text-xs font-bold transition flex items-center gap-1.5 ${tab === 'database' ? 'bg-sari-blue text-white shadow' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'}"
          >
            <i data-lucide="database" class="w-4 h-4"></i> Connecteur DB (Agnostic DB)
          </button>
          ${auth.currentRole==='admin'?`<button onclick="SettingsModule.setTab('storage')" class="px-4 py-2 rounded text-xs font-bold transition flex items-center gap-1.5 ${tab === 'storage' ? 'bg-sari-blue text-white shadow' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}"><i data-lucide="folder-cog" class="w-4 h-4"></i> ${i18n.t('storagePaths','Stockage & chemins')}</button>`:''}
          <button onclick="SettingsModule.setTab('barcodeLabels')" class="px-4 py-2 rounded text-xs font-bold transition flex items-center gap-1.5 ${tab === 'barcodeLabels' ? 'bg-sari-blue text-white shadow' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}"><i data-lucide="barcode" class="w-4 h-4"></i> ${i18n.t('barcodeLabel','Étiquette code-barres')}</button>
          <button onclick="SettingsModule.setTab('branding')" class="px-4 py-2 rounded text-xs font-bold transition flex items-center gap-1.5 ${tab === 'branding' ? 'bg-sari-blue text-white shadow' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}"><i data-lucide="image" class="w-4 h-4"></i> ${i18n.t('logos','Logos')}</button>
          <button onclick="SettingsModule.openSmtpSettings()" class="px-4 py-2 rounded text-xs font-bold transition flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"><i data-lucide="mail" class="w-4 h-4"></i> ${i18n.t('smtpConfiguration','Configuration SMTP')}</button>
          <button onclick="SettingsModule.setTab('financeAdmin')" class="px-4 py-2 rounded text-xs font-bold transition flex items-center gap-1.5 ${tab === 'financeAdmin' ? 'bg-sari-blue text-white shadow' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}"><i data-lucide="landmark" class="w-4 h-4"></i> ${i18n.t('paymentsBanking','Paiements & banque')}</button>
          <button onclick="SettingsModule.setTab('vatRates')" class="px-4 py-2 rounded text-xs font-bold transition flex items-center gap-1.5 ${tab === 'vatRates' ? 'bg-sari-blue text-white shadow' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}"><i data-lucide="percent" class="w-4 h-4"></i> ${i18n.t('vatRatesMenu','Taux de TVA')}</button>
          ${auth.can('documentCodes','view')?`<button onclick="SettingsModule.setTab('documentCodes')" class="px-4 py-2 rounded text-xs font-bold transition flex items-center gap-1.5 ${tab === 'documentCodes' ? 'bg-sari-blue text-white shadow' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}"><i data-lucide="binary" class="w-4 h-4"></i> ${i18n.t('typesNumbering','Types & numérotation')}</button>`:''}
          <button onclick="SettingsModule.setTab('productProcess')" class="px-4 py-2 rounded text-xs font-bold transition flex items-center gap-1.5 ${tab === 'productProcess' ? 'bg-sari-blue text-white shadow' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'}"><i data-lucide="list-checks" class="w-4 h-4"></i> Processus produits & commercial</button>
          <button onclick="SettingsModule.setTab('checklists')" class="px-4 py-2 rounded text-xs font-bold transition flex items-center gap-1.5 ${tab === 'checklists' ? 'bg-sari-blue text-white shadow' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}"><i data-lucide="list-checks" class="w-4 h-4"></i> ${i18n.t('checklistTemplates','Modèles de checklist')}</button>
          <button onclick="SettingsModule.setTab('permissions')" class="px-4 py-2 rounded text-xs font-bold transition flex items-center gap-1.5 ${tab === 'permissions' ? 'bg-sari-blue text-white shadow' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}"><i data-lucide="shield-check" class="w-4 h-4"></i> ${i18n.t('rolesPermissions','Rôles & permissions')}</button>
          <button onclick="SettingsModule.setTab('documentTemplates')" class="px-4 py-2 rounded text-xs font-bold transition flex items-center gap-1.5 ${tab === 'documentTemplates' ? 'bg-sari-blue text-white shadow' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}"><i data-lucide="layout-template" class="w-4 h-4"></i> Modèles Documents</button>
          <button
            onclick="SettingsModule.setTab('dataTools')"
            class="px-4 py-2 rounded text-xs font-bold transition flex items-center gap-1.5 ${tab === 'dataTools' ? 'bg-sari-blue text-white shadow' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'}"
          >
            <i data-lucide="file-spreadsheet" class="w-4 h-4"></i> Outils Données & Exports CSV
          </button>
        </div>

        <!-- Active Tab Content -->
        <div id="settings-tab-content">
          ${this.getTabHtml(tab, s, canWrite)}
        </div>
      </div>

      <!-- Help Modal Container -->
      <div id="settings-help-modal"></div>
    `;

    if (typeof lucide !== 'undefined') {
      lucide.createIcons();
    }
  },

  async openSmtpSettings(){await app.navigate('smtp');},
  currencyRows(){const rows=OptionCatalog.options('currency');return rows.length?rows:Object.values(SARI_CONFIG.CURRENCIES).map((item,order)=>({id:`currency-${item.code}`,value:item.code,code:item.code,name:item.name,symbol:item.symbol,order,isActive:true}));},
  currencyOptions(selected='DZD'){return this.currencyRows().map(row=>`<option value="${row.value||row.code}" ${(row.value||row.code)===selected?'selected':''}>${SariUtils.escapeHtml(row.name?.[i18n.currentLang]||row.name?.fr||row.value||row.code)} (${row.value||row.code}${row.symbol?' • '+row.symbol:''})</option>`).join('');},
  permissionRoleLabel(role){const keys={admin:'administratorFullAccess',import_export:'importExportManager',inventory:'stockManager',readonly:'readOnlyViewer',sales:'salesEmployee',tenders:'tenderManager'};return i18n.t(keys[role.id]||`role_${role.id}`,typeof role.name==='object'?(role.name[i18n.currentLang]||role.name.fr||role.id):(role.name||role.id));},
  async manageCurrencies(){await OptionCatalog.init();const rows=this.currencyRows(),root=document.getElementById('sari-modal-root');root.innerHTML=`<div class="fixed inset-0 z-[110] sari-modal-backdrop grid place-items-center p-3"><section class="sari-tile p-6 w-full max-w-3xl max-h-[92vh] overflow-y-auto"><header class="flex justify-between border-b pb-3"><div><span class="sari-badge">${i18n.t('configurableLists','Listes configurables')}</span><h2 class="text-xl font-extrabold mt-2">${i18n.t('manageCurrencies','Gérer les devises')}</h2></div><button onclick="app.closeModalRoot()"><i data-lucide="x"></i></button></header><button onclick="SettingsModule.editCurrency()" class="sari-btn px-4 py-2 mt-4 bg-sari-blue text-white">+ ${i18n.t('add','Ajouter')}</button><div class="space-y-2 mt-4">${rows.map(row=>`<article class="p-4 border rounded-xl flex justify-between gap-3"><div><b>${SariUtils.escapeHtml(row.value||row.code)} • ${SariUtils.escapeHtml(row.name?.[i18n.currentLang]||row.name?.fr||'')}</b><p class="text-xs text-slate-500">${SariUtils.escapeHtml(row.symbol||'')}</p></div><div><button onclick="SettingsModule.editCurrency('${row.id}')" class="doc-action">${i18n.t('edit','Modifier')}</button><button onclick="SettingsModule.deleteCurrency('${row.id}')" class="doc-action text-red-600">${i18n.t('delete','Supprimer')}</button></div></article>`).join('')}</div></section></div>`;window.SariIcons?.hydrate();},
  async editCurrency(id=''){const rows=this.currencyRows(),old=rows.find(row=>row.id===id)||{},values=await DialogManager.form(id?i18n.t('editCurrency','Modifier la devise'):i18n.t('newCurrency','Nouvelle devise'),[{name:'code',label:i18n.t('currencyCode','Code ISO'),value:old.value||old.code||'',required:true},{name:'symbol',label:i18n.t('currencySymbol','Symbole'),value:old.symbol||'',required:true},{name:'fr',label:'Français',value:old.name?.fr||'',required:true},{name:'ar',label:'العربية',value:old.name?.ar||'',required:true},{name:'en',label:'English',value:old.name?.en||'',required:true}]);if(!values)return;const code=values.code.trim().toUpperCase();await sariDB.save('configurableOptions',{...old,id:id||`currency-${code}`,listKey:'currency',value:code,code,symbol:values.symbol,name:{fr:values.fr,ar:values.ar,en:values.en},isActive:true,order:old.order??rows.length});await OptionCatalog.init();await this.manageCurrencies();},
  async deleteCurrency(id){const row=this.currencyRows().find(item=>item.id===id);if(!row||row.value==='DZD')return app.showToast(i18n.t('defaultCurrencyProtected','La devise DZD par défaut ne peut pas être supprimée.'),'warning');if(await DialogManager.confirm(i18n.t('deleteCurrencyConfirm','Supprimer cette devise ?'))){await sariDB.delete('configurableOptions',id);await OptionCatalog.init();await this.manageCurrencies();}},

  async reloadStoragePaths(){
    try{const response=await fetch('/api/admin/storage',{credentials:'same-origin',cache:'no-store'}),result=await response.json();if(!response.ok)throw Error(result.error||'Storage unavailable');this.state.storageConfig=result;this.renderView(document.getElementById('sari-main-view'));app.showToast('Chemins testés et actualisés.','success');}catch(error){app.showToast(error.message,'error');}
  },
  async saveStoragePaths(event){
    event.preventDefault();if(auth.currentRole!=='admin')return app.showToast('Accès administrateur requis.','error');
    const paths={};for(const key of Object.keys(this.state.storageConfig?.paths||{})){const input=document.getElementById(`storage-${key}`);if(input&&!input.disabled)paths[key]=input.value.trim();}
    if(!await DialogManager.confirm('Valider ces chemins serveur ? Les fichiers existants seront copiés si la migration est activée.'))return;
    try{const response=await fetch('/api/admin/storage',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({paths,migrate:document.getElementById('storage-migrate')?.checked!==false})}),result=await response.json();if(!response.ok)throw Error(result.error||'Configuration refusée');this.state.storageConfig=result.storage;const copied=(result.migration||[]).reduce((sum,item)=>sum+Number(item.files||0),0);app.showToast(`Stockage configuré : ${result.changes?.length||0} chemin(s), ${copied} fichier(s) copié(s).`,'success');await this.render();}catch(error){app.showToast(error.message,'error');}
  },
  async setTab(tabName) {
    this.state.activeTab = tabName;
    localStorage.setItem('sari_settings_tab',tabName);
    await this.render();
    document.getElementById('settings-tab-content')?.scrollIntoView?.({behavior:'smooth',block:'start'});
  },

  getTabHtml(tab, s, canWrite) {
    if (tab === 'storage') {
      if(auth.currentRole!=='admin')return `<section class="sari-tile p-8 text-center text-red-600">${i18n.t('administratorAccessRequired','Accès administrateur requis.')}</section>`;
      const storage=this.state.storageConfig;if(!storage)return `<section class="sari-tile p-8 text-center"><p>${i18n.t('storageUnavailable','Configuration de stockage indisponible.')}</p><button onclick="SettingsModule.render()" class="sari-btn mt-3 px-4 bg-sari-blue text-white">${i18n.t('retry','Réessayer')}</button></section>`;
      const labels={publicImages:i18n.t('storagePublicImages','Images publiques'),publicFiles:i18n.t('storagePublicFiles','Fichiers publics'),ged:i18n.t('storageGed','GED privée'),profileImages:i18n.t('storageProfileImages','Photos des profils'),editorImages:i18n.t('storageEditorImages','Images de l’éditeur'),signatures:i18n.t('storageSignatures','Signatures électroniques'),exports:i18n.t('storageExports','Exports générés'),content:i18n.t('storageContent','Contenu portable'),temporary:i18n.t('storageTemporary','Fichiers temporaires'),backups:i18n.t('storageBackups','Sauvegardes'),logs:i18n.t('storageLogs','Journaux')},descriptions={publicImages:'Images accessibles sans authentification sous /media/public/images/.',publicFiles:'Téléchargements publics servis en pièce jointe sous /media/public/files/.',ged:'Documents métier protégés et accessibles uniquement par l’API GED.',profileImages:'Photos privées des comptes et employés.',editorImages:'Images insérées dans les modèles et éditeurs HTML.',signatures:'Données sensibles de signature, jamais publiques.',exports:'PDF, CSV et rapports générés.',content:'Configuration, modèles, traductions et jours fériés.',temporary:'Zone de travail nettoyable.',backups:'Sauvegardes privées, jamais servies par HTTP.',logs:'Journaux techniques privés.'};
      return `<div class="space-y-5"><section class="sari-tile p-6"><div class="flex flex-col md:flex-row justify-between gap-3 border-b pb-4"><div><span class="sari-badge bg-sari-blue/10 text-sari-blue">${i18n.t('serverStorage','Stockage serveur')}</span><h3 class="font-extrabold text-lg mt-2">${i18n.t('storagePaths','Stockage & chemins')}</h3><p class="text-xs text-slate-500">Les variables d’environnement Coolify sont prioritaires et verrouillent les champs correspondants. Les autres chemins sont enregistrés côté serveur, jamais dans IndexedDB.</p></div><div class="text-xs font-mono-tech"><p><b>SARI_DATA_ROOT</b><br>${SariUtils.escapeHtml(storage.dataRoot)}</p><p class="mt-2"><b>Runtime</b><br>${SariUtils.escapeHtml(storage.runtimeRoot)}</p></div></div><div class="mt-4 p-3 rounded-xl border border-sari-amber/40 bg-sari-amber/10 text-xs"><b>Coolify :</b> montez un volume persistant sur <code>/data/sari</code>, puis définissez <code>SARI_DATA_ROOT=/data/sari</code>. Ne préfixez jamais ces variables avec <code>VITE_</code>.</div></section><form onsubmit="SettingsModule.saveStoragePaths(event)" class="sari-tile p-6"><div class="grid lg:grid-cols-2 gap-4">${Object.entries(storage.paths).map(([key,item])=>`<label class="doc-label p-4 border rounded-xl ${item.public?'border-sari-blue/40':'border-slate-200 dark:border-slate-700'}"><span class="flex justify-between gap-2"><b>${SariUtils.escapeHtml(labels[key]||key)}</b><span class="sari-badge text-[9px] ${item.source==='environment'?'bg-sari-lime/20 text-green-700':''}">${item.source==='environment'?'ENV':item.source==='configuration'?'CONFIG':'DÉFAUT'} • ${item.writable?'R/W':'NON INSCRIPTIBLE'}</span></span><small class="block text-slate-500 my-2">${SariUtils.escapeHtml(descriptions[key]||'')}</small><input id="storage-${key}" class="doc-input font-mono-tech text-xs" value="${SariUtils.escapeHtml(item.value)}" ${item.source==='environment'?'readonly disabled':''}><small class="block mt-1">${SariUtils.escapeHtml(item.envName)}${item.source==='environment'?' — contrôlé par Coolify / environnement':''}</small></label>`).join('')}</div><footer class="mt-5 pt-4 border-t flex flex-col md:flex-row justify-between gap-3"><label class="flex items-center gap-2 text-sm"><input id="storage-migrate" type="checkbox" checked> Copier les fichiers existants vers les nouveaux chemins sans supprimer les sources</label><div class="flex gap-2"><button type="button" onclick="SettingsModule.reloadStoragePaths()" class="sari-btn px-4 bg-slate-200">Actualiser / tester</button><button class="sari-btn px-5 bg-sari-blue text-white"><i data-lucide="save"></i> Enregistrer et valider</button></div></footer></form><section class="sari-tile p-5 text-xs"><h4 class="font-extrabold">URLs publiques contrôlées</h4><code class="block mt-2">/media/public/images/&lt;dossier&gt;/&lt;image&gt;</code><code class="block">/media/public/files/&lt;dossier&gt;/&lt;fichier&gt;</code><p class="mt-2 text-slate-500">La GED, les signatures, profils, sauvegardes, journaux et fichiers runtime ne sont jamais exposés par ces URLs.</p></section></div>`;
    }
    if (tab === 'company') {
      return `
        <form onsubmit="SettingsModule.saveCompanySettings(event)" class="sari-tile p-6 space-y-6">
          <div class="border-b border-slate-200 dark:border-slate-800 pb-4 flex justify-between items-center">
            <div>
              <h3 class="font-extrabold text-lg text-slate-900 dark:text-white">${i18n.t('companyDetails','Coordonnées de l’Entreprise SARI SYSTÈMES')}</h3>
              <p class="text-xs text-slate-500 mt-0.5">${i18n.t('companyDetailsDescription','Ces informations apparaissent officiellement sur l’en-tête des factures, bons de livraison (BL) et rapports d’appel d’offres.')}</p>
            </div>
            ${canWrite ? `
              <button type="submit" class="sari-btn px-5 py-2 bg-sari-blue text-white font-bold text-xs">
                <i data-lucide="save" class="w-4 h-4"></i> ${i18n.t('saveInformation','Enregistrer les informations')}
              </button>
            ` : ''}
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
            <!-- Company Identification -->
            <div class="space-y-4">
              <h4 class="text-xs font-bold uppercase tracking-wider text-sari-blue border-b pb-2">${i18n.t('identityLocation','Identité & localisation')}</h4>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('legalCompanyName','Raison sociale / nom de société *')}</label>
                <input type="text" id="cfg-name" required value="${SariUtils.escapeHtml(s.companyName)}" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-bold" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('subtitleActivity','Sous-titre & activité')}</label>
                <input type="text" id="cfg-sub" required value="${SariUtils.escapeHtml(s.companySubtitle || 'Distribution Matériel Médical & Consommables Algérie')}" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Type d’entreprise (liste configurable)</label>
                <select id="cfg-company-type" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800">
                  <option value="">— Non défini —</option>
                  ${(this.state.companyTypes||[]).filter(x=>x.isActive).map(x=>`<option value="${x.id}" ${s.companyType===x.id?'selected':''}>${SariUtils.escapeHtml(x.name?.[i18n.currentLang]||x.name?.fr||x.id)}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('fullAddress','Adresse complète (siège / dépôt principal)')}</label>
                <input type="text" id="cfg-addr" required value="${SariUtils.escapeHtml(s.address)}" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800" />
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('phoneNumbers','Numéro(s) de téléphone')}</label>
                  <textarea id="cfg-phone" data-multi-value-text="true" rows="2" placeholder="+213… / +213… / standard, poste…" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech">${SariUtils.escapeHtml(s.phone||'')}</textarea><small class="text-[10px] text-slate-500">${i18n.t('multiplePhonesHelp','Texte libre : ajoutez plusieurs numéros, standards ou postes, séparés comme vous le souhaitez.')}</small>
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('officialEmail','Email officiel')}</label>
                  <input type="email" id="cfg-email" value="${SariUtils.escapeHtml(s.email)}" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800" />
                </div>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div><label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('mobile','Mobile')}</label><input type="text" id="cfg-mobile" value="${SariUtils.escapeHtml(s.mobile||'')}" class="doc-input"></div>
                <div><label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('fax','Fax')}</label><input type="text" id="cfg-fax" value="${SariUtils.escapeHtml(s.fax||'')}" class="doc-input"></div>
                <div><label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">WhatsApp</label><input type="text" id="cfg-whatsapp" value="${SariUtils.escapeHtml(s.whatsapp||'')}" class="doc-input"></div>
                <div><label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('website','Site web')}</label><input type="text" id="cfg-website" value="${SariUtils.escapeHtml(s.website||'')}" class="doc-input" placeholder="https://…"></div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div><label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">LinkedIn</label><input type="text" id="cfg-linkedin" value="${SariUtils.escapeHtml(s.linkedin||'')}" class="doc-input"></div>
                <div><label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Facebook</label><input type="text" id="cfg-facebook" value="${SariUtils.escapeHtml(s.facebook||'')}" class="doc-input"></div>
                <div><label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">YouTube</label><input type="text" id="cfg-youtube" value="${SariUtils.escapeHtml(s.youtube||'')}" class="doc-input"></div>
              </div>

            </div>

            <!-- Fiscal & Legal Identifiers (Algeria) -->
            <div class="space-y-4">
              <h4 class="text-xs font-bold uppercase tracking-wider text-sari-lime-dark border-b pb-2">${i18n.t('fiscalBankIdentifiers','Identifiants fiscaux & bancaires (Algérie)')}</h4>
              <div class="p-3 rounded-xl border bg-sari-blue/5"><div class="flex justify-between gap-2 items-start"><label class="block text-xs font-bold mb-1">Registre de commerce géré par la Direction de Commerce</label><button type="button" onclick="SettingsModule.openTradeRegisterManager()" class="doc-action"><i data-lucide="landmark"></i>Gérer les RC</button></div>${ManagedAutocomplete.html({id:'cfg-rc-autocomplete',items:this.state.tradeRegisters.filter(item=>item.status==='active'),selected:this.state.tradeRegisters.some(item=>item.id===s.selectedTradeRegisterId)?s.selectedTradeRegisterId:(this.state.tradeRegisters.find(item=>item.isDefault)?.id||this.state.tradeRegisters.find(item=>item.registerKind==='principal')?.id||''),required:false,labelFor:item=>`${item.registerNumber||item.referenceCode||item.id} — ${item.legalName||''}${item.registerKind==='principal'?' • Principal':''}${item.isDefault?' • Par défaut':''}`,valueFor:item=>item.id,onChange:"SettingsModule.applyTradeRegister(document.getElementById('cfg-rc-autocomplete').value)"})}<small class="text-slate-500">Liste issue directement de Direction de Commerce → Registres de commerce. La sélection préremplit les champs ci-dessous; ils restent modifiables.</small><label class="flex items-center gap-2 mt-3 text-xs font-bold"><input id="cfg-show-fiscal-hr" type="checkbox" ${s.showFiscalOnHrDocuments!==false?'checked':''}> Afficher par défaut les informations fiscales sur les documents RH</label><label class="doc-label mt-3">Changement des informations fiscales du RC<select id="cfg-fiscal-mismatch" class="doc-input mt-1"><option value="alert" ${(s.fiscalMismatchBehavior||'alert')==='alert'?'selected':''}>Alerter par modal (choix : infos du document ou dernières infos du RC)</option><option value="document" ${s.fiscalMismatchBehavior==='document'?'selected':''}>Automatique : informations à la date du document</option><option value="latest" ${s.fiscalMismatchBehavior==='latest'?'selected':''}>Automatique : dernières informations du RC</option></select><small class="text-slate-400">Quand les identifiants fiscaux d’un RC ont changé (historique daté dans Direction de Commerce → RC), chaque document utilise les informations valides à sa propre date, sauf choix contraire.</small></label></div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('taxIdNumber','NIF (Numéro d’identification fiscale)')}</label>
                  <input type="text" id="cfg-nif" required value="${s.nif || '001616098765432'}" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech font-bold" />
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('tradeRegister','RC (Registre de commerce)')}</label>
                  <input type="text" id="cfg-rc" required value="${s.rc || '16/00-0987654B19'}" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech font-bold" />
                </div>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('taxArticleId','AI (Numéro d’article fiscal)')}</label>
                  <input type="text" id="cfg-ai" required value="${s.ai || '1602409876'}" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('statisticalId','NIS (Numéro d’identification statistique)')}</label>
                  <input type="text" id="cfg-nis" value="${s.nis || '001616012345678'}" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
                </div>
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('bankDetails','Coordonnées bancaires (RIB BNA/CPA/BEA)')}</label>
                <select id="cfg-default-bank-account" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-semibold"><option value="">${i18n.t('noDefaultAccount','Aucun compte par défaut')}</option>${this.state.bankAccounts.filter(a=>a.isActive).map(a=>`<option value="${a.id}" ${a.id===s.defaultBankAccountId?'selected':''}>${SariUtils.escapeHtml(a.name)} • ${a.currency} • ${SariUtils.escapeHtml(a.iban)}</option>`).join('')}</select>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('algeriaVatRate','Taux TVA Algérie (%)')}</label>
                  <input type="number" readonly value="19" class="w-full px-3 py-2 border rounded bg-slate-100 dark:bg-slate-800 font-mono-tech font-bold" />
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('mainCurrency','Devise principale')}</label>
                  <div class="flex gap-2"><select id="cfg-currency" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-bold text-sari-blue">${this.currencyOptions(s.currency)}</select><button type="button" onclick="SettingsModule.manageCurrencies()" class="sari-btn px-3 bg-slate-800 text-white" title="${i18n.t('manageCurrencies','Gérer les devises')}"><i data-lucide="list-cog"></i></button></div>
                </div>
              </div>
            </div>
          </div>
        </form>
      `;
    }

    if (tab === 'themes') {
      const activeTheme = localStorage.getItem('sari_native_theme') || 'classic';

      return `
        <div class="sari-tile p-6 space-y-6">
          <div class="border-b border-slate-200 dark:border-slate-800 pb-3">
            <h3 class="font-extrabold text-lg text-slate-900 dark:text-white">${i18n.t('nativeThemes','Thèmes natifs (Style Apple / pleine largeur)')}</h3>
            <p class="text-xs text-slate-500 mt-0.5">
              ${i18n.t('nativeThemesDescription','Sélectionnez l’un des 4 thèmes natifs conçus pour s’adapter à la luminosité des entrepôts et aux besoins visuels de l’équipe médicale.')}
            </p>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <!-- Theme 1: Sari Classic -->
            <div
              onclick="window.app.setNativeTheme('classic')"
              class="p-4 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between ${activeTheme === 'classic' ? 'border-sari-blue bg-sari-blue/5 ring-2 ring-sari-blue/30 shadow-lg' : 'border-slate-300 dark:border-slate-700 hover:border-sari-blue'}"
            >
              <div>
                <div class="flex items-center justify-between mb-3">
                  <span class="text-xs font-black uppercase tracking-wider text-sari-blue">Sari Classic</span>
                  ${activeTheme === 'classic' ? '<span class="sari-badge bg-sari-blue text-white">Actif</span>' : ''}
                </div>
                <!-- Palette preview circles -->
                <div class="flex items-center gap-2 mb-3">
                  <div class="w-6 h-6 rounded-full bg-[#009CC5] border shadow-sm"></div>
                  <div class="w-6 h-6 rounded-full bg-[#C6DA34] border shadow-sm"></div>
                  <div class="w-6 h-6 rounded-full bg-[#EBB51A] border shadow-sm"></div>
                  <div class="w-6 h-6 rounded-full bg-white border shadow-sm"></div>
                </div>
                <h4 class="font-bold text-sm text-slate-900 dark:text-white">${i18n.t('sariClassicTagline','Palette officielle SARI')}</h4>
                <p class="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  Le thème officiel par défaut avec Bleu Sari, Vert Citron de réussite et accents Ambre.
                </p>
              </div>
              <div class="mt-4 pt-3 border-t border-slate-200 dark:border-slate-700 text-right">
                <span class="text-xs font-bold text-sari-blue">${i18n.t('selectTheme','Sélectionner →')}</span>
              </div>
            </div>

            <!-- Theme 2: Sari Clinical -->
            <div
              onclick="window.app.setNativeTheme('clinical')"
              class="p-4 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between ${activeTheme === 'clinical' ? 'border-[#0D9488] bg-[#0D9488]/10 ring-2 ring-[#0D9488]/30 shadow-lg' : 'border-slate-300 dark:border-slate-700 hover:border-[#0D9488]'}"
            >
              <div>
                <div class="flex items-center justify-between mb-3">
                  <span class="text-xs font-black uppercase tracking-wider text-[#0D9488]">Sari Clinical</span>
                  ${activeTheme === 'clinical' ? '<span class="sari-badge bg-[#0D9488] text-white">Actif</span>' : ''}
                </div>
                <div class="flex items-center gap-2 mb-3">
                  <div class="w-6 h-6 rounded-full bg-[#0D9488] border shadow-sm"></div>
                  <div class="w-6 h-6 rounded-full bg-[#14B8A6] border shadow-sm"></div>
                  <div class="w-6 h-6 rounded-full bg-[#99F6E4] border shadow-sm"></div>
                  <div class="w-6 h-6 rounded-full bg-[#F0FDFA] border shadow-sm"></div>
                </div>
                <h4 class="font-bold text-sm text-slate-900 dark:text-white">${i18n.t('sariClinicalTagline','Teal clinique sobre')}</h4>
                <p class="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  ${i18n.t('sariClinicalDescription','Teal clinique sobre — tons bleu-vert froids et sobres, idéals pour les écrans denses (inventaire, BPU, rapports).')}
                </p>
              </div>
              <div class="mt-4 pt-3 border-t border-slate-200 dark:border-slate-700 text-right">
                <span class="text-xs font-bold text-[#0D9488]">${i18n.t('selectTheme','Sélectionner →')}</span>
              </div>
            </div>

            <!-- Theme 3: Sari Sunset -->
            <div
              onclick="window.app.setNativeTheme('sunset')"
              class="p-4 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between ${activeTheme === 'sunset' ? 'border-[#EA580C] bg-[#EA580C]/10 ring-2 ring-[#EA580C]/30 shadow-lg' : 'border-slate-300 dark:border-slate-700 hover:border-[#EA580C]'}"
            >
              <div>
                <div class="flex items-center justify-between mb-3">
                  <span class="text-xs font-black uppercase tracking-wider text-[#EA580C]">Sari Sunset</span>
                  ${activeTheme === 'sunset' ? '<span class="sari-badge bg-[#EA580C] text-white">Actif</span>' : ''}
                </div>
                <div class="flex items-center gap-2 mb-3">
                  <div class="w-6 h-6 rounded-full bg-[#EA580C] border shadow-sm"></div>
                  <div class="w-6 h-6 rounded-full bg-[#F59E0B] border shadow-sm"></div>
                  <div class="w-6 h-6 rounded-full bg-[#FEF3C7] border shadow-sm"></div>
                  <div class="w-6 h-6 rounded-full bg-[#FFFBEB] border shadow-sm"></div>
                </div>
                <h4 class="font-bold text-sm text-slate-900 dark:text-white">${i18n.t('sariSunsetTagline','Ambre & orange chaleureux')}</h4>
                <p class="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  ${i18n.t('sariSunsetDescription','Ambre et orange chaleureux — tons chauds dynamiques conçus pour les modules commerciaux (appels d’offres et ventes POS).')}
                </p>
              </div>
              <div class="mt-4 pt-3 border-t border-slate-200 dark:border-slate-700 text-right">
                <span class="text-xs font-bold text-[#EA580C]">${i18n.t('selectTheme','Sélectionner →')}</span>
              </div>
            </div>

            <!-- Theme 4: Sari Midnight -->
            <div
              onclick="window.app.setNativeTheme('midnight')"
              class="p-4 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between ${activeTheme === 'midnight' ? 'border-[#38BDF8] bg-[#030712] text-white ring-2 ring-[#38BDF8]/40 shadow-xl' : 'border-slate-700 bg-slate-900 hover:border-[#38BDF8]'}"
            >
              <div>
                <div class="flex items-center justify-between mb-3">
                  <span class="text-xs font-black uppercase tracking-wider text-[#38BDF8]">Sari Midnight</span>
                  ${activeTheme === 'midnight' ? '<span class="sari-badge bg-[#38BDF8] text-slate-900 font-extrabold">Actif</span>' : ''}
                </div>
                <div class="flex items-center gap-2 mb-3">
                  <div class="w-6 h-6 rounded-full bg-[#030712] border border-slate-600 shadow-sm"></div>
                  <div class="w-6 h-6 rounded-full bg-[#0F172A] border border-slate-600 shadow-sm"></div>
                  <div class="w-6 h-6 rounded-full bg-[#009CC5] border shadow-sm"></div>
                  <div class="w-6 h-6 rounded-full bg-[#C6DA34] border shadow-sm"></div>
                </div>
                <h4 class="font-bold text-sm text-white">${i18n.t('sariMidnightTagline','Vrai mode sombre natif')}</h4>
                <p class="text-xs text-slate-300 mt-1">
                  ${i18n.t('sariMidnightDescription','Vrai mode sombre natif — contraste élevé optimisé pour le travail de nuit en entrepôt.')}
                </p>
              </div>
              <div class="mt-4 pt-3 border-t border-slate-700 text-right">
                <span class="text-xs font-bold text-[#38BDF8]">${i18n.t('selectTheme','Sélectionner →')}</span>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    if(tab==='productProcess'){return this.renderProductProcessTab();}

    if(tab==='barcodeLabels'){const cfg=this.state.barcodeLabelSettings||{};const toggles=[['showProductName','Nom produit'],['showSku','SKU'],['showCategory','Catégorie'],['showLot','Lot'],['showExpiry','Péremption'],['showCertification','Certification'],['showWarehouse','Dépôt'],['showPrice','Prix'],['showOrigin','Origine'],['showBarcode','Code-barres'],['showQr','QR code'],['includeHash','Clé hashée dans le QR']];const pattern=cfg.qrPattern||'http://sari-systeme.com/verification/{code}/{hash}';const preview=SariUtils.buildVerificationUrl(pattern,{code:'SARI-PRO03-00001',sku:'PRO03',barcode:'3614271000101',hash:'A1B2C3',numericId:9});return `<form onsubmit="SettingsModule.saveBarcodeSettings(event)" class="sari-tile p-6"><header class="border-b pb-4"><h3 class="font-extrabold text-lg">Configuration de l’étiquette code-barres</h3><p class="text-xs text-slate-500">Choisissez les informations visibles et le contenu de vérification QR.</p></header><div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-5">${toggles.map(([field,label])=>`<label class="flex items-center justify-between p-3 border rounded-xl"><span>${label}</span><input type="checkbox" id="barcode-${field}" ${cfg[field]?'checked':''}></label>`).join('')}</div><label class="doc-label mt-4">Nom de configuration<input id="barcode-config-name" class="doc-input" value="${SariUtils.escapeHtml(cfg.name||i18n.t('standardProductLabel','Étiquette produit standard'))}"></label><div class="mt-5 p-4 border rounded-xl bg-slate-50 dark:bg-slate-800"><b>Contenu QR — modèle d’URL configurable</b><p class="text-xs text-slate-500">${i18n.t('barcodeDescription','Utilisez les variables {code} (référence), {sku}, {barcode}, {hash} (clé hashée) et {id}. La clé hashée n’est ajoutée que si l’option « Clé hashée dans le QR » est cochée.')}</p><input id="barcode-qr-pattern" class="doc-input mt-2 font-mono-tech" value="${SariUtils.escapeHtml(pattern)}" oninput="SettingsModule.previewQrPattern(this.value)"><p class="text-[10px] text-slate-400 mt-1">Aperçu : <code id="barcode-qr-preview">${SariUtils.escapeHtml(preview)}</code></p></div><button class="sari-btn px-5 py-2 mt-5 bg-sari-blue text-white">Enregistrer la configuration</button></form>`;}

    if (tab === 'branding') {
      return `<div class="grid md:grid-cols-2 xl:grid-cols-3 gap-5"><section class="sari-tile p-6"><h3 class="font-extrabold text-lg">${i18n.t('applicationLogo','Logo de l’application')}</h3><p class="text-xs text-slate-500">Utilisé dans l’en-tête du site${i18n.t('logoHeaderFallbackNote',' (et en repli pour la connexion et le chargement).')}</p>${this.logoUploader('siteLogo','logo-site-preview',s.siteLogo)}${this.logoDimensionFields('header',this.logoConfig().header)}</section><section class="sari-tile p-6"><h3 class="font-extrabold text-lg">${i18n.t('financialDocumentsLogo','Logo des documents financiers')}</h3><p class="text-xs text-slate-500">${i18n.t('financialLogoDescription','Logo indépendant pour les factures, devis, commandes et bons de livraison. Utilisé dans l’en-tête et l’espace collaborateur.')}</p>${this.logoUploader('documentLogo','logo-document-preview',s.documentLogo)}</section><section class="sari-tile p-6"><h3 class="font-extrabold text-lg">${i18n.t('loginLogoTitle','Logo de la page de connexion')}</h3><p class="text-xs text-slate-500">${i18n.t('loginLogoHelp','Logo propre à la page de connexion. À défaut, le logo d’en-tête est utilisé.')}</p>${this.logoUploader('loginLogo','logo-login-preview',s.loginLogo)}${this.logoDimensionFields('login',this.logoConfig().login,true)}</section><section class="sari-tile p-6"><h3 class="font-extrabold text-lg">${i18n.t('splashLogoTitle','Logo de l’écran de chargement')}</h3><p class="text-xs text-slate-500">${i18n.t('splashLogoHelp','Logo propre à l’écran de chargement. À défaut : logo de connexion, puis logo d’en-tête.')}</p>${this.logoUploader('splashLogo','logo-splash-preview',s.splashLogo)}${this.logoDimensionFields('splash',this.logoConfig().splash)}</section></div>${this.logoConfigSections()}${this.loginSplashSections()}`;
    }

    if (tab === 'financeAdmin') {
      return `<div class="space-y-4"><section class="sari-tile p-5"><h3 class="font-extrabold text-lg">Authenticité des documents</h3><div class="grid md:grid-cols-2 gap-3 mt-3"><label class="doc-label">${i18n.t('verificationSecretKey','Clé secrète de vérification')}<input id="cfg-verification-secret" type="password" value="${SariUtils.escapeHtml(s.verificationSecret||'SARI-CHANGE-ME')}" class="doc-input"></label><div class="p-3 border rounded-xl bg-sari-blue/5"><b>Modèle URL QR centralisé</b><p class="text-xs text-slate-500">Le format utilisé par tous les documents est configuré dans « Étiquette code-barres ».</p><button type="button" onclick="SettingsModule.setTab('barcodeLabels')" class="doc-action mt-2">Ouvrir la configuration QR</button></div></div><button onclick="SettingsModule.saveVerificationSettings()" class="sari-btn px-4 py-2 mt-3 bg-sari-blue text-white">Enregistrer</button></section><div class="grid lg:grid-cols-2 gap-4"><section class="sari-tile p-5"><header class="flex justify-between"><h3 class="font-extrabold">Modes de paiement</h3><button onclick="SettingsModule.editPaymentMethod()" class="doc-action">+ Ajouter</button></header>${this.state.paymentMethods.map(x=>`<div class="flex justify-between p-2 border-b"><span>${SariUtils.escapeHtml(x.label?.[i18n.currentLang]||x.code)}</span><div><button onclick="SettingsModule.viewPaymentMethod('${x.id}')" class="doc-action">Voir</button><button onclick="SettingsModule.editPaymentMethod('${x.id}')" class="doc-action">Modifier</button><button onclick="SettingsModule.deletePaymentMethod('${x.id}')" class="doc-action text-red-600">Supprimer</button></div></div>`).join('')}</section><section class="sari-tile p-5"><header class="flex justify-between"><h3 class="font-extrabold">Banques & comptes société</h3><button onclick="SettingsModule.editBankAccount()" class="doc-action">${i18n.t('addAccount','+ Compte')}</button></header>${this.state.bankAccounts.map(a=>`<div class="p-2 border-b flex justify-between gap-2"><div class="flex gap-2">${a.logo?`<img src="${a.logo}" class="w-9 h-9 object-contain rounded">`:''}<div><b>${SariUtils.escapeHtml(a.name)}</b><small class="block font-mono-tech text-sari-blue">${a.referenceCode||''}</small><small class="block">${a.accountType||'bank'} • ${a.currency} • ${SariUtils.escapeHtml(a.iban)}</small></div></div><div><button onclick="SettingsModule.viewBankAccount('${a.id}')" class="doc-action">Voir/GED</button><button onclick="SettingsModule.editBankAccount('${a.id}')" class="doc-action">Modifier</button><button onclick="SettingsModule.deleteBankAccount('${a.id}')" class="doc-action text-red-600">Supprimer</button></div></div>`).join('')}</section><section class="sari-tile p-5"><header class="flex justify-between"><h3 class="font-extrabold">Coupons & bons de remise</h3><button onclick="SettingsModule.editCoupon()" class="doc-action">${i18n.t('addCoupon','+ Coupon')}</button></header>${this.state.coupons.map(x=>`<div class="p-3 border-b"><div class="flex justify-between"><b>${x.code} • ${SariUtils.escapeHtml(x.name?.[i18n.currentLang]||x.label||'')}</b><span class="sari-badge ${x.isActive?'text-green-600':'text-slate-400'}">${x.isActive?'Actif':'Inactif'}</span></div><p class="text-xs">${x.discountExpression||x.value+(x.discountType==='percentage'?'%':' DZD')} • ${x.scope} • ${i18n.formatDate(x.validFrom||x.effectiveDate)} → ${i18n.formatDate(x.validTo||x.expirationDate)}</p><div><button onclick="SettingsModule.viewCoupon('${x.id}')" class="doc-action"><i data-lucide="chevron-down" class="w-3 h-3"></i> Voir détails</button><button onclick="SettingsModule.editCoupon('${x.id}')" class="doc-action">Modifier</button><button onclick="SettingsModule.deleteCoupon('${x.id}')" class="doc-action text-red-600">Supprimer</button></div></div>`).join('')}</section><section class="sari-tile p-5"><header class="flex justify-between"><h3 class="font-extrabold">Agents & canaux commerciaux</h3><button onclick="SettingsModule.editReferral()" class="doc-action">${i18n.t('addReferrer','+ Référent')}</button></header>${this.state.referrals.map(x=>`<div class="p-2 border-b"><b>${SariUtils.escapeHtml(x.name)}</b><small class="block">${x.type} • Commission ${x.commissionPercent||0}%</small></div>`).join('')}</section></div></div>`;
    }

    if (tab === 'vatRates') {
      return `<section class="sari-tile p-6"><header class="flex justify-between border-b pb-4"><div><h3 class="font-extrabold text-lg">Gestionnaire des taux TVA</h3><p class="text-xs text-slate-500">Source unique utilisée par les produits et documents commerciaux.</p></div><button onclick="SettingsModule.editVatRate()" class="sari-btn px-4 py-2 bg-sari-blue text-white text-xs">+ Nouveau taux</button></header><div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-5">${this.state.vatRates.map(rate=>`<article class="p-4 border rounded-xl ${rate.isActive?'':'opacity-50'}"><div class="flex justify-between"><b>${SariUtils.escapeHtml(rate.name?.[i18n.currentLang]||rate.label)}</b>${rate.isDefault?'<span class="sari-badge bg-sari-lime/20 text-sari-lime-dark">Défaut</span>':''}</div><div class="text-3xl font-black text-sari-blue my-3">${rate.percentage}%</div><div class="flex gap-2"><button onclick="SettingsModule.editVatRate('${rate.id}')" class="doc-action">Modifier</button><button onclick="SettingsModule.toggleVatRate('${rate.id}')" class="doc-action">${rate.isActive?'Désactiver':'Activer'}</button><button onclick="SettingsModule.deleteVatRate('${rate.id}')" class="doc-action text-red-600">Supprimer</button></div></article>`).join('')}</div></section>`;
    }

    if (tab === 'documentCodes') {
      if(!auth.can('documentCodes','view'))return `<section class="sari-tile p-8 text-center text-red-600">${i18n.t('administratorRequired','Accès Administrateur requis.')}</section>`;
      const query=this.state.documentCodeQuery.trim().toLowerCase(),filtered=this.state.documentCodes.filter(def=>(this.state.documentCodeMaskType==='all'||def.maskType===this.state.documentCodeMaskType)&&(this.state.documentCodeReset==='all'||def.resetFrequency===this.state.documentCodeReset)&&(!query||[def.code,def.designation,def.designationI18n?.fr,def.designationI18n?.ar,def.designationI18n?.en,def.description,def.mask,def.example].some(value=>String(value||'').toLowerCase().includes(query))));TableSort.ensure('documentCodes','code');const definitions=TableSort.apply('documentCodes',filtered,'code'),canCreate=auth.can('documentCodes','create'),canEdit=auth.can('documentCodes','edit'),canDelete=auth.can('documentCodes','delete');
      return `<section class="sari-tile p-6"><header class="flex flex-col md:flex-row justify-between gap-3 border-b pb-4"><div><h3 class="font-extrabold text-lg">Types de documents & numérotation</h3><p class="text-xs text-slate-500">Masques, séquences, réinitialisation et sous-types ERP. Accès contrôlé dans Rôles & permissions.</p></div><div class="flex gap-2 shrink-0"><button onclick="SettingsModule.exportDocumentCodesCsv()" title="Exporter la liste filtrée en CSV (détails des codes)" class="sari-btn px-4 py-2 bg-emerald-600 text-white text-xs"><i data-lucide="download" class="w-4 h-4"></i> Exporter CSV</button>${canCreate?'<button onclick="SettingsModule.editDocumentCode()" class="sari-btn px-4 py-2 bg-sari-blue text-white text-xs">+ Nouveau type</button>':''}</div></header><div class="grid md:grid-cols-[1fr_220px_180px_auto] gap-2 mt-4"><input value="${SariUtils.escapeHtml(this.state.documentCodeQuery)}" oninput="SettingsModule.state.documentCodeQuery=this.value" onkeydown="SariUtils.searchKeyHandler(event,()=>SettingsModule.render())" class="doc-input" placeholder="Rechercher code, désignation, masque…"><select onchange="SettingsModule.state.documentCodeMaskType=this.value;SettingsModule.render()" class="doc-input"><option value="all">Tous les types de masque</option>${[...new Set(this.state.documentCodes.map(row=>row.maskType).filter(Boolean))].sort().map(value=>`<option value="${value}" ${this.state.documentCodeMaskType===value?'selected':''}>${value}</option>`).join('')}</select><select onchange="SettingsModule.state.documentCodeReset=this.value;SettingsModule.render()" class="doc-input"><option value="all">Tous les resets</option>${['yearly','monthly','never'].map(value=>`<option value="${value}" ${this.state.documentCodeReset===value?'selected':''}>${value}</option>`).join('')}</select><button onclick="SettingsModule.render()" class="sari-btn px-4 bg-slate-800 text-white">Rechercher</button></div><div class="overflow-x-auto mt-4">${BatchSelect.toolbar('documentCodes','SettingsModule',[{id:'export',label:'Exporter CSV',icon:'download'},{id:'delete',label:'Supprimer',icon:'trash-2',danger:true}])}<table class="w-full sari-table text-xs min-w-[900px]"><thead><tr class="border-b text-left uppercase text-slate-500">${BatchSelect.header('documentCodes',definitions.map(d=>d.id),'SettingsModule.render()')}${TableSort.th('documentCodes','code','Code','SettingsModule.render()','p-2 text-left')}${TableSort.th('documentCodes','designation','Désignation','SettingsModule.render()')}${TableSort.th('documentCodes','maskType','Type','SettingsModule.render()')}${TableSort.th('documentCodes','mask','Masque','SettingsModule.render()')}${TableSort.th('documentCodes','example','Exemple','SettingsModule.render()')}${TableSort.th('documentCodes','resetFrequency','Reset','SettingsModule.render()')}<th>Actions</th></tr></thead><tbody>${definitions.map(def=>`<tr class="border-b">${BatchSelect.cell('documentCodes',def.id,'SettingsModule.render()')}<td class="p-2 font-black text-sari-blue">${def.code}</td><td><b>${SariUtils.escapeHtml(def.designationI18n?.[i18n.currentLang]||def.designation)}</b><div class="text-[10px] text-slate-400">${SariUtils.escapeHtml(def.description||'')}</div></td><td>${def.maskType}</td><td><code>${SariUtils.escapeHtml(def.mask)}</code></td><td class="font-mono-tech">${SariUtils.escapeHtml(def.example)}</td><td>${def.resetFrequency}</td><td>${canEdit?`<button onclick="SettingsModule.editDocumentCode('${def.id}')" class="doc-action">Modifier</button>`:''}${canDelete?`<button onclick="SettingsModule.deleteDocumentCode('${def.id}')" class="doc-action text-red-600">Supprimer</button>`:''}</td></tr>`).join('')||'<tr><td colspan="8" class="p-8 text-center text-slate-400">Aucun type correspondant.</td></tr>'}</tbody></table></div><div class="mt-4 p-3 bg-sari-blue/5 rounded text-xs"><b>${definitions.length} résultat(s) • Jetons :</b> {YY}, {YYYY}, {MM}, {DD}, {SEQ}, {SUBTYPE}, {COUNTRY3}, {TEMPLATE3}, {REGISTRY}. La séquence grandit automatiquement au-delà du minimum configuré.</div></section>`;
    }

    if (tab === 'checklists') {
      return `<div class="sari-tile p-6"><div class="flex justify-between items-center border-b pb-4"><div><h3 class="font-extrabold text-lg">Modèles de checklist</h3><p class="text-xs text-slate-500">Les modèles sont copiés lors de la création d’un appel d’offres.</p></div><button onclick="SettingsModule.editChecklistTemplate()" class="sari-btn px-4 py-2 bg-sari-blue text-white text-xs"><i data-lucide="plus" class="w-4 h-4"></i>Nouveau modèle</button></div><div class="grid md:grid-cols-2 gap-4 mt-5">${this.state.checklistTemplates.map(tpl=>`<article class="p-4 border rounded-xl bg-slate-50 dark:bg-slate-800/60"><div class="flex justify-between"><div><h4 class="font-extrabold">${SariUtils.escapeHtml(tpl.name)}</h4><p class="text-xs text-slate-500">${SariUtils.escapeHtml(tpl.description||'')}</p></div><span class="sari-badge">${tpl.items.length} lignes</span></div><ol class="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-300">${tpl.items.map(i=>`<li>• ${SariUtils.escapeHtml(i.label)}</li>`).join('')}</ol><div class="flex justify-end gap-2 mt-4 pt-3 border-t"><button onclick="SettingsModule.editChecklistTemplate('${tpl.id}')" class="doc-action">Modifier</button><button onclick="SettingsModule.deleteChecklistTemplate('${tpl.id}')" class="doc-action text-red-600">Supprimer</button></div></article>`).join('')}</div></div>`;
    }

    if (tab === 'permissions') {
      const modules=['dashboard','inventory','tenders','importExport','suppliers','sales','customers','reports','documents','hr','payslips','leaves','contracts','occasionalWorkers','tasks','portal','messages','purchases','ged','taxes','masterData','inventoryOps','bulkImport','api','users','vatRates','documentCodes','fictitiousInvoices','settings']; const actions=['view','create','edit','delete'];
      return `<div class="sari-tile p-6"><div class="border-b pb-4"><h3 class="font-extrabold text-lg">${i18n.t('rolesPermissions','Rôles & permissions')}</h3><p class="text-xs text-slate-500">${i18n.t('rolesPermissionsDescription','Contrôle granulaire par module et action. Les modifications prennent effet à la prochaine navigation.')}</p></div><div class="overflow-x-auto mt-4"><table class="w-full text-xs"><thead><tr class="border-b"><th class="p-2 text-left">Module</th>${this.state.roles.map(r=>`<th class="p-2 min-w-32">${SariUtils.escapeHtml(this.permissionRoleLabel(r))}</th>`).join('')}</tr></thead><tbody>${modules.map(mod=>`<tr class="border-b"><td class="p-2 font-bold">${i18n.t(`permissionModule_${mod}`,mod)}</td>${this.state.roles.map(r=>`<td class="p-2"><div class="grid grid-cols-2 gap-1">${actions.map(a=>{const checked=r.permissions.includes('*')||r.permissions.includes(`${mod}.*`)||r.permissions.includes(`${mod}.${a}`);return `<label class="flex items-center gap-1" title="${mod}.${a}"><input type="checkbox" ${checked?'checked':''} ${r.id==='admin'?'disabled':''} onchange="SettingsModule.togglePermission('${r.id}','${mod}','${a}',this.checked)"><span>${a[0].toUpperCase()}</span></label>`}).join('')}</div></td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="text-[10px] text-slate-400 mt-3">V = view, C = create, E = edit, D = delete. Des dérogations individuelles peuvent être stockées sur la fiche employé.</p></div>`;
    }

    if (tab === 'documentTemplates') {
      const blocks = this.state.settings?.templateBlocks || [];
      return `<div class="space-y-5"><div class="sari-tile p-6"><div class="flex flex-col md:flex-row justify-between gap-3 border-b pb-4"><div><h3 class="font-extrabold text-lg">Bibliothèque de modèles</h3><p class="text-xs text-slate-500">Modèles visuels ou HTML sécurisés, miniatures, duplication et historique de versions.</p></div><div class="flex flex-wrap gap-2"><button onclick="DocumentRegression.show()" class="sari-btn px-4 py-2 bg-sari-lime text-slate-900 text-xs">QA impression</button><button onclick="TemplateDesigner.open()" class="sari-btn px-4 py-2 bg-sari-blue text-white text-xs">+ Modèle visuel</button><button onclick="TemplateDesigner.openHtml()" class="sari-btn px-4 py-2 bg-slate-800 text-white text-xs">+ Modèle HTML</button><button onclick="SettingsModule.importTemplate()" class="sari-btn px-4 py-2 bg-sari-lime text-slate-900 text-xs" title="Importer un modèle (.json / .html)"><i data-lucide="upload" class="w-3.5 h-3.5"></i> Importer un modèle</button></div></div><div class="grid md:grid-cols-2 xl:grid-cols-3 gap-4 mt-5">${window.SariCore.ordering.stableOrder(this.state.documentTemplates).map(t=>`<article class="rounded-xl border overflow-hidden hover:border-sari-blue transition"><div class="h-44 bg-slate-200 overflow-hidden relative">${t.templateMode==='html'?`<iframe sandbox="" srcdoc="${SariUtils.escapeHtml(TemplateEngine.sanitize(t.htmlContent||TemplateEngine.defaultHtml()))}" class="pointer-events-none bg-white" style="width:794px;height:1123px;transform:scale(.28);transform-origin:top left"></iframe>`:`<div class="w-full h-full p-4 bg-white text-slate-900 relative" style="border-top:8px solid ${t.accent||'#009CC5'}"><b style="color:${t.accent||'#009CC5'}">SARI SYSTÈME</b>${(t.elements||[]).slice(0,6).map(el=>`<span class="absolute bg-slate-100 border text-[6px] overflow-hidden" style="left:${el.x/4}px;top:${el.y/6}px;width:${Math.max(20,el.w/4)}px;height:${Math.max(8,el.h/6)}px">${el.field||el.content||el.kind}</span>`).join('')}</div>`}<span class="absolute top-2 right-2 sari-badge bg-white text-slate-800">${t.templateMode||'designer'}</span></div><div class="p-3 bg-slate-50 dark:bg-slate-800"><b>#${t.order||'—'} • ${SariUtils.escapeHtml(t.name)}</b><p class="text-xs text-slate-500">ID ${t.numericId||'—'} • ${t.paperFormat||'A4'} • ${t.type} • v${(t.versions?.length||0)+1}</p><div class="flex flex-wrap gap-1 mt-2"><button onclick="${t.templateMode==='html'?`TemplateDesigner.openHtml('${t.id}')`:`TemplateDesigner.open('${t.id}')`}" class="doc-action">Ouvrir</button><button onclick="SettingsModule.editDocumentTemplate('${t.id}')" class="doc-action">Propriétés</button><button onclick="SettingsModule.duplicateDocumentTemplate('${t.id}')" class="doc-action" title="Copier / dupliquer">Dupliquer</button><button onclick="SettingsModule.exportTemplate('${t.id}')" class="doc-action" title="Exporter le modèle (JSON)">Exporter</button>${t.templateMode==='html'?`<button onclick="SettingsModule.exportTemplateHtml('${t.id}')" class="doc-action" title="Exporter le HTML brut">Exporter HTML</button>`:''}${t.versions?.length?`<button onclick="SettingsModule.restoreTemplateVersion('${t.id}')" class="doc-action">Restaurer version</button>`:''}<button onclick="SettingsModule.deleteDocumentTemplate('${t.id}')" class="doc-action text-red-600">Supprimer</button></div></div></article>`).join('')}</div></div><div class="sari-tile p-6"><div class="flex flex-col md:flex-row justify-between gap-3 border-b pb-4"><div><h3 class="font-extrabold text-lg">Blocs réutilisables (en-tête / pied de page)</h3><p class="text-xs text-slate-500">En-têtes et pieds de page prêts à composer dans les modèles, au lieu de les reconstruire à chaque fois.</p></div><button onclick="SettingsModule.editTemplateBlock()" class="sari-btn px-4 py-2 bg-sari-blue text-white text-xs">+ Nouveau bloc</button></div><div class="grid md:grid-cols-2 xl:grid-cols-3 gap-4 mt-5">${blocks.length?blocks.map(b=>`<article class="rounded-xl border p-4"><div class="flex justify-between"><span class="sari-badge ${b.position==='footer'?'bg-sari-amber/20 text-sari-amber':'bg-sari-blue/10 text-sari-blue'}">${b.position==='footer'?'Pied de page':'En-tête'}</span><b>${SariUtils.escapeHtml(b.name)}</b></div><div class="mt-3 text-xs text-slate-500 border rounded p-2 bg-slate-50 max-h-24 overflow-hidden">${TemplateEngine.sanitize(b.html||'')}</div><div class="flex gap-2 mt-3"><button onclick="SettingsModule.editTemplateBlock('${b.id}')" class="doc-action">Modifier</button><button onclick="SettingsModule.deleteTemplateBlock('${b.id}')" class="doc-action text-red-600">Supprimer</button></div></article>`).join(''):`<p class="text-sm text-slate-400 col-span-full py-4">Aucun bloc réutilisable. Créez un en-tête ou un pied de page pour l’insérer dans vos modèles.</p>`}</div></div></div>`;
    }

    if (tab === 'database') {
      const db=this.state.externalDbConfig||{type:'indexeddb',configured:false,active:false};
      const targetType=['mysql','postgresql','mongodb'].includes(db.type)?db.type:'mysql',targetLabel={mysql:'MySQL',postgresql:'PostgreSQL',mongodb:'MongoDB'}[targetType],credentialWarning=db.requestedActive&&!db.credentialsReady?`<div class="mt-4 p-4 rounded-xl border border-red-300 bg-red-50 text-red-800 text-sm"><b>Connexion externe suspendue</b><p>La configuration demande un backend actif, mais aucun mot de passe n’est disponible après le redémarrage. Définissez <code>SARI_DB_PASSWORD</code> dans l’environnement puis redémarrez, ou saisissez le mot de passe ci-dessous et enregistrez.</p></div>`:'';
      return `<div class="space-y-5"><section class="sari-tile p-6"><div class="flex justify-between border-b pb-4"><div><span class="sari-badge ${db.active?'bg-green-100 text-green-700':'bg-slate-100 text-slate-600'}">${db.active?i18n.t('externalBackendActive','BACKEND EXTERNE ACTIF'):i18n.t('indexedDbOffline','INDEXEDDB OFFLINE')}</span><h3 class="font-extrabold text-lg mt-2">${i18n.t('databaseConnector','Connexion base de données externe')}</h3><p class="text-xs text-slate-500">${i18n.t('databaseConnectorDescription','Test réel côté serveur pour MySQL, PostgreSQL et MongoDB. Les secrets saisis restent uniquement en mémoire serveur, sauf SARI_DB_PASSWORD fourni par l’environnement.')}</p></div><i data-lucide="database-zap" class="w-10 h-10 text-sari-blue"></i></div>${credentialWarning}<form id="external-db-form" onsubmit="SettingsModule.saveExternalDB(event)" class="grid md:grid-cols-3 gap-4 mt-5"><label class="doc-label">${i18n.t('databaseType','Type de base de données')}<select id="ext-db-type" class="doc-input" onchange="SettingsModule.externalTypeChanged(this.value)"><option value="mysql" ${targetType==='mysql'?'selected':''}>MySQL</option><option value="postgresql" ${targetType==='postgresql'?'selected':''}>PostgreSQL</option><option value="mongodb" ${targetType==='mongodb'?'selected':''}>MongoDB</option></select></label><label class="doc-label">${i18n.t('hostRequired','Hôte *')}<input id="ext-db-host" value="${SariUtils.escapeHtml(db.host||'localhost')}" class="doc-input" required></label><label class="doc-label">${i18n.t('portRequired','Port * (nombres uniquement)')}<input id="ext-db-port" type="number" inputmode="numeric" value="${db.port||({mysql:3306,postgresql:5432,mongodb:27017}[targetType])}" class="doc-input" required></label><label class="doc-label">${i18n.t('databaseNameRequired','Nom de la base de données *')}<input id="ext-db-name" value="${SariUtils.escapeHtml(db.database||'sari_erp_prod')}" class="doc-input" required></label><label class="doc-label">${i18n.t('dbUsername','Nom d’utilisateur')}<input id="ext-db-user" autocomplete="username" value="${SariUtils.escapeHtml(db.username||'')}" class="doc-input"></label><label class="doc-label">${i18n.t('dbPassword','Mot de passe')}<input id="ext-db-password" type="password" autocomplete="new-password" placeholder="${db.hasPassword?i18n.t('keepCurrentSecret','Secret déjà disponible — laisser vide pour le conserver'):i18n.t('connectionPassword','Mot de passe de connexion')}" class="doc-input"><small class="field-helper">${i18n.t('dbSecretHelper','Jamais écrit dans .runtime. Une valeur saisie dans l’interface reste disponible dans la mémoire serveur jusqu’au redémarrage du serveur.')}</small></label><label class="doc-label">${i18n.t('ssl','SSL')}<select id="ext-db-ssl" class="doc-input"><option value="false" ${!db.ssl?'selected':''}>${i18n.t('dbDisabled','Désactivé')}</option><option value="true" ${db.ssl?'selected':''}>${i18n.t('dbEnabled','Activé')}</option></select></label><label class="doc-label">${i18n.t('activeBackend','Backend actif')}<select id="ext-db-active" class="doc-input"><option value="false" ${!db.active?'selected':''}>${i18n.t('indexedDbOnly','Non — IndexedDB uniquement')}</option><option value="true" ${db.active?'selected':''}>${i18n.t('syncViaApi','Oui — synchronisation via API')}</option></select></label><div class="flex items-end gap-2"><button type="button" onclick="SettingsModule.syncAllNow(this)" class="sari-btn px-4 py-2 bg-slate-800 text-white" title="Repousse toutes les données locales (tous les modules) vers la base externe, sans doublon"><i data-lucide="refresh-cw"></i>${i18n.t('syncAllNow','Tout synchroniser maintenant')}</button><button type="button" onclick="SettingsModule.restoreFromExternalDB(this)" class="sari-btn px-4 py-2 bg-sari-blue text-white" title="${i18n.t('dbRestoreButtonTitle','Télécharge les enregistrements de la base externe vers ce navigateur (ajout ou mise à jour, sans écraser vos modifications locales plus récentes)')}"><i data-lucide="download"></i>${i18n.t('dbRestoreButton','Restaurer depuis MySQL')}</button><button type="button" onclick="SettingsModule.testExternalDB()" class="sari-btn px-4 py-2 bg-sari-lime text-slate-900">${i18n.t('testForReal','Tester réellement')}</button><button type="submit" class="sari-btn px-4 py-2 bg-sari-blue text-white">${i18n.t('testSave','Tester & enregistrer')}</button></div></form><div id="external-db-feedback" class="mt-4"></div></section>
      <section class="sari-tile p-6"><div class="flex flex-col md:flex-row justify-between gap-3"><div><h3 class="font-extrabold text-lg">${i18n.t('migrateIndexedDb','Migration IndexedDB → {database}').replace('{database}',`<span id="external-migration-target">${targetLabel}</span>`)}</h3><p class="text-xs text-slate-500">${i18n.t('migrationDescription','Transfert idempotent par table/collection, vérification des écritures dans la cible et rapport détaillé.')}</p></div><div class="flex gap-2"><button onclick="SettingsModule.preflightExternalMigration()" ${db.active?'':'disabled'} class="sari-btn px-4 bg-slate-200 disabled:opacity-40">${i18n.t('preValidate','Prévalider')}</button><button id="external-migration-start" onclick="SettingsModule.migrateToExternalDB()" ${db.active?'':'disabled'} class="sari-btn px-5 bg-sari-amber text-slate-900 disabled:opacity-40">${i18n.t('startMigration','Lancer la migration')}</button></div></div><div class="external-progress-track mt-4"><div id="external-migration-progress" class="external-progress-bar" style="width:0%"></div></div><div class="flex justify-between mt-1 text-xs"><span id="external-migration-step">${i18n.t('pending','En attente')}</span><b id="external-migration-percent">0%</b></div><div id="external-migration-results" class="mt-4 grid md:grid-cols-3 gap-2"></div></section>
      <section class="sari-tile p-5"><header class="flex justify-between gap-3"><div><h3 class="font-extrabold flex items-center gap-2"><i data-lucide="terminal" class="w-4 h-4 text-sari-blue"></i>${i18n.t('diagnosticConsole','Console diagnostique')}</h3><p class="text-xs text-slate-500">${i18n.t('diagnosticConsoleDescription','Tentatives de connexion et étapes de migration en temps réel.')}</p></div><button onclick="SettingsModule.clearDbDiagnostics()" class="doc-action">${i18n.t('clear','Effacer')}</button></header><div id="external-db-console" class="external-db-console mt-4"><p class="text-slate-500">${i18n.t('noEvent','Aucun événement.')}</p></div></section><section class="sari-tile p-4 text-xs"><b>${i18n.t('offlineFirstArchitecture','Architecture offline-first :')}</b> ${i18n.t('offlineFirstDescription','IndexedDB reste le cache local et la file de synchronisation. La cible active reçoit ensuite les mutations via le connecteur serveur.')}</section></div>`;
    }

    // Data Tools Tab
    return `
      <div class="sari-tile p-6 space-y-6">
        <div class="border-b border-slate-200 dark:border-slate-800 pb-3">
          <h3 class="font-extrabold text-lg text-slate-900 dark:text-white">Outils de Données, Exports CSV & Sauvegardes Système</h3>
          <p class="text-xs text-slate-500 mt-0.5">
            Exportez l'ensemble des tables en CSV pour vos tableurs Excel, effectuez un backup JSON de vos 67 stores ou restaurez votre système.
          </p>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
          <!-- CSV Export Tools -->
          <div class="p-5 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 space-y-4">
            <div class="flex items-center gap-2">
              <i data-lucide="file-spreadsheet" class="w-5 h-5 text-sari-blue"></i>
              <h4 class="font-extrabold text-base text-slate-900 dark:text-white">Exportation CSV (Par Table ou Globale)</h4>
            </div>
            <p class="text-xs text-slate-600 dark:text-slate-300">
              Sélectionnez une table spécifique ou lancez un export global de toutes les données ERP au format CSV compatible UTF-8 (Excel).
            </p>

            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <button onclick="SettingsModule.exportTableCSV('products')" class="p-2.5 rounded border bg-white dark:bg-slate-900 hover:border-sari-blue text-left text-xs font-bold flex items-center justify-between">
                <span>Produits</span>
                <i data-lucide="download" class="w-3.5 h-3.5 text-sari-blue"></i>
              </button>
              <button onclick="SettingsModule.exportTableCSV('warehouses')" class="p-2.5 rounded border bg-white dark:bg-slate-900 hover:border-sari-blue text-left text-xs font-bold flex items-center justify-between">
                <span>Dépôts</span>
                <i data-lucide="download" class="w-3.5 h-3.5 text-sari-blue"></i>
              </button>
              <button onclick="SettingsModule.exportTableCSV('suppliers')" class="p-2.5 rounded border bg-white dark:bg-slate-900 hover:border-sari-blue text-left text-xs font-bold flex items-center justify-between">
                <span>Fournisseurs</span>
                <i data-lucide="download" class="w-3.5 h-3.5 text-sari-blue"></i>
              </button>
              <button onclick="SettingsModule.exportTableCSV('shipments')" class="p-2.5 rounded border bg-white dark:bg-slate-900 hover:border-sari-blue text-left text-xs font-bold flex items-center justify-between">
                <span>Expéditions</span>
                <i data-lucide="download" class="w-3.5 h-3.5 text-sari-blue"></i>
              </button>
              <button onclick="SettingsModule.exportTableCSV('tenders')" class="p-2.5 rounded border bg-white dark:bg-slate-900 hover:border-sari-blue text-left text-xs font-bold flex items-center justify-between">
                <span>Appels Offres</span>
                <i data-lucide="download" class="w-3.5 h-3.5 text-sari-blue"></i>
              </button>
              <button onclick="SettingsModule.exportTableCSV('customers')" class="p-2.5 rounded border bg-white dark:bg-slate-900 hover:border-sari-blue text-left text-xs font-bold flex items-center justify-between">
                <span>Clients</span>
                <i data-lucide="download" class="w-3.5 h-3.5 text-sari-blue"></i>
              </button>
              <button onclick="SettingsModule.exportTableCSV('orders')" class="p-2.5 rounded border bg-white dark:bg-slate-900 hover:border-sari-blue text-left text-xs font-bold flex items-center justify-between">
                <span>Commandes BL</span>
                <i data-lucide="download" class="w-3.5 h-3.5 text-sari-blue"></i>
              </button>
              <button onclick="SettingsModule.exportTableCSV('auditLogs')" class="p-2.5 rounded border bg-white dark:bg-slate-900 hover:border-sari-blue text-left text-xs font-bold flex items-center justify-between">
                <span>Audit Logs</span>
                <i data-lucide="download" class="w-3.5 h-3.5 text-sari-blue"></i>
              </button>
            </div>

            <div class="pt-2 border-t">
              <button onclick="SettingsModule.exportAllStoresCSV()" class="sari-btn w-full py-2.5 bg-sari-blue hover:bg-sari-blue/90 text-white font-extrabold text-xs">
                <i data-lucide="file-down" class="w-4 h-4"></i> EXPORTER TOUTES LES TABLES EN CSV
              </button>
            </div>
          </div>

          <!-- JSON Backup & Demo Dataset -->
          <div class="p-5 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 space-y-4">
            <div class="flex items-center gap-2">
              <i data-lucide="hard-drive-download" class="w-5 h-5 text-sari-lime-dark"></i>
              <h4 class="font-extrabold text-base text-slate-900 dark:text-white">Sauvegarde JSON & Restauration Système</h4>
            </div>
            <p class="text-xs text-slate-600 dark:text-slate-300">
              Générez un snapshot complet au format .json du système, incluant les paramètres, catalogues, et historiques de soumission.
            </p>

            <div class="space-y-2">
              <button onclick="SettingsModule.exportSQLDump()" class="sari-btn w-full py-2.5 bg-sari-blue text-white font-extrabold text-xs"><i data-lucide="database-backup" class="w-4 h-4"></i> EXPORT COMPLET MYSQL (.SQL)</button>
              <button onclick="SettingsModule.backupJSON()" class="sari-btn w-full py-2.5 bg-sari-lime hover:bg-sari-lime/90 text-slate-900 font-extrabold text-xs">
                <i data-lucide="download" class="w-4 h-4"></i> TÉLÉCHARGER SAUVEGARDE COMPLÈTE (.JSON)
              </button>
              <button onclick="SettingsModule.restoreJSON()" class="sari-btn w-full py-2.5 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white font-bold text-xs">
                <i data-lucide="upload" class="w-4 h-4"></i> IMPORTER UNE SAUVEGARDE (.JSON)
              </button>
            </div>

          </div>
        </div>
      </div>
    `;
  },

  async openTradeRegisterManager(){await app.navigate('commerceDirection');CommerceDirectionModule.state.tab='tradeRegisters';await CommerceDirectionModule.render();},

  applyTradeRegister(id){const register=this.state.tradeRegisters.find(item=>item.id===id);if(!register)return;const values={'cfg-name':register.legalName,'cfg-addr':register.address,'cfg-nif':register.nif,'cfg-rc':register.registerNumber,'cfg-ai':register.nai||register.ai,'cfg-nis':register.nis};for(const[field,value]of Object.entries(values)){const input=document.getElementById(field);if(input&&value!=null)input.value=value;}app.showToast('Informations fiscales chargées; vous pouvez les surcharger manuellement.','info');},

  async saveCompanySettings(e) {
    e.preventDefault();
    const newSettings = {
      ...this.state.settings,
      companyName: document.getElementById('cfg-name').value.trim(),
      companyType: document.getElementById('cfg-company-type')?.value || '',
      companySubtitle: document.getElementById('cfg-sub').value.trim(),
      address: document.getElementById('cfg-addr').value.trim(),
      phone: document.getElementById('cfg-phone').value.trim(),
      mobile: document.getElementById('cfg-mobile').value.trim(),
      fax: document.getElementById('cfg-fax').value.trim(),
      whatsapp: document.getElementById('cfg-whatsapp').value.trim(),
      website: document.getElementById('cfg-website').value.trim(),
      linkedin: document.getElementById('cfg-linkedin').value.trim(),
      facebook: document.getElementById('cfg-facebook').value.trim(),
      youtube: document.getElementById('cfg-youtube').value.trim(),
      email: document.getElementById('cfg-email').value.trim(),
      selectedTradeRegisterId: document.getElementById('cfg-rc-autocomplete')?.value || '',
      fiscalSource: document.getElementById('cfg-rc-autocomplete')?.value ? 'rc' : 'auto',
      showFiscalOnHrDocuments: document.getElementById('cfg-show-fiscal-hr')?.checked!==false,
      fiscalMismatchBehavior: document.getElementById('cfg-fiscal-mismatch')?.value||'alert',
      nif: document.getElementById('cfg-nif').value.trim(),
      rc: document.getElementById('cfg-rc').value.trim(),
      ai: document.getElementById('cfg-ai').value.trim(),
      nis: document.getElementById('cfg-nis').value.trim(),
      currency: document.getElementById('cfg-currency').value,
      defaultBankAccountId: document.getElementById('cfg-default-bank-account').value,
      bankRib: this.state.bankAccounts.find(a=>a.id===document.getElementById('cfg-default-bank-account').value)?.iban || ''
    };

    this.state.settings = newSettings;
    await window.sariDB.save('settings', newSettings);
    this.applyBranding(newSettings);
    window.app.showToast('Coordonnées de l\'entreprise enregistrées !', 'success');
    await this.render();
  },

  externalPayload(){return{type:document.getElementById('ext-db-type').value,host:document.getElementById('ext-db-host').value.trim(),port:Number(document.getElementById('ext-db-port').value),database:document.getElementById('ext-db-name').value.trim(),username:document.getElementById('ext-db-user').value.trim(),password:document.getElementById('ext-db-password').value,ssl:document.getElementById('ext-db-ssl').value==='true',active:document.getElementById('ext-db-active').value==='true'};},
  externalTypeChanged(type){const ports={mysql:3306,postgresql:5432,mongodb:27017},labels={mysql:'MySQL',postgresql:'PostgreSQL',mongodb:'MongoDB'};document.getElementById('ext-db-port').value=ports[type];const target=document.getElementById('external-migration-target'),button=document.getElementById('external-migration-start'),step=document.getElementById('external-migration-step');if(target)target.textContent=labels[type];if(button)button.disabled=true;if(step)step.textContent=i18n.t('saveTargetBeforeMigration','Enregistrez la nouvelle cible avant de migrer.');},
  dbFeedbackText(result={},success=false){if(success)return i18n.t('connectionSucceeded','Connexion réussie.');const messages={DB_NOT_ACTIVE:i18n.t('dbNotActive','La cible doit être enregistrée et active avant la migration.'),DB_NOT_CONFIGURED:i18n.t('dbNotConfigured','Enregistrez une base MySQL, PostgreSQL ou MongoDB avant la prévalidation.'),CLIENT_TIMEOUT:i18n.t('connectionTimeout','Délai de connexion dépassé. Vérifiez le réseau, le pare-feu et la liste blanche.'),ETIMEDOUT:i18n.t('connectionTimeout','Délai de connexion dépassé. Vérifiez le réseau, le pare-feu et la liste blanche.'),ECONNREFUSED:i18n.t('connectionRefused','Connexion refusée. Vérifiez que le serveur de base de données est démarré et que le port est ouvert.'),ENOTFOUND:i18n.t('hostNotFound','Hôte introuvable. Vérifiez le nom DNS ou l’adresse IP.'),ER_ACCESS_DENIED_ERROR:i18n.t('mysqlAccessDenied','Identifiant ou mot de passe MySQL incorrect.'),ER_BAD_DB_ERROR:i18n.t('mysqlDatabaseMissing','La base MySQL demandée n’existe pas.'),'28P01':i18n.t('postgresAccessDenied','Identifiant ou mot de passe PostgreSQL incorrect.'),'3D000':i18n.t('postgresDatabaseMissing','La base PostgreSQL demandée n’existe pas.'),MongoServerSelectionError:i18n.t('mongoUnavailable','Aucun serveur MongoDB joignable dans le délai imparti.'),MongoServerError:i18n.t('mongoRejected','MongoDB a refusé la connexion ou l’opération.'),NETWORK_ERROR:i18n.t('networkError','Le serveur ne répond pas. Vérifiez votre connexion.'),INVALID_RESPONSE:i18n.t('invalidServerResponse','Réponse serveur invalide.'),PREFLIGHT_NETWORK_ERROR:i18n.t('preflightNetworkError','La prévalidation ne peut pas joindre le serveur.')};return messages[result.code]||i18n.t('connectionFailed','Échec de connexion.');},
  showExternalFeedback(result,success){const el=document.getElementById('external-db-feedback'),message=this.dbFeedbackText(result,success);if(el)el.innerHTML=`<div class="p-3 rounded border ${success?'bg-green-50 border-green-300 text-green-800':'bg-red-50 border-red-300 text-red-700'}"><b>${success?i18n.t('connectionSuccessMark','✓ Connexion réussie'):i18n.t('connectionFailureMark','✗ Échec de connexion')}</b><p class="text-xs">${SariUtils.escapeHtml(message)}</p>${result.code?`<code class="block text-[10px] mt-1">${SariUtils.escapeHtml(result.code)} • ${SariUtils.escapeHtml(result.target||'')}</code>`:''}${result.serverVersion?`<small class="block mt-1">${i18n.t('serverLabel','Serveur')}: ${SariUtils.escapeHtml(result.serverVersion)}</small>`:''}${result.latencyMs!==undefined?`<span class="sari-badge mt-1">${result.latencyMs} ms</span>`:''}</div>`;},
  async testExternalDB(){const payload=this.externalPayload(),feedback=document.getElementById('external-db-feedback'),controller=new AbortController(),timeoutMs=15000,timer=setTimeout(()=>controller.abort('connection-test-timeout'),timeoutMs);if(feedback)feedback.innerHTML=`<div class="p-3 border rounded flex gap-2"><i data-lucide="loader-2" class="animate-spin"></i>${i18n.t('realConnectionInProgress','Connexion réelle en cours…')} <span class="text-slate-400">(${i18n.t('maximum','maximum')} ${timeoutMs/1000}s)</span></div>`;window.SariIcons?.hydrate();try{const response=await fetch('/api/db/test',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:controller.signal});let result;try{result=await response.json();}catch(_){result={success:false,error:`Réponse serveur invalide (HTTP ${response.status}).`,code:'INVALID_RESPONSE'};}if(response.ok&&result.success)result.message=`${result.message}. Test validé : sélectionnez « Backend actif : Oui », puis cliquez sur « Tester & enregistrer » pour pouvoir prévalider.`;this.showExternalFeedback(result,response.ok&&result.success);return response.ok&&result.success;}catch(error){const timedOut=error?.name==='AbortError'||controller.signal.aborted;this.showExternalFeedback({error:timedOut?`Le test a été arrêté après ${timeoutMs/1000} secondes. Vérifiez l’hôte, le port, le pare-feu et redémarrez le serveur Node après une mise à jour.`:error.message,code:timedOut?'CLIENT_TIMEOUT':'NETWORK_ERROR'},false);return false;}finally{clearTimeout(timer);await Promise.race([this.refreshDbDiagnostics(),new Promise(resolve=>setTimeout(resolve,2000))]);}},
  async syncAllNow(button){
    // Second click while running = stop request: the button turns into
    // "Arrêter" for the whole run (backfill + queue) instead of being disabled.
    if(this._syncAllRunning){
      if(window.syncController?.requestSyncStop?.()){
        if(button){button.disabled=true;button.innerHTML=`<i data-lucide="square"></i>${i18n.t('dbSyncStopping','Arrêt en cours…')}`;button.title=i18n.t('dbSyncStopTitle','Arrêter la synchronisation en cours');if(typeof lucide!=='undefined')lucide.createIcons();}
      }
      return;
    }
    const original=button?button.innerHTML:'';
    const originalTitle=button?button.title:'';
    this._syncAllRunning=true;
    const operation=window.syncController?.beginSyncOperation?.();
    try{
      if(button){button.disabled=false;button.innerHTML=`<i data-lucide="square"></i>${i18n.t('dbSyncStopButton','Arrêter')}`;button.title=i18n.t('dbSyncStopTitle','Arrêter la synchronisation en cours (les éléments non envoyés resteront en attente)');if(typeof lucide!=='undefined')lucide.createIcons();}
      if(window.dbAdapter?.currentDriver==='indexeddb'||!window.dbAdapter?.driverConfig?.serverManaged){app.showToast('Base externe inactive : vérifiez la configuration ci-dessus puis réessayez.','warning');return;}
      window.syncController._suppressBackfillToast=true;
      const result=await window.syncController.backfillExistingData({force:true}).catch(error=>{console.warn('[Settings] Full sync failed',error);return null;});
      window.syncController._suppressBackfillToast=false;
      if(result?.stopped||operation?.stopped){
        app.showToast(i18n.t('dbSyncStoppedSummary','Synchronisation arrêtée : {migrated} enregistrement(s) envoyé(s) avant l’arrêt. Le reste sera repris au prochain lancement.').replace('{migrated}',result?.migrated||0),'warning');
        return;
      }
      const queue=await window.syncController.processSyncQueue().catch(()=>null);
      if(queue?.stopped){
        app.showToast(i18n.t('dbSyncStoppedQueue','Synchronisation arrêtée pendant le traitement de la file : les éléments restants seront repris au prochain lancement.'),'warning');
        return;
      }
      if(result?.skipped)app.showToast('Synchronisation ignorée (base externe inactive).','warning');
      else if(result){
        const queueNote=`${result.alreadyRunning?' Backfill déjà terminé par une passe précédente.':''}${queue&&((queue.failed||0)+(queue.paused||0)>0)?` File : ${queue.failed||0} échec(s), ${queue.paused||0} en attente.`:''}`;
        const warn=Boolean(result.failed)||Boolean(queue?.failed)||Boolean(queue?.paused);
        app.showToast(`Synchronisation complète : ${result.migrated||0} enregistrement(s) migré(s), ${result.verified||0} vérifié(s)${result.failed?`, ${result.failed} échec(s)`:''}.${queueNote}${warn?' Voir le journal de diagnostic ci-dessous.':''}`,warn?'warning':'success');
      }
    }finally{
      window.syncController?.endSyncOperation?.(operation);
      if(button){button.innerHTML=original;button.title=originalTitle;button.disabled=true;}
      await Promise.race([this.refreshDbDiagnostics(),new Promise(resolve=>setTimeout(resolve,2000))]);
      this._syncAllRunning=false;
      if(button)button.disabled=false;
    }
  },
  async restoreFromExternalDB(button){const original=button?button.innerHTML:'';try{if(!await DialogManager.confirm(i18n.t('dbRestoreConfirm','Restaurer les données depuis la base externe ? Les enregistrements distants seront ajoutés ou mis à jour dans ce navigateur ; vos versions locales plus récentes sont conservées.')))return;if(button){button.disabled=true;button.innerHTML=i18n.t('dbRestoreRunning','Restauration…');}const summary=await sariDB.pullExternalRecords();if(!summary)throw new Error(i18n.t('dbRestoreUnavailable','Base externe inactive ou indisponible : activez la synchronisation MySQL dans la configuration ci-dessus.'));const {added,updated,skipped,errors}=summary;app.showToast(i18n.t('dbRestoreSummary','Restauration terminée : {added} ajout(s), {updated} mise(s) à jour, {skipped} conservé(s) localement.').replace('{added}',added).replace('{updated}',updated).replace('{skipped}',skipped),'success');if(errors.length)app.showToast(errors.join(' • '),'warning');setTimeout(()=>window.location.reload(),700);}catch(error){app.showToast(error.message||i18n.t('dbRestoreUnavailable','Base externe inactive ou indisponible.'),'error');}finally{if(button){button.disabled=false;button.innerHTML=original;}}},
async saveExternalDB(event){event.preventDefault();const payload=this.externalPayload(),controller=new AbortController(),timer=setTimeout(()=>controller.abort('configuration-timeout'),18000);try{const response=await fetch('/api/db/config',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:controller.signal}),result=await response.json();this.showExternalFeedback(result,response.ok);if(response.ok){this.state.externalDbConfig=result;await dbAdapter.setDriver(result.active?result.type:'indexeddb',{serverManaged:true});if(result.active){syncController.pauseNoticeShown=false;setTimeout(()=>{syncController.backfillExistingData({force:true}).then(()=>syncController.processSyncQueue()).catch(error=>console.warn('[Settings] External backfill failed',error));},250);}app.showToast(`Connexion ${String(result.type).toUpperCase()} enregistrée côté serveur.`,'success');await this.render();}return response.ok;}catch(error){const timedOut=error?.name==='AbortError'||controller.signal.aborted;this.showExternalFeedback({error:timedOut?'Enregistrement interrompu après 18 secondes. Vérifiez la cible et redémarrez le serveur Node.':error.message,code:timedOut?'CLIENT_TIMEOUT':'NETWORK_ERROR'},false);return false;}finally{clearTimeout(timer);await Promise.race([this.refreshDbDiagnostics(),new Promise(resolve=>setTimeout(resolve,2000))]);}},
  startDbDiagnosticPolling(){this.stopDbDiagnosticPolling();this._dbDiagnosticTimer=setInterval(()=>{if(app.activeModule==='settings'&&this.state.activeTab==='database')this.refreshDbDiagnostics();else this.stopDbDiagnosticPolling();},1500);},
  stopDbDiagnosticPolling(){if(this._dbDiagnosticTimer){clearInterval(this._dbDiagnosticTimer);this._dbDiagnosticTimer=null;}},
  async refreshDbDiagnostics(){try{const response=await fetch('/api/db/diagnostics',{credentials:'same-origin',cache:'no-store'});if(response.ok)this.state.dbDiagnostics=(await response.json()).entries||[];}catch(_){}this.renderDbDiagnostics();},
  diagnosticEventLabel(event=''){const keys={'connection.attempt':'connectionAttempt','connection.step':'connectionStep','connection.success':'connectionSuccess','connection.failure':'connectionFailure','configuration.saved':'configurationSaved','migration.schema.created':'migrationSchemaCreated','migration.preflight':'migrationPreflight','migration.preflight.result':'migrationPreflight','migration.batch.start':'migrationBatchStart','migration.record.failure':'migrationRecordFailure','migration.batch.failure':'migrationRecordFailure','migration.batch.complete':'migrationBatchComplete'};return i18n.t(keys[event]||'diagnosticEvent',event);},
  diagnosticMessage(entry={}){const details=entry.details||{},target=details.target||'',store=details.store||'',table=details.table||'';switch(entry.event){case'connection.attempt':return `${i18n.t('connectionAttempt','Tentative de connexion')} • ${target}`;case'connection.step':return `${i18n.t('connectionStep','Étape de connexion')} • ${target}`;case'connection.success':return `${i18n.t('connectionSuccess','Connexion réussie')} • ${target}${details.latencyMs!=null?` • ${details.latencyMs} ms`:''}`;case'connection.failure':return `${i18n.t('connectionFailure','Échec de connexion')} • ${target}${details.code?` • ${details.code}`:''}`;case'configuration.saved':return `${i18n.t('configurationSaved','Configuration enregistrée')} • ${String(details.type||'').toUpperCase()}`;case'migration.schema.created':return `${i18n.t('migrationSchemaCreated','Schéma de migration créé')} • ${table}`;case'migration.preflight':return `${i18n.t('migrationPreflight','Prévalidation de migration')} • ${target}`;case'migration.preflight.result':return `${i18n.t(details.ready?'targetReady':'targetNotReady',details.ready?'Cible prête.':'Cible non prête.')} • ${target}`;case'migration.batch.start':return `${i18n.t('migrationBatchStart','Démarrage du lot de migration')} • ${store} • ${details.attempted||0}`;case'migration.record.failure':return `${i18n.t('migrationRecordFailure','Échec d’un enregistrement')} • ${store}/${details.id||'—'}`;case'migration.batch.failure':return `${i18n.t('migrationRecordFailure','Échec du lot de migration')} • ${store}${details.code?` • ${details.code}`:''}`;case'migration.batch.complete':return `${i18n.t('migrationBatchComplete','Lot de migration terminé')} • ${store} • ${details.migrated||0}/${details.attempted||0}`;default:return this.diagnosticEventLabel(entry.event);}},
  renderDbDiagnostics(){const consoleEl=document.getElementById('external-db-console');if(!consoleEl)return;const rows=this.state.dbDiagnostics||[];consoleEl.innerHTML=rows.length?rows.slice(-200).map(entry=>`<div class="db-console-line ${entry.level}"><time>${new Date(entry.timestamp).toLocaleTimeString(i18n.currentLang==='ar'?'ar-DZ':i18n.currentLang==='en'?'en-GB':'fr-FR')}</time><b>${SariUtils.escapeHtml(this.diagnosticEventLabel(entry.event))}</b><span>${SariUtils.escapeHtml(this.diagnosticMessage(entry))}</span>${entry.details?.code?`<code>${SariUtils.escapeHtml(entry.details.code)}</code>`:''}</div>`).join(''):`<p class="text-slate-500">${i18n.t('noEvent','Aucun événement.')}</p>`;consoleEl.scrollTop=consoleEl.scrollHeight;},
  async clearDbDiagnostics(){await fetch('/api/db/diagnostics',{method:'DELETE',credentials:'same-origin'}).catch(()=>null);this.state.dbDiagnostics=[];this.renderDbDiagnostics();},
  async preflightExternalMigration(){const step=document.getElementById('external-migration-step'),config=this.state.externalDbConfig||{};if(!['mysql','postgresql','mongodb'].includes(config.type)||!config.active){const error={error:'Le test de connexion est réussi, mais la cible n’est pas encore enregistrée et active.',code:!config.active?'DB_NOT_ACTIVE':'DB_NOT_CONFIGURED',hint:'Sélectionnez « Backend actif : Oui », puis cliquez sur « Tester & enregistrer » avant de prévalider.'};this.showExternalFeedback(error,false);if(step)step.textContent=error.hint;return false;}if(step)step.textContent=`Prévalidation de ${String(config.type).toUpperCase()}…`;try{const response=await fetch('/api/db/migration/preflight',{credentials:'same-origin',cache:'no-store'}),result=await response.json();this.showExternalFeedback({message:result.message||result.error,code:result.code,target:result.target,hint:result.hint},response.ok&&result.ready);await this.refreshDbDiagnostics();return response.ok&&result.ready;}catch(error){this.showExternalFeedback({error:error.message,code:'PREFLIGHT_NETWORK_ERROR'},false);return false;}},
  updateMigrationProgress(processed,total,label=''){const percent=total?Math.min(100,Math.round(processed/total*100)):100,bar=document.getElementById('external-migration-progress'),text=document.getElementById('external-migration-percent'),step=document.getElementById('external-migration-step');if(bar)bar.style.width=`${percent}%`;if(text)text.textContent=`${percent}%`;if(step)step.textContent=`${label}${total?` • ${processed}/${total} enregistrement(s)`:''}`;},
  migrationSummaryHtml(summaries){return summaries.map(summary=>`<div class="p-3 border rounded ${summary.failed.length?'border-amber-400':'border-green-300'}"><b>${SariUtils.escapeHtml(summary.storeName)}</b><p class="text-xs">${summary.migrated}/${summary.total} migré(s) • ${summary.verified||0} vérifié(s) • ${summary.failed.length} échec(s)</p>${summary.failed.slice(0,3).map(error=>`<small class="block text-red-600">${SariUtils.escapeHtml(String(error.id))}: ${SariUtils.escapeHtml(error.reason)}</small>`).join('')}</div>`).join('');},
  async migrateToExternalDB(){if(this.state.migrationRunning)return;const ready=await this.preflightExternalMigration();if(!ready)return;this.updateMigrationProgress(0,0,'Réparation des identifiants numériques locaux…');await sariDB.backfillNumericIdsAndReferences();const dependencyOrder=['warehouses','vatRates','documentCodes','sequenceCounters','countries','clientTypes','supplierTypes','bankTypes','productCategories','logisticsStatuses','incoterms','paymentMethods','banks','bankAccounts','suppliers','customers','products','productLots','employees','salaryHistory','shareholders','shareholderHistory','companyRegisters','documentTemplates','cnasDeclarations','casnosDeclarations','socialAccounts','companyMinutes','tradeRegisters','tradeRegisterHistory','commerceRequests','payslips','jobPostings','tenders','shipments','orders','purchaseDocuments'];const available=Array.from(sariDB.db.objectStoreNames).filter(name=>!['recordSequences','syncQueue'].includes(name)),stores=[...dependencyOrder.filter(name=>available.includes(name)),...available.filter(name=>!dependencyOrder.includes(name))],results=document.getElementById('external-migration-results'),button=document.getElementById('external-migration-start'),summaries=[];this.state.migrationRunning=true;if(button)button.disabled=true;const data=[];let total=0,processed=0;for(const storeName of stores){const records=await sariDB.getAll(storeName);data.push({storeName,records});total+=records.length;}results.innerHTML='<p class="text-sm">Migration en cours…</p>';document.getElementById('external-migration-progress')?.classList.add('active');this.updateMigrationProgress(0,total,`Démarrage vers ${String(this.state.externalDbConfig?.type||'externe').toUpperCase()}`);try{for(const {storeName,records} of data){let migrated=0,verified=0,failed=[];if(!records.length){summaries.push({storeName,migrated,verified,failed,total:0});continue;}const chunkSize=storeName==='documents'?1:25;for(let offset=0;offset<records.length;offset+=chunkSize){const chunk=records.slice(offset,offset+chunkSize);this.updateMigrationProgress(processed,total,`${storeName} • lot ${Math.floor(offset/chunkSize)+1}/${Math.ceil(records.length/chunkSize)}`);try{const response=await fetch('/api/db/migrate-batch',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({storeName,records:chunk})}),result=await response.json();if(response.ok){migrated+=result.migrated||0;verified+=result.verified||0;failed.push(...(result.failed||[]));}else failed.push({id:'batch',reason:`${result.code||'ERROR'}: ${result.error||'Erreur serveur'}`});}catch(error){failed.push({id:'network',reason:error.message});}processed+=chunk.length;this.updateMigrationProgress(processed,total,storeName);await this.refreshDbDiagnostics();}summaries.push({storeName,migrated,verified,failed,total:records.length});results.innerHTML=this.migrationSummaryHtml(summaries);}this.updateMigrationProgress(total,total,summaries.some(summary=>summary.failed.length)?'Migration terminée avec anomalies':'Migration terminée et vérifiée');app.showToast(`Migration terminée : ${summaries.reduce((sum,item)=>sum+item.migrated,0)} migré(s), ${summaries.reduce((sum,item)=>sum+item.verified,0)} vérifié(s).`,summaries.some(item=>item.failed.length)?'warning':'success');}finally{this.state.migrationRunning=false;if(button)button.disabled=false;document.getElementById('external-migration-progress')?.classList.remove('active');await this.refreshDbDiagnostics();}},

  async switchDriver(driverType) {
    if (window.dbAdapter) {
      await window.dbAdapter.setDriver(driverType);
      window.app.showToast(`Moteur de base de données basculé vers: ${driverType.toUpperCase()}`, 'success');
      await this.render();
    }
  },

  async saveDBConfig(e) {
    e.preventDefault();
    const curDriver = (window.dbAdapter && window.dbAdapter.currentDriver) || 'indexeddb';
    const cfg = {
      host: document.getElementById('db-host').value.trim(),
      port: Number(document.getElementById('db-port').value),
      database: document.getElementById('db-name').value.trim(),
      user: document.getElementById('db-user').value.trim()
    };
    if (window.dbAdapter) {
      await window.dbAdapter.setDriver(curDriver, cfg);
      window.app.showToast(`Configuration DB [${curDriver}] mise à jour !`, 'success');
      await this.testDBConnection(curDriver);
    }
  },

  async testDBConnection(driverType) {
    const feedbackEl = document.getElementById('db-test-feedback');
    if (!feedbackEl || !window.dbAdapter) return;

    feedbackEl.innerHTML = `
      <div class="p-4 bg-sari-blue/10 border border-sari-blue rounded flex items-center gap-3 text-xs">
        <i data-lucide="loader-2" class="w-5 h-5 text-sari-blue animate-spin"></i>
        <span>Test de connexion au moteur <strong>${driverType.toUpperCase()}</strong> en cours...</span>
      </div>
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();

    const res = await window.dbAdapter.testConnection(driverType);

    feedbackEl.innerHTML = `
      <div class="p-4 rounded border-2 ${res.success ? 'bg-sari-lime/15 border-sari-lime-dark text-slate-900 dark:text-white' : 'bg-red-500/15 border-red-500 text-red-700 dark:text-red-300'} space-y-1 text-xs">
        <div class="flex items-center justify-between">
          <span class="font-extrabold text-sm flex items-center gap-2">
            <i data-lucide="${res.success ? 'check-circle-2' : 'alert-circle'}" class="w-5 h-5 ${res.success ? 'text-sari-lime-dark' : 'text-red-500'}"></i>
            ${res.message}
          </span>
          <span class="sari-badge ${res.success ? 'bg-sari-lime/30 text-sari-lime-dark' : 'bg-red-500/30 text-red-500'} font-mono-tech">
            Latence : ${res.latencyMs} ms
          </span>
        </div>
        ${res.details ? `<p class="text-slate-600 dark:text-slate-300 font-medium pl-7">${res.details}</p>` : ''}
      </div>
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  async exportTableCSV(storeName) {
    try {
      const data = await window.sariDB.getAll(storeName);
      if (!data || !data.length) {
        window.app.showToast(`Aucune donnée à exporter pour [${storeName}]`, 'warning');
        return;
      }
      SariUtils.exportToCSV(data, `sari-systeme-${storeName}-${new Date().toISOString().split('T')[0]}.csv`);
      window.app.showToast(`Exportation CSV de [${storeName}] réussie`, 'success');
    } catch (e) {
      window.app.showToast('Erreur lors de l\'exportation CSV', 'error');
    }
  },

  async exportAllStoresCSV() {
    const stores = Array.from(window.sariDB.db?.objectStoreNames || []).filter(name=>!['syncQueue'].includes(name));
    let totalExported = 0;
    for (const s of stores) {
      const data = await window.sariDB.getAll(s);
      if (data && data.length) {
        SariUtils.exportToCSV(data, `sari-systeme-ALL-${s}-${new Date().toISOString().split('T')[0]}.csv`);
        totalExported++;
        await new Promise(r => setTimeout(r, 300)); // slight pause between downloads
      }
    }
    window.app.showToast(`${totalExported} tables exportées en CSV !`, 'success');
  },

  async exportSQLDump(){try{const sql=await sariDB.exportSQL(),blob=new Blob([sql],{type:'application/sql;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`sari-systeme-full-dump-${new Date().toISOString().slice(0,10)}.sql`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);app.showToast('Dump SQL MySQL complet généré.','success');}catch(error){console.error(error);app.showToast('Erreur pendant la génération SQL.','error');}},

  async backupJSON() {
    try {
      const exportData = await window.sariDB.exportJSON();
      const jsonString = JSON.stringify(exportData, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sari-systeme-backup-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      window.app.showToast('Sauvegarde JSON générée avec succès', 'success');
    } catch (e) {
      window.app.showToast('Erreur lors de la sauvegarde JSON', 'error');
    }
  },

  restoreJSON() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const json = JSON.parse(evt.target.result);
          await window.sariDB.importJSON(json);
          window.app.showToast('Données importées avec succès !', 'success');
          setTimeout(() => window.location.reload(), 1000);
        } catch (err) {
          window.app.showToast('Fichier JSON invalide', 'error');
        }
      };
      reader.readAsText(file);
    };
    input.click();
  },


  logoUploader(field, previewId, value='') {
    return `<div class="logo-drop-zone mt-5" ondragover="event.preventDefault();this.classList.add('dragging')" ondragleave="this.classList.remove('dragging')" ondrop="SettingsModule.dropLogo(event,'${field}','${previewId}')"><img id="${previewId}" src="${value||'/assets/sari-logo.svg'}" class="h-28 max-w-full mx-auto object-contain" alt="Aperçu logo"><p class="text-xs font-bold mt-3">${i18n.t('dragImageHere','Glissez une image ici')}</p><p class="text-[10px] text-slate-400">PNG, JPEG, WEBP ou SVG • 2 Mo max.</p><label class="sari-btn px-4 py-2 mt-3 bg-sari-blue text-white text-xs cursor-pointer">Choisir un fichier<input type="file" accept="image/*" class="hidden" onchange="SettingsModule.selectLogo(this.files[0],'${field}','${previewId}')"></label>${value?`<button onclick="SettingsModule.removeLogo('${field}')" class="doc-action text-red-600 block mx-auto mt-2">Supprimer le logo</button>`:''}</div>`;
  },
  dropLogo(event,field,previewId){event.preventDefault();event.currentTarget.classList.remove('dragging');this.selectLogo(event.dataTransfer.files[0],field,previewId);},
  selectLogo(file,field,previewId){if(!file||!file.type.startsWith('image/'))return app.showToast('Sélectionnez une image valide.','error');if(file.size>2*1024*1024)return app.showToast('Le logo ne doit pas dépasser 2 Mo.','error');const reader=new FileReader();reader.onload=async()=>{document.getElementById(previewId).src=reader.result;this.state.settings[field]=reader.result;delete this.state.settings[`${field}Original`];await sariDB.save('settings',this.state.settings);this.applyBranding(this.state.settings);app.showToast('Logo enregistré.','success');};reader.readAsDataURL(file);},
  async removeLogo(field){this.state.settings[field]='';delete this.state.settings[`${field}Original`];await sariDB.save('settings',this.state.settings);this.applyBranding(this.state.settings);this.render();},
  applyBranding(settings=this.state.settings){window.app?.applyBranding?.(settings);},
  loginConfig() {
    const defaults = { logoAlign: 'start', showCountry: true, nameAlign: 'start', showCompanyName: true, showCompanySubtitle: true };
    return { ...defaults, ...(this.state.settings?.loginConfig || {}) };
  },
  splashConfig() {
    const defaults = { showLogo: true, showTitle: true, showSubtitle: true, title: '', subtitle: '', animation: 'grid', transition: 'fade', durationMs: 450, titleSize: 0, textSize: 0 };
    return { ...defaults, ...(this.state.settings?.splashConfig || {}) };
  },
  loginSplashSections() {
    const lg = this.loginConfig(); const sp = this.splashConfig();
    const alignOpts = (current) => [['start', i18n.t('alignStart', 'Début (gauche)')], ['center', i18n.t('alignCenter', 'Centré')], ['end', i18n.t('alignEnd', 'Fin (droite)')]].map(([v, l]) => `<option value="${v}" ${current === v ? 'selected' : ''}>${l}</option>`).join('');
    const check = (id, label, checked) => `<label class="flex items-center gap-2 text-sm font-bold"><input type="checkbox" id="${id}" ${checked ? 'checked' : ''} class="w-4 h-4 accent-[#009cc5]">${label}</label>`;
    return `<section class="sari-tile p-6 mt-5">
      <h3 class="font-extrabold text-lg">${i18n.t('loginConfigTitle', 'Page de connexion : alignements et affichages')}</h3>
      <div class="grid md:grid-cols-2 xl:grid-cols-3 gap-3 mt-4">
        <label class="doc-label">${i18n.t('logoAlignWord', 'Alignement du logo')}<select id="logo-login-align" class="doc-input mt-1">${alignOpts(lg.logoAlign)}</select></label>
        <label class="doc-label">${i18n.t('nameAlignWord', 'Alignement du nom et de la description')}<select id="logo-login-name-align" class="doc-input mt-1">${alignOpts(lg.nameAlign)}</select></label>
        <label class="doc-label">${i18n.t('loginLogoAnimationWord', 'Animation d’entrée du logo')}<select id="logo-login-animation" class="doc-input mt-1"><option value="none" ${!lg.logoAnimation || lg.logoAnimation === 'none' ? 'selected' : ''}>${i18n.t('logoAnimNone', 'Aucune')}</option><option value="fade-up" ${lg.logoAnimation === 'fade-up' ? 'selected' : ''}>${i18n.t('logoAnimFadeUp', 'Fondu montant')}</option><option value="zoom" ${lg.logoAnimation === 'zoom' ? 'selected' : ''}>${i18n.t('logoAnimZoom', 'Zoom')}</option><option value="drop" ${lg.logoAnimation === 'drop' ? 'selected' : ''}>${i18n.t('logoAnimDrop', 'Chute')}</option><option value="pulse" ${lg.logoAnimation === 'pulse' ? 'selected' : ''}>${i18n.t('logoAnimPulse', 'Pulsation')}</option></select></label>
        <div class="space-y-2 pt-5">
          ${check('logo-login-show-country', i18n.t('showCountryWord', 'Afficher le pays (badge)'), lg.showCountry !== false)}
          ${check('logo-login-show-name', i18n.t('showCompanyNameWord', 'Afficher le nom de l’entreprise'), lg.showCompanyName !== false)}
          ${check('logo-login-show-subtitle', i18n.t('showCompanySubtitleWord', 'Afficher la description'), lg.showCompanySubtitle !== false)}
        </div>
      </div>
      <div class="flex justify-end mt-4"><button onclick="SettingsModule.saveLoginConfig()" class="sari-btn px-4 py-2 bg-sari-blue text-white text-xs"><i data-lucide="save" class="w-4 h-4"></i>${i18n.t('saveLoginConfig', 'Enregistrer la configuration de connexion')}</button></div>
    </section>

    <section class="sari-tile p-6 mt-5">
      <h3 class="font-extrabold text-lg">${i18n.t('splashConfigTitle', 'Page de chargement (splash)')}</h3>
      <p class="text-xs text-slate-500 mt-1">${i18n.t('splashConfigHelp', 'Textes, logo, animation et transition affichés avant la page de connexion ou la première page. Appliqués dès la première peinture grâce au cache local.')}</p>
      <div class="grid md:grid-cols-2 xl:grid-cols-3 gap-3 mt-4">
        <label class="doc-label">${i18n.t('splashTitleWord', 'Nom affiché')}<input type="text" id="splash-title" value="${SariUtils.escapeHtml(sp.title || '')}" class="doc-input mt-1" placeholder="${i18n.t('splashTitlePlaceholder', 'Nom de l’entreprise (par défaut)') }"></label>
        <label class="doc-label">${i18n.t('splashSubtitleWord', 'Texte de chargement')}<input type="text" id="splash-subtitle" value="${SariUtils.escapeHtml(sp.subtitle || '')}" class="doc-input mt-1" placeholder="${i18n.t('splashSubtitlePlaceholder', 'Ouverture de votre espace…') }"></label>
        <div class="space-y-2 pt-5">${check('splash-show-title', i18n.t('splashShowTitle', 'Afficher le titre / le nom'), sp.showTitle !== false)}${check('splash-show-subtitle', i18n.t('splashShowSubtitle', 'Afficher le texte de chargement'), sp.showSubtitle !== false)}${check('splash-show-logo', i18n.t('splashShowLogo', 'Afficher le logo'), sp.showLogo !== false)}</div>
        <label class="doc-label">${i18n.t('splashAnimationWord', 'Animation')}<select id="splash-animation" class="doc-input mt-1">
          <option value="grid" ${sp.animation === 'grid' ? 'selected' : ''}>${i18n.t('animGrid', 'Grille 3×3')}</option>
          <option value="spinner" ${sp.animation === 'spinner' ? 'selected' : ''}>${i18n.t('animSpinner', 'Anneau tournant')}</option>
          <option value="bars" ${sp.animation === 'bars' ? 'selected' : ''}>${i18n.t('animBars', 'Barres')}</option>
          <option value="pulse-logo" ${sp.animation === 'pulse-logo' ? 'selected' : ''}>${i18n.t('animPulseLogo', 'Logo pulsant')}</option><option value="dots" ${sp.animation === 'dots' ? 'selected' : ''}>${i18n.t('animDots', 'Points rebondissants')}</option><option value="orbit" ${sp.animation === 'orbit' ? 'selected' : ''}>${i18n.t('animOrbit', 'Points en orbite')}</option><option value="grid-wave" ${sp.animation === 'grid-wave' ? 'selected' : ''}>${i18n.t('animGridWave', 'Grille ondulation')}</option>
          <option value="none" ${sp.animation === 'none' ? 'selected' : ''}>${i18n.t('animNone', 'Aucune')}</option></select></label>
        <label class="doc-label">${i18n.t('splashTransitionWord', 'Transition de sortie')}<select id="splash-transition" class="doc-input mt-1">
          <option value="fade" ${sp.transition === 'fade' ? 'selected' : ''}>${i18n.t('transFade', 'Fondu')}</option>
          <option value="zoom" ${sp.transition === 'zoom' ? 'selected' : ''}>${i18n.t('transZoom', 'Zoom')}</option>
          <option value="slide" ${sp.transition === 'slide' ? 'selected' : ''}>${i18n.t('transSlide', 'Glissement vertical')}</option><option value="flip" ${sp.transition === 'flip' ? 'selected' : ''}>${i18n.t('transFlip', 'Rotation 3D')}</option><option value="blur" ${sp.transition === 'blur' ? 'selected' : ''}>${i18n.t('transBlur', 'Flou')}</option><option value="wipe" ${sp.transition === 'wipe' ? 'selected' : ''}>${i18n.t('transWipe', 'Balayage vertical')}</option>
          <option value="none" ${sp.transition === 'none' ? 'selected' : ''}>${i18n.t('transNone', 'Aucune (instantanée)')}</option></select></label>
        <label class="doc-label">${i18n.t('splashDurationWord', 'Durée de la transition (ms)')}<input type="number" min="0" max="2000" step="50" id="splash-duration" value="${sp.durationMs ?? 450}" class="doc-input mt-1"></label>
        <label class="doc-label">${i18n.t('splashTitleSizeWord', 'Taille du titre (px, 0 = automatique)')}<input type="number" min="0" max="240" step="2" id="splash-title-size" value="${sp.titleSize ?? 0}" class="doc-input mt-1"></label>
        <label class="doc-label">${i18n.t('splashTextSizeWord', 'Taille du texte de chargement (px, 0 = automatique)')}<input type="number" min="0" max="96" step="1" id="splash-text-size" value="${sp.textSize ?? 0}" class="doc-input mt-1"></label>
      </div>
      <div class="flex justify-end mt-4"><button onclick="SettingsModule.saveSplashConfig()" class="sari-btn px-4 py-2 bg-sari-blue text-white text-xs"><i data-lucide="save" class="w-4 h-4"></i>${i18n.t('saveSplashConfig', 'Enregistrer la page de chargement')}</button></div>
    </section>`;
  },
  async saveLoginConfig() {
    const cur = this.loginConfig();
    const val = (id) => document.getElementById(id)?.value ?? '';
    const chk = (id, fallback) => { const el = document.getElementById(id); return el ? Boolean(el.checked) : fallback; };
    this.state.settings.loginConfig = {
      logoAlign: ['start', 'center', 'end'].includes(val('logo-login-align')) ? val('logo-login-align') : cur.logoAlign,
      nameAlign: ['start', 'center', 'end'].includes(val('logo-login-name-align')) ? val('logo-login-name-align') : cur.nameAlign,
      showCountry: chk('logo-login-show-country', cur.showCountry !== false),
      showCompanyName: chk('logo-login-show-name', cur.showCompanyName !== false),
      showCompanySubtitle: chk('logo-login-show-subtitle', cur.showCompanySubtitle !== false),
      logoAnimation: ['none', 'fade-up', 'zoom', 'drop', 'pulse'].includes(val('logo-login-animation')) ? val('logo-login-animation') : (cur.logoAnimation || 'none')
    };
    await sariDB.save('settings', this.state.settings);
    this.applyBranding(this.state.settings);
    app.showToast(i18n.t('loginConfigSaved', 'Configuration de la page de connexion enregistrée.'), 'success');
  },
  async saveSplashConfig() {
    const cur = this.splashConfig();
    const val = (id) => document.getElementById(id)?.value ?? '';
    const chk = (id, fallback) => { const el = document.getElementById(id); return el ? Boolean(el.checked) : fallback; };
    const animations = ['grid', 'spinner', 'bars', 'pulse-logo', 'dots', 'orbit', 'grid-wave', 'none'];
    const transitions = ['fade', 'zoom', 'slide', 'flip', 'blur', 'wipe', 'none'];
    this.state.settings.splashConfig = {
      showLogo: chk('splash-show-logo', cur.showLogo !== false),
      showTitle: chk('splash-show-title', cur.showTitle !== false),
      showSubtitle: chk('splash-show-subtitle', cur.showSubtitle !== false),
      title: String(document.getElementById('splash-title') ? val('splash-title') : cur.title || '').trim(),
      subtitle: String(document.getElementById('splash-subtitle') ? val('splash-subtitle') : cur.subtitle || '').trim(),
      animation: animations.includes(val('splash-animation')) ? val('splash-animation') : cur.animation,
      transition: transitions.includes(val('splash-transition')) ? val('splash-transition') : cur.transition,
      durationMs: Math.max(0, Math.min(2000, Number(val('splash-duration')) || 0)),
      titleSize: Math.max(0, Math.min(240, Number(val('splash-title-size')) || 0)),
      textSize: Math.max(0, Math.min(96, Number(val('splash-text-size')) || 0))
    };
    window.__sariSplash = this.state.settings.splashConfig;
    await sariDB.save('settings', this.state.settings);
    this.applyBranding(this.state.settings);
    app.showToast(i18n.t('splashConfigSaved', 'Page de chargement enregistrée.'), 'success');
    this.render();
  },

  defaultLogoConfig() {
    return { header: { width: 28, height: 28, shape: 'rounded', radius: 14, background: 'transparent', backgroundColor: '#009cc5', padding: 2 }, login: { width: 64, height: 64, shape: 'none', radius: 16, background: 'transparent', backgroundColor: '#ffffff', padding: 4, placement: 'side' }, splash: { width: 96, height: 96, shape: 'none', radius: 16, background: 'transparent', backgroundColor: '#ffffff', padding: 0 }, colorReplace: { enabled: false, source: '#ffffff', tolerance: 28, replacement: '#000000', alpha: 0 }, favicon: true };
  },
  logoConfig() {
    const d = this.defaultLogoConfig(); const c = this.state.settings?.logoConfig || {};
    return { ...d, ...c, header: { ...d.header, ...(c.header || {}) }, login: { ...d.login, ...(c.login || {}) }, splash: { ...d.splash, ...(c.splash || {}) }, colorReplace: { ...d.colorReplace, ...(c.colorReplace || {}) } };
  },
  logoDimensionFields(ctx, cfg, isLogin = false) {
    const shapeOpts = [['rounded', i18n.t('shapeRounded', 'Arrondi')], ['square', i18n.t('shapeSquare', 'Carré')], ['circle', i18n.t('shapeCircle', 'Cercle')], ['none', i18n.t('shapeNone', 'Libre (sans fond)')]];
    const bgOpts = [['transparent', i18n.t('bgTransparent', 'Transparent')], ['solid', i18n.t('bgSolidColor', 'Couleur unie')]];
    const num = (key, label, value, extra = '') => `<label class="doc-label">${label}<input type="number" min="0" id="logo-${ctx}-${key}" value="${value}" class="doc-input mt-1" ${extra}></label>`;
    return `<div class="grid grid-cols-2 gap-3 mt-4">
        ${num('width', i18n.t('logoWidth', 'Largeur (px)'), cfg.width, 'min="8" max="512"')}
        ${num('height', i18n.t('logoHeight', 'Hauteur (px)'), cfg.height, 'min="8" max="512"')}
        <label class="doc-label">${i18n.t('logoShape', 'Forme du fond')}<select id="logo-${ctx}-shape" class="doc-input mt-1">${shapeOpts.map(([v, l]) => `<option value="${v}" ${cfg.shape === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${num('radius', i18n.t('logoRadius', 'Rayon (px, forme arrondie)'), cfg.radius, 'min="0" max="128"')}
        <label class="doc-label">${i18n.t('logoBackground', 'Fond du logo')}<select id="logo-${ctx}-bg" class="doc-input mt-1">${bgOpts.map(([v, l]) => `<option value="${v}" ${cfg.background === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="doc-label">${i18n.t('logoBgColor', 'Couleur du fond')}<input type="color" id="logo-${ctx}-bgcolor" value="${SariUtils.escapeHtml(cfg.backgroundColor || '#009cc5')}" class="doc-input mt-1 h-10"></label>
        ${num('padding', i18n.t('logoPadding', 'Marge interne (px)'), cfg.padding, 'min="0" max="64"')}
        ${isLogin ? `<label class="doc-label">${i18n.t('logoPlacement', 'Position sur la page de connexion')}<select id="logo-login-placement" class="doc-input mt-1"><option value="side" ${cfg.placement === 'side' ? 'selected' : ''}>${i18n.t('placementSide', 'À côté du nom')}</option><option value="above" ${cfg.placement === 'above' ? 'selected' : ''}>${i18n.t('placementAbove', 'Au-dessus du nom')}</option><option value="below" ${cfg.placement === 'below' ? 'selected' : ''}>${i18n.t('placementBelow', 'En dessous du nom')}</option></select></label>` : ''}
      </div>`;
  },
  logoContextFields(ctx, cfg, title, isLogin = false) {
    return `<section class="sari-tile p-6"><h3 class="font-extrabold text-lg">${title}</h3>${this.logoDimensionFields(ctx, cfg, isLogin)}</section>`;
  },
  logoConfigSections() {
    const cfg = this.logoConfig(); const repl = cfg.colorReplace; const s = this.state.settings || {};
    return `<div class="flex justify-end mt-4"><button onclick="SettingsModule.saveLogoConfig()" class="sari-btn px-5 py-2 bg-sari-blue text-white text-xs"><i data-lucide="save" class="w-4 h-4"></i>${i18n.t('saveLogoConfig', 'Enregistrer la configuration du logo')}</button></div>

    <section class="sari-tile p-6 mt-5">
      <h3 class="font-extrabold text-lg">${i18n.t('logoColorReplaceTitle', 'Remplacement de couleur (ALPHA)')}</h3>
      <p class="text-xs text-slate-500 mt-1">${i18n.t('logoColorReplaceHelp', 'Remplace une couleur du logo (ex. le blanc) par du transparent ou une autre couleur, avec canal alpha réglable. Le traitement part toujours du logo original conservé, sans perte cumulative.')}</p>
      <div class="grid md:grid-cols-2 xl:grid-cols-4 gap-3 mt-4">
        <label class="doc-label">${i18n.t('replTargetWord', 'Logo concerné')}<select id="logo-repl-target" class="doc-input mt-1"><option value="header" ${repl.target === 'header' || !repl.target ? 'selected' : ''}>${i18n.t('replTargetHeader', 'En-tête')}</option><option value="login" ${repl.target === 'login' ? 'selected' : ''}>${i18n.t('replTargetLogin', 'Page de connexion')}</option><option value="splash" ${repl.target === 'splash' ? 'selected' : ''}>${i18n.t('replTargetSplash', 'Écran de chargement')}</option></select></label>
        <label class="flex items-center gap-2 text-sm font-bold pt-5"><input type="checkbox" id="logo-repl-enabled" ${repl.enabled ? 'checked' : ''} class="w-4 h-4 accent-[#009cc5]">${i18n.t('replEnabled', 'Activer le remplacement')}</label>
        <label class="doc-label">${i18n.t('replSourceColor', 'Couleur à remplacer')}<input type="color" id="logo-repl-source" value="${SariUtils.escapeHtml(repl.source || '#ffffff')}" class="doc-input mt-1 h-10"></label>
        <label class="doc-label">${i18n.t('replTolerance', 'Tolérance')}<input type="number" id="logo-repl-tolerance" min="0" max="255" value="${repl.tolerance ?? 28}" class="doc-input mt-1"></label>
        <label class="doc-label">${i18n.t('replReplacementColor', 'Couleur de remplacement')}<input type="color" id="logo-repl-color" value="${SariUtils.escapeHtml(repl.replacement || '#000000')}" class="doc-input mt-1 h-10"></label>
        <label class="doc-label">${i18n.t('replAlpha', 'Alpha de remplacement (0 = transparent)')}<input type="range" min="0" max="100" id="logo-repl-alpha" value="${Math.round((Number(repl.alpha) || 0) * 100)}" class="w-full mt-2" oninput="document.getElementById('logo-repl-alpha-val').textContent=this.value+'%'"><div class="text-xs font-mono-tech" id="logo-repl-alpha-val">${Math.round((Number(repl.alpha) || 0) * 100)}%</div></label>
      </div>
      <h4 class="font-bold text-sm mt-5">${i18n.t('recolorTitle', 'Recoloration du vecteur restant (après suppression de la couleur)')}</h4>
      <div class="grid md:grid-cols-2 xl:grid-cols-4 gap-3 mt-3">
        <label class="doc-label">${i18n.t('recolorModeWord', 'Mode')}<select id="logo-recolor-mode" class="doc-input mt-1"><option value="none" ${!repl.recolorMode || repl.recolorMode === 'none' ? 'selected' : ''}>${i18n.t('recolorNone', 'Aucune (conserver les couleurs)')}</option><option value="solid" ${repl.recolorMode === 'solid' ? 'selected' : ''}>${i18n.t('recolorSolid', 'Couleur unie')}</option><option value="gradient" ${repl.recolorMode === 'gradient' ? 'selected' : ''}>${i18n.t('recolorGradient', 'Dégradé')}</option><option value="pattern" ${repl.recolorMode === 'pattern' ? 'selected' : ''}>${i18n.t('recolorPattern', 'Motif')}</option></select></label>
        <label class="doc-label">${i18n.t('recolorSolidColor', 'Couleur unie / motif (couleur A)')}<input type="color" id="logo-recolor-solid" value="${SariUtils.escapeHtml(repl.recolorSolid || '#009cc5')}" class="doc-input mt-1 h-10"></label>
        <label class="doc-label">${i18n.t('gradFromWord', 'Dégradé : couleur de départ / motif (couleur B)')}<input type="color" id="logo-grad-from" value="${SariUtils.escapeHtml(repl.gradFrom || '#009cc5')}" class="doc-input mt-1 h-10"></label>
        <label class="doc-label">${i18n.t('gradToWord', 'Dégradé : couleur de fin')}<input type="color" id="logo-grad-to" value="${SariUtils.escapeHtml(repl.gradTo || '#ebb51a')}" class="doc-input mt-1 h-10"></label>
        <label class="doc-label">${i18n.t('patternWord', 'Motif')}<select id="logo-pattern" class="doc-input mt-1"><option value="dots" ${repl.pattern === 'dots' ? 'selected' : ''}>${i18n.t('patternDots', 'Points')}</option><option value="stripesV" ${repl.pattern === 'stripesV' ? 'selected' : ''}>${i18n.t('patternStripesV', 'Rayures verticales')}</option><option value="stripesH" ${repl.pattern === 'stripesH' ? 'selected' : ''}>${i18n.t('patternStripesH', 'Rayures horizontales')}</option><option value="checker" ${repl.pattern === 'checker' ? 'selected' : ''}>${i18n.t('patternChecker', 'Damier')}</option><option value="diagonal" ${repl.pattern === 'diagonal' ? 'selected' : ''}>${i18n.t('patternDiagonal', 'Diagonales')}</option><option value="grid" ${repl.pattern === 'grid' ? 'selected' : ''}>${i18n.t('patternGrid', 'Grille')}</option></select></label>
      </div>
      <div class="flex flex-wrap gap-2 mt-4">
        <button onclick="SettingsModule.applyLogoColorReplace()" class="sari-btn px-4 py-2 bg-sari-amber text-slate-900 text-xs"><i data-lucide="wand-sparkles" class="w-4 h-4"></i>${i18n.t('applyColorReplace', 'Appliquer au logo')}</button>
        <button onclick="const a=document.getElementById('logo-repl-color'),b=document.getElementById('logo-repl-alpha');if(b){b.value=0;b.dispatchEvent(new Event('input'));}const v=document.getElementById('logo-repl-alpha-val');if(v)v.textContent='0%';" class="sari-btn px-4 py-2 bg-slate-200 dark:bg-slate-700 text-xs">${i18n.t('replTransparentPreset', 'Préréglage : transparent')}</button>
        ${(s.siteLogoOriginal || s.loginLogoOriginal || s.splashLogoOriginal) ? `<button onclick="SettingsModule.restoreLogoOriginal()" class="sari-btn px-4 py-2 bg-slate-200 dark:bg-slate-700 text-xs"><i data-lucide="rotate-ccw" class="w-4 h-4"></i>${i18n.t('restoreOriginalLogo', 'Restaurer le logo original')}</button>` : ''}
      </div>
    </section>

    <section class="sari-tile p-6 mt-5">
      <h3 class="font-extrabold text-lg">${i18n.t('faviconTitle', 'Favicon généré depuis le logo')}</h3>
      <p class="text-xs text-slate-500 mt-1">${i18n.t('faviconHelp', 'Génère les icônes 32×32 et 180×180 (et un fichier .ico) à partir du logo actuel, et les applique immédiatement à l’application.')}</p>
      <div class="flex flex-wrap gap-2 mt-4">
        <button onclick="SettingsModule.generateFavicon()" class="sari-btn px-4 py-2 bg-sari-blue text-white text-xs"><i data-lucide="image-down" class="w-4 h-4"></i>${i18n.t('generateFavicon', 'Générer le favicon')}</button>
        ${s.faviconDataUrl ? `<button onclick="SettingsModule.downloadFavicon('32')" class="sari-btn px-4 py-2 bg-slate-200 dark:bg-slate-700 text-xs">${i18n.t('downloadFavicon32', 'Télécharger favicon 32×32 (.png)')}</button>
        <button onclick="SettingsModule.downloadFavicon('180')" class="sari-btn px-4 py-2 bg-slate-200 dark:bg-slate-700 text-xs">${i18n.t('downloadFavicon180', 'Télécharger icône 180×180 (.png)')}</button>
        <button onclick="SettingsModule.downloadFavicon('ico')" class="sari-btn px-4 py-2 bg-slate-200 dark:bg-slate-700 text-xs">${i18n.t('downloadIco', 'Télécharger favicon.ico')}</button>` : ''}
      </div>
    </section>`;
  },
  async saveLogoConfig() {
    const readCtx = (ctx, base, isLogin = false) => {
      const val = (id) => document.getElementById(id)?.value ?? '';
      const entry = { width: Math.max(8, Number(val(`logo-${ctx}-width`)) || base.width), height: Math.max(8, Number(val(`logo-${ctx}-height`)) || base.height), shape: val(`logo-${ctx}-shape`) || base.shape, radius: Math.max(0, Number(val(`logo-${ctx}-radius`)) || 0), background: val(`logo-${ctx}-bg`) || base.background, backgroundColor: val(`logo-${ctx}-bgcolor`) || base.backgroundColor, padding: Math.max(0, Number(val(`logo-${ctx}-padding`)) || 0) };
      if (isLogin) entry.placement = val('logo-login-placement') || base.placement || 'side';
      return entry;
    };
    const cfg = this.logoConfig();
    const replEl = (id) => document.getElementById(id);
    this.state.settings.logoConfig = { header: readCtx('header', cfg.header), login: readCtx('login', cfg.login, true), splash: readCtx('splash', cfg.splash), colorReplace: { enabled: Boolean(replEl('logo-repl-enabled')?.checked), source: replEl('logo-repl-source')?.value || cfg.colorReplace.source, tolerance: Math.max(0, Math.min(255, Number(replEl('logo-repl-tolerance')?.value) || 0)), replacement: replEl('logo-repl-color')?.value || cfg.colorReplace.replacement, alpha: Math.max(0, Math.min(100, Number(replEl('logo-repl-alpha')?.value) || 0)) / 100, target: replEl('logo-repl-target')?.value || cfg.colorReplace.target || 'header', recolorMode: replEl('logo-recolor-mode')?.value || cfg.colorReplace.recolorMode || 'none', recolorSolid: replEl('logo-recolor-solid')?.value || cfg.colorReplace.recolorSolid || '#009cc5', gradFrom: replEl('logo-grad-from')?.value || cfg.colorReplace.gradFrom || '#009cc5', gradTo: replEl('logo-grad-to')?.value || cfg.colorReplace.gradTo || '#ebb51a', pattern: replEl('logo-pattern')?.value || cfg.colorReplace.pattern || 'dots' }, favicon: cfg.favicon !== false };
    await sariDB.save('settings', this.state.settings);
    this.applyBranding(this.state.settings);
    app.showToast(i18n.t('logoConfigSaved', 'Configuration du logo enregistrée.'), 'success');
    this.render();
  },
  patternRgb(type, x, y, main, second) {
    const on = (cond) => (cond ? second : main);
    switch (type) {
      case 'stripesV': return on(x % 12 < 6);
      case 'stripesH': return on(y % 12 < 6);
      case 'checker': return on((Math.floor(x / 8) + Math.floor(y / 8)) % 2 === 0);
      case 'diagonal': return on((x + y) % 14 < 7);
      case 'grid': return on(x % 12 < 2 || y % 12 < 2);
      case 'dots':
      default: { const dx = (x % 10) - 5; const dy = (y % 10) - 5; return on(Math.sqrt(dx * dx + dy * dy) < 3); }
    }
  },
  recolorLogoData(data, width, height, opts = {}) {
    const mode = opts.mode || 'none';
    if (mode === 'none') return 0;
    const solid = this.hexToRgb(opts.solid || '#009cc5');
    const from = this.hexToRgb(opts.gradFrom || '#009cc5');
    const to = this.hexToRgb(opts.gradTo || '#ebb51a');
    let count = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (!data[i + 3]) continue;
        let rgb = solid;
        if (mode === 'gradient') {
          const t = (x + y) / Math.max(1, width + height);
          rgb = { r: Math.round(from.r + (to.r - from.r) * t), g: Math.round(from.g + (to.g - from.g) * t), b: Math.round(from.b + (to.b - from.b) * t) };
        } else if (mode === 'pattern') {
          rgb = this.patternRgb(opts.pattern || 'dots', x, y, solid, to);
        }
        data[i] = rgb.r; data[i + 1] = rgb.g; data[i + 2] = rgb.b;
        count++;
      }
    }
    return count;
  },
  logoFieldForTarget(target) {
    return target === 'login' ? 'loginLogo' : target === 'splash' ? 'splashLogo' : 'siteLogo';
  },
  logoPreviewForTarget(target) {
    return target === 'login' ? 'logo-login-preview' : target === 'splash' ? 'logo-splash-preview' : 'logo-site-preview';
  },
  hexToRgb(hex) {
    const m = String(hex || '').trim().replace('#', '');
    const full = m.length === 3 ? m.split('').map((c) => c + c).join('') : m;
    const n = parseInt(full, 16);
    return Number.isFinite(n) ? { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 } : { r: 255, g: 255, b: 255 };
  },
  processLogoColorData(data, sourceHex, tolerance, replacementHex, alpha01) {
    const src = this.hexToRgb(sourceHex); const repl = this.hexToRgb(replacementHex);
    const tol = Math.max(0, Number(tolerance) || 0); const a = Math.round(Math.max(0, Math.min(1, Number(alpha01) || 0)) * 255);
    let count = 0;
    for (let i = 0; i + 3 < data.length; i += 4) {
      const dr = data[i] - src.r; const dg = data[i + 1] - src.g; const db = data[i + 2] - src.b;
      if (Math.sqrt(dr * dr + dg * dg + db * db) <= tol) { data[i] = repl.r; data[i + 1] = repl.g; data[i + 2] = repl.b; data[i + 3] = a; count++; }
    }
    return count;
  },
  loadLogoImage(src) {
    return new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = src; });
  },
  async applyLogoColorReplace() {
    const settings = this.state.settings || {};
    const target = document.getElementById('logo-repl-target')?.value || 'header';
    const field = this.logoFieldForTarget(target);
    const originalKey = `${field}Original`;
    const original = settings[originalKey] || settings[field] || '';
    if (!original) return app.showToast(i18n.t('uploadLogoFirst', 'Téléversez d’abord un logo.'), 'warning');
    if (/data:image\/svg/i.test(original)) return app.showToast(i18n.t('logoRasterOnly', 'Le remplacement de couleur nécessite un logo image (PNG/JPG/WebP), pas un SVG.'), 'warning');
    const deletionEnabled = Boolean(document.getElementById('logo-repl-enabled')?.checked);
    const source = document.getElementById('logo-repl-source')?.value || '#ffffff';
    const tolerance = Number(document.getElementById('logo-repl-tolerance')?.value) || 0;
    const replacement = document.getElementById('logo-repl-color')?.value || '#000000';
    const alpha = Math.max(0, Math.min(100, Number(document.getElementById('logo-repl-alpha')?.value) || 0)) / 100;
    const recolor = document.getElementById('logo-recolor-mode')?.value || 'none';
    try {
      const img = await this.loadLogoImage(original);
      const canvas = document.createElement('canvas'); canvas.width = img.naturalWidth || img.width; canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let count = 0;
      if (deletionEnabled) count += this.processLogoColorData(imageData.data, source, tolerance, replacement, alpha);
      if (recolor !== 'none') count += this.recolorLogoData(imageData.data, canvas.width, canvas.height, { mode: recolor, solid: document.getElementById('logo-recolor-solid')?.value || '#009cc5', gradFrom: document.getElementById('logo-grad-from')?.value || '#009cc5', gradTo: document.getElementById('logo-grad-to')?.value || '#ebb51a', pattern: document.getElementById('logo-pattern')?.value || 'dots' });
      ctx.putImageData(imageData, 0, 0);
      settings[originalKey] = original; settings[field] = canvas.toDataURL('image/png');
      settings.logoConfig = this.logoConfig();
      settings.logoConfig.colorReplace = { enabled: deletionEnabled, source, tolerance, replacement, alpha, target, recolorMode: recolor, recolorSolid: document.getElementById('logo-recolor-solid')?.value || '#009cc5', gradFrom: document.getElementById('logo-grad-from')?.value || '#009cc5', gradTo: document.getElementById('logo-grad-to')?.value || '#ebb51a', pattern: document.getElementById('logo-pattern')?.value || 'dots' };
      await sariDB.save('settings', settings);
      const preview = document.getElementById(this.logoPreviewForTarget(target)); if (preview) preview.src = settings[field];
      if (target === 'header' && settings.faviconDataUrl) await this.generateFavicon({ silent: true }).catch(() => null);
      this.applyBranding(settings);
      app.showToast(`${i18n.t('logoReplacedPixels', 'Pixels remplacés')} : ${count}`, count ? 'success' : 'warning');
      this.render();
    } catch (error) { app.showToast(i18n.t('logoProcessError', 'Impossible de traiter ce logo.'), 'error'); }
  },
  async restoreLogoOriginal() {
    const settings = this.state.settings || {};
    const target = document.getElementById('logo-repl-target')?.value || 'header';
    const field = this.logoFieldForTarget(target);
    const originalKey = `${field}Original`;
    if (!settings[originalKey]) return;
    settings[field] = settings[originalKey];
    await sariDB.save('settings', settings);
    if (target === 'header' && settings.faviconDataUrl) await this.generateFavicon({ silent: true }).catch(() => null);
    this.applyBranding(settings); app.showToast(i18n.t('logoRestored', 'Logo original restauré.'), 'success');
    this.render();
  },
  drawFaviconCanvas(img, size) {
    const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d');
    const ratio = Math.min(size / (img.naturalWidth || size), size / (img.naturalHeight || size));
    const w = Math.round((img.naturalWidth || size) * ratio); const h = Math.round((img.naturalHeight || size) * ratio);
    ctx.drawImage(img, Math.round((size - w) / 2), Math.round((size - h) / 2), w, h);
    return canvas;
  },
  async generateFavicon(opts = {}) {
    const settings = this.state.settings || {};
    const src = settings.siteLogo || settings.siteLogoOriginal || '';
    if (!src) return app.showToast(i18n.t('uploadLogoFirst', 'Téléversez d’abord un logo.'), 'warning');
    try {
      const img = await this.loadLogoImage(src);
      settings.faviconDataUrl = this.drawFaviconCanvas(img, 32).toDataURL('image/png');
      settings.appleTouchIconDataUrl = this.drawFaviconCanvas(img, 180).toDataURL('image/png');
      const cfg = this.logoConfig(); cfg.favicon = true; settings.logoConfig = cfg;
      await sariDB.save('settings', settings);
      this.applyBranding(settings);
      if (!opts.silent) { app.showToast(i18n.t('faviconGenerated', 'Favicon généré et appliqué.'), 'success'); this.render(); }
      return true;
    } catch (error) { if (!opts.silent) app.showToast(i18n.t('logoProcessError', 'Impossible de traiter ce logo.'), 'error'); return false; }
  },
  buildIcoBlob(pngDataUrl) {
    const binary = atob(pngDataUrl.split(',')[1] || '');
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const header = new DataView(new ArrayBuffer(6));
    header.setUint16(0, 0, true); header.setUint16(2, 1, true); header.setUint16(4, 1, true);
    const entry = new DataView(new ArrayBuffer(16));
    entry.setUint8(0, 32); entry.setUint8(1, 32); entry.setUint16(2, 1, true); entry.setUint16(4, 32, true);
    entry.setUint32(8, bytes.length, true); entry.setUint32(12, 22, true);
    return new Blob([header.buffer, entry.buffer, bytes], { type: 'image/x-icon' });
  },
  downloadFavicon(kind) {
    const settings = this.state.settings || {};
    const trigger = (href, name) => { const a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
    if (kind === '32' && settings.faviconDataUrl) trigger(settings.faviconDataUrl, 'favicon-32.png');
    else if (kind === '180' && settings.appleTouchIconDataUrl) trigger(settings.appleTouchIconDataUrl, 'apple-touch-icon-180.png');
    else if (kind === 'ico' && settings.faviconDataUrl) trigger(URL.createObjectURL(this.buildIcoBlob(settings.faviconDataUrl)), 'favicon.ico');
  },


  previewQrPattern(value){const preview=document.getElementById('barcode-qr-preview');if(preview)preview.textContent=SariUtils.buildVerificationUrl(value||'',{code:'SARI-PRO03-00001',sku:'PRO03',barcode:'3614271000101',hash:'A1B2C3',numericId:9});},
  async saveBarcodeSettings(event){event.preventDefault();const fields=['showProductName','showSku','showCategory','showLot','showExpiry','showCertification','showWarehouse','showPrice','showOrigin','showBarcode','showQr','includeHash'],record={...(this.state.barcodeLabelSettings||{}),id:'default',name:document.getElementById('barcode-config-name').value.trim()||'Étiquette produit standard',qrPattern:(document.getElementById('barcode-qr-pattern')?.value||'').trim()||'http://sari-systeme.com/verification/{code}/{hash}',updatedAt:new Date().toISOString()};fields.forEach(field=>record[field]=document.getElementById(`barcode-${field}`).checked);await sariDB.save('barcodeLabelSettings',record);this.state.barcodeLabelSettings=record;app.showToast('Configuration étiquette enregistrée.','success');this.render();},

  async saveVerificationSettings(){this.state.settings.verificationSecret=document.getElementById('cfg-verification-secret').value;await sariDB.save('settings',this.state.settings);app.showToast('Paramètres de vérification enregistrés.','success');},
  async editPaymentMethod(id=''){const old=this.state.paymentMethods.find(x=>x.id===id)||{};const v=await DialogManager.form(id?'Modifier le mode de paiement':'Nouveau mode de paiement',[{name:'code',label:'Code',value:old.code||'',required:true},{name:'fr',label:'Libellé français',value:old.label?.fr||'',required:true},{name:'ar',label:'Libellé arabe',value:old.label?.ar||''},{name:'en',label:'Libellé anglais',value:old.label?.en||''}]);if(!v)return;await sariDB.save('paymentMethods',{...old,id:id||`pay-${crypto.randomUUID()}`,code:v.code,label:{fr:v.fr,ar:v.ar,en:v.en},isActive:true});this.render();},
  async viewPaymentMethod(id){const x=this.state.paymentMethods.find(m=>m.id===id),docs=[...(await sariDB.getAll('orders')),...(await sariDB.getAll('purchaseDocuments'))].filter(d=>d.paymentMethod===x.code);await DialogManager.alert(`${x.code} • ${x.label?.fr||''} • ${docs.length} document(s) • ${i18n.formatCurrency(docs.reduce((s,d)=>s+Number(d.total||0),0))}`,{title:'Mode de paiement'});},
  async deletePaymentMethod(id){if(await DialogManager.confirm('Supprimer ce mode de paiement ?')){await sariDB.delete('paymentMethods',id);this.render();}},
  async editBankAccount(id=''){const old=this.state.bankAccounts.find(a=>a.id===id)||{},bank=this.state.banks.find(b=>b.id===old.bankId)||{};const v=await DialogManager.form(id?'Modifier le compte':'Nouveau compte bancaire',[{name:'name',label:'Nom du compte',value:old.name||'',required:true},{name:'bank',label:'Banque',value:bank.name||'',required:true},{name:'iban',label:'RIB / IBAN',value:old.iban||'',required:true},{name:'currency',label:'Devise',type:'select',value:old.currency||'DZD',options:['DZD','EUR','USD']},{name:'accountType',label:'Type de compte',type:'select',value:old.accountType||this.state.bankTypes[0]?.id,options:this.state.bankTypes.filter(x=>x.isActive).map(x=>({value:x.id,label:x.name?.[i18n.currentLang]||x.name?.fr}))},{name:'paymentMethodId',label:'Mode de paiement lié',type:'select',value:old.paymentMethodId||'',options:this.state.paymentMethods.map(m=>({value:m.id,label:m.label?.fr||m.code}))},{name:'country',label:'Pays',type:'autocomplete',value:old.countryCode||'DZA',options:this.state.countries.filter(c=>c.isActive).map(c=>({value:c.iso3,label:c.name?.[i18n.currentLang]||c.name?.fr}))},{name:'address',label:'Adresse',value:old.address||''},{name:'phone',label:'Téléphone',value:old.phone||''},{name:'contactPerson',label:'Contact',value:old.contactPerson||''},{name:'details',label:'Détails',type:'textarea',value:old.details||''},{name:'logo',label:'Logo',type:'image',value:old.logo||''}]);if(!v)return;const bankId=old.bankId||`bank-${crypto.randomUUID()}`;await sariDB.save('banks',{...bank,id:bankId,name:v.bank,isActive:true});const logo=v.logo||old.logo||'';await sariDB.save('bankAccounts',{...old,id:id||`account-${crypto.randomUUID()}`,bankId,name:v.name,iban:v.iban,currency:v.currency,accountType:v.accountType,paymentMethodId:v.paymentMethodId,countryCode:v.country,country:this.state.countries.find(c=>c.iso3===v.country)?.name?.fr||v.country,address:v.address,phone:v.phone,contactPerson:v.contactPerson,details:RichTextEditor.sanitize(v.details),logo,isActive:old.isActive??true});this.render();},
  async viewBankAccount(id){return BankAccountDetailModule.open(id);},
  async deleteBankAccount(id){if(await DialogManager.confirm('Supprimer ce compte bancaire ?')){await sariDB.delete('bankAccounts',id);this.render();}},
  async editCoupon(id=''){const old=this.state.coupons.find(x=>x.id===id)||{},values=await DialogManager.form(id?'Modifier le coupon':'Nouveau coupon',[{name:'code',label:'Code coupon',value:old.code||'',required:true},{name:'labelFr',label:'Libellé français',value:old.name?.fr||old.label||'',required:true},{name:'labelAr',label:'Libellé arabe',value:old.name?.ar||'',required:true},{name:'labelEn',label:'Libellé anglais',value:old.name?.en||'',required:true},{name:'discountExpression',label:'Valeur (% ou montant fixe)',value:old.discountExpression||(old.discountType==='percentage'?old.value+'%':old.value||''),required:true},{name:'scope',label:'Portée',type:'select',value:old.scope||'invoice',options:[{value:'invoice',label:'Document entier'},{value:'product',label:'Produit spécifique'}]},{name:'productId',label:'ID produit ciblé',value:old.productId||''},{name:'clientIds',label:'IDs clients autorisés, séparés par virgules',value:(old.clientIds||[]).join(',')},{name:'validFrom',label:'Date effective',type:'date',value:old.validFrom||old.effectiveDate||new Date().toISOString().slice(0,10),required:true},{name:'validTo',label:'Date expiration',type:'date',value:old.validTo||old.expirationDate||'',required:true},{name:'usageLimit',label:'Limite utilisation',type:'number',value:old.usageLimit??1},{name:'isActive',label:'Statut',type:'select',value:String(old.isActive??true),options:[{value:'true',label:'Actif'},{value:'false',label:'Inactif'}]}]);if(!values)return;if(new Date(values.validTo)<new Date(values.validFrom))return app.showToast('La date d’expiration doit suivre la date effective.','error');const parsed=SariUtils.parseDiscount(values.discountExpression,100),record={...old,id:id||`coupon-${crypto.randomUUID()}`,code:values.code.trim().toUpperCase(),label:values.labelFr,name:{fr:values.labelFr,ar:values.labelAr,en:values.labelEn},discountExpression:values.discountExpression,discountType:parsed.type,value:parsed.value,scope:values.scope,productId:values.productId,clientIds:String(values.clientIds||'').split(',').map(x=>x.trim()).filter(Boolean),effectiveDate:values.validFrom,expirationDate:values.validTo,validFrom:values.validFrom,validTo:values.validTo,usageLimit:Number(values.usageLimit),usageCount:old.usageCount||0,isActive:values.isActive==='true',updatedAt:new Date().toISOString()};await sariDB.save('coupons',record);app.showToast(id?'Coupon modifié.':'Coupon créé.','success');this.render();},
  async viewCoupon(id){const c=this.state.coupons.find(x=>x.id===id),label=c.name?.[i18n.currentLang]||c.label;await DialogManager.alert(`${c.code} • ${label} • ${c.discountExpression||c.value} • ${i18n.formatDate(c.validFrom||c.effectiveDate)} → ${i18n.formatDate(c.validTo||c.expirationDate)} • ${c.isActive?'Actif':'Inactif'} • Utilisations ${c.usageCount||0}/${c.usageLimit||'∞'}`,{title:'Détail du coupon'});},
  async deleteCoupon(id){if(await DialogManager.confirm('Supprimer ce coupon ?')){await sariDB.delete('coupons',id);this.render();}},
  async editReferral(){const v=await DialogManager.form('Agent / canal commercial',[{name:'name',label:'Nom',required:true},{name:'type',label:'Type',type:'select',options:['agent','referrer','channel']},{name:'commissionPercent',label:'Commission %',type:'number',value:0}]);if(!v)return;await sariDB.save('referrals',{id:`ref-${crypto.randomUUID()}`,...v,commissionPercent:Number(v.commissionPercent),isActive:true});this.render();},

  async editVatRate(id=''){const old=this.state.vatRates.find(r=>r.id===id)||{};const v=await DialogManager.form(id?'Modifier le taux TVA':'Nouveau taux TVA',[{name:'fr',label:'Libellé français',value:old.name?.fr||old.label||'',required:true},{name:'ar',label:'Libellé arabe',value:old.name?.ar||'',required:true},{name:'en',label:'Libellé anglais',value:old.name?.en||'',required:true},{name:'percentage',label:'Pourcentage',type:'number',step:'0.01',value:old.percentage??19,required:true},{name:'isDefault',label:'Taux par défaut',type:'select',value:String(!!old.isDefault),options:[{value:'false',label:'Non'},{value:'true',label:'Oui'}]}]);if(!v)return;const isDefault=v.isDefault==='true';if(isDefault)for(const rate of this.state.vatRates){rate.isDefault=false;await sariDB.save('vatRates',rate);}await sariDB.save('vatRates',{...old,id:id||`vat-${crypto.randomUUID()}`,label:v.fr,name:{fr:v.fr,ar:v.ar,en:v.en},percentage:Number(v.percentage),isDefault,isActive:old.isActive??true});this.render();},
  async deleteVatRate(id){if(await DialogManager.confirm('Supprimer ce taux ? Les documents existants conserveront leur valeur.')){await sariDB.delete('vatRates',id);this.render();}},
  processActionMeta() {
    return {
      notify_internal: { icon: 'bell', label: 'Notification interne' },
      notify_email: { icon: 'mail', label: 'E-mail externe' },
      notify_webhook: { icon: 'webhook', label: 'Appel API (webhook)' },
      stock_in: { icon: 'package-plus', label: 'Entrée de stock' },
      stock_out: { icon: 'arrow-right-left', label: 'Sortie de stock (vente)' },
      create_lot: { icon: 'boxes', label: 'Créer les lots absents' },
      create_document: { icon: 'file-plus-2', label: 'Créer un document si absent' },
      set_status: { icon: 'flag', label: 'Déclencher / changer le statut' }
    };
  },

  processActionRowHtml(action, canEdit = true) {
    const meta = this.processActionMeta()[action.type] || { icon: 'settings-2', label: action.type };
    const dis = canEdit ? '' : 'disabled';
    const txt = (name, value, placeholder = '', wide = '') => `<input type="text" data-param="${name}" value="${SariUtils.escapeHtml(value ?? '')}" placeholder="${placeholder}" class="doc-input ${wide}" ${dis}>`;
    let params = '';
    if (action.type === 'notify_internal') params = txt('messageTemplate', action.messageTemplate, 'Message (jetons {{referenceCode}} acceptés)', 'flex-1 min-w-[220px]');
    else if (action.type === 'notify_email') params = `${txt('recipients', action.recipients, 'Destinataires e-mail (séparés par des virgules)', 'min-w-[200px]')}${txt('subjectTemplate', action.subjectTemplate, 'Objet (jetons acceptés)', 'min-w-[180px]')}<textarea data-param="bodyTemplate" rows="2" placeholder="Corps du message (jetons {{...}} acceptés)" class="doc-input flex-1 min-w-[240px]" ${dis}>${SariUtils.escapeHtml(action.bodyTemplate || '')}</textarea>`;
    else if (action.type === 'notify_webhook') params = `<select data-param="method" class="doc-input" ${dis}><option value="POST" ${action.method === 'POST' ? 'selected' : ''}>POST</option><option value="GET" ${action.method === 'GET' ? 'selected' : ''}>GET</option><option value="PUT" ${action.method === 'PUT' ? 'selected' : ''}>PUT</option></select>${txt('urlTemplate', action.urlTemplate, 'https://api.exemple.test/hook?ref={{referenceCode}}&etape={{stepKey}}', 'flex-1 min-w-[260px]')}<textarea data-param="bodyTemplate" rows="2" placeholder='{"referenceCode":"{{referenceCode}}","etape":"{{stepKey}}"}' class="doc-input flex-1 min-w-[240px]" ${dis}>${SariUtils.escapeHtml(action.bodyTemplate || '')}</textarea>`;
    else if (action.type === 'stock_in') params = `<label class="inline-flex items-center gap-1 text-xs font-bold"><input type="checkbox" data-param="requireLot" class="h-5 w-5" style="accent-color:#009CC5" ${action.requireLot ? 'checked' : ''} ${dis}>Lot obligatoire</label><label class="inline-flex items-center gap-1 text-xs font-bold"><input type="checkbox" data-param="createLotIfAbsent" class="h-5 w-5" style="accent-color:#009CC5" ${action.createLotIfAbsent !== false ? 'checked' : ''} ${dis}>Créer le lot si absent</label>`;
    else if (action.type === 'stock_out') params = `<select data-param="allocation" class="doc-input" ${dis}><option value="none" ${action.allocation === 'none' ? 'selected' : ''}>Sans lot (produit seul)</option><option value="manual" ${action.allocation === 'manual' ? 'selected' : ''}>Manuelle (lot de la ligne)</option><option value="fefo" ${action.allocation === 'fefo' ? 'selected' : ''}>FEFO (péremption proche)</option></select>`;
    else if (action.type === 'create_lot') params = `<span class="text-xs text-slate-400">Crée les lots manquants d'après le n° de lot des lignes (sans mouvement de stock).</span>`;
    else if (action.type === 'create_document') params = `<select data-param="targetType" class="doc-input" ${dis}>${[['purchase_invoice', 'Facture achat'], ['purchase_order', 'Commande achat'], ['goods_receipt', 'Bon de réception'], ['sales_delivery', 'Bon de livraison'], ['sales_invoice', 'Facture vente'], ['sales_order', 'Commande vente']].map(([value, label]) => `<option value="${value}" ${action.targetType === value ? 'selected' : ''}>${label}</option>`).join('')}</select><span class="text-xs text-slate-400">Brouillon créé depuis la pièce courante, une seule fois.</span>`;
    else if (action.type === 'set_status') params = txt('targetStatus', action.targetStatus, 'Nouveau statut (ex : received, closed, paid)', 'min-w-[180px]');
    const helpBtn = ['notify_email', 'notify_webhook'].includes(action.type) ? `<button type="button" class="sari-btn px-2 py-1 bg-slate-200 dark:bg-slate-700 text-xs" onclick="SettingsModule.showProcessHelp(this)">Modèle & aide</button>` : '';
    return `<div class="process-action-row" data-type="${action.type}" ondragover="SettingsModule.dragOverProcessAction(event)">
      <span class="process-drag-handle" title="Glisser pour réordonner les sous-étapes de cette étape" draggable="true" ondragstart="SettingsModule.dragStartProcessAction(event)" ondragend="SettingsModule.dragEndProcessAction(event)">⋮⋮</span>
      <span class="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-sari-blue/10 text-sari-blue shrink-0"><i data-lucide="${meta.icon}" class="w-5 h-5"></i></span>
      <b class="text-sm text-slate-700 dark:text-slate-200">${meta.label}</b>
      <label class="inline-flex items-center gap-1 text-xs font-bold"><input type="checkbox" class="pp-action-enabled h-5 w-5" style="accent-color:#009CC5" ${action.enabled === false ? '' : 'checked'} ${dis}>Active</label>
      ${params}
      ${helpBtn}
      ${canEdit ? `<button type="button" title="Supprimer cette sous-étape" class="inline-flex items-center justify-center w-10 h-10 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30" onclick="SettingsModule.removeProcessAction(this)"><i data-lucide="trash-2" class="w-4 h-4"></i></button>` : ''}
    </div>`;
  },

  renderProductProcessTab() {
    if (!auth.can('settings', 'view')) return `<section class="sari-tile p-6 text-center text-slate-500">Aucun contenu.</section>`;
    const canEdit = auth.can('settings', 'edit');
    const cfg = ProcessConfig.normalize(this.state.settings?.productProcess || {});
    const typeOptions = Object.entries(this.processActionMeta()).map(([value, meta]) => `<option value="${value}">${meta.label}</option>`).join('');
    const stepsHtml = cfg.steps.map((step, index) => `
      <div class="process-step-row" data-step-key="${step.key}" style="animation-delay:${index * 70}ms;border-inline-start:6px solid ${SariUtils.escapeHtml(step.color || '#009CC5')}">
        <div class="flex-1 min-w-[180px]">
          <b class="text-sm text-slate-800 dark:text-white">${SariUtils.escapeHtml(step.label?.[i18n.currentLang] || step.label?.fr || step.key)}</b>
          <span class="sari-badge bg-slate-100 dark:bg-slate-800 text-slate-500 ms-1">${step.key}</span>
          <button type="button" class="text-[11px] font-bold text-sari-blue ms-2 hover:underline" onclick="SettingsModule.showProcessHelp(this)">Modèle & aide</button>
        </div>
        <label class="doc-label">Couleur<input type="color" class="pp-step-color doc-input !p-1 h-10" value="${SariUtils.escapeHtml(step.color || '#009CC5')}" ${canEdit ? '' : 'disabled'}></label>
        <label class="inline-flex items-center gap-1 text-xs font-bold"><input type="checkbox" class="pp-step-enabled h-5 w-5" style="accent-color:#009CC5" ${step.enabled !== false ? 'checked' : ''} ${canEdit ? '' : 'disabled'}>Active</label>
        <div class="pp-actions w-full ps-2 space-y-2">
          ${(step.actions || []).map(action => this.processActionRowHtml(action, canEdit)).join('') || '<p class="text-xs text-slate-400 py-1">Aucune sous-étape : cette étape ne déclenche rien.</p>'}
        </div>
        ${canEdit ? `<div class="w-full ps-2 flex flex-wrap gap-2 items-center"><select class="pp-new-action-type doc-input max-w-[260px]">${typeOptions}</select><button type="button" class="sari-btn px-3 py-2 bg-sari-blue text-white font-bold" onclick="SettingsModule.addProcessAction(this)">+ Ajouter une sous-étape</button></div>` : ''}
      </div>`).join('');
    const scriptsCard = auth.currentRole === 'admin' ? `<section class="sari-tile p-6 border-2 border-dashed border-violet-300 dark:border-violet-700">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 class="font-extrabold text-lg flex items-center gap-2">Scripts de maintenance <span class="sari-badge bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-300/50">Administrateur uniquement</span></h3>
            <p class="text-sm text-slate-500 mt-1">Scripts ponctuels de mise à jour des données existantes. Ils écrivent dans la base locale <b>et</b> se synchronisent vers la base externe (MySQL : tables <span class="font-mono-tech">product_lots</span> et <span class="font-mono-tech">product_categories</span>) via la file de synchronisation. Ils ne sont volontairement <b>pas</b> exposés dans la page Produits.</p>
          </div>
        </div>
        <div class="flex flex-wrap gap-2 mt-4">
          <button type="button" onclick="SettingsModule.recalculateAllLotCodes()" title="Recalcule le code de référence (referenceCode) de chaque lot selon le masque LOT actuel" class="sari-btn px-4 py-2 bg-violet-600/10 text-violet-700 dark:text-violet-300 border border-violet-300 dark:border-violet-700 text-sm font-bold">
            <i data-lucide="barcode"></i> Recalculer les codes de lots
          </button>
          <button type="button" onclick="SettingsModule.reorderProductCategories()" title="Renumérote les catégories produit 01, 02, … sans doublon, dans leur ordre actuel" class="sari-btn px-4 py-2 bg-amber-600/10 text-amber-700 dark:text-amber-300 border border-amber-500/40 text-sm font-bold">
            <i data-lucide="layers"></i> Réordonner les catégories produit
          </button>
        </div>
        <p class="text-xs text-slate-400 mt-3">« Recalculer les codes de lots » dé-gèle les lots auto-générés : si le masque LOT ou le produit a changé (SKU, catégorie, référence), le code de lot — et le n° de lot lorsqu’il était lui-même auto-généré — est régénéré au nouveau format, puis poussé vers MySQL. « Réordonner les catégories » garantit des codes catégorie uniques (01, 02, …) ; les produits référencent la catégorie par son ID, inchangé.</p>
      </section>` : '';
    return `<form onsubmit="SettingsModule.saveProductProcess(event)" class="space-y-4">
      ${scriptsCard}
      <section class="sari-tile p-6">
        <h3 class="font-extrabold text-lg">Processus produits, lots & commercial</h3>
        <p class="text-sm text-slate-500 mt-1">Suite commerciale complète : Devis → Commande → Réception / Bon de livraison → Facture → Paiement. Chaque étape possède ses <b>sous-étapes (actions)</b> configurables : notification interne, e-mail, appel API webhook, entrée/sortie de stock, création de lots, création de document si absent, changement de statut. Les étapes principales gardent un ordre fixe ; glissez les <b>sous-étapes</b> par leur poignée ⋮⋮ pour changer leur ordre d'exécution dans l'étape.</p>
        <p class="text-xs text-slate-400 mt-2">Les jetons <b>{{referenceCode}}</b>, <b>{{stepKey}}</b>, <b>{{total}}</b>, <b>{{currency}}</b>, <b>{{supplierName}}</b>, <b>{{customerName}}</b>, <b>{{status}}</b>, <b>{{date}}</b>, <b>{{documentType}}</b>, <b>{{documentId}}</b>, <b>{{itemsCount}}</b> sont remplacés automatiquement dans les URL, corps et messages selon la pièce en cours.</p>
      </section>
      <section class="sari-tile p-6">
        <h3 class="font-extrabold text-lg mb-4">Étapes & sous-étapes</h3>
        <div id="pp-steps" class="space-y-2">${stepsHtml}</div>
      </section>
      ${canEdit ? `<div class="flex justify-end"><button type="submit" class="sari-btn px-6 py-3 bg-sari-blue text-white font-bold">Enregistrer le processus</button></div>` : ''}
      <div id="pp-help-modal"></div>
    </form>`;
  },

  addProcessAction(button) {
    const row = button.closest('.process-step-row');
    const type = row?.querySelector('.pp-new-action-type')?.value;
    if (!row || !type) return;
    const defaultsByType = {
      notify_email: { subjectTemplate: '{{referenceCode}} — {{stepKey}}', bodyTemplate: 'Étape {{stepKey}} : {{referenceCode}} ({{total}} {{currency}}).' },
      notify_webhook: { method: 'POST', urlTemplate: '', bodyTemplate: '{"referenceCode":"{{referenceCode}}","etape":"{{stepKey}}","date":"{{date}}"}' },
      stock_out: { allocation: 'none' },
      create_document: { targetType: row.dataset.stepKey?.startsWith('purchase_') ? 'purchase_invoice' : 'sales_delivery' },
      set_status: { targetStatus: '' }
    };
    const container = row.querySelector('.pp-actions');
    container?.querySelector('p')?.remove();
    container?.insertAdjacentHTML('beforeend', this.processActionRowHtml({ type, enabled: true, ...(defaultsByType[type] || {}) }, true));
    window.SariIcons?.hydrate();
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  removeProcessAction(button) { button.closest('.process-action-row')?.remove(); },

  showProcessHelp(anchor) {
    const actionRow = anchor?.closest?.('.process-action-row');
    const stepRow = anchor?.closest?.('.process-step-row');
    const stepKey = stepRow?.dataset.stepKey || 'purchase_reception';
    const val = name => actionRow?.querySelector(`[data-param="${name}"]`)?.value || '';
    const sample = { referenceCode: 'SARI-REC26-00001', documentType: 'goods_receipt', documentId: 'pdoc-demo-123', stepKey, date: '2026-02-01T10:30:00.000Z', total: '150000', currency: 'EUR', supplierName: 'BioMed GmbH', customerName: 'CHU Mustapha Pacha', status: 'received', itemsCount: '3' };
    const sub = tpl => ProcessConfig.substitute(tpl || '', sample);
    const tokenRows = [['{{referenceCode}}', 'Référence de la pièce (REC-…, LIV-…)'], ['{{documentType}}', 'Type de document (goods_receipt, invoice…)'], ['{{documentId}}', 'ID technique interne'], ['{{stepKey}}', "Clé de l'étape déclenchée"], ['{{date}}', 'Date-heure ISO du déclenchement'], ['{{total}}', 'Total TTC de la pièce'], ['{{currency}}', 'Devise'], ['{{supplierName}}', 'Fournisseur (achats)'], ['{{customerName}}', 'Client (ventes)'], ['{{status}}', 'Statut de la pièce'], ['{{itemsCount}}', "Nombre de lignes"]].map(([token, desc]) => `<tr class="border-b dark:border-slate-700"><td class="px-2 py-1 font-mono-tech text-sari-blue">${token}</td><td class="px-2 py-1">${desc}</td><td class="px-2 py-1 font-mono-tech">${SariUtils.escapeHtml(String(sample[token.replace(/[{}]/g, '')] ?? ''))}</td></tr>`).join('');
    const currentUrl = val('urlTemplate'), currentBody = val('bodyTemplate'), currentSubject = val('subjectTemplate');
    const root = document.getElementById('pp-help-modal');
    if (!root) return;
    root.innerHTML = `<div class="fixed inset-0 z-50 sari-modal-backdrop flex items-center justify-center p-3">
      <div class="sari-tile w-full max-w-3xl max-h-[92vh] overflow-y-auto p-6 shadow-2xl">
        <header class="flex justify-between items-start border-b pb-3 mb-4">
          <div><h3 class="font-extrabold text-lg">Modèles & aide — ${SariUtils.escapeHtml(stepKey)}</h3><p class="text-xs text-slate-500">Jetons remplacés par les valeurs de la pièce en cours, dans les URL d'API, corps webhook et messages e-mail.</p></div>
          <button type="button" onclick="SettingsModule.closeProcessHelp()" class="text-slate-400 hover:text-slate-600 text-xl leading-none">×</button>
        </header>
        <table class="w-full text-sm mb-5"><thead><tr class="text-left text-xs uppercase text-slate-400 border-b dark:border-slate-700"><th class="px-2 py-1">Jeton</th><th class="px-2 py-1">Signification</th><th class="px-2 py-1">Exemple</th></tr></thead><tbody>${tokenRows}</tbody></table>
        <h4 class="font-bold text-sm mb-2">Exemple Appel API (webhook)</h4>
        <pre class="text-xs bg-slate-900 text-lime-300 rounded-xl p-3 overflow-x-auto mb-1">POST https://votre-api.test/hook?ref={{referenceCode}}&amp;etape={{stepKey}}&amp;total={{total}}</pre>
        <pre class="text-xs bg-slate-900 text-lime-300 rounded-xl p-3 overflow-x-auto mb-4">${SariUtils.escapeHtml(sub('{"referenceCode":"{{referenceCode}}","etape":"{{stepKey}}","total":"{{total}}","fournisseur":"{{supplierName}}"}'))}</pre>
        ${currentUrl || currentBody ? `<h4 class="font-bold text-sm mb-2">Vos valeurs actuelles (rendues avec l'exemple)</h4><pre class="text-xs bg-slate-100 dark:bg-slate-800 rounded-xl p-3 overflow-x-auto mb-4">${SariUtils.escapeHtml([currentUrl ? `${val('method') || 'POST'} ${sub(currentUrl)}` : '', currentBody ? sub(currentBody) : ''].filter(Boolean).join('\n'))}</pre>` : ''}
        <h4 class="font-bold text-sm mb-2">Exemple E-mail</h4>
        <pre class="text-xs bg-slate-900 text-lime-300 rounded-xl p-3 overflow-x-auto mb-4">${SariUtils.escapeHtml(sub(currentSubject || '{{referenceCode}} — {{stepKey}}') + '\n' + sub(val('bodyTemplate') || 'Étape {{stepKey}} : {{referenceCode}} ({{total}} {{currency}})'))}</pre>
        <footer class="flex justify-end"><button type="button" onclick="SettingsModule.closeProcessHelp()" class="sari-btn px-4 py-2 bg-sari-blue text-white">Fermer</button></footer>
      </div></div>`;
    window.SariIcons?.hydrate();
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  closeProcessHelp() { const root = document.getElementById('pp-help-modal'); if (root) root.innerHTML = ''; },
  _ppDraggedAction: null,
  dragStartProcessAction(event) {
    const row = event.currentTarget.closest('.process-action-row');
    this._ppDraggedAction = row;
    row?.classList.add('dragging');
    if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'move'; try { event.dataTransfer.setData('text/plain', 'process-action'); } catch (_) {} try { if (row && event.dataTransfer.setDragImage) event.dataTransfer.setDragImage(row, 12, 12); } catch (_) {} }
  },
  dragOverProcessAction(event) {
    event.preventDefault();
    const row = event.currentTarget.closest('.process-action-row');
    const dragged = this._ppDraggedAction;
    // Sub-steps can only be reordered within their own main step.
    if (!row || !dragged || row === dragged || row.parentNode !== dragged.parentNode) return;
    const rect = row.getBoundingClientRect();
    if (event.clientY > rect.top + rect.height / 2) row.parentNode.insertBefore(dragged, row.nextSibling);
    else row.parentNode.insertBefore(dragged, row);
  },
  dragEndProcessAction() {
    this._ppDraggedAction?.classList.remove('dragging');
    this._ppDraggedAction = null;
  },
  async saveProductProcess(event) {
    event.preventDefault();
    if (!auth.can('settings', 'edit')) return app.showToast('Accès non autorisé.', 'error');
    const defaults = ProcessConfig.defaults();
    const labelByKey = Object.fromEntries(defaults.steps.map(item => [item.key, item.label]));
    const steps = [...document.querySelectorAll('#pp-steps .process-step-row')].map(row => {
      const key = row.dataset.stepKey;
      const actions = [...row.querySelectorAll('.pp-actions .process-action-row')].map(actionRow => {
        const action = { type: actionRow.dataset.type, enabled: actionRow.querySelector('.pp-action-enabled')?.checked !== false };
        actionRow.querySelectorAll('[data-param]').forEach(input => {
          action[input.dataset.param] = input.type === 'checkbox' ? input.checked : input.value.trim();
        });
        return action;
      });
      return {
        key,
        label: labelByKey[key] || { fr: key, ar: key, en: key },
        color: row.querySelector('.pp-step-color')?.value || '#009CC5',
        enabled: Boolean(row.querySelector('.pp-step-enabled')?.checked),
        mode: 'manual',
        notifyInternal: actions.some(action => action.type === 'notify_internal' && action.enabled !== false),
        notifyExternal: actions.some(action => ['notify_email', 'notify_webhook'].includes(action.type) && action.enabled !== false),
        externalChannel: actions.find(action => action.type === 'notify_webhook' && action.enabled !== false) ? 'webhook' : 'email',
        externalRecipients: actions.find(action => action.type === 'notify_email' && action.enabled !== false)?.recipients || '',
        actions
      };
    });
    const config = { ...defaults, steps };
    await ProcessConfig.save(config);
    this.state.settings = { ...this.state.settings, productProcess: config };
    app.showToast('Processus produit & commercial enregistré.', 'success');
    this.render();
  },
  async persistMaintenanceRecord(storeName, record) {
    if (window.syncController?.enqueueMutation) return window.syncController.enqueueMutation(storeName, 'save', record);
    return sariDB.save(storeName, record);
  },

  async recalculateAllLotCodes() {
    if (auth.currentRole !== 'admin') return app.showToast('Accès Administrateur requis.', 'error');
    if (!await DialogManager.confirm('Script (admin) : recalculer le code de référence de TOUS les lots selon le masque LOT actuel ? Les codes auto-générés (gelés) seront mis à jour au nouveau format, en local et dans MySQL (synchro).')) return;
    const lots = await sariDB.getAll('productLots');
    const products = await sariDB.getAll('products');
    const productById = new Map(products.map(item => [item.id, item]));
    let updated = 0;
    for (const lot of lots) {
      const product = productById.get(lot.productId);
      if (!product || !window.ReferenceCodeManager?.generateLotReferenceCode) continue;
      const next = await window.ReferenceCodeManager.generateLotReferenceCode(product, lot);
      if (next && next !== lot.referenceCode) {
        const previous = lot.referenceCode;
        lot.referenceCode = next;
        if (lot.lotNumber === previous || !lot.lotNumber) lot.lotNumber = next;
        lot.updatedAt = new Date().toISOString();
        await this.persistMaintenanceRecord('productLots', lot);
        updated += 1;
      }
    }
    app.showToast(`Script terminé : ${updated} code(s) de lot mis à jour (base locale + synchro MySQL si active).`, 'success');
  },

  async reorderProductCategories() {
    if (auth.currentRole !== 'admin') return app.showToast('Accès Administrateur requis.', 'error');
    const categories = (await sariDB.getAll('productCategories')).slice().sort((a, b) => String(a.order ?? a.code ?? '').localeCompare(String(b.order ?? b.code ?? ''), undefined, { numeric: true }) || String(a.name?.fr || '').localeCompare(String(b.name?.fr || '')));
    if (!categories.length) return app.showToast('Aucune catégorie produit.', 'error');
    if (!await DialogManager.confirm(`Script (admin) : renuméroter les ${categories.length} catégories produit en 01, 02, … sans doublon ? Les produits référencent la catégorie par son ID (inchangé) ; seuls le code et l'ordre changent, en local et dans MySQL (synchro).`)) return;
    let fixed = 0;
    for (let index = 0; index < categories.length; index += 1) {
      const nextCode = String(index + 1).padStart(2, '0');
      const category = categories[index];
      if (category.code !== nextCode || Number(category.order) !== index + 1) {
        category.code = nextCode;
        category.order = index + 1;
        category.updatedAt = new Date().toISOString();
        await this.persistMaintenanceRecord('productCategories', category);
        fixed += 1;
      }
    }
    app.showToast(`Script terminé : ${fixed} catégorie(s) renumérotée(s), codes uniques 01…${String(categories.length).padStart(2, '0')} (synchro MySQL incluse si active).`, 'success');
    this.render();
  },

  documentCodeTokenHelpHtml() {
    const groups = window.ReferenceCodeManager?.tokenCatalog?.() || [];
    if (!groups.length) return '';
    const sections = groups.map(group => `<div>
      <h4 class="text-xs font-extrabold uppercase tracking-wide text-sari-blue mb-2">${SariUtils.escapeHtml(group.group)}</h4>
      <div class="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">
        ${(group.fields || []).map(field => `<div class="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-2.5 py-2"><span class="font-mono-tech font-bold text-sari-blue text-xs">${SariUtils.escapeHtml(field.token)}</span><span class="block text-[11px] text-slate-500 mt-0.5">${SariUtils.escapeHtml(field.fr)}</span><span class="block text-[10px] text-slate-400 font-mono-tech">ex. ${SariUtils.escapeHtml(field.example || '')}</span></div>`).join('')}
      </div>
    </div>`).join('');
    return `<section class="rounded-2xl border-2 border-dashed border-sari-blue/40 bg-sari-blue/5 p-4 w-full">
      <h3 class="font-extrabold flex items-center gap-2"><i data-lucide="book-open" class="w-5 h-5 text-sari-blue"></i>Champs automatiques disponibles dans les masques</h3>
      <p class="text-xs text-slate-500 mt-1">Ces jetons sont remplacés automatiquement par les valeurs de la pièce en cours, pour <b>tous les modules</b>. Règle générale : tout argument <b>*NumericId</b> du contexte alimente <b>{NOMID}</b>, tout <b>*Ref</b> alimente <b>{NOMREF}</b> et tout <b>*Code</b> alimente <b>{NOMCODE}</b> — par exemple {CUSTOMERID}, {SUPPLIERREF}, {WAREHOUSECODE}, {CATEGORYID}. Le <b>{SEQ}</b> reste le n° interne de l’enregistrement lui-même ; {PRODID} est l’ID immuable du produit.</p>
      <div class="space-y-5 mt-4 max-h-[44vh] overflow-y-auto pe-1">${sections}</div>
    </section>`;
  },

    async editDocumentCode(id=''){if(!auth.can('documentCodes',id?'edit':'create'))return app.showToast('Accès non autorisé.','error');const old=this.state.documentCodes.find(d=>d.id===id)||{};const v=await DialogManager.form(id?'Modifier le type de document':'Nouveau type de document',[{name:'code',label:'Code court',value:old.code||'NEW',required:true},{name:'designation',label:'Désignation',value:old.designation||'',required:true},{name:'designationAr',label:'Désignation (العربية)',value:old.designationI18n?.ar||''},{name:'designationEn',label:'Designation (English)',value:old.designationI18n?.en||''},{name:'description',label:'Description',type:'textarea',value:old.description||''},{name:'maskType',label:'Type de masque',type:'select',value:old.maskType||'Standard',options:['Standard','CountryBased','SubTypeBased','DateBased','TemplateBased']},{name:'mask',label:'Masque',value:old.mask||'SARI-{PREFIX}{YY}-{SEQ}',required:true,hint:'Valeurs automatiques : {PREFIX} {SEQ} {YY} {MM} {PRODID} {CUSTOMERID} {SUPPLIERID} {WAREHOUSEID}. Aide complète ci-dessous.'},{type:'html',name:'_tokenHelp',value:this.documentCodeTokenHelpHtml()},{name:'sequenceMinDigits',label:'Chiffres minimum',type:'number',value:old.sequenceMinDigits||5},{name:'resetFrequency',label:'Réinitialisation',type:'select',value:old.resetFrequency||'yearly',options:['yearly','monthly','never']},{name:'subtypes',label:'Sous-types (01:Libellé, ...)',type:'textarea',value:(old.subTypeOptions||[]).map(x=>`${x.code}:${x.label}`).join(',')}]);if(!v)return;const code=v.code.toUpperCase();const subTypeOptions=v.subtypes.split(',').map(x=>x.trim()).filter(Boolean).map(x=>{const [c,...label]=x.split(':');return{code:c,label:label.join(':')||c}});const record={...old,id:old.id||code,code,designation:v.designation,designationI18n:{fr:v.designation,ar:(v.designationAr||'').trim()||old.designationI18n?.ar||v.designation,en:(v.designationEn||'').trim()||old.designationI18n?.en||v.designation},description:v.description,mask:v.mask,maskType:v.maskType,sequenceMinDigits:Number(v.sequenceMinDigits)||5,resetFrequency:v.resetFrequency,subTypeOptions,isActive:true};record.example=ReferenceCodeManager.render(record,1,{subType:subTypeOptions[0]?.code});await sariDB.save('documentCodes',record);this.render();},
  exportDocumentCodesCsv() {
    const query = this.state.documentCodeQuery.trim().toLowerCase();
    const definitions = this.state.documentCodes.filter(def => (this.state.documentCodeMaskType === 'all' || def.maskType === this.state.documentCodeMaskType) && (this.state.documentCodeReset === 'all' || def.resetFrequency === this.state.documentCodeReset) && (!query || [def.code, def.designation, def.designationI18n?.fr, def.designationI18n?.ar, def.designationI18n?.en, def.description, def.mask, def.example].some(value => String(value || '').toLowerCase().includes(query)))).sort((a, b) => String(a.code).localeCompare(String(b.code)));
    if (!definitions.length) return app.showToast('Aucun code à exporter.', 'warning');
    const lang = i18n.currentLang === 'ar' ? 'ar' : i18n.currentLang === 'en' ? 'en' : 'fr';
    const headers = {
      fr: ['Code', 'Désignation (FR)', 'Désignation (AR)', 'Désignation (EN)', 'Description', 'Type de masque', 'Masque', 'Exemple', 'Réinitialisation', 'Chiffres min.', 'Sous-types', 'Actif'],
      ar: ['الرمز', 'التسمية (FR)', 'التسمية (AR)', 'التسمية (EN)', 'الوصف', 'نوع القناع', 'القناع', 'مثال', 'إعادة التهيئة', 'الحد الأدنى للأرقام', 'الأنواع الفرعية', 'نشط'],
      en: ['Code', 'Designation (FR)', 'Designation (AR)', 'Designation (EN)', 'Description', 'Mask type', 'Mask', 'Example', 'Reset', 'Min digits', 'Subtypes', 'Active']
    }[lang];
    const yesNo = { fr: ['Oui', 'Non'], ar: ['نعم', 'لا'], en: ['Yes', 'No'] }[lang];
    const rows = definitions.map(def => ({
      [headers[0]]: def.code,
      [headers[1]]: def.designationI18n?.fr || def.designation || '',
      [headers[2]]: def.designationI18n?.ar || '',
      [headers[3]]: def.designationI18n?.en || '',
      [headers[4]]: def.description || '',
      [headers[5]]: def.maskType || '',
      [headers[6]]: def.mask || '',
      [headers[7]]: def.example || '',
      [headers[8]]: def.resetFrequency || '',
      [headers[9]]: def.sequenceMinDigits ?? '',
      [headers[10]]: (def.subTypeOptions || []).map(option => `${option.code}:${option.label}`).join(' | '),
      [headers[11]]: def.isActive === false ? yesNo[1] : yesNo[0]
    }));
    SariUtils.exportToCSV(rows, 'sari-codes-documents.csv');
    app.showToast(`${definitions.length} code(s) exporté(s) en CSV.`, 'success');
  },
  async batchAction(action){const ids=BatchSelect.ids('documentCodes');if(!ids.length)return;if(action==='export'){const all=await sariDB.getAll('documentCodes');return BatchSelect.exportCsv('sari-codes-documents-selection.csv',all.filter(r=>ids.includes(r.id)));}if(action==='delete'){if(!auth.can('documentCodes','delete'))return app.showToast('Accès non autorisé.','error');if(!await BatchSelect.confirmDelete(ids.length))return;let done=0;for(const id of ids){await sariDB.delete('documentCodes',id);done++;}BatchSelect.clear('documentCodes');app.showToast(done+' type(s) supprimé(s).','success');this.render();}},
   async deleteDocumentCode(id){if(!auth.can('documentCodes','delete'))return app.showToast('Accès non autorisé.','error');if(await DialogManager.confirm('Supprimer ce type de référence ?')){await sariDB.delete('documentCodes',id);this.render();}},
  async editChecklistTemplate(id=''){const old=this.state.checklistTemplates.find(x=>x.id===id)||{};const v=await DialogManager.form(id?'Modifier la checklist':'Nouvelle checklist',[{name:'name',label:'Nom',value:old.name||'',required:true},{name:'description',label:'Description',value:old.description||''},{name:'items',label:'Éléments, un par ligne',type:'textarea',value:(old.items||[]).map(x=>x.label).join('\n'),required:true}]);if(!v)return;await sariDB.save('checklistTemplates',{...old,id:id||`tpl-${crypto.randomUUID()}`,name:v.name,description:v.description,items:v.items.split('\n').map(x=>x.trim()).filter(Boolean).map((label,i)=>({label,dueOffsetDays:-(i+1)})),updatedAt:new Date().toISOString()});this.render();},
  async deleteChecklistTemplate(id){if(await DialogManager.confirm('Supprimer ce modèle ? Les checklists existantes resteront intactes.')){await sariDB.delete('checklistTemplates',id);this.render();}},
  async editDocumentTemplate(id){const old=this.state.documentTemplates.find(x=>x.id===id);const v=await DialogManager.form('Propriétés du modèle',[{name:'name',label:'Nom',value:old.name,required:true},{name:'type',label:'Type',type:'select',value:old.type,options:['all','invoice','quote','purchase_order','delivery_note','purchase_invoice','purchase_quote','goods_receipt','payslip']},{name:'paperFormat',label:'Format papier',type:'select',value:old.paperFormat||'A4',options:['A4','Letter']},{name:'accent',label:'Couleur',type:'color',value:old.accent||'#009CC5'}]);if(!v)return;await sariDB.save('documentTemplates',{...old,...v});this.render();},
  async deleteDocumentTemplate(id){if(await DialogManager.confirm('Supprimer ce modèle visuel ?')){await sariDB.delete('documentTemplates',id);this.render();}},
  async duplicateDocumentTemplate(id){const source=await sariDB.getById('documentTemplates',id);if(!source)return;const clone={...SariUtils.deepClone(source),id:`${source.templateMode==='html'?'html-tpl':'doc-tpl'}-${crypto.randomUUID()}`,name:`Copie de ${source.name}`,isDefault:false,referenceCode:await ReferenceCodeManager.generate('TEM',{templateType:'DOC'}),versions:[],createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};await sariDB.save('documentTemplates',clone);app.showToast('Modèle dupliqué.','success');if(clone.templateMode==='html')TemplateDesigner.openHtml(clone.id);else TemplateDesigner.open(clone.id);},
  _downloadBlob(content, filename, mime) { const blob = new Blob([content], { type: mime }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); },
  _templateFileName(name, ext) { return `${String(name || 'modele').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'modele'}.${ext}`; },
  async exportTemplate(id) {
    const t = await sariDB.getById('documentTemplates', id); if (!t) return;
    const envelope = { format: 'sari-template', version: 1, exportedAt: new Date().toISOString(), template: SariUtils.deepClone(t) };
    this._downloadBlob(JSON.stringify(envelope, null, 2), this._templateFileName(t.name, 'saritemplate.json'), 'application/json');
    app.showToast('Modèle exporté (JSON).', 'success');
  },
  async exportTemplateHtml(id) {
    const t = await sariDB.getById('documentTemplates', id); if (!t) return;
    this._downloadBlob(t.htmlContent || '', this._templateFileName(t.name, 'html'), 'text/html');
    app.showToast('Modèle exporté (HTML).', 'success');
  },
  async importTemplate() {
    const input = document.createElement('input'); input.type = 'file'; input.accept = '.json,.saritemplate.json,.html,.htm,.txt';
    input.onchange = async () => {
      const file = input.files[0]; if (!file) return;
      try {
        const text = await file.text();
        const looksHtml = /\.(html?|txt)$/i.test(file.name) || (!text.trim().startsWith('{') && text.trim().startsWith('<'));
        if (looksHtml) {
          const name = file.name.replace(/\.[^.]+$/, '');
          const tpl = { id: `html-tpl-${crypto.randomUUID()}`, name, type: 'all', paperFormat: 'A4', accent: '#009CC5', layout: 'html', templateMode: 'html', htmlContent: TemplateEngine.sanitize(text), versions: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
          await sariDB.save('documentTemplates', tpl);
          app.showToast(`Modèle HTML « ${name} » importé.`, 'success');
        } else {
          const parsed = JSON.parse(text);
          const tpl = parsed.template || parsed;
          if (!tpl || !tpl.name) throw new Error('Format de modèle invalide (champ "template" manquant).');
          const existing = await sariDB.getById('documentTemplates', tpl.id);
          if (existing) {
            const overwrite = await DialogManager.confirm(`Le modèle « ${existing.name} » existe déjà.\n\nMettre à jour ce modèle avec le fichier importé ? (Annuler = importer comme nouvelle copie)`);
            if (overwrite) {
              await sariDB.save('documentTemplates', { ...existing, ...SariUtils.deepClone(tpl), id: existing.id, versions: [...(existing.versions || []), TemplateDesigner.snapshot(existing)].slice(-10), updatedAt: new Date().toISOString() });
              app.showToast('Modèle mis à jour depuis le fichier importé.', 'success');
            } else {
              const copy = SariUtils.deepClone(tpl); copy.id = `${copy.templateMode === 'html' ? 'html-tpl' : 'doc-tpl'}-${crypto.randomUUID()}`; copy.name = `Copie de ${copy.name}`; copy.referenceCode = ''; copy.versions = []; copy.isDefault = false;
              await sariDB.save('documentTemplates', copy);
              app.showToast('Modèle importé comme nouvelle copie.', 'success');
            }
          } else {
            await sariDB.save('documentTemplates', SariUtils.deepClone(tpl));
            app.showToast('Modèle importé.', 'success');
          }
        }
        this.render();
      } catch (e) {
        app.showToast(`Import impossible : ${e.message}`, 'error');
      }
    };
    input.click();
  },
  getTemplateBlocks(){return this.state.settings?.templateBlocks||[];},
  async editTemplateBlock(id=''){const blocks=this.getTemplateBlocks(),old=blocks.find(b=>b.id===id)||{name:'',position:'header',html:'<div style="display:flex;justify-content:space-between;border-bottom:2px solid #009CC5;padding-bottom:6px"><b>{{company.name}}</b><span>{{document.reference}} • {{document.date}}</span></div>'};const v=await DialogManager.form(id?'Modifier le bloc':'Nouveau bloc réutilisable',[{name:'name',label:'Nom',value:old.name||'',required:true},{name:'position',label:'Position',type:'select',value:old.position||'header',options:[{value:'header',label:'En-tête (haut)'},{value:'footer',label:'Pied de page (bas)'}]},{name:'html',label:'HTML (champs {{...}} autorisés)',type:'textarea',value:old.html||'',required:true}]);if(!v)return;const next=[...blocks.filter(b=>b.id!==(id||''))];if(id)next.push({...old,...v,updatedAt:new Date().toISOString()});else next.push({id:`block-${crypto.randomUUID()}`,name:v.name,position:v.position,html:TemplateEngine.sanitize(v.html),createdAt:new Date().toISOString()});this.state.settings.templateBlocks=next;await sariDB.save('settings',this.state.settings);this.render();},
  async deleteTemplateBlock(id){if(await DialogManager.confirm('Supprimer ce bloc réutilisable ?')){this.state.settings.templateBlocks=(this.getTemplateBlocks()).filter(b=>b.id!==id);await sariDB.save('settings',this.state.settings);this.render();}},
  async restoreTemplateVersion(id){const template=await sariDB.getById('documentTemplates',id),options=(template.versions||[]).map((version,index)=>({value:String(index),label:`${index+1} • ${new Date(version.savedAt).toLocaleString()}`}));if(!options.length)return;const v=await DialogManager.form('Restaurer une version',[{name:'index',label:'Version',type:'select',options}]);if(!v)return;const selected=template.versions[Number(v.index)],current=TemplateDesigner.snapshot(template),restored={...SariUtils.deepClone(selected.data),id:template.id,versions:[...template.versions,current].slice(-10),updatedAt:new Date().toISOString()};await sariDB.save('documentTemplates',restored);app.showToast('Version restaurée.','success');this.render();},

  openHelpDoc() {
    const modalEl = document.getElementById('settings-help-modal');
    if (!modalEl) return;

    modalEl.innerHTML = `
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4 sari-modal-backdrop">
        <div class="sari-tile w-full max-w-4xl bg-white dark:bg-slate-900 p-8 shadow-2xl relative max-h-[90vh] overflow-y-auto text-slate-800 dark:text-slate-200">
          <div class="flex justify-between items-center border-b pb-4 mb-6">
            <div>
              <span class="text-xs font-bold text-sari-blue uppercase">Documentation & Architecture</span>
              <h3 class="font-extrabold text-2xl text-slate-900 dark:text-white">
                SARI SYSTÈME – 4 Thèmes Natifs, Base Agnostique & Layout Full-Width Apple
              </h3>
            </div>
            <button onclick="SettingsModule.closeHelpDoc()" class="text-slate-400 hover:text-slate-600">
              <i data-lucide="x" class="w-6 h-6"></i>
            </button>
          </div>

          <div class="space-y-6 text-sm">
            <div class="p-4 bg-slate-50 dark:bg-slate-800 rounded border">
              <h4 class="font-extrabold text-base text-sari-blue mb-2">1. 4 Thèmes Natifs Apple Style</h4>
              <ul class="list-disc list-inside mt-2 space-y-1 text-xs text-slate-700 dark:text-slate-300 font-medium">
                <li><strong>Sari Classic (Défaut) :</strong> Palette officielle SARI (#009CC5, #C6DA34, #EBB51A).</li>
                <li><strong>Sari Clinical :</strong> Nuances Teal froides et sobres, optimisées pour la concentration et la densité de données.</li>
                <li><strong>Sari Sunset :</strong> Tons chauds Ambre et Orange pour les soumissions d'appels d'offres et les ventes au comptoir.</li>
                <li><strong>Sari Midnight :</strong> Vrai mode sombre à fort contraste pour le travail de nuit en entrepôt.</li>
              </ul>
            </div>

            <div class="p-4 bg-slate-50 dark:bg-slate-800 rounded border">
              <h4 class="font-extrabold text-base text-sari-lime-dark mb-2">2. Architecture de Base de Données Agnostique</h4>
              <p class="text-xs text-slate-700 dark:text-slate-300">
                Grâce au connecteur <code>DBAdapter</code>, SARI Système est 100% découplé : vous pouvez utiliser <strong>IndexedDB</strong> en mode PWA déconnecté, ou basculer en un clic vers un serveur d'entreprise <strong>MySQL 8.0</strong>, <strong>PostgreSQL 15</strong>, ou <strong>MongoDB 6.0</strong>.
              </p>
            </div>
          </div>

          <div class="mt-6 flex justify-end">
            <button onclick="SettingsModule.closeHelpDoc()" class="sari-btn px-6 py-2 bg-sari-blue text-white font-bold">
              Fermer la Documentation
            </button>
          </div>
        </div>
      </div>
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  closeHelpDoc() {
    const modalEl = document.getElementById('settings-help-modal');
    if (modalEl) modalEl.innerHTML = '';
  }
};

if (typeof window !== 'undefined') {
  window.SettingsModule = SettingsModule;
}

export {};
