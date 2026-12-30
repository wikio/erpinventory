/**
 * SARI Système - Inventory Management Module
 * Medical Equipment & Consumables inventory CRUD, Lot traceability,
 * Expiration alerts, Barcode/QR label generator, and CSV Import/Export.
 */

const InventoryModule = {
  state: {
    products: [],
    warehouses: [],
    filterCategory: 'all',
    filterWarehouse: 'all',
    filterExpiry: 'all',
    variantView: 'flat',
    searchQuery: '',
    editingId: null
  },

  async render(containerId = 'sari-main-view') {
    const container = document.getElementById(containerId);
    if (!container) return;

    this.state.products = await window.sariDB.getAll('products');
    this.state.warehouses = await window.sariDB.getAll('warehouses');
    this.state.vatRates = (await window.sariDB.getAll('vatRates')).filter(rate => rate.isActive);
    this.state.productCategories = (await sariDB.getAll('productCategories')).filter(row=>row.isActive);
    this.state.countries = (await sariDB.getAll('countries')).filter(row=>row.isActive);

    this.renderView(container);
  },

  renderView(container) {
    const canWrite = window.auth && window.auth.canWrite('inventory');
    TableSort.ensure('inventory','order');
    const filtered = TableSort.apply('inventory',this.getFilteredProducts(),'order');
    const allForGrouping = this.state.products || [];
    const displayRows = [];
    if (this.state.variantView === 'grouped') {
      const parents = filtered.filter(item => !item.parentId);
      const seen = new Set();
      for (const parent of parents) {
        displayRows.push({ ...parent, _isParentRow: true, _variantCount: allForGrouping.filter(item => item.parentId === parent.id).length, _variantStock: allForGrouping.filter(item => item.parentId === parent.id).reduce((sum, item) => sum + Number(item.stock || 0), 0) });
        seen.add(parent.id);
        for (const variant of filtered.filter(item => item.parentId === parent.id)) { displayRows.push({ ...variant, _isVariantRow: true }); seen.add(variant.id); }
      }
      for (const orphan of filtered.filter(item => !seen.has(item.id))) displayRows.push({ ...orphan, _isVariantRow: Boolean(orphan.parentId) });
    } else {
      for (const item of filtered) displayRows.push(item);
    }

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Header & Action Toolbar -->
        <div class="sari-tile p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h2 class="text-xl md:text-2xl font-extrabold text-slate-900 dark:text-white" data-i18n="inventory">
              ${i18n.t('inventory')}
            </h2>
            <p class="text-xs md:text-sm text-slate-600 dark:text-slate-300 mt-0.5" data-i18n="stockSubtitle">${i18n.t('stockSubtitle')}</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            ${canWrite ? `
              <button onclick="InventoryModule.openModal()" class="sari-btn px-4 py-2 bg-sari-blue hover:bg-sari-blue/90 text-white shadow-sm text-sm">
                <i data-lucide="plus"></i>
                <span data-i18n="addProduct">${i18n.t('addProduct')}</span>
              </button>
            ` : ''}
            <button onclick="InventoryModule.openTraceabilityModal()" class="sari-btn px-3 py-2 bg-sari-lime hover:bg-sari-lime/90 text-slate-900 text-sm">
              <i data-lucide="locate"></i>
              <span>${i18n.t('traceability')}</span>
            </button>
            <button onclick="InventoryModule.exportCSV()" class="sari-btn px-3 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white text-sm">
              <i data-lucide="file-up"></i>
              <span>${i18n.t('exportCSV')}</span>
            </button>
            <button onclick="InventoryModule.openImportModal()" class="sari-btn px-3 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white text-sm">
              <i data-lucide="file-down"></i>
              <span>${i18n.t('importCSV')}</span>
            </button>
          </div>
        </div>

        <!-- Filter Bar -->
        <div class="sari-tile p-4 grid grid-cols-1 md:grid-cols-5 gap-4">
          <!-- Search Input -->
          <div>
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1" data-i18n="stockSearchLabel">${i18n.t('stockSearchLabel')}</label>
            <div class="relative">
              <input
                type="text"
                id="inv-search"
                value="${this.state.searchQuery}"
                oninput="InventoryModule.state.searchQuery=this.value" onkeydown="SariUtils.searchKeyHandler(event,()=>InventoryModule.render())"
                placeholder="${i18n.t('searchProducts')}" data-i18n-placeholder="searchProducts"
                class="w-full ps-10 pe-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-sm focus:outline-none focus:border-sari-blue"
              />
              <i data-lucide="search" class="absolute left-3 top-2.5 text-slate-400 text-xs pointer-events-none"></i>
            </div>
          </div>

          <!-- Category Filter -->
          <div>
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1" data-i18n="category">${i18n.t('category')}</label>
            <select
              onchange="InventoryModule.handleCategoryFilter(this.value)"
              class="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-sm focus:outline-none focus:border-sari-blue"
            >
              <option value="all">${i18n.t('allCategories')}</option>
              ${(this.state.productCategories||[]).map(c => `<option value="${c.id}" ${this.state.filterCategory===c.id?'selected':''}>${c.name?.[i18n.currentLang]||c.name?.fr}</option>`).join('')}
            </select>
          </div>

          <!-- Warehouse Filter -->
          <div>
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1" data-i18n="warehouse">${i18n.t('warehouse')}</label>
            <select
              onchange="InventoryModule.handleWarehouseFilter(this.value)"
              class="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-sm focus:outline-none focus:border-sari-blue"
            >
              <option value="all">${i18n.t('allWarehouses')}</option>
              ${this.state.warehouses.map(w => `
                <option value="${w.id}" ${this.state.filterWarehouse === w.id ? 'selected' : ''} ${DynamicI18n.attributes('warehouses',w.id,'name',w.name)}>${SariUtils.escapeHtml(DynamicI18n.get('warehouses',w.id,'name',w.name))}</option>
              `).join('')}
            </select>
          </div>

          <!-- Variants View Toggle -->
        <div>
          <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Affichage des variantes</label>
          <div class="flex overflow-hidden rounded border border-slate-300 dark:border-slate-700">
            <button type="button" onclick="InventoryModule.setVariantView('flat')" class="flex-1 px-2 py-2 text-xs font-bold ${this.state.variantView!=='grouped' ? 'bg-sari-blue text-white' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'}">Liste plate</button>
            <button type="button" onclick="InventoryModule.setVariantView('grouped')" class="flex-1 px-2 py-2 text-xs font-bold ${this.state.variantView==='grouped' ? 'bg-sari-blue text-white' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'}">Par produit parent</button>
          </div>
        </div>

        <!-- Expiry Alert Filter -->
          <div>
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('expiryStatus')}</label>
            <select
              onchange="InventoryModule.handleExpiryFilter(this.value)"
              class="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-sm focus:outline-none focus:border-sari-blue"
            >
              <option value="all">${i18n.t('allProducts')}</option>
              <option value="near" ${this.state.filterExpiry === 'near' ? 'selected' : ''}>${i18n.t('expiryNear')}</option>
              <option value="expired" ${this.state.filterExpiry === 'expired' ? 'selected' : ''}>${i18n.t('expiryExpired')}</option>
              <option value="valid" ${this.state.filterExpiry === 'valid' ? 'selected' : ''}>${i18n.t('expiryValid')}</option>
            </select>
          </div>
        </div>

        <!-- Inventory Table -->
        <div class="sari-tile overflow-x-auto">
          <table class="w-full text-left border-collapse sari-table text-sm">
            <thead>
              <tr class="border-b-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-xs font-bold uppercase text-slate-500 dark:text-slate-400">
                ${TableSort.th('inventory','order','Ordre','InventoryModule.render()')}
                ${TableSort.th('inventory','referenceCode',i18n.t('skuReference'),'InventoryModule.render()')}
                ${TableSort.th('inventory','name',i18n.t('productCompliance'),'InventoryModule.render()')}
                ${TableSort.th('inventory','category',i18n.t('categoryHeader'),'InventoryModule.render()')}
                ${TableSort.th('inventory','stock',i18n.t('stockHeader'),'InventoryModule.render()')}
                ${TableSort.th('inventory','purchasePrice',i18n.t('purchasePriceHeader'),'InventoryModule.render()')}
                ${TableSort.th('inventory','sellingPrice',i18n.t('sellingPriceHeader'),'InventoryModule.render()')}
                ${TableSort.th('inventory','expirationDate',i18n.t('lotExpiryHeader'),'InventoryModule.render()')}
                <th class="p-3 text-right">${i18n.t('actionsHeader')}</th>
              </tr>
            </thead>
            <tbody>
              ${displayRows.length === 0 ? `
                <tr>
                  <td colspan="9" class="p-8 text-center text-slate-500">
                    <i data-lucide="inbox" class="text-2xl mb-2 block"></i>
                    ${i18n.t('noDataFound')}
                  </td>
                </tr>
              ` : displayRows.map(p => {
                const wh = this.state.warehouses.find(w => w.id === p.warehouseId);
                const isLowStock = Number(p.stock) <= Number(p.minimumStock);

                // Expiration check
                let expBadge = `<span class="sari-badge bg-sari-lime/20 text-sari-lime-dark">${i18n.formatDate(p.expirationDate)}</span>`;
                if (p.expirationDate) {
                  const expDate = new Date(p.expirationDate);
                  const thirtyDays = new Date();
                  thirtyDays.setDate(thirtyDays.getDate() + 30);
                  if (expDate <= new Date()) {
                    expBadge = `<span class="sari-badge bg-red-500/20 text-red-600 dark:text-red-400 font-bold">PÉRİMÉ: ${p.expirationDate}</span>`;
                  } else if (expDate <= thirtyDays) {
                    expBadge = `<span class="sari-badge bg-sari-amber/20 text-sari-amber font-bold animate-sari-pulse">PROCHE: ${p.expirationDate}</span>`;
                  }
                }

                const parentProduct = p.parentId ? (this.state.products || []).find(x => x.id === p.parentId) : null;
                const rowClass = p._isVariantRow ? 'bg-violet-50/70 dark:bg-violet-900/10' : (p._isParentRow && p._variantCount ? 'bg-slate-50 dark:bg-slate-800/50 font-semibold' : '');
                return `
                  <tr class="border-b border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 ${rowClass}" ${p._isVariantRow ? 'title="Variante"' : ''}>
                    <td class="p-3 font-mono-tech font-bold text-sari-blue">${p.order||'—'}</td>
                    <td class="p-3 font-mono-tech font-bold text-sari-blue">
                      ${p.referenceCode || p.sku}
                      <div class="text-[10px] text-slate-400 font-normal">${p.sku} • ${p.barcode || ''}</div>
                    </td>
                    <td class="p-3">
                      <div class="font-bold text-slate-900 dark:text-white" ${DynamicI18n.attributes('products',p.id,'name',p.name)}>${SariUtils.escapeHtml(DynamicI18n.get('products',p.id,'name',p.name))}</div>
                      <div class="text-xs text-slate-500 dark:text-slate-400">${p.manufacturer} • <span class="text-sari-blue">${p.certificationRef || '—'}</span></div>
                      ${p._isVariantRow ? `<div class="mt-1"><span class="sari-badge bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-300/50">Variante</span>${parentProduct ? ` <span class="text-[11px] text-slate-400">de ${SariUtils.escapeHtml(parentProduct.sku || parentProduct.referenceCode || '')}</span>` : ''}</div>` : ''}
                      ${p._isParentRow && p._variantCount ? `<div class="mt-1"><span class="sari-badge bg-sari-lime/20 text-sari-lime-dark border border-sari-lime/40">${p._variantCount} variante(s) • stock variantes ${p._variantStock}</span></div>` : ''}
                    </td>
                    <td class="p-3 text-xs">
                      <span class="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
                        ${i18n.getCategoryName(p.category)}
                      </span>
                    </td>
                    <td class="p-3">
                      <div class="font-mono-tech font-bold ${isLowStock ? 'text-red-500' : 'text-slate-900 dark:text-white'}">
                        ${p.stock} ${i18n.getUnitName(p.unit || 'piece')}
                      </div>
                      <div class="text-[10px] text-slate-500">${wh ? wh.name : 'Dépôt Alger'}</div>
                    </td>
                    <td class="p-3 font-mono-tech font-medium text-slate-700 dark:text-slate-300">
                      ${i18n.formatCurrency(p.purchasePrice)}
                    </td>
                    <td class="p-3 font-mono-tech font-bold text-sari-blue">
                      ${i18n.formatCurrency(p.sellingPrice)}
                    </td>
                    <td class="p-3">
                      <div class="font-mono-tech text-xs text-slate-800 dark:text-slate-200 font-semibold">${p.lotNumber || 'N/A'}</div>
                      <div class="mt-1">${expBadge}</div>
                    </td>
                    <td class="p-3 text-right">
                      <div class="flex justify-end gap-1">
                        <button onclick="InventoryModule.openDetail('${p.id}')" title="Consulter" class="p-1.5 rounded text-sari-blue"><i data-lucide="eye" class="w-4 h-4"></i></button>
                        <button onclick="InventoryModule.openBarcodeModal('${p.id}')" title="Imprimer Barcode/QR" class="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300">
                          <i data-lucide="barcode"></i>
                        </button>
                        <button onclick="DocumentManager.open('product','${p.id}','${SariUtils.escapeHtml(p.name)}')" title="Documents GED" class="p-1.5 rounded text-sari-blue"><i data-lucide="paperclip" class="w-4 h-4"></i></button>
                        ${canWrite ? `
                          <button onclick="InventoryModule.openModal('${p.id}')" title="Modifier" class="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-sari-blue">
                            <i data-lucide="pencil"></i>
                          </button>
                          <button onclick="InventoryModule.duplicateProduct('${p.id}')" title="Dupliquer" class="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-sari-lime-dark">
                            <i data-lucide="copy"></i>
                          </button>
                          <button onclick="InventoryModule.deleteProduct('${p.id}')" title="Supprimer" class="p-1.5 rounded hover:bg-red-100 dark:hover:bg-red-900/30 text-red-500">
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

      <!-- Modal Container for Add/Edit Product -->
      <div id="inv-modal-container"></div>
      <!-- Modal Container for Barcode/QR Print -->
      <div id="inv-barcode-modal"></div>
      <!-- Modal Container for Traceability -->
      <div id="inv-trace-modal"></div>
    `;
  },

  getFilteredProducts() {
    return this.state.products.filter(p => {
      // Category filter
      if (this.state.filterCategory !== 'all' && p.category !== this.state.filterCategory) {
        return false;
      }
      // Warehouse filter
      if (this.state.filterWarehouse !== 'all' && p.warehouseId !== this.state.filterWarehouse) {
        return false;
      }
      // Expiry filter
      if (this.state.filterExpiry !== 'all' && p.expirationDate) {
        const expDate = new Date(p.expirationDate);
        const now = new Date();
        const thirtyDays = new Date();
        thirtyDays.setDate(now.getDate() + 30);

        if (this.state.filterExpiry === 'expired' && expDate > now) return false;
        if (this.state.filterExpiry === 'near' && (expDate <= now || expDate > thirtyDays)) return false;
        if (this.state.filterExpiry === 'valid' && expDate <= thirtyDays) return false;
      }
      // Search query
      if (!SariUtils.matchesAdvancedSearch(p,this.state.searchQuery,['referenceCode','sku','barcode','name','lotNumber','manufacturer','extendedDescription'])) return false;
      return true;
    });
  },

  handleSearch(val) {
    this.state.searchQuery = val;
    this.render();
  },

  handleCategoryFilter(val) {
    this.state.filterCategory = val;
    this.render();
  },

  handleWarehouseFilter(val) {
    this.state.filterWarehouse = val;
    this.render();
  },

  handleExpiryFilter(val) {
    this.state.filterExpiry = val;
    this.render();
  },

  async openDetail(id){
    const p=await sariDB.getById('products',id); if(!p)return;
    const lots=(await sariDB.getAll('productLots')).filter(l=>l.productId===id);
    const allProductsForVariants=await sariDB.getAll('products');
    const variants=allProductsForVariants.filter(x=>x.parentId===id);
    const parentProduct=p.parentId?allProductsForVariants.find(x=>x.id===p.parentId):null;
    const warehouse=this.state.warehouses?.find(w=>w.id===p.warehouseId);
    const vatRate=this.state.vatRates?.find(v=>v.id===p.vatRateId);
    const isLowStock=Number(p.minimumStock||0)>0 && Number(p.stock)<=Number(p.minimumStock);
    const quantityByLot=lots.reduce((sum,l)=>sum+Number(l.quantity||0),0);
    const expiredLots=lots.filter(l=>l.expirationDate && new Date(l.expirationDate)<=new Date()).length;
    const nearLots=lots.filter(l=>l.expirationDate && new Date(l.expirationDate)>new Date() && new Date(l.expirationDate)<=new Date(Date.now()+30*864e5)).length;
    const fmtDate=value=>value?i18n.formatDate(value):'—';
    const item=(label,value,big=false)=>`<div class="${big?'sm:col-span-2':''} rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3"><small class="block text-[11px] font-bold uppercase tracking-wide text-slate-400">${label}</small><span class="block mt-1 text-sm font-semibold text-slate-800 dark:text-slate-100 break-words">${value??'—'}</span></div>`;
    const lotRows=lots.length?lots.map(l=>`<tr class="border-b dark:border-slate-700"><td class="px-2 py-1.5 font-mono-tech text-sari-blue">${SariUtils.escapeHtml(l.referenceCode||l.lotNumber||'—')}${l.lotNumber&&l.referenceCode&&l.lotNumber!==l.referenceCode?`<span class="block text-[10px] text-slate-400">n° ${SariUtils.escapeHtml(l.lotNumber)}</span>`:''}</td><td class="px-2 py-1.5">${SariUtils.escapeHtml(l.warehouseId?((this.state.warehouses||[]).find(w=>w.id===l.warehouseId)?.name||l.warehouseId):'—')}</td><td class="px-2 py-1.5 font-mono-tech font-bold">${l.quantity??0} ${SariUtils.escapeHtml(i18n.getUnitName(p.unit||'piece'))}</td><td class="px-2 py-1.5">${fmtDate(l.manufacturingDate)}</td><td class="px-2 py-1.5">${fmtDate(l.expirationDate)}</td><td class="px-2 py-1.5"><span class="sari-badge ${l.expirationDate&&new Date(l.expirationDate)<=new Date()?'bg-red-500/20 text-red-600':l.expirationDate&&new Date(l.expirationDate)<=new Date(Date.now()+30*864e5)?'bg-sari-amber/20 text-sari-amber':'bg-sari-lime/20 text-sari-lime-dark'}">${SariUtils.escapeHtml(l.status||'active')}</span></td></tr>`).join(''):`<tr><td colspan="6" class="p-4 text-center text-slate-400">Aucun lot enregistré.</td></tr>`;
    const root=document.getElementById('sari-modal-root');
    root.innerHTML=`<div class="fixed inset-0 z-50 sari-modal-backdrop flex items-center justify-center p-3">
      <div class="sari-tile w-full max-w-5xl max-h-[94vh] overflow-y-auto p-6 shadow-2xl">
        <header class="flex justify-between items-start gap-4 border-b pb-4">
          <div class="min-w-0">
            <div class="flex flex-wrap gap-2">
              <span class="sari-badge bg-sari-blue/10 text-sari-blue border border-sari-blue/30">${SariUtils.escapeHtml(i18n.getCategoryName(p.category))}</span>
              ${p.parentId?`<span class="sari-badge bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-300/50">Variante</span>`:''}
              ${variants.length?`<span class="sari-badge bg-sari-lime/20 text-sari-lime-dark border border-sari-lime/40">Produit parent • ${variants.length} variante(s)</span>`:''}
              ${isLowStock?`<span class="sari-badge bg-red-500/15 text-red-600 border border-red-300/50">Stock faible</span>`:''}
            </div>
            <h3 class="text-2xl font-extrabold mt-2 text-slate-900 dark:text-white" ${DynamicI18n.attributes('products',p.id,'name',p.name)}>${SariUtils.escapeHtml(DynamicI18n.get('products',p.id,'name',p.name))}</h3>
            <p class="font-mono-tech text-sari-blue mt-1">${SariUtils.escapeHtml(p.referenceCode||p.sku||'—')} <span class="text-slate-400">• Ordre ${SariUtils.escapeHtml(String(p.order??'—'))} • ID technique ${SariUtils.escapeHtml(String(p.numericId??'—'))}</span></p>
          </div>
          <button type="button" onclick="app.closeModalRoot()" class="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"><i data-lucide="x" class="w-5 h-5"></i></button>
        </header>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 my-5">
          <div class="rounded-2xl p-4 bg-gradient-to-br from-sari-blue to-sky-500 text-white"><small class="text-[11px] font-bold uppercase opacity-80">Stock produit</small><b class="block text-2xl mt-1">${p.stock??0} <span class="text-sm font-semibold">${SariUtils.escapeHtml(i18n.getUnitName(p.unit||'piece'))}</span></b><small class="opacity-80">Seuil : ${p.minimumStock??'—'}</small></div>
          <div class="rounded-2xl p-4 border border-slate-200 dark:border-slate-700"><small class="block text-[11px] font-bold uppercase text-slate-400">Prix d'achat / vente</small><b class="block mt-1">${i18n.formatCurrency(p.purchasePrice)} <span class="text-slate-300">/</span> ${i18n.formatCurrency(p.sellingPrice)}</b><small class="text-slate-400">TVA ${vatRate?`${vatRate.percentage}%`:'19%'}</small></div>
          <div class="rounded-2xl p-4 border border-slate-200 dark:border-slate-700"><small class="block text-[11px] font-bold uppercase text-slate-400">Lots (${lots.length})</small><b class="block mt-1">${quantityByLot} <span class="text-sm font-semibold">${SariUtils.escapeHtml(i18n.getUnitName(p.unit||'piece'))}</span></b><small class="text-slate-400">Quantité totale des lots</small></div>
          <div class="rounded-2xl p-4 border border-slate-200 dark:border-slate-700"><small class="block text-[11px] font-bold uppercase text-slate-400">Alertes lot</small><b class="block mt-1">${expiredLots?`<span class="text-red-500">${expiredLots} périmé(s)</span> · `:''}${nearLots?`<span class="text-sari-amber">${nearLots} proche(s)</span>`:'<span class="text-sari-lime-dark">OK</span>'}</b><small class="text-slate-400">Péremption ≤ 30 jours</small></div>
        </div>

        <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          ${item('SKU / Référence',`${SariUtils.escapeHtml(p.sku||'—')}<span class="block text-xs font-normal text-slate-400">Réf. dérivée : ${SariUtils.escapeHtml(p.referenceCode||'—')}${p.skuAuto?' • SKU automatique (suit l’ordre)':''}</span>`)}
          ${item('Code-barres',SariUtils.escapeHtml(p.barcode||'—'))}
          ${item('Catégorie / Sous-type',`${SariUtils.escapeHtml(i18n.getCategoryName(p.category))}${p.subtype?`<span class="block text-xs font-normal text-slate-400">Code : ${SariUtils.escapeHtml(p.subtype)}</span>`:''}`)}
          ${item('Fabricant / Pays',`${SariUtils.escapeHtml(p.manufacturer||'—')} • ${SariUtils.escapeHtml(p.countryOfOrigin||'—')}`)}
          ${item('Certification',SariUtils.escapeHtml(p.certificationRef||'—'))}
          ${item('Dépôt',SariUtils.escapeHtml(warehouse?.name||p.warehouseId||'—'))}
          ${item('Unité',SariUtils.escapeHtml(i18n.getUnitName(p.unit||'piece')))}
          ${item('Péremption (produit)',fmtDate(p.expirationDate))}
          ${item('Conditions de stockage',SariUtils.escapeHtml(p.storageConditions||'—'))}
          ${p.variantSize||p.variantVolume||p.variantPackaging?item('Attributs variante',`${p.variantSize?SariUtils.escapeHtml(p.variantSize):''}${p.variantVolume?' • '+SariUtils.escapeHtml(p.variantVolume):''}${p.variantPackaging?' • '+SariUtils.escapeHtml(p.variantPackaging):''}`):''}
        </div>

        <div class="mt-5">
          <h4 class="text-xs font-bold uppercase tracking-wide text-slate-400 mb-2">Description détaillée</h4>
          <div class="rounded-xl border border-slate-200 dark:border-slate-700 p-4 rich-content text-sm" ${DynamicI18n.attributes('products',p.id,'extendedDescription',p.extendedDescription||p.notes||'')}>${RichTextEditor.sanitize(DynamicI18n.get('products',p.id,'extendedDescription',p.extendedDescription||p.notes||''))||'<span class="text-slate-400">Aucune description.</span>'}</div>
        </div>

        <div class="mt-5">
          <h4 class="text-xs font-bold uppercase tracking-wide text-slate-400 mb-2">Lots associés (${lots.length})</h4>
          <div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
            <table class="w-full text-sm"><thead><tr class="text-left text-xs uppercase text-slate-400 border-b dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70"><th class="px-2 py-2">Code lot</th><th class="px-2 py-2">Dépôt</th><th class="px-2 py-2">Quantité</th><th class="px-2 py-2">Fabrication</th><th class="px-2 py-2">Péremption</th><th class="px-2 py-2">Statut</th></tr></thead><tbody>${lotRows}</tbody></table>
          </div>
        </div>

        ${variants.length?`<section class="mt-5"><h4 class="text-xs font-bold uppercase tracking-wide text-slate-400 mb-2">Variantes (${variants.length}) — stock total ${variants.reduce((sum,v)=>sum+Number(v.stock||0),0)}</h4><div class="flex flex-wrap gap-2">${variants.map(v=>`<button type="button" class="sari-badge bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-300" onclick="app.closeModalRoot();InventoryModule.openDetail('${v.id}')">${SariUtils.escapeHtml(v.referenceCode||v.sku||v.id)} • ${SariUtils.escapeHtml(v.name)} • Stock ${v.stock||0}</button>`).join('')}</div></section>`:''}
        ${parentProduct?`<p class="text-sm mt-4">Produit parent : <button type="button" class="text-sari-blue font-bold hover:underline" onclick="app.closeModalRoot();InventoryModule.openDetail('${parentProduct.id}')">${SariUtils.escapeHtml(parentProduct.referenceCode||parentProduct.sku||parentProduct.id)} • ${SariUtils.escapeHtml(parentProduct.name)}</button></p>`:''}

        <footer class="flex flex-wrap justify-end gap-2 mt-6 border-t pt-4">
          <button type="button" onclick="InventoryModule.openBarcodeModal('${p.id}')" class="sari-btn px-4 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white">Barcode / QR</button>
          <button type="button" onclick="DocumentManager.open('product','${p.id}','${SariUtils.escapeHtml(p.name)}')" class="sari-btn px-4 py-2 bg-slate-800 text-white">GED</button>
          ${auth.can('inventory','edit')?`<button type="button" onclick="app.closeModalRoot();InventoryModule.openModal('${p.id}')" class="sari-btn px-4 py-2 bg-sari-blue text-white">Modifier</button>`:''}
          <button type="button" onclick="app.closeModalRoot()" class="sari-btn px-4 py-2 border border-slate-300 dark:border-slate-600">Fermer</button>
        </footer>
      </div></div>`;
    if(typeof lucide!=='undefined')lucide.createIcons();
    window.SariIcons?.hydrate?.();
  },
  /**
   * Open modal to Add or Edit a medical product
   */
  async openModal(productId = null) {
    this.state.editingId = productId;
    const prod = productId ? await window.sariDB.getById('products', productId) : {
      sku: '',
      barcode: '',
      name: '',
      category: '',
      manufacturer: '',
      countryCode: '',
      countryOfOrigin: '',
      unit: '',
      purchasePrice: '',
      sellingPrice: '',
      vatRateId: '',
      discountPercent: 0,
      additionalFees: 0,
      extendedDescription: '',
      stock: 0,
      minimumStock: '',
      lotNumber: '',
      manufacturingDate: '',
      expirationDate: '',
      certificationRef: '',
      storageConditions: '',
      warehouseId: '',
      notes: ''
    };
    try { this.state.allProductLots = await sariDB.getAll('productLots'); } catch (error) { this.state.allProductLots = []; }
    if (window.dbAdapter?.currentDriver && window.dbAdapter.currentDriver !== 'indexeddb' && window.dbAdapter?.driverConfig?.serverManaged) {
      try {
        const remoteResponse = await Promise.race([fetch('/api/db/records/productLots', { credentials: 'same-origin' }), new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000))]);
        if (remoteResponse.ok) {
          const remoteLots = (await remoteResponse.json()).records || [];
          const knownIds = new Set((this.state.allProductLots || []).map(lot => lot.id));
          for (const lot of remoteLots) if (lot?.id && !knownIds.has(lot.id)) this.state.allProductLots.push(lot);
        }
      } catch (error) { /* recherche limitée à la base locale */ }
    }
    this.state.currentProductLots = productId ? (this.state.allProductLots || []).filter(item => item.productId === productId) : [];

    const modalEl = document.getElementById('inv-modal-container');
    if (!modalEl) return;

    modalEl.innerHTML = `
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4 sari-modal-backdrop">
        <div class="sari-tile w-full max-w-6xl max-h-[94vh] overflow-y-auto bg-white dark:bg-slate-900 p-6 shadow-2xl relative">
          <div class="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-4 mb-4">
            <h3 class="text-lg font-bold text-slate-900 dark:text-white">
              ${productId ? 'Modifier le Produit Médical' : 'Nouveau Produit Médical & Consommable'}
            </h3>
            <button onclick="InventoryModule.closeModal()" class="text-slate-400 hover:text-slate-600">
              <i data-lucide="x" class="text-lg"></i>
            </button>
          </div>

          <form onsubmit="InventoryModule.saveProduct(event)" class="space-y-4 text-sm">
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4 p-3 rounded-xl bg-slate-50 dark:bg-slate-800"><label class="doc-label">${i18n.t('technicalIdImmutable','ID technique (immuable)')}<input value="${prod.numericId||i18n.t('assignedToRecord','Attribué à l’enregistrement')}" readonly class="doc-input bg-slate-100 dark:bg-slate-900"></label><label class="doc-label">${i18n.t('businessOrder','Ordre / séquence métier')}<input id="form-order" type="number" min="1" value="${prod.order||this.state.products.length+1}" class="doc-input"></label></div>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">SKU / Référence (vide = code automatique)</label>
                <input type="text" id="form-sku" value="${prod.sku}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Code-barres / QR</label>
                <input type="text" id="form-barcode" value="${prod.barcode || ''}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" />
                <p class="text-[10px] text-slate-400 mt-1">EAN/GTIN du fabricant (norme GS1 internationale) : saisi ou scanné, jamais généré par l'app. Vide = étiquette imprimée sur le SKU.</p>
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Catégorie *</label>
                <div class="flex gap-1"><div class="flex-1">${ManagedAutocomplete.html({id:'form-category',items:this.state.productCategories||[],selected:prod.category,valueFor:c=>c.id,labelFor:c=>(c.name?.[i18n.currentLang]||c.name?.fr)+' • PRO'+c.code,className:'w-full px-3 py-2 border rounded bg-white dark:bg-slate-800'})}</div><button type="button" onclick="InventoryModule.addCategoryInline()" class="sari-btn px-3 bg-sari-lime text-slate-900" title="Ajouter une catégorie">+</button></div>
              </div>
            </div>

            <div>
              <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Désignation Produit *</label>
              <input type="text" id="form-name" required value="${prod.name}" placeholder="Ex: Moniteur Patient Multiparamétrique CE/ISO" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" />
            </div>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Fabricant / Marque</label>
                <input type="text" id="form-manufacturer" value="${prod.manufacturer || ''}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Pays d'Origine (optionnel)</label>
                ${ManagedAutocomplete.html({id:'form-country',items:this.state.countries,selected:prod.countryCode||'',required:false,valueFor:c=>c.iso3,labelFor:c=>c.name?.[i18n.currentLang]||c.name?.fr,className:'w-full px-3 py-2 border rounded bg-white dark:bg-slate-800'})}
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Unité de Mesure</label>
                <select id="form-unit" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800">
                  <option value="" ${!prod.unit?'selected':''}>—</option>
                  ${SARI_CONFIG.UNITS.map(u => `
                    <option value="${u.id}" ${prod.unit === u.id ? 'selected' : ''}>${i18n.getUnitName(u.id)}</option>
                  `).join('')}
                </select>
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-4 gap-4 p-4 rounded-xl bg-violet-500/5 border border-violet-300/40">
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Produit parent (variante de) — optionnel</label>
                ${ManagedAutocomplete.html({id:'form-parent',items:(this.state.products||[]).filter(x=>x.id!==prod.id&&!x.parentId),selected:prod.parentId||'',valueFor:item=>item.id,labelFor:item=>`${item.sku||''} ${item.name}${item.referenceCode?' • '+item.referenceCode:''}`.trim(),required:false,className:'doc-input'})}
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Taille / Dimension (variante)</label>
                <input type="text" id="form-variant-size" value="${SariUtils.escapeHtml(prod.variantSize || '')}" placeholder="Ex: 10 cm, M, 500 ml…" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Volume / Poids</label>
                <input type="text" id="form-variant-volume" value="${SariUtils.escapeHtml(prod.variantVolume || '')}" placeholder="Ex: 2 L, 450 g…" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Conditionnement</label>
                <input type="text" id="form-variant-packaging" value="${SariUtils.escapeHtml(prod.variantPackaging || '')}" placeholder="Ex: Boîte de 50…" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" />
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Prix Achat (DA) *</label>
                <input type="number" step="0.01" id="form-purchase" required value="${prod.purchasePrice}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800 font-mono-tech" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Prix Vente (DA) *</label>
                <input type="number" step="0.01" id="form-selling" required value="${prod.sellingPrice}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800 font-mono-tech" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Stock Actuel *</label>
                <input type="number" id="form-stock" required value="${prod.stock}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800 font-mono-tech" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Seuil Min Alerte</label>
                <input type="number" id="form-minstock" value="${prod.minimumStock}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800 font-mono-tech" />
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl bg-sari-blue/5 border border-sari-blue/20">
              <div><label class="doc-label">Taux TVA applicable</label><select id="form-vat" class="doc-input"><option value="" ${!prod.vatRateId?'selected':''}>—</option>${(this.state.vatRates||[]).map(rate=>`<option value="${rate.id}" ${rate.id===prod.vatRateId?'selected':''}>${SariUtils.escapeHtml(rate.name?.[i18n.currentLang]||rate.label)} (${rate.percentage}%)</option>`).join('')}</select></div>
              <div><label class="doc-label">Remise (% ou montant fixe)</label><input id="form-discount" type="text" value="${prod.discountExpression || (prod.discountPercent ? prod.discountPercent+'%' : '0')}" placeholder="10% ou 1500" class="doc-input"><p class="text-[10px] text-slate-400">Ajoutez % pour un pourcentage.</p></div>
              <div><label class="doc-label">Autres frais applicables (DZD)</label><input id="form-fees" type="number" min="0" step="0.01" value="${prod.additionalFees||0}" class="doc-input"></div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">N° Lot / Batch (optionnel — vide = lot automatique)</label>
                <div class="lot-combobox relative">
                  <div class="flex gap-1">
                    <input type="text" id="form-lot-ac" value="${SariUtils.escapeHtml(prod.lotNumber||'')}" placeholder="Rechercher un lot existant ou saisir un nouveau numéro" autocomplete="off" class="flex-1 w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" oninput="InventoryModule.onLotInput(this.value)" onfocus="InventoryModule.toggleLotDropdown(true)" onblur="InventoryModule.toggleLotDropdown(false)" onkeydown="if(event.key==='Escape')InventoryModule.toggleLotDropdown(false)" />
                    <button type="button" title="Rechercher un lot existant" onmousedown="event.preventDefault();InventoryModule.toggleLotDropdown(true)" class="sari-btn px-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 shrink-0"><i data-lucide="chevron-down"></i></button>
                  </div>
                  <div id="form-lot-dropdown" class="hidden absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 shadow-xl"></div>
                </div>
                <p class="text-[10px] text-slate-400 mt-1">Rechercher un lot existant dans la liste ou saisir un nouveau numéro en texte libre. Vide à la création = lot automatique assigné.</p>
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Date Fabrication</label>
                <input type="date" id="form-mfgdate" value="${prod.manufacturingDate || ''}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Date Péremption</label>
                <input type="date" id="form-expdate" value="${prod.expirationDate || ''}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" />
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Référence Certification CE / MSPRH DZ (optionnel)</label>
                <input type="text" id="form-cert" value="${prod.certificationRef || ''}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Dépôt / Entrepôt de Stockage (optionnel)</label>
                <select id="form-warehouse" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800">
                  <option value="" ${!prod.warehouseId?'selected':''}>—</option>
                  ${this.state.warehouses.map(w => `
                    <option value="${w.id}" ${prod.warehouseId === w.id ? 'selected' : ''} ${DynamicI18n.attributes('warehouses',w.id,'name',w.name)}>${SariUtils.escapeHtml(DynamicI18n.get('warehouses',w.id,'name',w.name))}</option>
                  `).join('')}
                </select>
              </div>
            </div>

            <div>
              <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Conditions de Stockage / Chaîne de Froid</label>
              <input type="text" id="form-storage" value="${prod.storageConditions || ''}" placeholder="Ex: Conserver au sec &lt; 25°C" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" />
            </div>

            ${RichTextEditor.html('form-rich-description', prod.extendedDescription || '', 'Description détaillée / Informations complémentaires')}

            <div class="flex justify-end gap-2 pt-4 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onclick="InventoryModule.closeModal()" class="sari-btn px-4 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white">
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

  async addCategoryInline(){const v=await DialogManager.form('Nouvelle catégorie produit',[{name:'id',label:'Identifiant technique',required:true},{name:'code',label:'Sous-type PRO (01–99)',required:true},{name:'fr',label:'Nom français',required:true},{name:'ar',label:'Nom arabe',required:true},{name:'en',label:'Nom anglais',required:true}]);if(!v)return;const row={id:v.id.trim(),code:String(v.code).padStart(2,'0').slice(-2),name:{fr:v.fr,ar:v.ar,en:v.en},isActive:true};await sariDB.save('productCategories',row);this.state.productCategories.push(row);const list=document.getElementById('form-category-managed-options');list?.insertAdjacentHTML('beforeend',`<option value="${SariUtils.escapeHtml(row.name[i18n.currentLang]||row.name.fr)} • PRO${row.code}" data-code="${row.id}"></option>`);ManagedAutocomplete.set('form-category',row.id,(row.name[i18n.currentLang]||row.name.fr)+' • PRO'+row.code);app.showToast('Catégorie ajoutée.','success');},

  closeModal() {
    const modalEl = document.getElementById('inv-modal-container');
    if (modalEl) modalEl.innerHTML = '';
    this.state.editingId = null;
  },

  lotSearchItems() {
    const all = this.state.allProductLots || [];
    if (!this.state.editingId) return all;
    const current = this.state.currentProductLots || [], currentIds = new Set(current.map(lot => lot.id));
    return [...current, ...all.filter(lot => !currentIds.has(lot.id))];
  },
  lotSearchText(lot) {
    const product = (this.state.products || []).find(item => item.id === lot.productId);
    const warehouse = (this.state.warehouses || []).find(item => item.id === lot.warehouseId || item.numericId === lot.warehouseId);
    return [lot.lotNumber, lot.referenceCode, lot._productName || product?.name || '', lot._productSku || product?.sku || product?.referenceCode || '', warehouse?.name || '', lot.status || ''].join(' ').toLowerCase();
  },
  lotProductLabel(lot) {
    const product = (this.state.products || []).find(item => item.id === lot.productId);
    return lot._productName || product?.name || '';
  },
  toggleLotDropdown(force) {
    const dd = document.getElementById('form-lot-dropdown'), input = document.getElementById('form-lot-ac');
    if (!dd) return;
    const show = force === true ? true : force === false ? false : dd.classList.contains('hidden');
    if (show) { this.renderLotDropdown(input?.value || ''); dd.classList.remove('hidden'); }
    else dd.classList.add('hidden');
  },
  renderLotDropdown(filter) {
    const dd = document.getElementById('form-lot-dropdown');
    if (!dd) return;
    const q = String(filter || '').trim().toLowerCase();
    const items = this.lotSearchItems().filter(lot => !q || this.lotSearchText(lot).includes(q));
    this.state.lotDropdownItems = items.slice(0, 30);
    dd.innerHTML = items.length ? this.state.lotDropdownItems.map((lot, index) => `<button type="button" onmousedown="event.preventDefault();InventoryModule.selectLotByIndex(${index})" class="block w-full text-left px-3 py-2 text-xs hover:bg-sari-lime/20 border-b border-slate-100 dark:border-slate-700 last:border-0"><span class="font-mono-tech font-bold text-sari-blue">${SariUtils.escapeHtml(lot.lotNumber || '—')}</span>${lot.productId && lot.productId !== this.state.editingId && this.lotProductLabel(lot) ? ` <span class="text-slate-500">• ${SariUtils.escapeHtml(this.lotProductLabel(lot))}</span>` : ''} <span class="text-slate-400">• ${(this.state.warehouses || []).find(w => w.id === lot.warehouseId || w.numericId === lot.warehouseId)?.name || '—'} • Qté ${lot.quantity || 0} • Exp ${i18n.formatDate(lot.expirationDate)}</span></button>`).join('') + (items.length > 30 ? `<div class="px-3 py-2 text-[10px] text-slate-400">… ${items.length - 30} autres lots — affinez la recherche</div>` : '') : `<div class="px-3 py-2 text-xs text-slate-400">Aucun lot existant${q ? ` pour « ${SariUtils.escapeHtml(q)} »` : ''} — le texte saisi sera utilisé comme nouveau numéro de lot.</div>`;
  },
  onLotInput(value) {
    this.renderLotDropdown(value);
    const dd = document.getElementById('form-lot-dropdown');
    if (dd) dd.classList.remove('hidden');
    this.syncProductLotDates();
  },
  selectLotByIndex(index) {
    const lot = (this.state.lotDropdownItems || [])[index];
    if (lot) this.selectLot(lot.lotNumber || '');
  },
  selectLot(lotNumber) {
    const input = document.getElementById('form-lot-ac');
    if (input) input.value = lotNumber || '';
    this.syncProductLotDates();
    const dd = document.getElementById('form-lot-dropdown');
    if (dd) dd.classList.add('hidden');
    if (input) input.focus();
    const dd2 = document.getElementById('form-lot-dropdown');
    if (dd2) dd2.classList.add('hidden');
  },
  syncProductLotDates() {
    const lotNumber = document.getElementById('form-lot-ac')?.value || '';
    const lot = [...(this.state.currentProductLots || []), ...(this.state.allProductLots || [])].find(item => item.lotNumber === lotNumber);
    if (!lot) return;
    const mfg = document.getElementById('form-mfgdate'), exp = document.getElementById('form-expdate');
    if (mfg) mfg.value = lot.manufacturingDate || '';
    if (exp) exp.value = lot.expirationDate || '';
  },

  async saveProduct(e) {
    if (!auth.can('inventory', this.state.editingId ? 'edit' : 'create')) return window.app.showToast('Action non autorisée', 'error');
    e.preventDefault();
    const id = this.state.editingId || `prod-${Date.now()}`;
    const original = this.state.editingId ? await sariDB.getById('products', id) : {};
    const categoryInput = document.getElementById('form-category').value.trim();
    const categoryRecord = this.state.productCategories.find(c=>c.id===categoryInput||[c.name?.fr,c.name?.ar,c.name?.en].includes(categoryInput));
    if(!categoryRecord)return app.showToast('Sélectionnez une catégorie configurée valide.','error');
    const category = categoryRecord.id;
    const subType = categoryRecord.code || '01';
    const countryInput=document.getElementById('form-country')?.value.trim()||'';const countryRecord=countryInput?this.state.countries.find(c=>c.iso3===countryInput||c.iso2===countryInput||[c.name?.fr,c.name?.ar,c.name?.en].includes(countryInput)):null;if(countryInput&&!countryRecord)return app.showToast('Sélectionnez un pays configuré valide ou laissez le champ vide.','error');
    const referenceCode = original.referenceCode || await ReferenceCodeManager.generate('PRO', { subType });
    const enteredSku = document.getElementById('form-sku').value.trim();
    const skuAuto = !enteredSku || !!(original.sku && enteredSku === original.sku && (!!original.skuAuto || enteredSku === original.referenceCode));
    let lotNumber = (document.getElementById('form-lot-ac')?.value || '').trim();
    if (!this.state.editingId) {
      try {
        const lotRecord = { id: `lot-${crypto.randomUUID ? crypto.randomUUID() : Date.now()}`, productId: id, lotNumber, warehouseId: document.getElementById('form-warehouse')?.value || '', quantity: Number(document.getElementById('form-stock')?.value) || 0, manufacturingDate: document.getElementById('form-mfgdate')?.value || '', expirationDate: document.getElementById('form-expdate')?.value || '', status: 'active', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
        await sariDB.save('productLots', lotRecord);
        if (!lotNumber) {
          const savedLot = await sariDB.getById('productLots', lotRecord.id);
          if (savedLot?.referenceCode) { savedLot.lotNumber = savedLot.referenceCode; await sariDB.save('productLots', savedLot); lotNumber = savedLot.referenceCode; }
        }
      } catch (error) { console.warn('[Inventory] lot automatique impossible', error); }
    }
    const payload = {
      ...original,
      id,
      referenceCode,
      order: Number(document.getElementById('form-order').value),
      sku: enteredSku || referenceCode,
      skuAuto,
      barcode: document.getElementById('form-barcode').value.trim(),
      category,
      name: document.getElementById('form-name').value.trim(),
      manufacturer: document.getElementById('form-manufacturer').value.trim(),
      countryCode: countryRecord?.iso3||'',
      countryOfOrigin: countryRecord?.name?.fr||countryRecord?.iso3||'',
      unit: document.getElementById('form-unit').value,
      purchasePrice: Number(document.getElementById('form-purchase').value),
      sellingPrice: Number(document.getElementById('form-selling').value),
      vatRateId: document.getElementById('form-vat').value,
      discountExpression: document.getElementById('form-discount').value.trim() || '0',
      discountPercent: SariUtils.parseDiscount(document.getElementById('form-discount').value, Number(document.getElementById('form-selling').value)).percentage,
      additionalFees: Number(document.getElementById('form-fees').value) || 0,
      extendedDescription: RichTextEditor.value('form-rich-description'),
      stock: Number(document.getElementById('form-stock').value),
      minimumStock: Number(document.getElementById('form-minstock').value),
      lotNumber,
      manufacturingDate: document.getElementById('form-mfgdate').value,
      expirationDate: document.getElementById('form-expdate').value,
      certificationRef: document.getElementById('form-cert').value.trim(),
      warehouseId: document.getElementById('form-warehouse').value,
      storageConditions: document.getElementById('form-storage').value.trim(),
      parentId: document.getElementById('form-parent')?.value || '',
      variantSize: document.getElementById('form-variant-size')?.value.trim() || '',
      variantVolume: document.getElementById('form-variant-volume')?.value.trim() || '',
      variantPackaging: document.getElementById('form-variant-packaging')?.value.trim() || ''
    };

    // Use SyncController to enqueue mutation (works offline & online!)
    await window.syncController.enqueueMutation('products', 'save', payload);
    this.closeModal();
    window.app.showToast(i18n.t('savedSuccessfully'), 'success');
    await this.render();
  },

  async deleteProduct(id) {
    if (!auth.can('inventory','delete')) return window.app.showToast('Action non autorisée', 'error');
    if (!await DialogManager.confirm('Êtes-vous sûr de vouloir supprimer ce produit médical ?')) return;
    await window.syncController.enqueueMutation('products', 'delete', { id });
    window.app.showToast(i18n.t('deletedSuccessfully'), 'info');
    await this.render();
  },

  async duplicateProduct(id) {
    const orig = await window.sariDB.getById('products', id);
    if (!orig) return;
    const clone = {
      ...orig,
      id: `prod-${Date.now()}`,
      sku: `${orig.sku}-COPY`,
      name: `${orig.name} (Copie)`,
      stock: 0
    };
    await window.syncController.enqueueMutation('products', 'save', clone);
    window.app.showToast('Produit dupliqué avec succès', 'success');
    await this.render();
  },

  /**
   * Barcode & QR code printable modal
   */
  async openBarcodeModal(productId) {
    const p = await window.sariDB.getById('products', productId);
    if (!p) return;
    const labelConfig=await sariDB.getById('barcodeLabelSettings','default')||{},appSettings=await sariDB.getById('settings','app-settings')||{},productCode=p.referenceCode||p.sku,hash=labelConfig.includeHash?await DocumentSecurity.hash(productCode):'',pattern=labelConfig.qrPattern||String(appSettings.verificationBaseUrl||'https://sari-systeme.com/verification'),qrContent=SariUtils.buildVerificationUrl(pattern,{code:productCode,referenceCode:productCode,sku:p.sku,barcode:p.barcode||p.sku,hash,numericId:p.numericId,id:p.id});

    const modalEl = document.getElementById('inv-barcode-modal');
    if (!modalEl) return;

    modalEl.innerHTML = `
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4 sari-modal-backdrop">
        <div id="print-label-area" class="sari-tile w-full max-w-md bg-white dark:bg-slate-900 p-6 shadow-2xl text-center">
          <div class="flex justify-between items-center border-b pb-3 mb-4 no-print">
            <h4 class="font-bold text-slate-900 dark:text-white">Étiquette Code-barres & QR</h4>
            <button onclick="InventoryModule.closeBarcodeModal()" class="text-slate-400 hover:text-slate-600">
              <i data-lucide="x"></i>
            </button>
          </div>

          <!-- Printable medical label -->
          <div class="border-2 border-slate-900 p-4 rounded bg-white text-slate-900 text-left">
            <div class="flex justify-between items-center border-b border-slate-300 pb-2 mb-2">
              <span class="font-bold text-xs uppercase tracking-wider text-sari-blue">SARI SYSTÈME ALGÉRIE</span>
              ${labelConfig.showWarehouse?`<span class="text-[10px] font-mono-tech font-bold bg-slate-100 px-1 rounded">${p.warehouseId}</span>`:''}
            </div>
            ${labelConfig.showProductName?`<h3 class="font-extrabold text-sm text-slate-900 truncate" title="${SariUtils.escapeHtml(DynamicI18n.get('products',p.id,'name',p.name))}" ${DynamicI18n.attributes('products',p.id,'name',p.name)}>${SariUtils.escapeHtml(DynamicI18n.get('products',p.id,'name',p.name))}</h3>`:''}${labelConfig.showCategory?`<p class="text-xs">${i18n.getCategoryName(p.category)}</p>`:''}
            <div class="text-xs text-slate-600 flex justify-between mt-1">${labelConfig.showLot?`<span>Lot: <strong class="font-mono-tech">${p.lotNumber||'N/A'}</strong></span>`:''}${labelConfig.showExpiry?`<span>Péremp: <strong class="font-mono-tech text-red-600">${i18n.formatDate(p.expirationDate)}</strong></span>`:''}</div>${labelConfig.showCertification?`<div class="text-xs text-slate-600 mt-0.5">Certif: <strong>${p.certificationRef||'—'}</strong></div>`:''}

            <!-- Canvas Barcode & QR Code render area -->
            <div class="mt-4 flex flex-col items-center gap-3">
              ${labelConfig.showBarcode?`<div><canvas id="label-canvas-barcode" class="max-w-full"></canvas></div>`:''}
              <div class="flex items-center gap-4 justify-center pt-2 border-t border-slate-200 w-full">
                ${labelConfig.showQr?`<canvas id="label-canvas-qr"></canvas>`:''}<div class="text-left text-xs font-mono-tech">${labelConfig.showSku?`<p><strong>SKU:</strong> ${p.sku}</p>`:''}${labelConfig.showPrice?`<p><strong>Prix:</strong> ${i18n.formatCurrency(p.sellingPrice)}</p>`:''}${labelConfig.showOrigin?`<p><strong>Origine:</strong> ${p.countryOfOrigin||'—'}</p>`:''}${labelConfig.showWarehouse?`<p><strong>Dépôt:</strong> ${p.warehouseId}</p>`:''}</div>
              </div>
            </div>
          </div>

          <div class="mt-5 flex justify-end gap-2 no-print">
            <button onclick="InventoryModule.closeBarcodeModal()" class="sari-btn px-4 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white">
              Fermer
            </button>
            <button onclick="window.print()" class="sari-btn px-4 py-2 bg-sari-blue text-white font-bold">
              <i data-lucide="printer"></i> Imprimer l'Étiquette
            </button>
          </div>
        </div>
      </div>
    `;

    setTimeout(() => {
      const barcodeCanvas = document.getElementById('label-canvas-barcode');
      const qrCanvas = document.getElementById('label-canvas-qr');
      if (barcodeCanvas&&labelConfig.showBarcode) SariUtils.drawBarcode(barcodeCanvas,p.barcode||p.sku);
      if(qrCanvas&&labelConfig.showQr)SariUtils.drawQRCode(qrCanvas,qrContent);
    }, 50);
  },

  closeBarcodeModal() {
    const modalEl = document.getElementById('inv-barcode-modal');
    if (modalEl) modalEl.innerHTML = '';
  },

  /**
   * Traceability lookup by Lot/Batch number modal
   */
  async openTraceabilityModal() {
    const modalEl = document.getElementById('inv-trace-modal');
    if (!modalEl) return;

    modalEl.innerHTML = `
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4 sari-modal-backdrop">
        <div class="sari-tile w-full max-w-2xl bg-white dark:bg-slate-900 p-6 shadow-2xl">
          <div class="flex justify-between items-center border-b pb-3 mb-4">
            <h3 class="font-bold text-lg text-slate-900 dark:text-white">
              Traçabilité Médicale par N° Lot / Batch
            </h3>
            <button onclick="InventoryModule.closeTraceModal()" class="text-slate-400 hover:text-slate-600">
              <i data-lucide="x"></i>
            </button>
          </div>

          <div class="mb-4">
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('searchSelectLot','Rechercher ou sélectionner un numéro de lot')} :</label>
            <select id="trace-lot-selector" onchange="InventoryModule.renderTraceDetails(this.value)" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800 text-sm">
              <option value="">-- ${i18n.t('searchSelectLot','Rechercher ou sélectionner un numéro de lot')} --</option>
              ${this.state.products.map(p => `
                <option value="${p.lotNumber}">${p.lotNumber} (${p.sku} - ${p.name})</option>
              `).join('')}
            </select>
          </div>

          <div id="trace-details-container" class="p-4 bg-slate-50 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700 text-sm min-h-[160px] flex items-center justify-center text-slate-500">
            ${i18n.t('selectLotTraceability','Sélectionnez un numéro de lot pour afficher sa traçabilité et sa conformité')}
          </div>

          <div class="mt-4 flex justify-end">
            <button onclick="InventoryModule.closeTraceModal()" class="sari-btn px-4 py-2 bg-sari-blue text-white">
              Fermer
            </button>
          </div>
        </div>
      </div>
    `;
  },

  async renderTraceDetails(lotNum) {
    const container = document.getElementById('trace-details-container');
    if (!container || !lotNum) {
      if (container) container.innerHTML = i18n.t('selectLotTraceability','Sélectionnez un numéro de lot pour afficher sa traçabilité et sa conformité');
      return;
    }

    const prod = this.state.products.find(p => p.lotNumber === lotNum);
    if (!prod) return;

    const wh = this.state.warehouses.find(w => w.id === prod.warehouseId);

    container.innerHTML = `
      <div class="space-y-3 w-full">
        <div class="flex justify-between items-center border-b border-slate-200 dark:border-slate-700 pb-2">
          <div>
            <span class="text-xs uppercase text-sari-blue font-bold">Fiche Traçabilité Lot</span>
            <h4 class="font-extrabold text-base text-slate-900 dark:text-white font-mono-tech">${lotNum}</h4>
          </div>
          <span class="sari-badge bg-sari-lime/20 text-sari-lime-dark">${prod.certificationRef || 'CE Conformité'}</span>
        </div>
        <div class="grid grid-cols-2 gap-2 text-xs">
          <div>
            <p class="text-slate-400">Désignation</p>
            <p class="font-bold text-slate-800 dark:text-slate-200">${prod.name}</p>
          </div>
          <div>
            <p class="text-slate-400">SKU & Barcode</p>
            <p class="font-mono-tech font-bold text-slate-800 dark:text-slate-200">${prod.sku} (${prod.barcode || ''})</p>
          </div>
          <div>
            <p class="text-slate-400">Date de Fabrication</p>
            <p class="font-mono-tech font-bold text-slate-800 dark:text-slate-200">${i18n.formatDate(prod.manufacturingDate)}</p>
          </div>
          <div>
            <p class="text-slate-400">Date de Péremption</p>
            <p class="font-mono-tech font-bold text-red-600">${i18n.formatDate(prod.expirationDate)}</p>
          </div>
          <div>
            <p class="text-slate-400">Lieu de Stockage Actuel</p>
            <p class="font-bold text-slate-800 dark:text-slate-200">${wh ? wh.name : 'Dépôt Central Alger'}</p>
          </div>
          <div>
            <p class="text-slate-400">Conditions Stockage</p>
            <p class="font-bold text-slate-800 dark:text-slate-200">${prod.storageConditions || 'Température ambiante'}</p>
          </div>
        </div>
      </div>
    `;
  },

  closeTraceModal() {
    const modalEl = document.getElementById('inv-trace-modal');
    if (modalEl) modalEl.innerHTML = '';
  },

  setVariantView(mode) { this.state.variantView = mode === 'grouped' ? 'grouped' : 'flat'; this.render(); },

  exportCSV() {
    SariUtils.exportToCSV(this.state.products, 'sari-systeme-stock-medical.csv');
  },

  openImportModal() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv';
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const text = evt.target.result;
          const lines = text.split('\n').filter(l => l.trim());
          let added = 0;
          if (lines.length > 1) {
            for (let i = 1; i < lines.length; i++) {
              const cols = lines[i].split(',').map(s => s.replace(/"/g, '').trim());
              if (cols.length >= 5) {
                const newProd = {
                  id: `prod-imp-${Date.now()}-${i}`,
                  sku: cols[0] || `SKU-${i}`,
                  name: cols[1] || `Produit importé ${i}`,
                  category: 'consumables',
                  stock: Number(cols[2]) || 10,
                  purchasePrice: Number(cols[3]) || 5000,
                  sellingPrice: Number(cols[4]) || 7500,
                  minimumStock: 5,
                  warehouseId: 'wh-alger'
                };
                await window.sariDB.save('products', newProd);
                added++;
              }
            }
          }
          window.app.showToast(`${added} produits importés avec succès !`, 'success');
          await this.render();
        } catch (err) {
          window.app.showToast('Erreur de lecture du fichier CSV.', 'error');
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }
};

if (typeof window !== 'undefined') {
  window.InventoryModule = InventoryModule;
}

export {};
