/**
 * SARI Système - Sales & Distribution Module (POS + B2B Orders)
 * Quick sales & institutional B2B order builder, Barcode scanner simulator,
 * 19% TVA calculation, and printable Facture / Bon de Livraison (BL) generator.
 */

import '../signature-pad.js';

const SalesModule = {
  state: {
    orders: [],
    products: [],
    customers: [],
    warehouses: [],
    cart: [],
    selectedCustomerId: '',
    selectedWarehouseId: 'wh-alger',
    paymentMethod: 'bank_transfer',
    discountPercent: 0,
    discountExpression: '0',
    searchQuery: '',
    barcodeInput: '',
    currency: 'DZD',
    documentType: 'invoice',
    documentOrder: 0,
    documentDate: '',
    documentNote: '',
    shippingFee: 0,
    hideBLAmounts: true,
    selectedTemplateId: 'doc-tpl-classic',
    documentTemplates: [],
    vatRates: [],
    globalVatRateId: '',
    editingOrderId: '',
    linkedTenderId: '',
    linkedPurchaseDocumentIds: [],
    bankAccountId: '',
    referralId: '',
    couponCode: '', couponFeedback: null,
    purchaseDocuments: [], tenders: [], bankAccounts: [], referrals: [], coupons: [], paymentMethods: [], salesStages: [], historyPage:1, historyPageSize:10, historyStatus:'all', historyType:'all', historyCustomer:'all', historyFrom:'', historyTo:'', statsFrom:'', statsTo:'', statsCustomer:'all', documentCodes:[], tradeRegisters:[], tradeRegisterId:'', appSettings:null
  },

  async render(containerId = 'sari-main-view') {
    const container = document.getElementById(containerId);
    if (!container) return;

    this.state.orders = await window.sariDB.getAll('orders');
    this.state.tradeRegisters = await window.sariDB.getAll('tradeRegisters').catch(() => []);
    this.state.appSettings = await window.sariDB.getById('settings', 'app-settings').catch(() => null);
    if (!this.state.tradeRegisterId) this.state.tradeRegisterId = window.SariCore?.commerce?.resolveActiveRegister(this.state.tradeRegisters, this.state.appSettings?.selectedTradeRegisterId)?.id || '';
    await window.FiscalYearManager?.init?.().catch(() => []);
    this.state.products = await window.sariDB.getAll('products');
    this.state.customers = await window.sariDB.getAll('customers');
    this.state.warehouses = await window.sariDB.getAll('warehouses');
    this.state.documentTemplates = await window.sariDB.getAll('documentTemplates');
    this.state.vatRates = (await window.sariDB.getAll('vatRates')).filter(rate => rate.isActive);
    if (!this._currencyInitialized) { const settings = await window.sariDB.getById('settings', 'app-settings'); this.state.currency = settings?.currency || this.state.currency; this._currencyInitialized = true; }
    [this.state.purchaseDocuments,this.state.tenders,this.state.bankAccounts,this.state.referrals,this.state.coupons,this.state.paymentMethods,this.state.salesStages,this.state.documentCodes] = await Promise.all(['purchaseDocuments','tenders','bankAccounts','referrals','coupons','paymentMethods','salesStages','documentCodes'].map(s=>sariDB.getAll(s)));

    const pendingCustomerId=sessionStorage.getItem('sari_sales_customer_id');
    if(pendingCustomerId&&this.state.customers.some(customer=>customer.id===pendingCustomerId)){
      this.state.selectedCustomerId=pendingCustomerId;
      sessionStorage.removeItem('sari_sales_customer_id');
    }
    if (!this.state.selectedCustomerId && this.state.customers[0]) this.state.selectedCustomerId = this.state.customers[0].id;

    this.renderView(container);
  },

  today(){const d=new Date(),pad=value=>String(value).padStart(2,'0');return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;},
  recordDate(record={}){return String(record.documentDate||record.createdAt||this.today()).slice(0,10);},
  fiscalYearHint(dateStr){const manager=window.FiscalYearManager;if(!manager)return'';const year=manager.yearForDate(dateStr);return year?`${i18n.t('fiscalYear','Exercice')} ${year.code} • ${manager.statusLabel(year.status)}`:i18n.t('fiscalYearAutoHint','Exercice attribué automatiquement selon la date du document');},
  updateFiscalYearHint(dateStr){const hint=document.getElementById('sales-fiscal-year-hint');if(hint)hint.textContent=this.fiscalYearHint(dateStr);},
  activeRegister(){return window.SariCore?.commerce?.resolveActiveRegister(this.state.tradeRegisters||[],this.state.appSettings?.selectedTradeRegisterId)||null;},
  registerPanelHtml(register){
    if(!register)return `<div class="p-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 text-[11px] text-slate-400">Aucun registre de commerce configuré — ajoutez-en un dans Paramètres → Registres de commerce.</div>`;
    const row=(label,value)=>value?`<span><b class="text-slate-400 font-semibold">${label} :</b> ${SariUtils.escapeHtml(value)}</span>`:'';
    return `<div class="p-2 rounded-lg border border-sari-blue/30 bg-sari-blue/5 text-[11px] flex flex-wrap gap-x-3 gap-y-1"><span class="font-extrabold text-sari-blue w-full flex items-center gap-1"><i data-lucide="landmark" class="w-3.5 h-3.5"></i>${i18n.t('registerFiscalIdentifiers','Identifiants fiscaux du registre')}</span>${row('RC',register.registerNumber)}${row(i18n.t('legalName','Raison sociale'),register.legalName)}${row('NIF',register.nif)}${row('NAI',register.nai||register.ai)}${row('NIS',register.nis)}${row('Wilaya',register.wilaya)}${row(i18n.t('legalForm','Forme juridique'),register.legalForm)}</div>`;
  },
  setTradeRegister(id){this.state.tradeRegisterId=id||'';const panel=document.getElementById('sales-register-panel');if(panel){panel.innerHTML=this.registerPanelHtml((this.state.tradeRegisters||[]).find(r=>r.id===id)||null);if(typeof lucide!=='undefined')lucide.createIcons();}},
  canUseRouteInvoice(){return auth.currentRole==='admin'&&auth.can('fictitiousInvoices','view');},
  nextTypeOrder(type,dateStr){const manager=window.FiscalYearManager,yearId=manager?.fiscalYearIdForDate(dateStr||this.state.documentDate);const values=this.state.orders.filter(order=>this.normalizeDocumentType(order)===type&&(!yearId||!manager||manager.fiscalYearIdOf(order,'orders')===yearId)).map(order=>Number(order.fiscalSequence||(type==='route_invoice'?order.farOrder:order.order))||0);return Math.max(0,...values)+1;},
  documentTypeOptions(){const definitions=[['invoice','FAV'],['quote','DVV'],['purchase_order','BCV'],['delivery_note','LIV'],...(this.canUseRouteInvoice()?[['route_invoice','FAR']]:[])];return definitions.map(([value,code])=>{const definition=this.state.documentCodes.find(item=>item.code===code);return{value,code,label:definition?.designationI18n?.[i18n.currentLang]||definition?.designation||({invoice:'Facture vente',quote:'Devis vente',purchase_order:'Commande vente',delivery_note:'Bon de livraison',route_invoice:'Facture de route (FAR)'}[value])};});},
  currencyCodes(){const rows=OptionCatalog.options('currency');return rows.length?rows.map(row=>row.value):Object.keys(SARI_CONFIG.CURRENCIES);},
  normalizeDocumentType(order){return window.SariCore.commerce.normalizeSalesDocumentType(order);},
  documentTypeLabel(type){return this.documentTypeOptions().find(option=>option.value===type)?.label||type;},
  paymentMethodLabel(code){return window.SariCore.commerce.localizedPaymentMethod(code||'bank_transfer',this.state.paymentMethods,i18n.currentLang)||i18n.t('paymentMethod','Mode de règlement');},
  statsDocuments(){const scopedBase=window.FiscalYearManager?window.FiscalYearManager.filter(this.state.orders,'orders'):this.state.orders;const scoped=window.SariCore?.commerce?.filterByRegister?window.SariCore.commerce.filterByRegister(scopedBase,this.state.tradeRegisters||[],this.state.appSettings?.selectedTradeRegisterId):scopedBase;return window.SariCore.commerce.filterCommerceDocuments(scoped,{from:this.state.statsFrom,to:this.state.statsTo,partnerId:this.state.statsCustomer,partnerField:'customerId'});},
  setStatsFilter(field,value){this.state[field]=value;this.render();},
  salesStats(){const stats=window.SariCore.commerce.salesStatistics(this.statsDocuments()),max=Math.max(1,...stats.trend.map(([,value])=>value));return{...stats,max};},
  statisticsHtml(){const stats=this.salesStats();return `<section class="space-y-4"><div class="flex flex-col xl:flex-row xl:items-end justify-between gap-3"><div><span class="sari-badge bg-sari-blue/10 text-sari-blue">${i18n.t('salesStatistics','Statistiques des ventes')}</span><h3 class="font-extrabold text-lg mt-2">${i18n.t('monthlyTrend','Tendance mensuelle')}</h3></div><div class="grid sm:grid-cols-3 gap-2"><label class="doc-label">${i18n.t('startDate','Date début')}<input type="date" value="${this.state.statsFrom}" onchange="SalesModule.setStatsFilter('statsFrom',this.value)" class="doc-input"></label><label class="doc-label">${i18n.t('endDate','Date fin')}<input type="date" value="${this.state.statsTo}" onchange="SalesModule.setStatsFilter('statsTo',this.value)" class="doc-input"></label><label class="doc-label">${i18n.t('customer','Client')}<select onchange="SalesModule.setStatsFilter('statsCustomer',this.value)" class="doc-input"><option value="all">${i18n.t('allCustomers','Tous les clients')}</option>${this.state.customers.map(customer=>`<option value="${customer.id}" ${this.state.statsCustomer===customer.id?'selected':''}>${SariUtils.escapeHtml(customer.name)}</option>`).join('')}</select></label></div></div><div class="grid sm:grid-cols-2 xl:grid-cols-4 gap-3"><article class="sales-stat-card"><small>${i18n.t('recognizedRevenue','Chiffre d’affaires reconnu')}</small><b>${i18n.formatCurrency(stats.revenue)}</b></article><article class="sales-stat-card"><small>${i18n.t('documentCount','Nombre de documents')}</small><b>${stats.count}</b></article><article class="sales-stat-card"><small>${i18n.t('averageOrderValue','Panier moyen')}</small><b>${i18n.formatCurrency(stats.average)}</b></article><article class="sales-stat-card"><small>${i18n.t('topProduct','Produit vedette')}</small><b class="text-base">${SariUtils.escapeHtml(stats.top.name||'—')}</b><span>${stats.top.qty} unité(s)</span></article></div><div class="sales-trend-chart">${stats.trend.length?stats.trend.map(([month,value])=>`<div class="sales-trend-column"><span class="sales-trend-value">${i18n.formatCurrency(value)}</span><div style="height:${Math.max(8,Math.round(value/stats.max*100))}%"></div><small>${month}</small></div>`).join(''):`<p class="text-sm text-slate-400">${i18n.t('noDataFound','Aucune donnée')}</p>`}</div></section>`;},

  renderView(container) {
    const canWrite = window.auth && window.auth.canWrite('sales');
    const historyFiltered=this.state.orders.filter(o=>(!window.FiscalYearManager||window.FiscalYearManager.matches(o,'orders'))&&(this.canUseRouteInvoice()||this.normalizeDocumentType(o)!=='route_invoice')&&(this.state.historyStatus==='all'||o.status===this.state.historyStatus)&&(this.state.historyType==='all'||this.normalizeDocumentType(o)===this.state.historyType)&&(this.state.historyCustomer==='all'||o.customerId===this.state.historyCustomer)&&(!this.state.historyFrom||this.recordDate(o)>=this.state.historyFrom)&&(!this.state.historyTo||this.recordDate(o)<=this.state.historyTo));
    TableSort.ensure('salesHistory','order');const historySorted=TableSort.apply('salesHistory',historyFiltered,'order');
    const historyPages=Math.max(1,Math.ceil(historySorted.length/this.state.historyPageSize));this.state.historyPage=Math.min(this.state.historyPage,historyPages);const historyOrders=historySorted.slice((this.state.historyPage-1)*this.state.historyPageSize,this.state.historyPage*this.state.historyPageSize);

    // Calculate totals for cart
    let subtotal = 0;
    this.state.cart.forEach(item => {
      const gross = Number(item.qty) * Number(item.unitPrice);
      const lineDiscount=SariUtils.parseDiscount(item.discountExpression ?? (item.discountPercent ? item.discountPercent+'%' : '0'),gross); item.discountAmount=lineDiscount.amount;item.discountPercent=lineDiscount.percentage;item.total=Math.round(gross-lineDiscount.amount);
      subtotal += Number(item.total) || 0;
    });

    const globalDiscount=SariUtils.parseDiscount(this.state.discountExpression ?? (this.state.discountPercent ? this.state.discountPercent+'%' : '0'),subtotal);const discountAmount=Math.round(globalDiscount.amount);this.state.discountPercent=globalDiscount.percentage;
    const taxableAmount = subtotal - discountAmount + Number(this.state.shippingFee || 0);
    const taxAmount = Math.round(this.state.cart.reduce((sum, item) => sum + Number(item.total) * (subtotal ? (subtotal-discountAmount)/subtotal : 1) * this.getVatRate(item), 0) + Number(this.state.shippingFee || 0) * this.getVatRate({ vatRate: .19 }));
    const grandTotal = taxableAmount + taxAmount;
    const appliedCoupon=this.state.coupons.find(c=>c.code===this.state.couponCode),couponDiscountAmount=appliedCoupon?(appliedCoupon.scope==='product'?this.state.cart.filter(i=>!appliedCoupon.productId||i.productId===appliedCoupon.productId).reduce((sum,i)=>sum+Number(i.discountAmount||0),0):SariUtils.parseDiscount(appliedCoupon.discountExpression||(appliedCoupon.discountType==='percentage'?appliedCoupon.value+'%':appliedCoupon.value),subtotal).amount):0;

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Header -->
        <div class="sari-tile p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h2 class="text-xl md:text-2xl font-extrabold text-slate-900 dark:text-white" data-i18n="sales">
              ${i18n.t('sales')}
            </h2>
            <p class="text-xs md:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
              ${i18n.t('salesDescription')}
            </p>
            ${window.FiscalYearManager?`<button onclick="app.navigate('fiscalYears')" class="sari-badge bg-sari-blue/10 text-sari-blue mt-2" title="${i18n.t('fiscalYears', 'Exercices fiscaux')}"><i data-lucide="calendar-range" class="w-3 h-3"></i> ${SariUtils.escapeHtml(window.FiscalYearManager.selectionLabel())} — ${i18n.t('allFiscalYears', 'Tous les exercices (vue consolidée)')}</button>`:''}
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button onclick="SalesModule.openScannerModal()" class="sari-btn px-4 py-2 bg-sari-lime hover:bg-sari-lime/90 text-slate-900 text-sm font-bold">
              <i data-lucide="barcode"></i>
              <span>Scanner Code-barres</span>
            </button>
            <button onclick="SalesModule.exportCSV()" class="sari-btn px-3 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white text-sm">
              <i data-lucide="file-up"></i>
              <span>${i18n.t('exportCSV')}</span>
            </button>
          </div>
        </div>

        ${canWrite ? `
        <!-- Main POS & B2B Order Builder Split Workspace -->
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <!-- Left 2 Cols: Product Catalog & Scanner Search -->
          <div class="lg:col-span-2 sari-tile p-5 flex flex-col justify-between">
            <div>
              <div class="flex justify-between items-center mb-4">
                <h3 class="font-extrabold text-base text-slate-900 dark:text-white flex items-center gap-2">
                  <i data-lucide="boxes" class="text-sari-blue"></i>
                  Catalogue Produits SARI & Ajout au Panier
                </h3>
                <div class="flex items-center gap-2 text-xs">
                  <span class="text-slate-500 font-semibold">Dépôt d'expédition:</span>
                  <select
                    onchange="SalesModule.handleWarehouseSelect(this.value)"
                    class="px-2 py-1 bg-slate-50 dark:bg-slate-800 border rounded font-bold text-sari-blue"
                  >
                    ${this.state.warehouses.map(w => `
                      <option value="${w.id}" ${this.state.selectedWarehouseId === w.id ? 'selected' : ''}>${w.name}</option>
                    `).join('')}
                  </select>
                </div>
              </div>

              <!-- Quick Search Input / Scanner -->
              <div class="relative mb-4">
                <input
                  type="text"
                  id="pos-product-search"
                  value="${this.state.searchQuery}"
                  oninput="SalesModule.state.searchQuery=this.value"
                  onkeydown="SariUtils.searchKeyHandler(event,()=>SalesModule.applyProductSearch())"
                  placeholder="Rechercher ou scanner code-barres / SKU (Ex: Moniteur, Seringues, 361427...)"
                  class="w-full ps-4 pe-12 py-2.5 bg-white dark:bg-slate-800 border-2 border-slate-300 dark:border-slate-700 rounded-lg text-sm font-medium focus:outline-none focus:border-sari-blue"
                />
                <button onclick="SalesModule.applyProductSearch()" class="sari-search-submit text-sari-blue"><i data-lucide="search" class="w-4 h-4"></i></button>
              </div>

              <button onclick="CatalogPicker.open(p=>SalesModule.addToCart(p.id))" class="sari-btn px-3 py-2 mb-3 bg-slate-800 text-white text-xs"><i data-lucide="panel-right-open" class="w-4 h-4"></i> Parcourir le catalogue</button>
              <!-- Product Tile Grid -->
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto pr-1">
                ${this.getFilteredCatalog().map(p => {
                  const outOfStock = Number(p.stock) <= 0;
                  return `
                    <div
                      onclick="${outOfStock ? '' : `SalesModule.addToCart('${p.id}')`}"
                      class="p-3 bg-slate-50 dark:bg-slate-800/80 rounded border-2 ${outOfStock ? 'border-red-300 opacity-60 cursor-not-allowed' : 'border-slate-200 dark:border-slate-700 hover:border-sari-blue cursor-pointer transition'} flex justify-between items-center gap-2"
                    >
                      <div>
                        <div class="flex items-center gap-1.5">
                          <span class="text-[11px] font-mono-tech font-bold text-sari-blue">${p.sku}</span>
                          <span class="text-[10px] px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 font-bold">${i18n.getCategoryName(p.category)}</span>
                        </div>
                        <h4 class="font-bold text-sm text-slate-900 dark:text-white mt-1 line-clamp-1" ${DynamicI18n.attributes('products',p.id,'name',p.name)}>${SariUtils.escapeHtml(DynamicI18n.get('products',p.id,'name',p.name))}</h4>
                        <p class="text-xs text-slate-500 mt-0.5">Lot: <strong class="font-mono-tech">${p.lotNumber || 'N/A'}</strong></p>
                      </div>
                      <div class="text-right flex-shrink-0">
                        <div class="text-sm font-mono-tech font-extrabold text-sari-blue">${i18n.formatCurrency(p.sellingPrice)}</div>
                        <div class="text-[11px] font-bold mt-1 ${outOfStock ? 'text-red-500' : 'text-slate-600 dark:text-slate-300'}">
                          Stock: ${p.stock}
                        </div>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          </div>

          <!-- Right Col: Cart & Checkout Summary -->
          <div class="sari-tile p-5 flex flex-col justify-between border-2 border-sari-blue">
            <div>
              <div class="border-b border-slate-200 dark:border-slate-700 pb-3 mb-4">
                <span class="text-xs uppercase text-sari-blue font-extrabold tracking-wider">PANIER COMMANDE B2B / POS</span>
                <h3 class="text-lg font-bold text-slate-900 dark:text-white mt-0.5">Nouvelle Vente ou Facturation</h3>
              </div>

              <!-- Client Selector -->
              <div class="mb-4">
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Client / Institution Algérie *</label>
                <select data-sales-customer-field
                  onchange="SalesModule.handleCustomerSelect(this.value)"
                  class="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-sm font-bold focus:outline-none focus:border-sari-blue"
                >
                  ${this.state.customers.map(c => `
                    <option value="${c.id}" ${this.state.selectedCustomerId === c.id ? 'selected' : ''}>${c.name} (${c.wilaya ? i18n.getWilayaName(c.wilaya) : 'Alger'})</option>
                  `).join('')}
                </select>
              </div>

              <!-- Cart Line Items -->
              <div class="space-y-2 max-h-[220px] overflow-y-auto mb-4 pr-1">
                ${this.state.cart.length === 0 ? `
                  <div class="p-6 text-center text-slate-400 border-2 border-dashed rounded text-xs">
                    <i data-lucide="shopping-cart" class="text-xl mb-1 block"></i>
                    Aucun produit dans le panier.<br/>Cliquez ou scannez pour ajouter.
                  </div>
                ` : this.state.cart.map(item => `
                  <div class="p-2.5 bg-slate-50 dark:bg-slate-800 rounded border text-xs"><div class="flex justify-between items-center">
                    <div class="flex-1 pr-2">
                      <p class="font-bold text-slate-800 dark:text-slate-200" ${DynamicI18n.attributes('products',item.productId,'name',item.name)}>${SariUtils.escapeHtml(DynamicI18n.get('products',item.productId,'name',item.name))}</p><button type="button" onclick="SalesModule.toggleLineDesignation('${item.productId}')" class="text-[10px] flex items-center gap-1 mt-0.5 ${item.customDesignationHtml?'text-sari-blue font-bold':'text-slate-400'}" title="${i18n.t('customDesignationLabel','Désignation personnalisée (HTML) — remplace le nom du produit sur les documents imprimés, les PDF et la consultation. Laissez vide pour garder le nom du produit.')}"<i data-lucide="type" class="w-3 h-3"></i>${i18n.t('customDesignation','Désignation libre')}</button>
                      <p class="text-[11px] text-slate-500 font-mono-tech">${i18n.formatCurrency(item.unitPrice)} unitaire</p>
                    </div>
                    <div class="flex items-center gap-2">
                      <input
                        type="number"
                        min="1"
                        value="${item.qty}"
                        onchange="SalesModule.updateCartQty('${item.productId}', this.value)"
                        class="w-14 px-1.5 py-1 border rounded text-center font-mono-tech font-bold"
                      />
                      <label class="text-[9px] text-slate-400">Remise<input type="text" value="${item.discountExpression ?? (item.discountPercent ? item.discountPercent+'%' : '0')}" placeholder="10% / 500" onchange="SalesModule.updateLineDiscount('${item.productId}',this.value)" class="block w-16 px-1 py-1 border rounded text-center"></label>
                      <label class="text-[9px] text-slate-400">TVA<select onchange="SalesModule.updateLineVat('${item.productId}',this.value)" class="block w-16 px-1 py-1 border rounded">${this.state.vatRates.map(rate=>`<option value="${rate.percentage/100}" ${Number(item.vatRate??.19)===rate.percentage/100?'selected':''}>${rate.percentage}%</option>`).join('')}</select></label>
                      <span class="font-mono-tech font-extrabold text-sari-blue w-20 text-right">${i18n.formatCurrency(item.total)}</span>
                      <button onclick="SalesModule.removeFromCart('${item.productId}')" class="text-red-500 hover:text-red-700 p-1">
                        <i data-lucide="x"></i>
                      </button>
                    </div>
                    </div>${(this.state.openDesignationLines?.[item.productId]||item.customDesignationHtml)?`<div class="mt-2 line-designation-editor" onfocusout="SalesModule.syncLineDesignation('${item.productId}')">${RichTextEditor.html('sales-line-designation-'+item.productId,item.customDesignationHtml||'',i18n.t('customDesignationLabel','Désignation personnalisée (HTML) — remplace le nom du produit sur les documents imprimés, les PDF et la consultation. Laissez vide pour garder le nom du produit.'),true)}</div>`:''}
                  </div>
                `).join('')}
              </div>

              <!-- Commercial document configuration -->
              <div class="grid grid-cols-2 gap-2 mb-3 text-xs p-3 rounded-lg border bg-sari-blue/5">
                <div><label class="block font-bold mb-1">ID technique</label><input readonly value="${this.state.editingOrderId?(this.state.orders.find(order=>order.id===this.state.editingOrderId)?.numericId||'—'):i18n.t('assignedToRecord','Attribué à l’enregistrement')}" class="w-full px-2 py-1.5 border rounded bg-slate-100"></div><div><label class="block font-bold mb-1">Ordre / séquence ${this.state.documentType==='route_invoice'?'FAR':'document'}</label><input type="number" min="1" value="${this.state.documentOrder||this.nextTypeOrder(this.state.documentType)}" onchange="SalesModule.setDocumentField('documentOrder',Number(this.value))" class="w-full px-2 py-1.5 border rounded"></div>
                <div><label class="block font-bold mb-1">Date du document</label><input type="date" value="${this.state.documentDate||this.today()}" onchange="SalesModule.setDocumentField('documentDate',this.value);SalesModule.updateFiscalYearHint(this.value)" class="w-full px-2 py-1.5 border rounded" required><small class="text-[9px] text-slate-400">Par défaut : date d’ajout. Modifiable à la création et à l’édition.<br><span id="sales-fiscal-year-hint" class="font-bold text-sari-blue">${this.fiscalYearHint(this.state.documentDate||this.today())}</span></small></div>
                <div><label class="block font-bold mb-1">${i18n.t('documentTypeFilter','Type de document')}</label><select onchange="SalesModule.changeDocumentType(this.value)" class="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-800">${this.documentTypeOptions().map(option=>`<option value="${option.value}" ${this.state.documentType===option.value?'selected':''}>${SariUtils.escapeHtml(option.label)} (${option.code})</option>`).join('')}</select></div>
                <div><label class="block font-bold mb-1">${i18n.t('docTradeRegister','Registre de commerce')}</label><select onchange="SalesModule.setTradeRegister(this.value)" class="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-800">${(this.state.tradeRegisters||[]).map(r=>`<option value="${r.id}" ${(this.state.tradeRegisterId||this.activeRegister()?.id)===r.id?'selected':''}>${SariUtils.escapeHtml(r.registerNumber||r.legalName||r.id)}${r.registerKind==='annexe'?' (annexe)':''}</option>`).join('')}</select></div>
                <div class="col-span-2" id="sales-register-panel">${this.registerPanelHtml((this.state.tradeRegisters||[]).find(r=>r.id===(this.state.tradeRegisterId||this.activeRegister()?.id))||null)}</div>
                <div><label class="block font-bold mb-1">Devise</label><select onchange="SalesModule.setDocumentField('currency',this.value)" class="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-800">${this.currencyCodes().map(c=>`<option value="${c}" ${c===this.state.currency?'selected':''}>${i18n.currencyLabel(c)}</option>`).join('')}</select></div>
                <div><label class="block font-bold mb-1">Frais livraison</label><input type="number" value="${this.state.shippingFee}" onchange="SalesModule.setDocumentField('shippingFee',Number(this.value))" class="w-full px-2 py-1.5 border rounded"></div>
                <div><label class="block font-bold mb-1">TVA globale optionnelle</label><select onchange="SalesModule.setDocumentField('globalVatRateId',this.value)" class="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-800"><option value="">Taux par produit</option>${this.state.vatRates.map(rate=>`<option value="${rate.id}" ${rate.id===this.state.globalVatRateId?'selected':''}>${rate.name?.[i18n.currentLang]||rate.label}</option>`).join('')}</select></div>
                <div><label class="block font-bold mb-1">Modèle visuel</label><select onchange="SalesModule.setDocumentField('selectedTemplateId',this.value)" class="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-800">${this.state.documentTemplates.map(t=>`<option value="${t.id}" ${t.id===this.state.selectedTemplateId?'selected':''}>${t.nameI18n?.[i18n.currentLang]||t.name}</option>`).join('')}</select></div>
                <div><label class="block font-bold mb-1">Compte bancaire</label><select onchange="SalesModule.setDocumentField('bankAccountId',this.value)" class="w-full px-2 py-1.5 border rounded"><option value="">—</option>${this.state.bankAccounts.map(a=>`<option value="${a.id}" ${a.id===this.state.bankAccountId?'selected':''}>${a.name}</option>`).join('')}</select></div>
                <div><label class="block font-bold mb-1">Consultation liée</label><select onchange="SalesModule.setDocumentField('linkedTenderId',this.value)" class="w-full px-2 py-1.5 border rounded"><option value="">—</option>${this.state.tenders.map(t=>`<option value="${t.id}" ${t.id===this.state.linkedTenderId?'selected':''}>${t.referenceCode||t.id}</option>`).join('')}</select></div>
                <div><label class="block font-bold mb-1">Agent / canal</label><select onchange="SalesModule.setDocumentField('referralId',this.value)" class="w-full px-2 py-1.5 border rounded"><option value="">—</option>${this.state.referrals.map(r=>`<option value="${r.id}" ${r.id===this.state.referralId?'selected':''}>${r.name}</option>`).join('')}</select></div>
                <div class="col-span-2"><label class="block font-bold mb-1">Coupon</label><div class="flex gap-1"><div class="relative flex-1"><input id="sales-coupon" value="${this.state.couponCode}" class="w-full px-2 py-1.5 pr-8 border rounded ${this.state.couponFeedback?.type==='error'?'border-red-500':appliedCoupon?'border-green-500':''}" placeholder="SARI10">${appliedCoupon?'<i data-lucide="circle-check" class="absolute right-2 top-2 w-4 h-4 text-green-600"></i>':''}</div><button onclick="SalesModule.applyCoupon()" type="button" class="px-3 rounded bg-sari-blue text-white">Appliquer</button>${appliedCoupon?`<button onclick="SalesModule.removeCoupon()" type="button" class="px-3 rounded bg-red-100 text-red-700">Retirer</button>`:''}<button onclick="SalesModule.linkManualDiscountAsCoupon()" type="button" class="px-3 rounded bg-sari-lime text-slate-900">Lier remise manuelle</button></div>${appliedCoupon?`<p class="text-xs text-green-700 mt-1 flex items-center gap-1"><i data-lucide="check" class="w-3 h-3"></i>${appliedCoupon.name?.[i18n.currentLang]||appliedCoupon.label||appliedCoupon.code} • -${i18n.formatCurrency(couponDiscountAmount)}</p>`:this.state.couponFeedback?`<p class="text-xs text-red-600 mt-1">${SariUtils.escapeHtml(this.state.couponFeedback.message)}</p>`:''}</div>
                <div class="col-span-2"><label class="block font-bold mb-1">Documents achat liés</label><div class="flex flex-wrap gap-1">${this.state.linkedPurchaseDocumentIds.map(id=>{const d=this.state.purchaseDocuments.find(x=>x.id===id);return `<span class="sari-badge">${d?.referenceCode||id}</span>`}).join('')}</div><button type="button" onclick="SalesModule.pickPurchaseLinks()" class="sari-btn px-3 py-2 mt-2 bg-slate-800 text-white text-xs">Rechercher et lier</button></div>
                <div class="col-span-2"><label class="block font-bold mb-1">Note document</label><input value="${SariUtils.escapeHtml(this.state.documentNote)}" onchange="SalesModule.setDocumentField('documentNote',this.value)" class="w-full px-2 py-1.5 border rounded" placeholder="Conditions, instructions…"></div>
                <div class="col-span-2 p-2 rounded border bg-white dark:bg-slate-800"><b class="block">Contenu QR centralisé</b><small class="text-slate-500">Le QR est généré automatiquement avec le format configuré dans Paramètres → Étiquette code-barres. Aucun lien fixe n’est enregistré dans le formulaire.</small></div>
                <label class="col-span-2 flex items-center gap-2"><input type="checkbox" ${this.state.hideBLAmounts?'checked':''} onchange="SalesModule.setDocumentField('hideBLAmounts',this.checked)"> Masquer les montants sur le BL</label>
              </div>

              <!-- Payment Method & Discount -->
              <div class="grid grid-cols-2 gap-2 mb-4 text-xs">
                <div>
                  <label class="block font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('paymentMethod','Mode de règlement')}</label>
                  <select
                    onchange="SalesModule.handlePaymentSelect(this.value)"
                    class="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-800 font-semibold"
                  >
                    ${this.state.paymentMethods.filter(m=>m.isActive).map(m=>`<option value="${m.code}" ${this.state.paymentMethod===m.code?'selected':''}>${m.label?.[i18n.currentLang]||m.code}</option>`).join('')}
                  </select>
                </div>
                <div>
                  <label class="block font-bold text-slate-600 dark:text-slate-300 mb-1">Remise (% ou montant)</label>
                  <input
                    type="text"
                    placeholder="10% ou 5000"
                    value="${this.state.discountExpression}"
                    onchange="SalesModule.handleDiscountChange(this.value)"
                    class="w-full px-2 py-1.5 border rounded bg-white dark:bg-slate-800 text-center font-bold"
                  />
                </div>
              </div>

              <!-- Totals Breakdown -->
              <div class="space-y-1.5 text-xs bg-slate-50 dark:bg-slate-800/80 p-3 rounded border">
                <div class="flex justify-between">
                  <span class="text-slate-500">Sous-total HT :</span>
                  <span class="font-mono-tech font-bold">${i18n.formatCurrency(subtotal)}</span>
                </div>
                ${discountAmount > 0 ? `
                  <div class="flex justify-between text-sari-amber font-bold">
                    <span>Remise (${SariUtils.escapeHtml(this.state.discountExpression)}) :</span>
                    <span class="font-mono-tech">-${i18n.formatCurrency(discountAmount)}</span>
                  </div>
                ` : ''}
                ${Number(this.state.shippingFee)>0?`<div class="flex justify-between"><span class="text-slate-500">Livraison / transport :</span><span class="font-mono-tech font-bold">${i18n.formatCurrency(this.state.shippingFee)}</span></div>`:''}
                <div class="flex justify-between">
                  <span class="text-slate-500">TVA calculée par taux :</span>
                  <span class="font-mono-tech font-bold text-sari-blue">${i18n.formatCurrency(taxAmount)}</span>
                </div>
                <div class="flex justify-between pt-2 border-t font-extrabold text-sm text-slate-900 dark:text-white">
                  <span>NET À PAYER TTC :</span>
                  <span class="font-mono-tech text-sari-lime-dark">${i18n.formatCurrency(grandTotal)}</span>
                </div>
              </div>
            </div>

            <div class="mt-4 flex gap-2">
              <button
                onclick="SalesModule.clearCart()"
                class="sari-btn px-3 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white text-xs"
              >
                Vider
              </button>
              <button
                onclick="SalesModule.confirmOrder()"
                ${this.state.cart.length === 0 ? 'disabled' : ''}
                class="sari-btn flex-1 py-2.5 bg-sari-blue hover:bg-sari-blue/90 text-white font-extrabold text-sm shadow-sm disabled:opacity-50"
              >
                <i data-lucide="circle-check"></i> Confirmer & Facturer
              </button>
            </div>
          </div>
        </div>
        ` : ''}

        <!-- Sales analytics -->
        <section class="sari-tile p-5">${this.statisticsHtml()}</section>

        <!-- Sales workflow pipeline -->
        <section class="sari-tile p-5"><div class="flex justify-between"><div><h3 class="font-extrabold text-lg">Workflow commercial</h3><p class="text-xs text-slate-500">Devis → Commande → Livraison → Facture → Paiement</p></div><span class="sari-badge">${this.state.orders.length} opportunités</span></div><div class="flex gap-3 overflow-x-auto mt-4 pb-2">${this.state.salesStages.sort((a,b)=>a.order-b.order).map(stage=>{const docs=this.state.orders.filter(o=>(o.salesStage||this.inferSalesStage(o))===stage.id);return `<div class="kanban-column p-3 w-64 shrink-0" ondragover="event.preventDefault()" ondrop="SalesModule.moveSalesDocument(event,'${stage.id}')"><h4 class="font-bold text-xs uppercase mb-3" style="color:${stage.color}">${stage.name?.[i18n.currentLang]||stage.name?.fr} <span class="float-right sari-badge">${docs.length}</span></h4>${docs.map(o=>`<article draggable="true" ondragstart="event.dataTransfer.setData('text/plain','${o.id}')" class="kanban-card p-3 bg-white dark:bg-slate-900 rounded-lg border mb-2"><b class="font-mono-tech text-sari-blue text-xs">${o.referenceCode||o.id}</b><p class="text-xs font-bold mt-1">${SariUtils.escapeHtml(o.customerName)}</p><span class="text-[10px]">${i18n.formatCurrency(o.total,o.currency||'DZD')}</span></article>`).join('')}</div>`}).join('')}</div></section>

        <!-- Recent Sales & Orders Table -->
        <div class="sari-tile p-5">
          <div class="flex justify-between items-center mb-4">
            <h3 class="font-bold text-lg text-slate-900 dark:text-white">
              Historique des Commandes & Factures SARI
            </h3>
            <span class="sari-badge bg-sari-blue/10 text-sari-blue">${historyFiltered.length} document(s)</span>
          </div>

          <div class="grid grid-cols-2 md:grid-cols-5 gap-2 mb-4"><select onchange="SalesModule.setHistoryFilter('historyStatus',this.value)" class="doc-input"><option value="all">Tous statuts</option>${OptionCatalog.html('documentStatus',this.state.historyStatus)}</select><label class="sr-only" for="sales-document-type-filter">${i18n.t('documentTypeFilter','Type de document')}</label><select id="sales-document-type-filter" title="${i18n.t('documentTypeFilter','Type de document')}" onchange="SalesModule.setHistoryFilter('historyType',this.value)" class="doc-input"><option value="all">${i18n.t('allDocumentTypes','Tous les types de documents')}</option>${this.documentTypeOptions().map(option=>`<option value="${option.value}" ${option.value===this.state.historyType?'selected':''}>${SariUtils.escapeHtml(option.label)} (${option.code})</option>`).join('')}</select><select onchange="SalesModule.setHistoryFilter('historyCustomer',this.value)" class="doc-input"><option value="all">Tous clients</option>${this.state.customers.map(c=>`<option value="${c.id}" ${c.id===this.state.historyCustomer?'selected':''}>${c.name}</option>`).join('')}</select><input type="date" value="${this.state.historyFrom}" onchange="SalesModule.setHistoryFilter('historyFrom',this.value)" class="doc-input" title="Date début"><input type="date" value="${this.state.historyTo}" onchange="SalesModule.setHistoryFilter('historyTo',this.value)" class="doc-input" title="Date fin"></div>
          <div class="overflow-x-auto">
            ${BatchSelect.toolbar('orders','SalesModule',[{id:'export',label:'Exporter CSV',icon:'download'},{id:'delete',label:'Supprimer',icon:'trash-2',danger:true}])}<table class="w-full text-left border-collapse sari-table text-sm">
              <thead>
                <tr class="border-b-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-xs font-bold uppercase text-slate-500">
                  ${BatchSelect.header('orders',historyOrders.map(o=>o.id),'SalesModule.render()')}${TableSort.th('salesHistory','order','Ordre','SalesModule.render()')}
                  ${TableSort.th('salesHistory','referenceCode','N° Commande / BL','SalesModule.render()')}
                  ${TableSort.th('salesHistory','customerName','Client & Wilaya','SalesModule.render()')}
                  ${TableSort.th('salesHistory','warehouseId','Dépôt','SalesModule.render()')}
                  ${TableSort.th('salesHistory','createdAt','Date Émission','SalesModule.render()')}
                  ${TableSort.th('salesHistory','total','Montant TTC (DA)','SalesModule.render()')}
                  ${TableSort.th('salesHistory','paymentMethod',i18n.t('paymentMethod','Mode de règlement'),'SalesModule.render()')}
                  ${TableSort.th('salesHistory','status','Statut Commande','SalesModule.render()')}
                  <th class="p-3 text-right">Actions / Impression</th>
                </tr>
              </thead>
              <tbody>
                ${historyOrders.length === 0 ? `
                  <tr>
                    <td colspan="10" class="p-8 text-center text-slate-500">
                      Aucune commande ou facture enregistrée.
                    </td>
                  </tr>
                ` : historyOrders.map(o => {
                  let badge = 'bg-slate-200 text-slate-800';
                  if (o.status === 'quoted') badge = 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white';
                  if (o.status === 'confirmed') badge = 'bg-sari-blue/10 text-sari-blue border-sari-blue';
                  if (o.status === 'delivered') badge = 'bg-sari-amber/10 text-sari-amber border-sari-amber';
                  if (o.status === 'invoiced') badge = 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300';
                  if (o.status === 'paid') badge = 'bg-sari-lime/20 text-sari-lime-dark font-bold';

                  const wh = this.state.warehouses.find(w => w.id === o.warehouseId);

                  return `
                    <tr class="border-b border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40">${BatchSelect.cell('orders',o.id,'SalesModule.render()')}
                      <td class="p-3 font-mono-tech font-bold text-sari-blue">${this.normalizeDocumentType(o)==='route_invoice'?(o.farOrder||'—'):(o.order||'—')}</td>
                      <td class="p-3 font-mono-tech font-bold text-sari-blue">
                        ${o.referenceCode || o.id}
                        <div class="text-[9px] text-slate-400">${SariUtils.escapeHtml(this.documentTypeLabel(this.normalizeDocumentType(o)))} • ${o.id}</div>
                      </td>
                      <td class="p-3">
                        <div class="font-bold text-slate-900 dark:text-white">${o.customerName}</div>
                        <div class="text-xs text-slate-500">Algérie</div>
                      </td>
                      <td class="p-3 text-xs">
                        ${wh ? wh.name : 'Dépôt Central Alger'}
                      </td>
                      <td class="p-3 font-mono-tech text-slate-600 dark:text-slate-300">
                        ${i18n.formatDate(o.documentDate||o.createdAt)}
                      </td>
                      <td class="p-3 font-mono-tech font-extrabold text-slate-900 dark:text-white">
                        ${i18n.formatCurrency(o.total, o.currency || 'DZD')}
                      </td>
                      <td class="p-3 text-xs">
                        <span class="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          ${this.paymentMethodLabel(o.paymentMethod || 'bank_transfer')}
                        </span>
                      </td>
                      <td class="p-3">
                        <select onchange="SalesModule.changeOrderStatus('${o.id}',this.value)" class="doc-input w-32" ${o.status==='closed'&&!auth.can('sales','finalize')?'disabled':''}>${OptionCatalog.html('documentStatus',o.status)}</select>
                      </td>
                      <td class="p-3 text-right">
                        <div class="flex justify-end gap-1">
                          <button onclick="SalesModule.viewOrder('${o.id}')" title="Consulter" class="px-2 py-1 rounded bg-slate-800 text-white text-xs font-bold">Consulter</button>
                          <button onclick="SalesModule.openPrintModal('${o.id}', 'facture')" title="Imprimer Facture" class="px-2 py-1 rounded bg-sari-blue/10 hover:bg-sari-blue/20 text-sari-blue text-xs font-bold flex items-center gap-1">
                            <i data-lucide="file-text"></i> Facture
                          </button>
                          <button onclick="SalesModule.openPrintModal('${o.id}', 'purchase_order')" title="Bon de commande" class="px-2 py-1 rounded bg-slate-100 text-slate-600 text-xs font-bold">BC</button>
                          <button onclick="SalesModule.openPrintModal('${o.id}', 'quote')" title="Imprimer Devis" class="px-2 py-1 rounded bg-sari-amber/10 text-sari-amber text-xs font-bold flex items-center gap-1"><i data-lucide="file-pen-line"></i> Devis</button>
                          <button onclick="SalesModule.openPrintModal('${o.id}', 'bl')" title="Imprimer Bon de Livraison" class="px-2 py-1 rounded bg-sari-lime/20 hover:bg-sari-lime/30 text-sari-lime-dark text-xs font-bold flex items-center gap-1">
                            <i data-lucide="truck"></i> BL
                          </button>
                          <button onclick="DocumentLifecycle.open('order','${o.id}')" class="p-1 text-violet-600" title="${i18n.t('viewLifecycle','Voir le processus complet')}" aria-label="${i18n.t('viewLifecycle','Voir le processus complet')}"><i data-lucide="history" class="w-4 h-4"></i></button>
                          <button onclick="DocumentTranslationManager.open('order','${o.id}')" class="p-1 text-sari-lime-dark" title="Traduire"><i data-lucide="languages" class="w-4 h-4"></i></button>
                          ${o.status!=='closed'&&canWrite?`<button onclick="SalesModule.editOrder('${o.id}')" class="p-1 text-sari-blue" title="Modifier"><i data-lucide="pencil" class="w-4 h-4"></i></button><button onclick="SalesModule.convertOrder('${o.id}')" class="p-1 text-sari-amber" title="Convertir"><i data-lucide="repeat-2" class="w-4 h-4"></i></button>`:''}
                          <button onclick="DocumentManager.open('order','${o.id}','${o.id}')" title="Documents" class="p-1 rounded text-sari-blue"><i data-lucide="paperclip" class="w-4 h-4"></i></button>
                          ${canWrite ? `
                            <button onclick="SalesModule.deleteOrder('${o.id}')" title="Supprimer" class="p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/30 text-red-500">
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
          </div><div class="flex justify-between items-center mt-4"><label class="text-xs">Par page <select onchange="SalesModule.state.historyPageSize=Number(this.value);SalesModule.state.historyPage=1;SalesModule.render()" class="doc-input inline-block w-20"><option ${this.state.historyPageSize===10?'selected':''}>10</option><option ${this.state.historyPageSize===25?'selected':''}>25</option><option ${this.state.historyPageSize===50?'selected':''}>50</option></select></label><div class="flex items-center gap-2"><button onclick="SalesModule.goHistoryPage(${this.state.historyPage-1})" ${this.state.historyPage<=1?'disabled':''} class="sari-btn px-3 py-1 bg-slate-200">←</button><span class="text-xs font-bold">Page ${this.state.historyPage} / ${historyPages}</span><button onclick="SalesModule.goHistoryPage(${this.state.historyPage+1})" ${this.state.historyPage>=historyPages?'disabled':''} class="sari-btn px-3 py-1 bg-slate-200">→</button></div></div>
        </div>
      </div>

      <!-- Modal Container for Barcode Scanner Simulator -->
      <div id="sales-scanner-modal"></div>
      <!-- Modal Container for Printable Invoice & BL -->
      <div id="sales-print-modal"></div>
    `;
  },

  setHistoryFilter(field,value){this.state[field]=value;this.state.historyPage=1;this.render();},goHistoryPage(page){this.state.historyPage=Math.max(1,page);this.render();},
  inferSalesStage(order){if(order.status==='paid'||order.status==='closed')return'payment';if(order.documentType==='invoice'||order.status==='invoiced')return'invoice';if(order.documentType==='delivery_note'||order.status==='delivered')return'delivery';if(order.documentType==='quote'||order.status==='quoted')return'quote';return'order';},
  async moveSalesDocument(event,toStage){const id=event.dataTransfer.getData('text/plain'),order=await sariDB.getById('orders',id);if(!order)return;const fromStage=order.salesStage||this.inferSalesStage(order);order.salesStage=toStage;order.updatedAt=new Date().toISOString();await sariDB.save('orders',order);await DocumentLifecycle.record('order',order,'WORKFLOW_MOVED',{fromStage,toStage,description:`${order.referenceCode||id}: ${fromStage} → ${toStage}`});this.render();},

  getFilteredCatalog() {
    return this.state.products.filter(p => SariUtils.matchesAdvancedSearch(p, this.state.searchQuery, ['referenceCode','sku','barcode','name','extendedDescription','category']));
  },

  applyProductSearch() { this.render(); },
  applyCoupon() {
    const code=(document.getElementById('sales-coupon')?.value||'').trim().toUpperCase();
    const coupon=this.state.coupons.find(c=>c.isActive&&c.code.toUpperCase()===code&&(!c.validFrom||new Date(c.validFrom)<=new Date())&&(!c.validTo||new Date(c.validTo)>=new Date())&&(c.usageLimit===0||c.usageCount<c.usageLimit)&&(!(c.clientIds||[]).length||c.clientIds.includes(this.state.selectedCustomerId)));
    if(!coupon){this.state.couponCode=code;this.state.couponFeedback={type:'error',message:'Coupon invalide, expiré, épuisé ou non applicable à ce client.'};this.render();return;}
    this.state.couponCode=code;this.state.couponFeedback={type:'success',message:'Coupon appliqué.'};
    if(coupon.scope==='product'&&coupon.productId){
      const item=this.state.cart.find(i=>i.productId===coupon.productId);if(!item)return app.showToast('Le produit du coupon n’est pas dans le document.','warning');
      item.discountExpression=coupon.discountExpression||(coupon.discountType==='percentage'?coupon.value+'%':String(coupon.value));const discount=SariUtils.parseDiscount(item.discountExpression,item.qty*item.unitPrice);item.discountAmount=discount.amount;item.discountPercent=discount.percentage;item.discountSource='coupon';item.total=item.qty*item.unitPrice-discount.amount;
    } else {
      this.state.discountExpression=coupon.discountExpression||(coupon.discountType==='percentage'?coupon.value+'%':String(coupon.value));
    }
    app.showToast('Coupon appliqué.','success');this.render();
  },
  removeCoupon(){this.state.couponCode='';this.state.couponFeedback=null;this.state.discountExpression='0';this.state.cart.forEach(item=>{if(item.discountSource==='coupon'){item.discountExpression='0';item.discountAmount=0;item.discountPercent=0;item.total=item.qty*item.unitPrice;delete item.discountSource;}});this.render();},
  async linkManualDiscountAsCoupon(){const expression=String(this.state.discountExpression||'0').trim();if(!expression||expression==='0')return app.showToast('Saisissez d’abord une remise manuelle (% ou montant).','warning');const parsed=SariUtils.parseDiscount(expression,this.state.cart.reduce((sum,item)=>sum+Number(item.total||0),0)),code=`LINK-${Date.now().toString(36).toUpperCase()}`,record={id:`coupon-${crypto.randomUUID()}`,code,label:'Remise liée au document',name:{fr:'Remise liée au document',ar:'خصم مرتبط بالوثيقة',en:'Document-linked discount'},discountExpression:expression,discountType:parsed.type,value:parsed.value,scope:'invoice',productId:'',clientIds:this.state.selectedCustomerId?[this.state.selectedCustomerId]:[],validFrom:new Date().toISOString().slice(0,10),validTo:'2099-12-31',effectiveDate:new Date().toISOString().slice(0,10),expirationDate:'2099-12-31',usageLimit:1,usageCount:0,isActive:true,linkedDiscount:true,createdAt:new Date().toISOString()};await sariDB.save('coupons',record);this.state.coupons.push(record);this.state.couponCode=code;this.state.couponFeedback={type:'success',message:'Remise manuelle enregistrée comme coupon lié.'};this.render();},

  handleProductSearch(val) {
    this.state.searchQuery = val;
    // Check if barcode exact match
    const exact = this.state.products.find(p => p.barcode === val.trim() || p.sku === val.trim());
    if (exact && Number(exact.stock) > 0) {
      this.addToCart(exact.id);
      this.state.searchQuery = '';
    }
    this.render();
  },

  handleWarehouseSelect(val) {
    this.state.selectedWarehouseId = val;
  },

  handleCustomerSelect(val) {
    this.state.selectedCustomerId = val;
  },

  handlePaymentSelect(val) {
    this.state.paymentMethod = val;
  },

  handleDiscountChange(val) {
    this.state.discountExpression = String(val || '0');
    this.render();
  },

  pickPurchaseLinks(){DocumentLinkPicker.open({title:'Lier des documents d’achat',items:this.state.purchaseDocuments.map(d=>({id:d.id,referenceCode:d.referenceCode,partnerName:d.supplierName,status:d.status,documentType:d.documentType})),selected:this.state.linkedPurchaseDocumentIds,onSave:ids=>{this.state.linkedPurchaseDocumentIds=ids;this.render();}});},
  changeDocumentType(value){if(value==='route_invoice'&&!this.canUseRouteInvoice())return app.showToast('Le type FAR est réservé aux administrateurs autorisés.','error');this.state.documentType=value;this.state.documentOrder=this.nextTypeOrder(value);this.render();},
  setDocumentField(field, value) { this.state[field] = value; this.render(); },
  getVatRate(item) { const selected=this.state.vatRates.find(rate=>rate.id===this.state.globalVatRateId); return selected ? selected.percentage/100 : Number(item.vatRate ?? .19); },
  updateLineDiscount(productId, value) { const item=this.state.cart.find(x=>x.productId===productId); if(item){item.discountExpression=String(value||'0');const discount=SariUtils.parseDiscount(item.discountExpression,item.qty*item.unitPrice);item.discountAmount=discount.amount;item.discountPercent=discount.percentage;item.total=Math.round(item.qty*item.unitPrice-discount.amount);this.render();} },
  updateLineVat(productId, value) { const item=this.state.cart.find(x=>x.productId===productId); if(item){item.vatRate=Number(value);this.render();} },

  addToCart(productId) {
    const p = this.state.products.find(x => x.id === productId);
    if (!p) return;

    const existing = this.state.cart.find(item => item.productId === productId);
    if (existing) {
      existing.qty += 1;
      existing.total = existing.qty * existing.unitPrice;
    } else {
      this.state.cart.push({
        productId: p.id,
        name: p.name,
        unitPrice: (Number(p.sellingPrice) || 0) + Number(p.additionalFees || 0),
        qty: 1,
        discountExpression: p.discountExpression || (p.discountPercent ? p.discountPercent+'%' : '0'),
        discountPercent: Number(p.discountPercent || 0),
        vatRate: Number(this.state.vatRates.find(rate => rate.id === p.vatRateId)?.percentage ?? 19) / 100,
        total: Number(p.sellingPrice) || 0
      });
    }
    this.render();
    window.app.showToast(`+1 ${p.name} ajouté au panier`, 'success');
  },

  updateCartQty(productId, newQty) {
    const item = this.state.cart.find(x => x.productId === productId);
    if (!item) return;
    const q = Math.max(1, Number(newQty) || 1);
    item.qty = q;
    item.total = q * item.unitPrice;
    this.render();
  },

  removeFromCart(productId) {
    this.state.cart = this.state.cart.filter(x => x.productId !== productId);
    this.render();
  },

  clearCart() {
    this.state.cart = [];
    this.state.editingOrderId = '';
    this.state.documentOrder = 0;
    this.state.documentDate = this.today();
    this.state.linkedPurchaseDocumentIds = [];
    this.state.linkedTenderId = '';
    this.render();
  },

  toggleLineDesignation(productId){this.syncLineDesignation(productId);this.state.openDesignationLines=this.state.openDesignationLines||{};this.state.openDesignationLines[productId]=!this.state.openDesignationLines[productId];this.render();},
  syncLineDesignation(productId){const item=(this.state.cart||[]).find(entry=>entry.productId===productId),editorId='sales-line-designation-'+productId;if(!item||!document.getElementById(editorId))return;const value=RichTextEditor.value(editorId);if(value)item.customDesignationHtml=value;else delete item.customDesignationHtml;},
  harvestLineDesignations(){(this.state.cart||[]).forEach(item=>this.syncLineDesignation(item.productId));},
  async confirmOrder() {
    if (!auth.can('sales','create')) return window.app.showToast('Action non autorisée', 'error');
    if(this.state.documentType==='route_invoice'&&!this.canUseRouteInvoice())return window.app.showToast('Le type FAR est réservé aux administrateurs autorisés.','error');
    this.harvestLineDesignations();if (this.state.cart.length === 0) return;
    const customer = this.state.customers.find(c => c.id === this.state.selectedCustomerId) || { name: 'Client Algérie' };

    let subtotal = 0;
    this.state.cart.forEach(item => {
      const gross = Number(item.qty) * Number(item.unitPrice);
      const lineDiscount=SariUtils.parseDiscount(item.discountExpression ?? (item.discountPercent ? item.discountPercent+'%' : '0'),gross); item.discountAmount=lineDiscount.amount;item.discountPercent=lineDiscount.percentage;item.total=Math.round(gross-lineDiscount.amount);
      subtotal += Number(item.total) || 0;
    });

    const globalDiscount=SariUtils.parseDiscount(this.state.discountExpression ?? (this.state.discountPercent ? this.state.discountPercent+'%' : '0'),subtotal);const discountAmount=Math.round(globalDiscount.amount);this.state.discountPercent=globalDiscount.percentage;
    const taxableAmount = subtotal - discountAmount + Number(this.state.shippingFee || 0);
    const taxAmount = Math.round(this.state.cart.reduce((sum, item) => sum + Number(item.total) * (subtotal ? (subtotal-discountAmount)/subtotal : 1) * this.getVatRate(item), 0) + Number(this.state.shippingFee || 0) * this.getVatRate({ vatRate: .19 }));
    const grandTotal = taxableAmount + taxAmount;

    const referenceType = ({ invoice:'FAV', quote:'DVV', purchase_order:'BCV', delivery_note:'LIV',route_invoice:'FAR' })[this.state.documentType] || 'FAV';
    const existingOrder = this.state.editingOrderId ? await sariDB.getById('orders', this.state.editingOrderId) : null;
    if (existingOrder?.status === 'closed' && !auth.can('sales','finalize')) return app.showToast('Facture clôturée : modification interdite.','warning');
    if (window.FiscalYearManager && !window.FiscalYearManager.canEditDate(this.state.documentDate)) return app.showToast(window.FiscalYearManager.lockMessage(window.FiscalYearManager.yearForDate(this.state.documentDate)),'error');
    if (existingOrder && window.FiscalYearManager && !window.FiscalYearManager.canEditRecord(existingOrder,'orders')) return app.showToast(window.FiscalYearManager.lockMessage(window.FiscalYearManager.yearOfRecord(existingOrder,'orders')),'error');
    const referenceCode = existingOrder?.referenceCode || await ReferenceCodeManager.generate(referenceType);
    const conversionRate = Number(SARI_CONFIG.CURRENCIES[this.state.currency]?.rate || 1);
    const toDocumentCurrency = value => Math.round((Number(value) / conversionRate) * 100) / 100;
    const newOrder = {
      ...(existingOrder || {}),
      id: existingOrder?.id || `ORD-${Date.now()}`,
      referenceCode,
      order: this.state.documentType==='route_invoice'?Number(existingOrder?.order||this.state.orders.length+1):Number(this.state.documentOrder)||Number(existingOrder?.order)||this.nextTypeOrder(this.state.documentType),
      farOrder: this.state.documentType==='route_invoice'?(Number(this.state.documentOrder)||Number(existingOrder?.farOrder)||this.nextTypeOrder('route_invoice')):existingOrder?.farOrder,
      documentDate: this.state.documentDate||existingOrder?.documentDate||this.today(),
      customerId: customer.id,
      customerName: customer.name,
      warehouseId: this.state.selectedWarehouseId,
      items: this.state.cart.map(item => ({ ...item, vatRate: this.getVatRate(item), unitPrice: toDocumentCurrency(item.unitPrice), total: toDocumentCurrency(item.total) })),
      subtotal: toDocumentCurrency(subtotal),
      discountExpression: this.state.discountExpression,
      discountType: globalDiscount.type,
      discountValue: globalDiscount.value,
      discountPercent: this.state.discountPercent,
      discountAmount: toDocumentCurrency(discountAmount),
      shippingFee: toDocumentCurrency(this.state.shippingFee),
      taxAmount: toDocumentCurrency(taxAmount),
      total: toDocumentCurrency(grandTotal),
      currency: this.state.currency,
      documentType: this.state.documentType,
      documentNote: this.state.documentNote,
      hideBLAmounts: this.state.hideBLAmounts,
      documentTemplateId: this.state.selectedTemplateId,
      tradeRegisterId: this.state.tradeRegisterId||existingOrder?.tradeRegisterId||this.activeRegister()?.id||'',
      linkedTenderId: this.state.linkedTenderId,
      linkedPurchaseDocumentIds: [...this.state.linkedPurchaseDocumentIds],
      bankAccountId: this.state.bankAccountId,
      referralId: this.state.referralId,
      couponCode: this.state.couponCode,
      assignedEmployeeId: window.auth.employee?.id || '',
      createdBy: existingOrder?.createdBy || window.auth.currentUser?.id || '',
      createdByName: existingOrder?.createdByName || window.auth.currentUser?.name || '',
      paymentMethod: this.state.paymentMethod,
      status: existingOrder?.status || 'draft',
      createdAt: existingOrder?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const salesRegister = (this.state.tradeRegisters || []).find(r => r.id === newOrder.tradeRegisterId); if (salesRegister && window.SariCore?.commerce?.registerSnapshot) newOrder.tradeRegisterSnapshot = window.SariCore.commerce.registerSnapshot(salesRegister);
    if (window.FiscalYearManager) { const fiscalYear = window.FiscalYearManager.yearForDate(newOrder.documentDate); if (fiscalYear) { newOrder.fiscalYearId = fiscalYear.id; newOrder.fiscalYearCode = fiscalYear.code; } }
    await DocumentSecurity.sign(newOrder);
    try { await window.syncController.enqueueMutation('orders', 'save', newOrder); } catch (error) { return app.showToast(error.message || 'Enregistrement refusé.', 'error'); }
    await DocumentLifecycle.record('order',newOrder,existingOrder?'DOCUMENT_UPDATED':'DOCUMENT_CREATED',{fromStatus:existingOrder?.status||null,toStatus:newOrder.status,description:`${newOrder.referenceCode} • ${existingOrder?'document mis à jour':'document créé'}`});
    if(newOrder.couponCode){const coupon=this.state.coupons.find(c=>c.code===newOrder.couponCode);if(coupon){coupon.usageCount=Number(coupon.usageCount||0)+1;await sariDB.save('coupons',coupon);}}
    for(const targetId of [...newOrder.linkedPurchaseDocumentIds,newOrder.linkedTenderId].filter(Boolean)) await sariDB.save('documentLinks',{id:`link-${crypto.randomUUID()}`,sourceType:'salesDocument',sourceId:newOrder.id,targetType:targetId.startsWith('AO-')?'tender':'purchaseDocument',targetId,relation:'related',createdAt:new Date().toISOString()});

    // Stock effect: configurable process (traced movements), legacy direct decrement as fallback
    if (window.ProcessConfig && !existingOrder) {
      if (!newOrder.autoGenerated) await window.ProcessConfig.onSaleCreated(newOrder);
    } else if (!existingOrder) {
      for (const item of this.state.cart) {
        const p = this.state.products.find(x => x.id === item.productId);
        if (p) {
          p.stock = Math.max(0, Number(p.stock) - Number(item.qty));
          await window.syncController.enqueueMutation('products', 'save', p);
        }
      }
    }

    const createdId = newOrder.id;
    this.clearCart();
    window.app.showToast(`Commande ${createdId} validée et stock décrémenté !`, 'success');
    if (window.ProcessConfig && !existingOrder) await window.ProcessConfig.maybeAutoDeliveryNote(newOrder);
    await this.render();

    // Automatically open invoice printable modal
    setTimeout(() => {
      this.openPrintModal(createdId, 'facture');
    }, 400);
  },

  async editOrder(id){const o=await sariDB.getById('orders',id);if(!o||o.status==='closed'&&!auth.can('sales','finalize'))return app.showToast('Document clôturé.','warning');if(this.normalizeDocumentType(o)==='route_invoice'&&!this.canUseRouteInvoice())return app.showToast('Accès FAR non autorisé.','error');this.state.editingOrderId=id;this.state.cart=SariUtils.deepClone(o.items||[]);this.state.selectedCustomerId=o.customerId;this.state.currency=o.currency||'DZD';this.state.documentType=o.documentType||'invoice';this.state.tradeRegisterId=o.tradeRegisterId||this.activeRegister()?.id||'';this.state.documentOrder=Number(o.documentType==='route_invoice'?o.farOrder:o.order)||0;this.state.documentDate=this.recordDate(o);this.state.documentNote=o.documentNote||'';this.state.shippingFee=o.shippingFee||0;this.state.discountPercent=o.discountPercent||0;this.state.discountExpression=o.discountExpression||(o.discountPercent?o.discountPercent+'%':'0');this.state.linkedTenderId=o.linkedTenderId||'';this.state.linkedPurchaseDocumentIds=o.linkedPurchaseDocumentIds||[];this.state.bankAccountId=o.bankAccountId||'';this.state.referralId=o.referralId||'';this.state.couponCode=o.couponCode||'';await this.render();window.scrollTo({top:0,behavior:'smooth'});},
  async changeOrderStatus(id,status){const o=await sariDB.getById('orders',id);if(!o)return;if(o.status==='closed'&&!auth.can('sales','finalize'))return app.showToast('Document clôturé.','warning');const fromStatus=o.status;if(fromStatus===status)return;o.status=status;o.updatedAt=new Date().toISOString();await sariDB.save('orders',o);await DocumentLifecycle.record('order',o,'STATUS_CHANGED',{fromStatus,toStatus:status,description:`${o.referenceCode||id}: ${fromStatus} → ${status}`});for(const link of (await sariDB.getAll('documentLinks')).filter(l=>l.sourceId===id||l.targetId===id)){link.statusFlag=`sales:${status}`;await sariDB.save('documentLinks',link);}this.render();},
  async convertOrder(id){const o=await sariDB.getById('orders',id);const v=await DialogManager.form('Convertir le document',[{name:'target',label:'Document cible',type:'select',options:[{value:'sales_invoice',label:'Facture vente'},{value:'purchase_invoice',label:'Facture achat'}]}]);if(!v)return;await DocumentLifecycle.record('order',o,'DOCUMENT_CONVERTED',{description:`${o.referenceCode||o.id} → ${v.target}`});if(v.target==='purchase_invoice')return PurchasesModule.createFromSales(o);await this.createFromDocument(o);},
  async createFromDocument(source){this.state.editingOrderId='';this.state.cart=SariUtils.deepClone(source.items||[]);this.state.selectedCustomerId=source.customerId||this.state.customers[0]?.id;this.state.currency=source.currency||'DZD';this.state.documentType='invoice';this.state.tradeRegisterId=source.tradeRegisterId||this.activeRegister()?.id||'';this.state.documentDate=this.today();this.state.documentNote=`Conversion de ${source.referenceCode||source.id}`;this.state.shippingFee=source.shippingFee||0;this.state.discountPercent=source.discountPercent||0;this.state.discountExpression=source.discountExpression||(source.discountPercent?source.discountPercent+'%':'0');this.state.linkedTenderId=source.linkedTenderId||'';await app.navigate('sales');await this.render();window.scrollTo({top:0});},

  async batchAction(action) {
     const ids = BatchSelect.ids('orders');
     if (!ids.length) return;
     if (action === 'export') return BatchSelect.exportCsv('sari-commandes-selection.csv', this.state.orders.filter(r => ids.includes(r.id)));
     if (action === 'delete') {
       if (!auth.can('sales','delete')) return window.app.showToast('Action non autorisée', 'error');
       if (!await BatchSelect.confirmDelete(ids.length)) return;
       let done = 0;
       for (const id of ids) { await window.syncController.enqueueMutation('orders', 'delete', { id }); done++; }
       BatchSelect.clear('orders');
       window.app.showToast(`${done} commande(s)/facture(s) supprimée(s).`, 'info');
       await this.render();
     }
   },
   async deleteOrder(id) {
    if (!auth.can('sales','delete')) return window.app.showToast('Action non autorisée', 'error');
    if (!await DialogManager.confirm('Supprimer cette commande ?')) return;
    await window.syncController.enqueueMutation('orders', 'delete', { id });
    window.app.showToast('Commande supprimée', 'info');
    await this.render();
  },

  exportCSV() {
    SariUtils.exportToCSV(this.state.orders, 'sari-systeme-commandes.csv');
  },

  /**
   * Barcode Scanner Simulator Modal
   */
  openScannerModal() {
    const modalEl = document.getElementById('sales-scanner-modal');
    if (!modalEl) return;

    modalEl.innerHTML = `
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4 sari-modal-backdrop">
        <div class="sari-tile w-full max-w-md bg-white dark:bg-slate-900 p-6 shadow-2xl text-center">
          <div class="flex justify-between items-center border-b pb-3 mb-4">
            <h3 class="font-bold text-base text-slate-900 dark:text-white">Simulateur Lecteur Code-barres USB/Bluetooth</h3>
            <button onclick="SalesModule.closeScannerModal()" class="text-slate-400 hover:text-slate-600">
              <i data-lucide="x"></i>
            </button>
          </div>

          <div class="p-6 bg-slate-100 dark:bg-slate-800 rounded mb-4 border-2 border-dashed border-sari-blue">
            <i data-lucide="barcode" class="text-4xl text-sari-blue mb-2 block animate-pulse"></i>
            <p class="text-xs text-slate-600 dark:text-slate-300 font-bold">
              Prêt à lire un code-barres EAN13 ou SKU SARI Système
            </p>
            <p class="text-[11px] text-slate-400 mt-1">Exemple de codes au catalogue :</p>
            <div class="flex flex-wrap gap-1 justify-center mt-2">
              <button onclick="SalesModule.simulateScan('3614271000101')" class="px-2 py-1 bg-white dark:bg-slate-700 rounded text-[11px] font-mono-tech border">3614271000101 (Moniteur)</button>
              <button onclick="SalesModule.simulateScan('3614271000103')" class="px-2 py-1 bg-white dark:bg-slate-700 rounded text-[11px] font-mono-tech border">3614271000103 (Seringues)</button>
              <button onclick="SalesModule.simulateScan('3614271000104')" class="px-2 py-1 bg-white dark:bg-slate-700 rounded text-[11px] font-mono-tech border">3614271000104 (Gants Nitrile)</button>
            </div>
          </div>

          <div class="mt-4 flex justify-end">
            <button onclick="SalesModule.closeScannerModal()" class="sari-btn px-4 py-2 bg-sari-blue text-white font-bold">
              Fermer
            </button>
          </div>
        </div>
      </div>
    `;
  },

  simulateScan(code) {
    this.closeScannerModal();
    this.handleProductSearch(code);
  },

  closeScannerModal() {
    const modalEl = document.getElementById('sales-scanner-modal');
    if (modalEl) modalEl.innerHTML = '';
  },

  commercialSignature(order,type){return order?.commercialSignatures?.[type]||null;},
  commercialSignatureHtml(signature){if(!signature?.drawing)return '<div class="h-10 text-slate-300 text-xs italic pt-3">Signature électronique optionnelle</div>';const drawing=String(signature.drawing).startsWith('data:image/png;base64,')?signature.drawing:'',wording=String(signature.wording||'').trim();return `<div class="text-center">${wording?`<p class="text-[10px] font-semibold mb-1">${SariUtils.escapeHtml(wording)}</p>`:''}${drawing?`<img src="${drawing}" alt="Signature électronique" class="max-h-20 max-w-48 mx-auto object-contain">`:''}<b class="block text-xs">${SariUtils.escapeHtml(signature.fullName||signature.name||'')}</b><small class="block text-[9px] text-slate-500">${SariUtils.escapeHtml(signature.role||'')} • ${SariUtils.escapeHtml(signature.place||'')}<br>${signature.signedAt?new Date(signature.signedAt).toLocaleString():''}</small></div>`;},
  async openCommercialSigning(orderId,type='invoice'){
    const order=await sariDB.getById('orders',orderId);if(!order)return;if(!auth.can('sales','edit')&&!auth.can('sales','finalize'))return app.showToast('Signature non autorisée.','error');if(type==='route_invoice'&&!this.canUseRouteInvoice())return app.showToast('Accès FAR non autorisé.','error');
    const allowed=['invoice','route_invoice','delivery_note'];if(!allowed.includes(type))return app.showToast('Ce type de document ne prend pas en charge la signature.','warning');const existing=this.commercialSignature(order,type),root=document.getElementById('sales-signature-modal')||document.body.appendChild(Object.assign(document.createElement('div'),{id:'sales-signature-modal'})),typeLabel={invoice:'Facture commerciale',route_invoice:'Facture commerciale FAR',delivery_note:'Bon de livraison'}[type];
    root.innerHTML=`<div class="fixed inset-0 z-[9999] sari-modal-backdrop grid place-items-center p-3" role="dialog" aria-modal="true" aria-label="Signature électronique"><form onsubmit="SalesModule.saveCommercialSignature(event,'${orderId}','${type}')" class="sari-tile p-6 w-full max-w-3xl max-h-[94vh] overflow-y-auto"><header class="flex justify-between border-b pb-3"><div><span class="sari-badge">Signature optionnelle</span><h3 class="text-xl font-extrabold mt-2">Signer — ${typeLabel}</h3><p class="text-xs text-slate-500">${SariUtils.escapeHtml(order.referenceCode||order.id)}</p></div><button type="button" onclick="SalesModule.closeCommercialSigning()" aria-label="Fermer la signature"><i data-lucide="x"></i></button></header><div class="grid md:grid-cols-2 gap-3 mt-4"><label class="doc-label">Nom complet<input id="commercial-sign-name" class="doc-input" value="${SariUtils.escapeHtml(existing?.fullName||auth.currentUser?.name||'')}" required></label><label class="doc-label">Qualité / fonction<input id="commercial-sign-role" class="doc-input" value="${SariUtils.escapeHtml(existing?.role||'Représentant habilité')}" required></label><label class="doc-label">Lieu<input id="commercial-sign-place" class="doc-input" value="${SariUtils.escapeHtml(existing?.place||'Alger')}" required></label><label class="doc-label">Horodatage<input class="doc-input" value="${new Date().toLocaleString()}" disabled></label><label class="doc-label md:col-span-2">Formulation de la signature électronique<input id="commercial-sign-wording" class="doc-input" value="${SariUtils.escapeHtml(existing?.wording||'Lu et approuvé — Signature électronique')}" placeholder="Ex. Lu et approuvé — Signature électronique"><small class="field-helper">Optionnel : laissez vide pour ne rien afficher au-dessus de la signature.</small></label>${SariSignaturePad.field('commercial-sign-pad','Signature électronique',existing?.drawing||'')}</div><footer class="flex justify-between gap-2 mt-5 pt-4 border-t">${existing?`<button type="button" onclick="SalesModule.removeCommercialSignature('${orderId}','${type}')" class="sari-btn px-4 bg-red-100 text-red-700">Retirer la signature</button>`:'<span></span>'}<button class="sari-btn px-5 bg-sari-blue text-white"><i data-lucide="badge-check"></i>Enregistrer la signature</button></footer></form></div>`;window.SariIcons?.hydrate();setTimeout(()=>SariSignaturePad.mount('commercial-sign-pad',existing?.drawing||''),0);
  },
  closeCommercialSigning(){const root=document.getElementById('sales-signature-modal');if(root)root.remove();},
  async saveCommercialSignature(event,orderId,type){event.preventDefault();if(!auth.can('sales','edit')&&!auth.can('sales','finalize'))return app.showToast('Signature non autorisée.','error');if(type==='route_invoice'&&!this.canUseRouteInvoice())return app.showToast('Accès FAR non autorisé.','error');const drawing=SariSignaturePad.value('commercial-sign-pad');if(!drawing)return app.showToast('Dessinez la signature avant de l’enregistrer.','warning');const order=await sariDB.getById('orders',orderId);if(!order)return;const signature={fullName:document.getElementById('commercial-sign-name').value.trim(),name:document.getElementById('commercial-sign-name').value.trim(),role:document.getElementById('commercial-sign-role').value.trim(),place:document.getElementById('commercial-sign-place').value.trim(),wording:document.getElementById('commercial-sign-wording').value.trim(),signedAt:new Date().toISOString(),drawing,userId:auth.currentUser?.id||''};order.commercialSignatures={...(order.commercialSignatures||{}),[type]:signature};order.updatedAt=new Date().toISOString();await sariDB.save('orders',order);await DocumentLifecycle.record('order',order,'DOCUMENT_SIGNED',{description:`${order.referenceCode||order.id} • signature ${type}`});this.closeCommercialSigning();app.showToast('Signature électronique enregistrée.','success');await this.openPrintModal(orderId,type==='delivery_note'?'bl':type==='route_invoice'?'far':'facture');},
  async removeCommercialSignature(orderId,type){if(!auth.can('sales','edit')&&!auth.can('sales','finalize'))return app.showToast('Signature non autorisée.','error');if(type==='route_invoice'&&!this.canUseRouteInvoice())return app.showToast('Accès FAR non autorisé.','error');if(!await DialogManager.confirm('Retirer la signature électronique de ce document ?'))return;const order=await sariDB.getById('orders',orderId);if(!order)return;order.commercialSignatures={...(order.commercialSignatures||{})};delete order.commercialSignatures[type];order.updatedAt=new Date().toISOString();await sariDB.save('orders',order);await DocumentLifecycle.record('order',order,'DOCUMENT_SIGNATURE_REMOVED',{description:`${order.referenceCode||order.id} • signature retirée ${type}`});this.closeCommercialSigning();app.showToast('Signature retirée.','info');await this.openPrintModal(orderId,type==='delivery_note'?'bl':type==='route_invoice'?'far':'facture');},

  async viewOrder(orderId) {
    const order=await sariDB.getById('orders',orderId);if(!order)return;
    const customer=this.state.customers.find(item=>item.id===order.customerId)||{},warehouse=this.state.warehouses.find(item=>item.id===order.warehouseId)||{};
    const root=document.getElementById('sari-modal-root');
    root.innerHTML=`<div class="fixed inset-0 z-50 sari-modal-backdrop grid place-items-center p-3"><article class="sales-consultation w-full max-w-6xl max-h-[94vh] overflow-y-auto"><header><div><span class="sari-badge bg-white/15 text-white">${SariUtils.escapeHtml(this.documentTypeLabel(this.normalizeDocumentType(order)))}</span><h2>${SariUtils.escapeHtml(order.referenceCode||order.id)}</h2><p>${i18n.t('customer','Client')} • ${SariUtils.escapeHtml(order.customerName||customer.name||'—')}</p></div><button onclick="app.closeModalRoot()"><i data-lucide="x"></i></button></header><div class="sales-consultation-body"><section class="grid sm:grid-cols-2 lg:grid-cols-4 gap-3"><div><small>${i18n.t('businessOrder','Ordre / séquence métier')}</small><b>${order.order||'—'}</b></div><div><small>${i18n.t('technicalId','ID technique')}</small><b>${order.numericId||'—'}</b></div><div><small>${i18n.t('status','Statut')}</small><b>${OptionCatalog.label('documentStatus',order.status)}</b></div><div class="accent"><small>${i18n.t('totalAmountDue','Montant total dû')}</small><b>${i18n.formatCurrency(order.total,order.currency||'DZD')}</b></div></section><section class="grid lg:grid-cols-[1fr_320px] gap-4 mt-5"><div><h3>${i18n.t('documentDetails','Détail du document')}</h3><div class="overflow-x-auto"><table class="w-full sari-table sales-consultation-lines"><thead><tr><th>${i18n.t('product','Produit')}</th><th>${i18n.t('quantity','Quantité')}</th><th>${i18n.t('price','Prix')}</th><th>${i18n.t('total','Total')}</th></tr></thead><tbody>${(order.items||[]).map((item,itemIndex)=>`<tr><td>${item.customDesignationHtml?RichTextEditor.sanitize(item.customDesignationHtml):SariUtils.escapeHtml(DocumentTranslationManager.lineName('orders',order.id,item,itemIndex,i18n.currentLang)||item.productId)}</td><td>${item.qty}</td><td>${i18n.formatCurrency(item.unitPrice,order.currency||'DZD')}</td><td>${i18n.formatCurrency(item.total,order.currency||'DZD')}</td></tr>`).join('')}</tbody></table></div></div><aside class="space-y-3"><div class="sales-consult-card"><small>${i18n.t('customer','Client')}</small><b>${SariUtils.escapeHtml(order.customerName||customer.name||'—')}</b><span>${SariUtils.escapeHtml(customer.contactInfo||customer.address||'')}</span></div><div class="sales-consult-card"><small>${i18n.t('warehouseHeader','Dépôt')}</small><b>${SariUtils.escapeHtml(warehouse.name||order.warehouseId||'—')}</b></div><div class="sales-consult-card"><small>${i18n.t('paymentMethod','Mode de règlement')}</small><b>${SariUtils.escapeHtml(this.paymentMethodLabel(order.paymentMethod))}</b></div></aside></section>${order.documentNote?`<section class="sales-consult-note"><h3>${i18n.t('notes','Notes')}</h3><p>${SariUtils.escapeHtml(order.documentNote)}</p></section>`:''}<footer class="flex flex-wrap justify-end gap-2 mt-5 pt-4 border-t"><button onclick="DocumentLifecycle.open('order','${order.id}')" class="sari-btn px-4 bg-slate-200">${i18n.t('viewLifecycle','Voir le processus complet')}</button><button onclick="DocumentManager.open('order','${order.id}','${SariUtils.escapeHtml(order.referenceCode||order.id)}')" class="sari-btn px-4 bg-slate-800 text-white">GED</button><button onclick="app.closeModalRoot();SalesModule.openPrintModal('${order.id}','facture')" class="sari-btn px-4 bg-sari-blue text-white">${i18n.t('previewInvoice','Aperçu facture')}</button></footer></div></article></div>`;
    window.SariIcons?.hydrate();
  },

  /**
   * Official Facture / Bon de Livraison (BL) Printable Modal
   */
  async openPrintModal(orderId, docType = 'facture', languageOverride = i18n.currentLang) {
    const originalOrder = await window.sariDB.getById('orders', orderId);
    if (!originalOrder) return;
    const o = await DocumentTranslationManager.translateRecord(originalOrder,'order',languageOverride);
    const requestedType = originalOrder.documentType==='route_invoice'&&docType==='facture'?'route_invoice':(({ facture:'invoice', quote:'quote', purchase_order:'purchase_order', bl:'delivery_note',far:'route_invoice' })[docType] || 'invoice');
    if(requestedType==='route_invoice'&&!this.canUseRouteInvoice())return app.showToast('Accès FAR non autorisé.','error');
    const configuredCode = ({ invoice:'FAV', quote:'DVV', purchase_order:'BCV', delivery_note:'LIV',route_invoice:'FAR' })[requestedType];
    originalOrder.referenceCodes ||= {};
    if (!originalOrder.referenceCodes[requestedType]) {
      const definition=await sariDB.getById('documentCodes',configuredCode);originalOrder.referenceCodes[requestedType]=originalOrder.documentType===requestedType&&originalOrder.referenceCode?originalOrder.referenceCode:definition?ReferenceCodeManager.render(definition,originalOrder.numericId||1,{}):originalOrder.referenceCode;
      await sariDB.save('orders',originalOrder);
    }
    o.referenceCodes={...originalOrder.referenceCodes};
    const printReference = o.referenceCodes[requestedType];
    const printHash = await DocumentSecurity.hash(printReference);
    const printVerificationUrl = await DocumentSecurity.url(printReference, printHash);
    const companySettings = await window.sariDB.getById('settings', 'app-settings') || {};
    const companyName=SariUtils.escapeHtml(companySettings.companyName||'Entreprise'),companySubtitle=SariUtils.escapeHtml(companySettings.companySubtitle||''),companyAddress=SariUtils.escapeHtml(companySettings.address||'');
    const companyContacts=[companySettings.phone&&`Tél: ${companySettings.phone}`,companySettings.mobile&&`Mobile: ${companySettings.mobile}`,companySettings.fax&&`Fax: ${companySettings.fax}`,companySettings.email&&`Email: ${companySettings.email}`,companySettings.website&&`Web: ${companySettings.website}`].filter(Boolean).map(value=>SariUtils.escapeHtml(value)).join(' • ');
    const companyFiscal=[companySettings.nif&&`NIF: ${companySettings.nif}`,companySettings.rc&&`RC: ${companySettings.rc}`,companySettings.ai&&`AI: ${companySettings.ai}`,companySettings.nis&&`NIS: ${companySettings.nis}`].filter(Boolean).map(value=>SariUtils.escapeHtml(value)).join(' | ');
    const companyBank=SariUtils.escapeHtml(companySettings.bankRib||'');
    const commercialSignature=this.commercialSignature(originalOrder,requestedType),commercialSignatureHtml=this.commercialSignatureHtml(commercialSignature);

    let modalEl = document.getElementById('sales-print-modal');
    if (!modalEl) { modalEl=document.createElement('div');modalEl.id='sales-print-modal';modalEl.dataset.globalPrintRoot='true';document.body.appendChild(modalEl); }

    const customer = this.state.customers.find(c => c.id === o.customerId) || { name: o.customerName, wilaya: '16', taxId: 'NIF: 00001600000' };
    const docTitles = { facture: 'FACTURE COMMERCIALE', quote: 'DEVIS / OFFRE DE PRIX', purchase_order: 'BON DE COMMANDE', bl: 'BON DE LIVRAISON (BL)' };
    const docTitle = requestedType==='route_invoice'?docTitles.facture:(docTitles[docType] || docTitles.facture);
    const docCode = printReference;
    const currency = o.currency || 'DZD';
    const hideAmounts = docType === 'bl' && (o.hideBLAmounts !== false);
    const template = this.state.documentTemplates.find(t => t.id === o.documentTemplateId) || this.state.documentTemplates[0] || { accent: '#009CC5', layout: 'classic' };
    const amountWords = SariUtils.amountInWords(o.total, currency, i18n.currentLang === 'ar' ? 'ar' : 'fr');
    const vatMap = (o.items || []).reduce((acc, item) => { const rate=this.getVatRate(item); const base=Number(item.total||0)*(1-Number(o.discountPercent||0)/100); const key=String(rate); acc[key] ||= { rate, base: 0, tax: 0 }; acc[key].base += base; acc[key].tax += base*rate; return acc; }, {});
    if (o.shippingFee) { vatMap['0.19'] ||= { rate: .19, base: 0, tax: 0 }; vatMap['0.19'].base += Number(o.shippingFee); vatMap['0.19'].tax += Number(o.shippingFee)*.19; }
    const vatBreakdown = Object.values(vatMap);
    const formatMoney = value => new Intl.NumberFormat(i18n.currentLang === 'ar' ? 'ar-DZ' : 'fr-DZ', { style: 'currency', currency }).format(Number(value || 0));
    const htmlTemplate = template.templateMode==='html' ? TemplateEngine.renderPublic(template.htmlContent,TemplateEngine.context({document:{...o,referenceCode:docCode,verificationUrl:printVerificationUrl},partner:customer,company:companySettings,title:docTitle,formatMoney,columns:template.lineItemsColumns,fontFamily:template.fontFamily})) : '';

    modalEl.innerHTML = `
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4 sari-modal-backdrop">
        <div id="print-doc-area" data-reference="${docCode}" data-total="${o.total}" data-currency="${currency}" data-company="${companyName}" class="sari-tile w-full max-w-3xl bg-white dark:bg-slate-900 p-8 shadow-2xl relative max-h-[95vh] overflow-y-auto text-slate-900">
          <div class="flex justify-between items-center border-b pb-3 mb-6 no-print">
            <span class="text-sm font-bold text-sari-blue">Aperçu Avant Impression • SARI Système Algérie</span>
            <div class="flex gap-2">
              ${(auth.can('sales','edit')||auth.can('sales','finalize'))&&['invoice','route_invoice','delivery_note'].includes(requestedType)?`<button type="button" onclick="SalesModule.openCommercialSigning('${orderId}','${requestedType}')" class="sari-btn px-3 py-1.5 bg-violet-600 text-white text-xs"><i data-lucide="file-pen-line" class="w-4 h-4"></i>${commercialSignature?'Modifier signature':'Signer'}</button>`:''}
              <button onclick="SalesModule.closePrintModal()" class="sari-btn px-3 py-1.5 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white text-xs">
                Fermer
              </button>
              <button onclick="SariUtils.downloadPDF('print-doc-area','${docCode}.pdf','${template.paperFormat||'A4'}')" class="sari-btn px-4 py-1.5 bg-sari-lime text-slate-900 font-bold text-xs"><i data-lucide="file-down" class="w-4 h-4"></i> PDF</button>
              <button onclick="SariUtils.openPrintWindow('print-doc-area','${template.paperFormat||'A4'}','${docCode}')" class="sari-btn px-4 py-1.5 bg-sari-blue text-white font-bold text-xs">
                <i data-lucide="printer"></i> Lancer l'Impression
              </button>
            </div>
          </div>

          <!-- Printable SARI Système Template -->
          ${htmlTemplate ? `<div class="html-document-template bg-white text-slate-900">${htmlTemplate}</div>` : template.elements?.length ? this.renderDesignerOutput(template, { ...o, verificationUrl: printVerificationUrl, commercialSignature }, customer, docCode, formatMoney, amountWords, vatBreakdown, companySettings) : ''}
          ${(htmlTemplate||template.elements?.length)&&commercialSignature?`<section class="mt-4 ml-auto w-64 border-t p-3 text-center bg-white">${commercialSignatureHtml}</section>`:''}
          <div class="${htmlTemplate || template.elements?.length ? 'hidden' : ''} bg-white text-slate-900 p-4 border border-slate-300" style="border-top:8px solid ${template.accent}">
            <!-- Header -->
            <div class="document-print-header flex justify-between items-start border-b-2 border-slate-900 pb-4 mb-6">
              <div class="flex items-start gap-3">
                ${companySettings.documentLogo?`<img src="${companySettings.documentLogo}" class="w-16 h-16 object-contain" alt="Logo document">`:''}
                <div><h1 class="text-2xl font-black text-sari-blue tracking-tight">${companyName}</h1>
                ${companySubtitle?`<p class="text-xs font-bold uppercase mt-0.5">${companySubtitle}</p>`:''}
                ${companyAddress?`<p class="text-xs text-slate-600 mt-1">${companyAddress}</p>`:''}
                ${companyContacts?`<p class="text-xs text-slate-600">${companyContacts}</p>`:''}
                ${companyFiscal?`<p class="text-xs text-slate-600 font-mono-tech mt-1">${companyFiscal}</p>`:''}
                </div>
              </div>
              <div class="text-right">
                <span class="inline-block px-3 py-1 bg-slate-900 text-white font-extrabold text-sm uppercase tracking-wider mb-2">
                  ${docTitle}
                </span>
                <p class="text-base font-mono-tech font-bold text-sari-blue">${docCode}</p>
                <p class="text-xs text-slate-600">Date d'émission: <strong>${i18n.formatDate(o.documentDate||o.createdAt)}</strong></p>
                <p class="text-xs text-slate-600">Dépôt: <strong>Alger Central</strong></p>
              </div>
            </div>

            <!-- Client Box -->
            <div class="p-3 bg-slate-50 border border-slate-300 rounded mb-6">
              <span class="text-[10px] font-bold text-slate-500 uppercase">CLIENT / INSTITUTION DESTINATAIRE :</span>
              <h3 class="text-base font-extrabold text-slate-900">${o.customerName}</h3>
              <p class="text-xs text-slate-700 mt-0.5">Wilaya: ${customer.wilaya ? i18n.getWilayaName(customer.wilaya) : 'Alger'}</p>
              <p class="text-xs text-slate-700 font-mono-tech">${customer.taxId || ''}</p>
            </div>

            <!-- Items Table -->
            <table class="w-full text-start border-collapse border border-slate-300 text-xs mb-6">
              <thead class="bg-slate-100 font-bold uppercase text-slate-700 border-b-2 border-slate-300">
                <tr class="document-continuation-header"><th colspan="6" class="p-2 text-start text-[9px] text-slate-500">${SariUtils.escapeHtml(o.printHeader||`${companySettings.companyName||'Entreprise'} — Total: ${formatMoney(o.total)} — ${docCode}`)} — <span class="print-page-counter"></span></th></tr>
                <tr>
                  <th class="p-2.5 border-r border-slate-300">N°</th>
                  <th class="p-2.5 border-r border-slate-300">Désignation Dispositif Médical</th>
                  <th class="p-2.5 border-r border-slate-300 text-center">Qté</th>
                  ${hideAmounts ? '' : `<th class="p-2.5 border-r border-slate-300 text-right">Prix Unitaire HT</th><th class="p-2.5 border-r border-slate-300 text-center">Remise</th><th class="p-2.5 text-right">Total HT (${currency})</th>`}
                </tr>
              </thead>
              <tbody>
                ${o.items.map((it, idx) => `
                  <tr class="border-b border-slate-200">
                    <td class="p-2.5 border-r border-slate-300 font-mono-tech">${idx + 1}</td>
                    <td class="p-2.5 border-r border-slate-300 font-bold" ${it.customDesignationHtml?'':it._manualTranslated?DynamicI18n.attributes('orders',o.id,it._translationField,it.name):DynamicI18n.attributes('products',it.productId||o.id,it.productId?'name':'lineName',it.name)}>${it.customDesignationHtml?RichTextEditor.sanitize(it.customDesignationHtml):SariUtils.escapeHtml(it._manualTranslated?it.name:DynamicI18n.get('products',it.productId||o.id,it.productId?'name':'lineName',it.name))}</td>
                    <td class="p-2.5 border-r border-slate-300 text-center font-mono-tech font-bold">${it.qty}</td>
                    ${hideAmounts ? '' : `<td class="p-2.5 border-r border-slate-300 text-right font-mono-tech">${formatMoney(it.unitPrice)}</td><td class="p-2.5 border-r border-slate-300 text-center">${it.discountPercent||0}%</td><td class="p-2.5 text-right font-mono-tech font-bold">${formatMoney(it.total)}</td>`}
                  </tr>
                `).join('')}
              </tbody>
            </table>

            <!-- Summary, VAT breakdown, QR & signature -->
            <div class="grid ${hideAmounts ? 'grid-cols-1' : 'grid-cols-2'} gap-8 items-start">
              <div><p class="text-xs text-slate-600"><strong>Mode de Règlement :</strong> ${this.paymentMethodLabel(o.paymentMethod || 'bank_transfer')}<br/><strong>Compte bancaire :</strong> ${companyBank||'Non renseigné'}</p>${o.documentNote?`<div class="mt-3 p-2 border rounded text-xs"><strong>Note :</strong> <span ${DynamicI18n.attributes('orders',o.id,'documentNote',o.documentNote)}>${SariUtils.escapeHtml(DynamicI18n.get('orders',o.id,'documentNote',o.documentNote))}</span></div>`:''}<div class="flex items-end gap-4 mt-4"><div><canvas id="commercial-qr" width="88" height="88" class="border"></canvas><p class="text-[8px] text-slate-400 max-w-28 break-all">${SariUtils.escapeHtml(printVerificationUrl)}</p><canvas id="commercial-barcode" width="180" height="55" class="mt-2 border"></canvas></div><div class="pt-2 border-t border-slate-300 text-center w-48"><p class="text-xs font-bold">Cachet & Signature</p>${commercialSignatureHtml}</div></div></div>
              ${hideAmounts ? '' : `<div class="space-y-3"><div class="border rounded p-3 bg-slate-50 space-y-1.5 text-xs"><div class="flex justify-between"><span>Sous-total HT :</span><b>${formatMoney(o.subtotal)}</b></div>${o.discountAmount>0?`<div class="flex justify-between text-amber-700"><span>Remise globale (${SariUtils.escapeHtml(o.discountExpression || o.discountPercent+'%')}) :</span><b>-${formatMoney(o.discountAmount)}</b></div>`:''}${o.shippingFee?`<div class="flex justify-between"><span>Livraison / transport :</span><b>${formatMoney(o.shippingFee)}</b></div>`:''}<div class="flex justify-between"><span>Total TVA :</span><b>${formatMoney(o.taxAmount)}</b></div><div class="flex justify-between pt-2 border-t-2 font-black text-sm"><span>NET TTC :</span><span style="color:${template.accent}">${formatMoney(o.total)}</span></div></div><table class="w-full text-[10px] border"><thead><tr class="bg-slate-100"><th class="p-1">Taux TVA</th><th>Base taxable</th><th>Taxe</th></tr></thead><tbody>${vatBreakdown.map(v=>`<tr class="text-center border-t"><td class="p-1">${Math.round(v.rate*100)}%</td><td>${formatMoney(v.base)}</td><td>${formatMoney(v.tax)}</td></tr>`).join('')}</tbody></table><p class="text-xs p-2 border-l-4" style="border-color:${template.accent}"><strong>Arrêté à la somme de :</strong><br>${amountWords}</p></div>`}
            </div>
          </div>
        </div>
      </div>
    `;
    setTimeout(() => { SariUtils.drawQRCode(document.getElementById('commercial-qr'), printVerificationUrl, 88); SariUtils.drawBarcode(document.getElementById('commercial-barcode'), docCode, 180, 55); }, 0);
  },

  renderDesignerOutput(template, order, customer, docCode, formatMoney, amountWords, vatBreakdown, companySettings) {
    const lineColumns=template.lineItemsColumns&&template.lineItemsColumns.length?template.lineItemsColumns:['index','designation','qty','price','ht'];
    const values = {
      customerName: SariUtils.escapeHtml(customer.name || order.customerName), documentNumber: docCode,
      documentDate: i18n.formatDate(order.documentDate||order.createdAt), totals: `TOTAL TTC : ${formatMoney(order.total)}`,
      amountInWords: SariUtils.escapeHtml(amountWords), documentLogo: companySettings.documentLogo ? `<img src="${companySettings.documentLogo}" style="max-width:100%;max-height:100%">` : `<b>${SariUtils.escapeHtml(companySettings.companyName||'Entreprise')}</b>`,
      companyName:SariUtils.escapeHtml(companySettings.companyName||''),companySubtitle:SariUtils.escapeHtml(companySettings.companySubtitle||''),companyAddress:SariUtils.escapeHtml(companySettings.address||''),companyPhone:SariUtils.escapeHtml(companySettings.phone||''),companyMobile:SariUtils.escapeHtml(companySettings.mobile||''),companyEmail:SariUtils.escapeHtml(companySettings.email||''),companyWebsite:SariUtils.escapeHtml(companySettings.website||''),companyNif:SariUtils.escapeHtml(companySettings.nif||''),companyRc:SariUtils.escapeHtml(companySettings.rc||''),companyAi:SariUtils.escapeHtml(companySettings.ai||''),companyNis:SariUtils.escapeHtml(companySettings.nis||''),companyBank:SariUtils.escapeHtml(companySettings.bankRib||''),
      qrCode: `<img src="${SariUtils.qrImageDataUrl(order.verificationUrl || docCode, 88)}" alt="QR" style="width:88px;height:88px">`,signature:this.commercialSignatureHtml(order.commercialSignature),barcode:`<img src="${SariUtils.barcodeImageDataUrl(docCode, 180, 55)}" alt="Barcode" style="max-width:180px;height:55px">`,discount:`Remise: ${SariUtils.escapeHtml(order.discountExpression||order.discountPercent+'%')}`,shippingFee:`Livraison: ${formatMoney(order.shippingFee||0)}`,coupon:`Coupon: ${SariUtils.escapeHtml(order.couponCode||'—')}`,customerAddress:SariUtils.escapeHtml(customer.contactInfo||''),customerPhone:SariUtils.escapeHtml(customer.phone||customer.contactInfo||''),customerNif:SariUtils.escapeHtml(customer.taxId||''),customerNai:SariUtils.escapeHtml(customer.nai||''),customerNis:SariUtils.escapeHtml(customer.nis||''),supplierName:'',supplierAddress:'',supplierPhone:'',supplierNif:'',supplierNai:'',supplierNis:'',
      lineItems: TemplateEngine.lineItemsTableHtml(order.items,['designation','qty','total'],formatMoney),
      lineItemsConfigurable: TemplateEngine.lineItemsTableHtml(order.items,lineColumns,formatMoney),
      vatBreakdown: `<table class="w-full text-[10px]">${vatBreakdown.map(v=>`<tr><td>TVA ${v.rate*100}%</td><td>${formatMoney(v.tax)}</td></tr>`).join('')}</table>`
    };
    return `<div class="relative bg-white text-slate-900 mx-auto overflow-hidden border" style="width:${template.paperFormat==='Letter'?'816':'794'}px;min-height:${template.paperFormat==='Letter'?'1056':'1123'}px;transform-origin:top left;font-family:${template.fontFamily||'inherit'}">${template.elements.map(el=>`<div style="position:absolute;left:${el.x}px;top:${el.y}px;width:${el.w}px;height:${el.h}px;overflow:hidden;color:${el.color||'#0f172a'};border-color:${el.borderColor||'transparent'};${el.shape==='circle'?'border-radius:50%;':''}${el.shape==='line'?'border-top:3px solid;':''}${el.background?`background:${el.background};`:''}">${el.kind==='image'?`<img src="${el.src}" style="width:100%;height:100%;object-fit:contain">`:el.kind==='field'?(values[el.field]||SariUtils.escapeHtml(el.content||'')):RichTextEditor.sanitize(el.content||'')}</div>`).join('')}</div>`;
  },

  closePrintModal() {
    const modalEl = document.getElementById('sales-print-modal');
    if (modalEl?.dataset.globalPrintRoot) modalEl.remove(); else if (modalEl) modalEl.innerHTML = '';
  }
};

if (typeof window !== 'undefined') {
  window.SalesModule = SalesModule;
}

export {};
