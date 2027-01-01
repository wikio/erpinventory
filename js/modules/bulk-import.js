/** Bulk import: CSV / Excel / JSON, configurable schemas, validated preview,
 *  product lots generation and automatic linked commercial documents. */
const BulkImportModule = {
  state: { profiles: [], profile: null, rows: [], errors: [], warnings: [], result: null, fileColumns: [], mapping: {}, sort: { col: null, dir: 1 }, filter: '', filterStatus: 'all' },
  config: { generateLots: false, lotPrefix: 'LOT', lotExpiryDays: 365, lotQtyFromStock: true, lotWarehouseId: '', genDeliveryNote: false, genSalesOrder: false, genInvoice: false, genPurchaseOrder: false, genGoodsReceipt: false, genStatus: 'draft', genDateOffset: 0, autoBackup: false, backupFormat: 'json' },

  builtins: [
    { id: 'import-products', name: 'Import Produits', recordType: 'products', codePrefix: 'PRO', codeColumn: 'referenceCode', uniqueColumn: 'sku', columns: ['order', 'sku', 'name', 'category', 'purchasePrice', 'sellingPrice', 'stock', 'warehouseId', 'lotNumber', 'expirationDate'], requiredColumns: ['sku', 'name'], numericColumns: ['purchasePrice', 'sellingPrice', 'stock'] },
    { id: 'import-customers', name: 'Import Clients', recordType: 'customers', codePrefix: 'CLI', codeColumn: 'referenceCode', uniqueColumn: 'referenceCode', columns: ['order', 'referenceCode', 'name', 'legalName', 'email', 'phone', 'taxId', 'wilaya', 'paymentCondition'], requiredColumns: ['name'], numericColumns: [] },
    { id: 'import-suppliers', name: 'Import Fournisseurs', recordType: 'suppliers', codePrefix: 'FOU', codeColumn: 'referenceCode', uniqueColumn: 'referenceCode', columns: ['order', 'referenceCode', 'name', 'legalName', 'email', 'phone', 'taxId', 'wilaya', 'paymentCondition'], requiredColumns: ['name'], numericColumns: [] },
    { id: 'import-sales-invoices', name: 'Import Factures de vente', recordType: 'orders', documentType: 'invoice', codePrefix: 'FAV', codeColumn: 'referenceCode', uniqueColumn: 'referenceCode', columns: ['order', 'referenceCode', 'customerId', 'customerName', 'documentDate', 'currency', 'status', 'total'], requiredColumns: ['total'], numericColumns: ['total'] },
    { id: 'import-sales-quotes', name: 'Import Devis de vente', recordType: 'orders', documentType: 'quote', codePrefix: 'DVV', codeColumn: 'referenceCode', uniqueColumn: 'referenceCode', columns: ['order', 'referenceCode', 'customerId', 'customerName', 'documentDate', 'currency', 'status', 'total'], requiredColumns: ['total'], numericColumns: ['total'] },
    { id: 'import-sales-orders', name: 'Import Bons de commande vente', recordType: 'orders', documentType: 'purchase_order', codePrefix: 'BCV', codeColumn: 'referenceCode', uniqueColumn: 'referenceCode', columns: ['order', 'referenceCode', 'customerId', 'customerName', 'documentDate', 'currency', 'status', 'total'], requiredColumns: ['total'], numericColumns: ['total'] },
    { id: 'import-delivery-notes', name: 'Import Bons de livraison', recordType: 'orders', documentType: 'delivery_note', codePrefix: 'LIV', codeColumn: 'referenceCode', uniqueColumn: 'referenceCode', columns: ['order', 'referenceCode', 'customerId', 'customerName', 'documentDate', 'currency', 'status', 'total'], requiredColumns: ['total'], numericColumns: ['total'] },
    { id: 'import-purchase-orders', name: 'Import Bons de commande achat', recordType: 'purchaseDocuments', documentType: 'purchase_order', codePrefix: 'BCA', codeColumn: 'referenceCode', uniqueColumn: 'referenceCode', columns: ['order', 'referenceCode', 'supplierId', 'supplierName', 'documentDate', 'currency', 'status', 'total'], requiredColumns: ['total'], numericColumns: ['total'] },
    { id: 'import-purchase-invoices', name: 'Import Factures d’achat', recordType: 'purchaseDocuments', documentType: 'purchase_invoice', codePrefix: 'FAC', codeColumn: 'referenceCode', uniqueColumn: 'referenceCode', columns: ['order', 'referenceCode', 'supplierId', 'supplierName', 'documentDate', 'dueDate', 'currency', 'status', 'total'], requiredColumns: ['total'], numericColumns: ['total'] },
    { id: 'import-goods-receipts', name: 'Import Bons de réception', recordType: 'purchaseDocuments', documentType: 'goods_receipt', codePrefix: 'REC', codeColumn: 'referenceCode', uniqueColumn: 'referenceCode', columns: ['order', 'referenceCode', 'supplierId', 'supplierName', 'documentDate', 'currency', 'status', 'total'], requiredColumns: ['total'], numericColumns: ['total'] },
    { id: 'import-employees', name: 'Import Employés', recordType: 'employees', codePrefix: 'EMP', codeColumn: 'referenceCode', uniqueColumn: 'referenceCode', columns: ['order', 'referenceCode', 'firstName', 'lastName', 'email', 'phone', 'jobTitle', 'department', 'hireDate', 'baseSalary'], requiredColumns: ['lastName'], numericColumns: ['baseSalary'] },
    { id: 'import-payslips', name: 'Import Fiches de paie', recordType: 'payslips', codePrefix: 'PAY', codeColumn: 'referenceCode', uniqueColumn: 'referenceCode', columns: ['order', 'referenceCode', 'employeeId', 'employeeName', 'period', 'basicSalary', 'grossSalary', 'netSalary', 'status'], requiredColumns: ['period'], numericColumns: ['basicSalary', 'grossSalary', 'netSalary'] },
    { id: 'import-contracts', name: 'Import Contrats de travail', recordType: 'employmentContracts', codePrefix: 'CTT', codeColumn: 'referenceCode', uniqueColumn: 'referenceCode', columns: ['order', 'referenceCode', 'employeeId', 'employeeName', 'type', 'startDate', 'endDate', 'baseSalary', 'status'], requiredColumns: ['employeeName'], numericColumns: ['baseSalary'] },
    { id: 'import-lots', name: 'Import Lots produits', recordType: 'productLots', codePrefix: 'LOT', codeColumn: 'lotNumber', uniqueColumn: 'lotNumber', columns: ['order', 'lotNumber', 'productId', 'quantity', 'expirationDate', 'warehouseId'], requiredColumns: ['productId'], numericColumns: ['quantity'] }
  ],

  loadConfig() { try { Object.assign(this.config, JSON.parse(localStorage.getItem('sari_bulk_import_config') || '{}')); } catch (_) {} },
  saveConfig() { try { localStorage.setItem('sari_bulk_import_config', JSON.stringify(this.config)); } catch (_) {} },
  updateConfig(key, value) { this.config[key] = value; this.saveConfig(); this.render(); },

  async ensureBuiltins() {
    const existing = await sariDB.getAll('importProfiles');
    const byId = new Map(existing.map(p => [p.id, p]));
    for (const builtin of this.builtins) {
      const current = byId.get(builtin.id);
      if (!current) { await sariDB.save('importProfiles', { ...builtin }); byId.set(builtin.id, { ...builtin }); }
      else {
        const missing = builtin.columns.filter(c => !(current.columns || []).includes(c));
        if (missing.length) { current.columns = [...(current.columns || []), ...missing]; await sariDB.save('importProfiles', current); }
        if (!current.codePrefix) { current.codePrefix = builtin.codePrefix; current.codeColumn = builtin.codeColumn; current.uniqueColumn = builtin.uniqueColumn; current.requiredColumns = builtin.requiredColumns; current.numericColumns = builtin.numericColumns; if (builtin.documentType) current.documentType = builtin.documentType; await sariDB.save('importProfiles', current); }
      }
    }
    return [...byId.values()];
  },

  generatedDocTypes(profile) {
    const key = `${profile?.recordType}:${profile?.documentType || ''}`;
    const map = {
      'orders:invoice': [{ key: 'genDeliveryNote', type: 'delivery_note', code: 'LIV', label: 'Bon de livraison (LIV)' }, { key: 'genSalesOrder', type: 'purchase_order', code: 'BCV', label: 'Bon de commande vente (BCV)' }],
      'orders:quote': [{ key: 'genInvoice', type: 'invoice', code: 'FAV', label: 'Facture de vente (FAV)' }],
      'orders:purchase_order': [{ key: 'genDeliveryNote', type: 'delivery_note', code: 'LIV', label: 'Bon de livraison (LIV)' }],
      'purchaseDocuments:purchase_invoice': [{ key: 'genPurchaseOrder', type: 'purchase_order', code: 'BCA', label: 'Bon de commande achat (BCA)' }, { key: 'genGoodsReceipt', type: 'goods_receipt', code: 'REC', label: 'Bon de réception (REC)' }],
      'purchaseDocuments:purchase_order': [{ key: 'genGoodsReceipt', type: 'goods_receipt', code: 'REC', label: 'Bon de réception (REC)' }]
    };
    return map[key] || [];
  },

  async render(containerId = 'sari-main-view') {
    const c = document.getElementById(containerId);
    this.canWrite = auth.can('bulkImport', 'create') || auth.can('bulkImport', 'edit');
    this.loadConfig();
    this.state.profiles = await this.ensureBuiltins();
    this.state.profile = this.state.profiles.find(p => p.id === this.state.profile?.id) || this.state.profiles[0];
    c.innerHTML = `<div class="space-y-5"><section class="sari-tile p-5 sari-grid-pattern flex justify-between"><div><span class="sari-badge bg-sari-blue/10 text-sari-blue">${i18n.t('bulkImport', 'Import de masse')}</span><h2 class="text-2xl font-extrabold mt-2">${i18n.t('bulkImportHeading', 'CSV / Excel / JSON & grille en ligne')}</h2><p class="text-sm text-slate-500">${i18n.t('bulkImportSubtitle', 'Schémas configurables, test de validité avant import, génération de lots et de pièces liées.')}</p></div>${this.canWrite ? `<button onclick="BulkImportModule.editProfile()" class="sari-btn px-4 bg-slate-800 text-white">Configurer le schéma</button>` : ''}</section><section class="sari-tile p-5"><label class="doc-label">Type de pièce / enregistrement<select onchange="BulkImportModule.selectProfile(this.value)" class="doc-input">${this.state.profiles.map(p => `<option value="${p.id}" ${p.id === this.state.profile?.id ? 'selected' : ''}>${SariUtils.escapeHtml(p.name)} (${SariUtils.escapeHtml(p.recordType)}${p.documentType ? ':' + SariUtils.escapeHtml(p.documentType) : ''})</option>`).join('')}</select></label><div class="grid md:grid-cols-2 gap-4 mt-4"><div class="image-dropzone" ondragover="event.preventDefault();this.classList.add('dragging')" ondragleave="this.classList.remove('dragging')" ondrop="BulkImportModule.dropFile(event)"><i data-lucide="sheet" class="w-8 h-8 text-sari-blue"></i><b>Déposer un fichier CSV, Excel ou JSON</b><small>${i18n.t('expectedColumns', 'Colonnes attendues :')} ${(this.state.profile?.columns || []).join(', ')}</small><label class="sari-btn px-4 py-2 bg-sari-blue text-white cursor-pointer">Choisir<input type="file" accept=".csv,.json,.ndjson,.xlsx,.xls" class="hidden" onchange="BulkImportModule.readFile(this.files[0])"></label></div><div class="p-4 border rounded-xl"><h3 class="font-bold">Copier-coller depuis Excel</h3><p class="text-xs text-slate-500">Collez des cellules tabulées, une ligne par enregistrement.</p><textarea id="bulk-paste" class="doc-input h-28 mt-3 font-mono-tech" placeholder="Valeur 1[TAB]Valeur 2…"></textarea><button onclick="BulkImportModule.pasteGrid()" class="sari-btn px-4 py-2 mt-2 bg-slate-800 text-white">Charger la grille</button></div></div><div class="flex flex-wrap gap-2 mt-4"><button onclick="BulkImportModule.backupData('csv')" class="doc-action">💾 Backup CSV des données actuelles</button><button onclick="BulkImportModule.backupData('json')" class="doc-action">💾 Backup JSON des données actuelles</button><button onclick="BulkImportModule.downloadTemplate()" class="doc-action">⬇ Modèle CSV du schéma</button></div></section>${this.configPanelHtml()}${this.gridHtml()}${this.state.result ? `<section class="sari-tile p-5"><h3 class="font-extrabold">Résultat</h3><p class="text-green-600 font-bold">${this.state.result.success} ${i18n.t('rowsImported', 'ligne(s) importée(s)')}${this.state.result.lotsCreated ? ` • ${this.state.result.lotsCreated} lot(s) généré(s)` : ''}${this.state.result.generatedDocs ? ` • ${this.state.result.generatedDocs} pièce(s) liée(s) générée(s)` : ''}</p>${this.state.result.errors.map(e => `<p class="text-xs text-red-600">${i18n.t('rowLabel', 'Ligne')} ${e.row}: ${SariUtils.escapeHtml(e.message)}</p>`).join('')}</section>` : ''}</div>`;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  configPanelHtml() {
    const profile = this.state.profile, cfg = this.config;
    if (!profile) return '';
    const gens = this.generatedDocTypes(profile);
    const check = (key, label) => `<label class="bulk-check"><input type="checkbox" ${cfg[key] ? 'checked' : ''} onchange="BulkImportModule.updateConfig('${key}',this.checked)"> ${label}</label>`;
    const num = (key, label, value) => `<label class="doc-label">${label}<input type="number" class="doc-input" value="${SariUtils.escapeHtml(String(value ?? ''))}" onchange="BulkImportModule.updateConfig('${key}',Number(this.value))"></label>`;
    const txt = (key, label, value) => `<label class="doc-label">${label}<input type="text" class="doc-input font-mono-tech" value="${SariUtils.escapeHtml(String(value ?? ''))}" onchange="BulkImportModule.updateConfig('${key}',this.value)"></label>`;
    const lots = profile.recordType === 'products' ? `<fieldset class="bulk-config-fieldset"><legend>📦 Génération des lots (produits importés)</legend>${check('generateLots', 'Générer un lot par produit importé')}<div class="grid md:grid-cols-2 gap-3 mt-2">${txt('lotPrefix', 'Motif du n° de lot ({SEQ}, {SKU}, {YY})', cfg.lotPrefix)}${num('lotExpiryDays', 'Péremption auto si absente (jours)', cfg.lotExpiryDays)}${txt('lotWarehouseId', 'Entrepôt du lot (vide = celui du produit)', cfg.lotWarehouseId)}</div>${check('lotQtyFromStock', 'Quantité du lot = stock du produit (sinon colonne lotQuantity)')}</fieldset>` : '';
    const genDocs = gens.length ? `<fieldset class="bulk-config-fieldset"><legend>🔗 Génération automatique de pièces liées</legend><p class="text-xs text-slate-500">À partir de chaque pièce importée (${SariUtils.escapeHtml(profile.name)}), créer automatiquement :</p>${gens.map(g => check(g.key, g.label)).join('')}<div class="grid md:grid-cols-2 gap-3 mt-2"><label class="doc-label">Statut des pièces générées<select class="doc-input" onchange="BulkImportModule.updateConfig('genStatus',this.value)">${['draft', 'confirmed', 'quoted'].map(sv => `<option value="${sv}" ${cfg.genStatus === sv ? 'selected' : ''}>${sv}</option>`).join('')}</select></label>${num('genDateOffset', 'Décalage de date (jours)', cfg.genDateOffset)}</div></fieldset>` : '';
    return `<section class="sari-tile p-5"><h3 class="font-extrabold">Configuration de l’import</h3><div class="grid lg:grid-cols-2 gap-4 mt-3">${lots}${genDocs}<fieldset class="bulk-config-fieldset"><legend>💾 Sauvegarde avant import</legend>${check('autoBackup', 'Backup automatique des données actuelles avant chaque import')}<label class="doc-label mt-2">Format du backup automatique<select class="doc-input" onchange="BulkImportModule.updateConfig('backupFormat',this.value)">${['json', 'csv'].map(f => `<option value="${f}" ${cfg.backupFormat === f ? 'selected' : ''}>${f === 'json' ? 'JSON' : 'CSV'}</option>`).join('')}</select></label><p class="text-xs text-slate-500 mt-2">Le backup télécharge toutes les données actuelles du type sélectionné (${SariUtils.escapeHtml(profile.recordType)}) avant que de nouveaux enregistrements ne soient créés.</p></fieldset></div></section>`;
  },

  filteredRows() {
    const text = this.state.filter.trim().toLowerCase(), status = this.state.filterStatus;
    return this.state.rows.map((row, i) => ({ row, i })).filter(({ row, i }) => {
      const hasError = this.state.errors.some(e => e.row === i + 1);
      if (status === 'valid' && hasError) return false;
      if (status === 'errors' && !hasError) return false;
      if (!text) return true;
      return Object.values(row).some(v => String(v ?? '').toLowerCase().includes(text));
    });
  },

  previewHeadHtml() {
    const cols = this.state.profile?.columns || [], sort = this.state.sort;
    const arrow = col => sort.col === col ? (sort.dir > 0 ? ' ▲' : ' ▼') : '';
    return `<tr><th>#</th>${cols.map(c => `<th class="bulk-sortable" title="Trier par ${SariUtils.escapeHtml(c)}" onclick="BulkImportModule.sortBy('${c}')">${SariUtils.escapeHtml(c)}${arrow(c)}</th>`).join('')}<th>Statut</th><th></th></tr>`;
  },

  previewBodyHtml() {
    const cols = this.state.profile?.columns || [];
    const rows = this.filteredRows();
    if (!rows.length) return `<tr><td colspan="${cols.length + 3}" class="text-center text-slate-400 py-4">Aucune ligne à afficher (filtre ou fichier vide).</td></tr>`;
    return rows.map(({ row, i }) => {
      const rowErrors = this.state.errors.filter(e => e.row === i + 1);
      const rowWarnings = (this.state.warnings || []).filter(w => w.row === i + 1);
      const cls = rowErrors.length ? 'row-error' : rowWarnings.length ? 'row-warning' : '';
      const badge = rowErrors.length ? `<span class="sari-badge bg-red-100 text-red-700" title="${SariUtils.escapeHtml(rowErrors.map(e => e.message).join(' • '))}">Erreur</span>` : rowWarnings.length ? `<span class="sari-badge bg-amber-100 text-amber-700" title="${SariUtils.escapeHtml(rowWarnings.map(w => w.message).join(' • '))}">Avertissement</span>` : `<span class="sari-badge bg-green-100 text-green-700">Valide</span>`;
      return `<tr class="${cls}"><td>${i + 1}</td>${cols.map(c => `<td contenteditable="true" onblur="BulkImportModule.cell(${i},'${c}',this.textContent)">${SariUtils.escapeHtml(String(row[c] ?? ''))}</td>`).join('')}<td>${badge}</td><td><button onclick="BulkImportModule.removeRow(${i})" class="text-red-500">×</button></td></tr>`;
    }).join('');
  },

  summaryText() {
    const total = this.state.rows.length;
    const errRows = new Set(this.state.errors.map(e => e.row)).size;
    const warnRows = new Set((this.state.warnings || []).map(w => w.row)).size;
    const mapped = Object.keys(this.state.mapping || {}).length;
    const fileInfo = this.state.fileColumns?.length ? ` • Fichier : ${this.state.fileColumns.length} colonne(s) détectée(s), ${mapped} mappée(s) au schéma` : '';
    return `${total} ligne(s) • ${Math.max(0, total - errRows)} valide(s) • ${errRows} en erreur • ${warnRows} avertissement(s)${fileInfo}`;
  },

  refreshPreview() {
    const body = document.getElementById('bulk-preview-body'), head = document.getElementById('bulk-preview-head'), summary = document.getElementById('bulk-summary');
    if (body) body.innerHTML = this.previewBodyHtml();
    if (head) head.innerHTML = this.previewHeadHtml();
    if (summary) summary.textContent = this.summaryText();
  },

  gridHtml() {
    if (!this.state.rows.length) return '';
    return `<section class="sari-tile p-5"><header class="flex flex-wrap justify-between gap-3"><div><h3 class="font-extrabold">Aperçu des pièces à importer</h3><p class="text-xs text-slate-500">Cliquez dans une cellule pour la modifier, sur un en-tête pour trier. Rien n’est enregistré tant que vous n’avez pas validé.</p></div><div class="flex flex-wrap gap-2"><button onclick="BulkImportModule.addRow()" class="doc-action">+ Ligne</button><button onclick="BulkImportModule.testValidity()" class="doc-action">Tester la validité</button><button onclick="BulkImportModule.regenerateCodes()" class="doc-action">Régénérer les codes</button><button onclick="BulkImportModule.clearRows()" class="doc-action text-red-600">Vider</button><button onclick="BulkImportModule.commit()" class="sari-btn px-4 py-2 bg-sari-blue text-white">Valider & importer</button></div></header><div class="bulk-preview-tools mt-3"><input id="bulk-filter-text" class="doc-input" style="max-width:22rem" placeholder="🔎 Filtrer les lignes…" value="${SariUtils.escapeHtml(this.state.filter)}" oninput="BulkImportModule.setFilter(this.value)"><select class="doc-input" style="max-width:12rem" onchange="BulkImportModule.setFilterStatus(this.value)"><option value="all" ${this.state.filterStatus === 'all' ? 'selected' : ''}>Toutes les lignes</option><option value="valid" ${this.state.filterStatus === 'valid' ? 'selected' : ''}>Valides uniquement</option><option value="errors" ${this.state.filterStatus === 'errors' ? 'selected' : ''}>En erreur uniquement</option></select><span id="bulk-summary" class="text-xs font-bold text-slate-500">${this.summaryText()}</span></div><div class="overflow-auto mt-3" style="max-height:32rem"><table class="bulk-grid"><thead id="bulk-preview-head">${this.previewHeadHtml()}</thead><tbody id="bulk-preview-body">${this.previewBodyHtml()}</tbody></table></div></section>`;
  },

  setFilter(value) { this.state.filter = value; this.refreshPreview(); },
  setFilterStatus(value) { this.state.filterStatus = value; this.refreshPreview(); },
  clearRows() { this.state.rows = []; this.state.errors = []; this.state.warnings = []; this.state.fileColumns = []; this.state.mapping = {}; this.state.result = null; this.render(); },

  sortBy(col) {
    const sort = this.state.sort;
    if (sort.col === col) sort.dir *= -1; else { sort.col = col; sort.dir = 1; }
    const dir = sort.dir;
    this.state.rows.sort((a, b) => {
      const va = String(a[col] ?? ''), vb = String(b[col] ?? '');
      const na = Number(va), nb = Number(vb);
      const cmp = va !== '' && vb !== '' && Number.isFinite(na) && Number.isFinite(nb) ? na - nb : va.localeCompare(vb, 'fr', { numeric: true });
      return cmp * dir;
    });
    this.validate();
    this.refreshPreview();
  },

  selectProfile(id) { this.state.profile = this.state.profiles.find(p => p.id === id); this.clearRows(); },
  dropFile(e) { e.preventDefault(); this.readFile(e.dataTransfer.files[0]); },

  async readFile(file) {
    if (!file) return;
    try {
      let matrix;
      if (/\.xlsx?$/i.test(file.name)) matrix = await window.SariVendors.readSpreadsheet(file);
      else if (/\.json$/i.test(file.name)) matrix = this.parseJsonText(await file.text());
      else if (/\.ndjson$/i.test(file.name)) matrix = this.parseJsonText(await file.text(), true);
      else matrix = this.parseDelimited(await file.text());
      this.loadMatrix(matrix);
    } catch (e) { app.showToast(`Lecture du fichier impossible : ${e.message}`, 'error'); }
  },

  parseDelimited(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed) return [];
    const firstLine = trimmed.split(/\r?\n/)[0];
    const delimiter = firstLine.includes('\t') ? '\t' : firstLine.includes(';') ? ';' : ',';
    const rows = [];
    let row = [], field = '', quoted = false;
    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (quoted) { if (ch === '"') { if (trimmed[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += ch; }
      else if (ch === '"' && field === '') quoted = true;
      else if (ch === delimiter) { row.push(field.trim()); field = ''; }
      else if (ch === '\n') { row.push(field.trim()); field = ''; rows.push(row); row = []; }
      else if (ch !== '\r') field += ch;
    }
    row.push(field.trim()); rows.push(row);
    return rows.filter(r => r.some(v => v !== ''));
  },

  parseJsonText(text, ndjson = false) {
    const raw = String(text || '').trim();
    if (!raw) return [];
    let objects = null;
    try {
      const parsed = JSON.parse(raw);
      objects = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.rows) ? parsed.rows : Array.isArray(parsed.data) ? parsed.data : parsed && typeof parsed === 'object' ? [parsed] : null);
    } catch (_) { objects = null; }
    if (!objects) {
      objects = raw.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => { try { return JSON.parse(line); } catch (e) { throw new Error(`JSON invalide : ${e.message}`); } });
    }
    if (!objects.length) return [];
    const headers = [];
    for (const obj of objects) if (obj && typeof obj === 'object') for (const key of Object.keys(obj)) if (!headers.includes(key)) headers.push(key);
    if (!headers.length) throw new Error('Aucune colonne détectée dans le JSON.');
    const cellValue = v => v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return [headers, ...objects.map(obj => headers.map(h => cellValue(obj?.[h])))];
  },

  normalizeKey(value) { return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/gi, ''); },

  mapHeaders(headers) {
    const profile = this.state.profile; if (!profile) return {};
    const cols = profile.columns || [];
    const byNormalized = new Map(cols.map(c => [this.normalizeKey(c), c]));
    const synonyms = { reference: 'referenceCode', ref: 'referenceCode', code: 'referenceCode', referencecode: 'referenceCode', designation: 'name', nom: 'name', produit: 'name', product: 'name', name: 'name', prixachat: 'purchasePrice', purchaseprice: 'purchasePrice', prixvente: 'sellingPrice', prixdevente: 'sellingPrice', sellingprice: 'sellingPrice', stock: 'stock', quantite: 'stock', quantity: 'stock', qty: 'stock', categorie: 'category', category: 'category', entrepot: 'warehouseId', warehouse: 'warehouseId', warehouseid: 'warehouseId', customerid: 'customerId', customername: 'customerName', supplierid: 'supplierId', suppliername: 'supplierName', documentdate: 'documentDate', date: 'documentDate', echeance: 'dueDate', duedate: 'dueDate', total: 'total', montant: 'total', ttc: 'total', statut: 'status', status: 'status', devise: 'currency', currency: 'currency', lot: 'lotNumber', numerodelot: 'lotNumber', lotnumber: 'lotNumber', ndelot: 'lotNumber', lotquantity: 'lotQuantity', peremption: 'expirationDate', expiration: 'expirationDate', expirydate: 'expirationDate', expirationdate: 'expirationDate', email: 'email', telephone: 'phone', phone: 'phone', tel: 'phone', nif: 'taxId', taxid: 'taxId', wilaya: 'wilaya', prenom: 'firstName', firstname: 'firstName', nomdefamille: 'lastName', lastname: 'lastName', poste: 'jobTitle', jobtitle: 'jobTitle', service: 'department', department: 'department', salaire: 'baseSalary', basesalary: 'baseSalary', periode: 'period', period: 'period', typedocument: 'documentType', documenttype: 'documentType', typecontrat: 'type', datedebut: 'startDate', startdate: 'startDate', datefin: 'endDate', enddate: 'endDate', ordre: 'order', order: 'order', prixunitaire: 'unitPrice', unitprice: 'unitPrice', grosssalary: 'grossSalary', netsalary: 'netSalary', basicsalary: 'basicSalary', employeename: 'employeeName', employeeid: 'employeeId', productid: 'productId', paymentcondition: 'paymentCondition', legalname: 'legalName', raisonSociale: 'legalName' };
    const mapping = {};
    headers.forEach((header, index) => {
      const key = this.normalizeKey(header);
      let target = byNormalized.get(key) || (synonyms[key] && cols.includes(synonyms[key]) ? synonyms[key] : '');
      if (!target && (key === 'client' || key === 'customer')) target = cols.includes('customerId') ? 'customerId' : cols.includes('customerName') ? 'customerName' : '';
      if (!target && (key === 'fournisseur' || key === 'supplier')) target = cols.includes('supplierId') ? 'supplierId' : cols.includes('supplierName') ? 'supplierName' : '';
      if (!target && key === 'nom' && cols.includes('lastName')) target = 'lastName';
      if (target && !Object.values(mapping).includes(target)) mapping[index] = target;
      else if (target && !mapping[index]) mapping[index] = target;
    });
    return mapping;
  },

  loadMatrix(matrix) {
    if (!matrix?.length) return;
    const profile = this.state.profile, expected = profile.columns;
    const header = matrix[0].map(v => String(v ?? ''));
    const hasHeader = expected.some(c => header.includes(c)) || header.some(h => this.mapHeaders([h])[0]);
    const dataRows = hasHeader ? matrix.slice(1) : matrix;
    const headers = hasHeader ? header : expected;
    this.state.fileColumns = headers;
    this.state.mapping = hasHeader ? this.mapHeaders(headers) : Object.fromEntries(expected.map((c, i) => [i, c]));
    this.state.rows = dataRows.filter(r => r.some(v => v !== '' && v != null)).map(values => {
      const row = Object.fromEntries(expected.map(c => [c, '']));
      headers.forEach((h, idx) => { const target = this.state.mapping[idx]; if (target) row[target] = values[idx] ?? ''; });
      if (!hasHeader) expected.forEach((c, i) => { row[c] = values[i] ?? ''; });
      return row;
    });
    this.state.result = null;
    this.validate();
    this.render();
  },

  pasteGrid() { this.loadMatrix(this.parseDelimited(document.getElementById('bulk-paste').value)); },
  cell(i, c, v) { this.state.rows[i][c] = v; this.validate(); this.refreshPreview(); },
  addRow() { this.state.rows.push(Object.fromEntries(this.state.profile.columns.map(c => [c, '']))); this.validate(); this.render(); },
  removeRow(i) { this.state.rows.splice(i, 1); this.validate(); this.refreshPreview(); },

  validate() {
    const profile = this.state.profile;
    this.state.errors = [];
    this.state.warnings = [];
    if (!profile) return false;
    const required = (profile.requiredColumns && profile.requiredColumns.length) ? profile.requiredColumns : profile.columns;
    const numeric = [...new Set([...(profile.numericColumns || []), 'purchasePrice', 'sellingPrice', 'stock', 'total', 'baseSalary', 'quantity', 'basicSalary', 'grossSalary', 'netSalary'])];
    const uniqueCol = profile.uniqueColumn || (profile.recordType === 'products' ? 'sku' : '');
    const seenUnique = new Map();
    this.state.rows.forEach((row, i) => {
      required.forEach(c => { if (row[c] === undefined || String(row[c]).trim() === '') this.state.errors.push({ row: i + 1, message: `${c} ${i18n.t('isRequired', 'est obligatoire')}` }); });
      numeric.forEach(c => { if (c in row && String(row[c]).trim() !== '' && !Number.isFinite(Number(row[c]))) this.state.errors.push({ row: i + 1, message: `${c}: ${i18n.t('invalidNumber', 'nombre invalide')}` }); });
      (profile.columns || []).filter(c => /date/i.test(c)).forEach(c => { const v = String(row[c] || '').trim(); if (v && Number.isNaN(Date.parse(v))) this.state.errors.push({ row: i + 1, message: `${c}: date invalide (${v})` }); });
      if (uniqueCol && String(row[uniqueCol] || '').trim() !== '') {
        const key = String(row[uniqueCol]).trim().toUpperCase();
        if (seenUnique.has(key)) this.state.errors.push({ row: i + 1, message: `${uniqueCol} en doublon dans le fichier (ligne ${seenUnique.get(key)})` });
        else seenUnique.set(key, i + 1);
      }
    });
    return !this.state.errors.length;
  },

  async validateAgainstDb() {
    this.validate();
    const profile = this.state.profile;
    if (!profile || !this.state.rows.length) return !this.state.errors.length;
    try {
      const store = profile.recordType, uniqueCol = profile.uniqueColumn || (store === 'products' ? 'sku' : '') || profile.codeColumn || 'referenceCode';
      const existing = await sariDB.getAll(store).catch(() => []);
      const existingValues = new Set(existing.flatMap(r => [r[uniqueCol], r.referenceCode, r.sku].filter(Boolean).map(v => String(v).trim().toUpperCase())));
      this.state.rows.forEach((row, i) => {
        const value = String(row[uniqueCol] || '').trim();
        if (value && existingValues.has(value.toUpperCase())) this.state.errors.push({ row: i + 1, source: 'db', message: `${uniqueCol} « ${value} » existe déjà dans la base` });
      });
      const refCheck = async (refStore, field, label) => {
        if (!this.state.rows.some(r => String(r[field] || '').trim() !== '')) return;
        const records = await sariDB.getAll(refStore).catch(() => []);
        const known = new Set(records.flatMap(r => [r.id, r.referenceCode, r.name, r.legalName, r.firstName && r.lastName ? `${r.firstName} ${r.lastName}` : ''].filter(Boolean).map(v => String(v).trim().toLowerCase())));
        this.state.rows.forEach((row, i) => { const v = String(row[field] || '').trim(); if (v && !known.has(v.toLowerCase())) this.state.warnings.push({ row: i + 1, message: `${label} introuvable : « ${v} » (référence conservée telle quelle)` }); });
      };
      if (store === 'orders') await refCheck('customers', 'customerId', 'Client');
      if (store === 'purchaseDocuments') await refCheck('suppliers', 'supplierId', 'Fournisseur');
      if (store === 'productLots') await refCheck('products', 'productId', 'Produit');
    } catch (_) { /* validation locale déjà appliquée */ }
    this.refreshPreview();
    return !this.state.errors.length;
  },

  async testValidity() {
    const ok = await this.validateAgainstDb();
    const errRows = new Set(this.state.errors.map(e => e.row)).size;
    app.showToast(ok ? `Fichier valide : ${this.state.rows.length} ligne(s) prête(s) à importer.` : `Validation : ${errRows} ligne(s) en erreur sur ${this.state.rows.length} (voir l'aperçu).`, ok ? 'success' : 'error');
    this.refreshPreview();
  },

  async regenerateCodes() {
    const profile = this.state.profile;
    if (!profile?.codePrefix || !this.state.rows.length) return app.showToast('Ce schéma n’a pas de préfixe de code configuré (Configurer le schéma).', 'error');
    if (!await DialogManager.confirm('Régénérer les codes de toutes les lignes dans l’ordre actuel de l’aperçu (tri inclus) ? Les codes du fichier seront remplacés dans l’aperçu.')) return;
    const codeCol = profile.codeColumn || 'referenceCode';
    const existing = await sariDB.getAll(profile.recordType).catch(() => []);
    let base = existing.reduce((max, r) => Math.max(max, Number(r.numericId) || 0), 0);
    const categoryCache = new Map();
    for (let i = 0; i < this.state.rows.length; i++) {
      const row = this.state.rows[i];
      let subType = '';
      if (profile.recordType === 'products' && row.category) {
        if (!categoryCache.has(row.category)) { const cat = await sariDB.getById('productCategories', row.category).catch(() => null); categoryCache.set(row.category, cat?.code || '01'); }
        subType = categoryCache.get(row.category);
      }
      row[codeCol] = await ReferenceCodeManager.generate(profile.codePrefix, { order: base + i + 1, subType });
    }
    this.validate();
    this.refreshPreview();
    app.showToast(`${this.state.rows.length} code(s) régénéré(s) selon l’ordre de l’aperçu.`, 'success');
  },

  renderLotNumber(data, seq) {
    const yy = String(new Date().getFullYear()).slice(-2);
    return String(this.config.lotPrefix || 'LOT').replaceAll('{SEQ}', String(seq).padStart(5, '0')).replaceAll('{SKU}', String(data.sku || 'NA')).replaceAll('{YY}', yy);
  },

  offsetDate(value, days) {
    const base = value ? new Date(value) : new Date();
    if (Number.isNaN(base.getTime())) return new Date().toISOString().slice(0, 10);
    base.setDate(base.getDate() + Number(days || 0));
    return base.toISOString().slice(0, 10);
  },

  async commit() {
    if (!this.state.rows.length) return;
    await this.validateAgainstDb();
    const profile = this.state.profile, store = profile.recordType;
    if (this.config.autoBackup) await this.backupData(this.config.backupFormat || 'json');
    const existing = await sariDB.getAll(store).catch(() => []);
    const ctx = { seq: { [store]: existing.reduce((max, r) => Math.max(max, Number(r.numericId) || 0), 0) }, lots: 0, generated: 0, lotSeq: 0 };
    ctx.nextOrder = async s => { if (!(s in ctx.seq)) { const records = await sariDB.getAll(s).catch(() => []); ctx.seq[s] = records.reduce((max, r) => Math.max(max, Number(r.numericId) || 0), 0); } return ++ctx.seq[s]; };
    const errors = [...this.state.errors];
    let success = 0;
    for (let i = 0; i < this.state.rows.length; i++) {
      if (errors.some(e => e.row === i + 1)) continue;
      try { await this.createRecord(this.state.rows[i], ctx); success++; }
      catch (e) { errors.push({ row: i + 1, message: e.message }); }
    }
    this.state.result = { success, errors, lotsCreated: ctx.lots, generatedDocs: ctx.generated };
    this.render();
  },

  async createRecord(row, ctx = null) {
    const profile = this.state.profile, store = profile.recordType;
    const defaults = (profile.defaults && typeof profile.defaults === 'object') ? profile.defaults : {};
    const data = { ...defaults };
    for (const [key, value] of Object.entries(row)) if (value !== '' && value !== undefined) data[key] = value;
    data.id = data.id || `${store}-${crypto.randomUUID()}`;
    data.createdAt = new Date().toISOString();
    const numericCols = [...new Set([...(profile.numericColumns || []), 'purchasePrice', 'sellingPrice', 'stock', 'total', 'order', 'baseSalary', 'quantity', 'basicSalary', 'grossSalary', 'netSalary'])];
    for (const k of numericCols) if (k in data && data[k] !== '') data[k] = Number(data[k]);
    if (profile.documentType && !data.documentType) data.documentType = profile.documentType;
    if (['orders', 'purchaseDocuments'].includes(store)) {
      data.status = data.status || 'draft';
      data.documentDate = data.documentDate || new Date().toISOString().slice(0, 10);
      data.currency = data.currency || 'DZD';
      if (!Array.isArray(data.items)) data.items = [];
    }
    if (store === 'payslips' && !data.period) data.period = new Date().toISOString().slice(0, 7);
    const codeCol = profile.codeColumn || 'referenceCode';
    if (!data[codeCol] && profile.codePrefix) {
      let subType = '';
      if (store === 'products' && data.category) { const cat = await sariDB.getById('productCategories', data.category).catch(() => null); subType = cat?.code || '01'; }
      if (ctx?.nextOrder) data[codeCol] = await ReferenceCodeManager.generate(profile.codePrefix, { order: await ctx.nextOrder(store), subType });
      else if (store === 'products') data[codeCol] = await ReferenceCodeManager.generate('PRO', { subType: subType || '01' });
      else data[codeCol] = await ReferenceCodeManager.generate(profile.codePrefix, {});
    }
    await sariDB.save(store, data);
    if (store === 'products' && this.config.generateLots) {
      let seq = 1; if (ctx) { ctx.lotSeq = (ctx.lotSeq || 0) + 1; seq = ctx.lotSeq; }
      const lotNumber = String(row.lotNumber || '').trim() || this.renderLotNumber(data, (await sariDB.getAll('productLots').catch(() => [])).length + seq);
      await sariDB.save('productLots', {
        id: `lot-${crypto.randomUUID()}`, productId: data.id, lotNumber, referenceCode: lotNumber,
        warehouseId: row.warehouseId || this.config.lotWarehouseId || data.warehouseId || '',
        quantity: Number(row.lotQuantity || (this.config.lotQtyFromStock ? data.stock : 0) || 0),
        manufacturingDate: new Date().toISOString().slice(0, 10),
        expirationDate: String(row.expirationDate || '').trim() || this.offsetDate('', this.config.lotExpiryDays || 365),
        status: 'active', createdAt: new Date().toISOString()
      });
      if (ctx) ctx.lots++;
    }
    for (const gen of this.generatedDocTypes(profile)) {
      if (!this.config[gen.key]) continue;
      const generated = { ...data };
      delete generated.id; delete generated.numericId; delete generated.verificationHash; delete generated.verificationUrl;
      generated.id = `${store}-${crypto.randomUUID()}`;
      generated.documentType = gen.type;
      generated.referenceCode = await ReferenceCodeManager.generate(gen.code, { order: ctx?.nextOrder ? await ctx.nextOrder(store) : undefined });
      generated.status = this.config.genStatus || 'draft';
      generated.documentDate = this.offsetDate(data.documentDate, this.config.genDateOffset);
      generated.referenceCodes = { ...(data.referenceCodes || {}), [gen.type]: generated.referenceCode };
      if (store === 'orders') generated.linkedSalesDocumentIds = [...new Set([...(data.linkedSalesDocumentIds || []), data.id])];
      if (store === 'purchaseDocuments') generated.linkedPurchaseDocumentIds = [...new Set([...(data.linkedPurchaseDocumentIds || []), data.id])];
      generated.notes = `${data.notes ? data.notes + ' ' : ''}Généré automatiquement lors de l’import (${data.referenceCode || data.id}).`;
      generated.createdAt = new Date().toISOString();
      await sariDB.save(store, generated);
      if (ctx) ctx.generated++;
    }
    return data;
  },

  downloadFile(name, content, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  },

  async backupData(format) {
    const store = this.state.profile?.recordType;
    if (!store) return;
    const records = await sariDB.getAll(store).catch(() => []);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    if (format === 'json') this.downloadFile(`${store}-avant-import-${stamp}.json`, JSON.stringify(records, null, 2), 'application/json');
    else {
      const cols = [...new Set(records.flatMap(r => Object.keys(r || {})))];
      const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const csv = [cols.join(';'), ...records.map(r => cols.map(c => esc(typeof r[c] === 'object' ? JSON.stringify(r[c]) : r[c])).join(';'))].join('\n');
      this.downloadFile(`${store}-avant-import-${stamp}.csv`, csv, 'text/csv');
    }
    app.showToast(`Backup de ${records.length} enregistrement(s) (${store}) téléchargé.`, 'success');
  },

  downloadTemplate() {
    const profile = this.state.profile;
    if (!profile) return;
    this.downloadFile(`modele-import-${profile.recordType}.csv`, (profile.columns || []).join(';') + '\n', 'text/csv');
  },

  async editProfile() {
    const old = this.state.profile || {};
    const storeOptions = [['products', 'Produits'], ['customers', 'Clients'], ['suppliers', 'Fournisseurs'], ['orders', 'Ventes (orders)'], ['purchaseDocuments', 'Achats (purchaseDocuments)'], ['employees', 'Employés'], ['payslips', 'Fiches de paie'], ['employmentContracts', 'Contrats de travail'], ['productLots', 'Lots produits']];
    if (old.recordType && !storeOptions.some(([v]) => v === old.recordType)) storeOptions.push([old.recordType, old.recordType]);
    const docTypeOptions = ['', 'invoice', 'quote', 'purchase_order', 'delivery_note', 'route_invoice', 'purchase_invoice', 'purchase_quote', 'goods_receipt'].map(v => ({ value: v, label: v || '(aucun — selon le fichier)' }));
    const v = await DialogManager.form('Schéma d’import', [
      { name: 'name', label: 'Nom du schéma', value: old.name || '', required: true },
      { name: 'recordType', label: 'Store / type de pièce', type: 'select', value: old.recordType || 'products', options: storeOptions.map(([value, label]) => ({ value, label })) },
      { name: 'documentType', label: 'Type de document (ventes/achats)', type: 'select', value: old.documentType || '', options: docTypeOptions },
      { name: 'codePrefix', label: 'Préfixe de code à générer (ex. FAV, LIV, FAC, CLI)', value: old.codePrefix || '' },
      { name: 'uniqueColumn', label: 'Colonne unique (anti-doublon, ex. sku)', value: old.uniqueColumn || '' },
      { name: 'columns', label: 'Colonnes du schéma (séparées par virgules)', type: 'textarea', value: (old.columns || []).join(','), required: true },
      { name: 'requiredColumns', label: 'Colonnes obligatoires (vide = toutes)', type: 'textarea', value: (old.requiredColumns || []).join(',') },
      { name: 'numericColumns', label: 'Colonnes numériques (séparées par virgules)', type: 'textarea', value: (old.numericColumns || []).join(',') },
      { name: 'defaults', label: 'Valeurs par défaut (JSON, optionnel)', type: 'textarea', value: old.defaults && Object.keys(old.defaults).length ? JSON.stringify(old.defaults) : '', help: '{"status":"draft","currency":"DZD"}' }
    ]);
    if (!v) return;
    let defaults = {};
    if (String(v.defaults || '').trim()) { try { defaults = JSON.parse(v.defaults); if (!defaults || typeof defaults !== 'object' || Array.isArray(defaults)) throw new Error('objet attendu'); } catch (e) { return app.showToast(`Valeurs par défaut invalides : ${e.message}`, 'error'); } }
    const split = txt => String(txt || '').split(',').map(x => x.trim()).filter(Boolean);
    await sariDB.save('importProfiles', { id: old.id || `import-${crypto.randomUUID()}`, name: v.name, recordType: v.recordType, documentType: v.documentType || undefined, codePrefix: split(v.codePrefix)[0] || '', uniqueColumn: split(v.uniqueColumn)[0] || '', columns: split(v.columns), requiredColumns: split(v.requiredColumns), numericColumns: split(v.numericColumns), defaults });
    this.state.profile = null;
    this.render();
  }
};
window.BulkImportModule = BulkImportModule;

export {};
