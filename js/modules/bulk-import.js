/** Bulk import: CSV / Excel / JSON, configurable schemas, validated preview,
 *  product lots generation and automatic linked commercial documents. */
const BulkImportModule = {
  state: { profiles: [], profile: null, rows: [], errors: [], warnings: [], result: null, fileColumns: [], mapping: {}, sort: { col: null, dir: 1 }, filter: '', filterStatus: 'all' },
  config: { generateLots: false, lotPrefix: 'LOT', lotExpiryDays: 365, lotQtyFromStock: true, lotWarehouseId: '', genDeliveryNote: false, genSalesOrder: false, genInvoice: false, genPurchaseOrder: false, genGoodsReceipt: false, genStatus: 'draft', genDateOffset: 0, autoBackup: false, backupFormat: 'json' },

  builtins: [
    { id: 'import-products', name: 'Import Produits', recordType: 'products', codePrefix: 'PRO', codeColumn: 'referenceCode', uniqueColumn: 'sku', columns: ['order', 'sku', 'name', 'category', 'purchasePrice', 'sellingPrice', 'stock', 'warehouseId', 'lotNumber', 'expirationDate', 'name_ar', 'name_en'], requiredColumns: ['sku', 'name'], numericColumns: ['purchasePrice', 'sellingPrice', 'stock'] },
    { id: 'import-customers', name: 'Import Clients', recordType: 'customers', codePrefix: 'CLI', codeColumn: 'referenceCode', uniqueColumn: 'referenceCode', columns: ['order', 'referenceCode', 'name', 'legalName', 'email', 'phone', 'taxId', 'wilaya', 'paymentCondition', 'name_ar', 'name_en'], requiredColumns: ['name'], numericColumns: [] },
    { id: 'import-suppliers', name: 'Import Fournisseurs', recordType: 'suppliers', codePrefix: 'FOU', codeColumn: 'referenceCode', uniqueColumn: 'referenceCode', columns: ['order', 'referenceCode', 'name', 'legalName', 'email', 'phone', 'taxId', 'wilaya', 'paymentCondition', 'name_ar', 'name_en'], requiredColumns: ['name'], numericColumns: [] },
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

  get storeLabels() {
    const t = (k, f) => i18n.t(k, f);
    return { products: t('bulkStoreProducts', 'Produits'), customers: t('bulkStoreCustomers', 'Clients'), suppliers: t('bulkStoreSuppliers', 'Fournisseurs'), orders: t('bulkStoreOrders', 'Ventes / Commandes'), purchaseDocuments: t('bulkStorePurchaseDocuments', 'Achats'), employees: t('bulkStoreEmployees', 'Employés'), payslips: t('bulkStorePayslips', 'Fiches de paie'), employmentContracts: t('bulkStoreEmploymentContracts', 'Contrats de travail'), productLots: t('bulkStoreProductLots', 'Lots produits'), warehouses: t('bulkStoreWarehouses', 'Entrepôts'), tenders: t('bulkStoreTenders', 'Appels d’offres'), shipments: t('bulkStoreShipments', 'Expéditions'), taxRecords: t('bulkStoreTaxRecords', 'Dossiers fiscaux') };
  },

  profileLabelKeys: { 'import-products': 'bulkProfileProducts', 'import-customers': 'bulkProfileCustomers', 'import-suppliers': 'bulkProfileSuppliers', 'import-sales-invoices': 'bulkProfileSalesInvoices', 'import-sales-quotes': 'bulkProfileSalesQuotes', 'import-sales-orders': 'bulkProfileSalesOrders', 'import-delivery-notes': 'bulkProfileDeliveryNotes', 'import-purchase-orders': 'bulkProfilePurchaseOrders', 'import-purchase-invoices': 'bulkProfilePurchaseInvoices', 'import-goods-receipts': 'bulkProfileGoodsReceipts', 'import-employees': 'bulkProfileEmployees', 'import-payslips': 'bulkProfilePayslips', 'import-contracts': 'bulkProfileContracts', 'import-lots': 'bulkProfileLots' },

  displayProfileName(p) { const k = this.profileLabelKeys[p?.id]; return k ? i18n.t(k, p.name) : (p?.name || ''); },

  fieldCatalog: {
    products: ['order', 'referenceCode', 'sku', 'name', 'designation', 'category', 'purchasePrice', 'sellingPrice', 'stock', 'lotNumber', 'lotQuantity', 'expirationDate', 'manufacturingDate', 'warehouseId', 'barcode', 'unit', 'description', 'supplierId'],
    customers: ['order', 'referenceCode', 'name', 'legalName', 'email', 'phone', 'taxId', 'wilaya', 'address', 'paymentCondition', 'customerType', 'creditLimit'],
    suppliers: ['order', 'referenceCode', 'name', 'legalName', 'email', 'phone', 'taxId', 'wilaya', 'address', 'paymentCondition', 'supplierType'],
    orders: ['order', 'referenceCode', 'customerId', 'customerName', 'documentType', 'documentDate', 'dueDate', 'currency', 'status', 'total', 'paymentMethod', 'discountPercent', 'notes'],
    purchaseDocuments: ['order', 'referenceCode', 'supplierId', 'supplierName', 'documentType', 'documentDate', 'dueDate', 'currency', 'status', 'total', 'notes'],
    employees: ['order', 'referenceCode', 'firstName', 'lastName', 'email', 'phone', 'jobTitle', 'department', 'hireDate', 'baseSalary', 'status', 'address'],
    payslips: ['order', 'referenceCode', 'employeeId', 'employeeName', 'period', 'basicSalary', 'grossSalary', 'netSalary', 'status'],
    employmentContracts: ['order', 'referenceCode', 'employeeId', 'employeeName', 'type', 'startDate', 'endDate', 'baseSalary', 'status'],
    productLots: ['order', 'lotNumber', 'productId', 'quantity', 'expirationDate', 'manufacturingDate', 'warehouseId'],
    warehouses: ['order', 'referenceCode', 'code', 'name', 'address', 'manager'],
    tenders: ['order', 'referenceCode', 'title', 'customerName', 'submissionDeadline', 'estimatedAmount', 'status'],
    shipments: ['order', 'referenceCode', 'carrier', 'trackingNumber', 'status', 'freightCost'],
    taxRecords: ['order', 'referenceCode', 'type', 'period', 'amount', 'status', 'filingDate']
  },

  textFields: ['name', 'designation', 'legalName', 'jobTitle', 'department', 'notes', 'description', 'title', 'address', 'customerName', 'supplierName', 'employeeName'],

  examples: {
    'import-products': { header: 'sku;name;category;purchasePrice;sellingPrice;stock', row: 'MED-001;Masque chirurgical;01;8;15;100' },
    'import-customers': { header: 'name;legalName;email;phone', row: 'CHU Mustapha;CHU Mustapha;contact@chu.dz;021000000' },
    'import-suppliers': { header: 'name;legalName;email;phone', row: 'Société Fournitures;SARL Fournitures;contact@fourn.dz;0550000000' },
    'import-sales-invoices': { header: 'referenceCode;customerName;documentDate;total', row: 'FAV26-00001;CHU Mustapha;2026-08-11;120000' },
    'import-sales-quotes': { header: 'referenceCode;customerName;documentDate;total', row: 'DVV26-00002;CHU Mustapha;2026-08-11;118000' },
    'import-delivery-notes': { header: 'referenceCode;customerName;documentDate;total', row: 'LIV26-00003;CHU Mustapha;2026-08-12;120000' },
    'import-purchase-invoices': { header: 'referenceCode;supplierName;documentDate;total', row: 'FAC26-00007;Société Fournitures;2026-08-10;45000' },
    'import-purchase-orders': { header: 'referenceCode;supplierName;documentDate;total', row: 'BCA26-00004;Société Fournitures;2026-08-09;44000' },
    'import-goods-receipts': { header: 'referenceCode;supplierName;documentDate;total', row: 'REC26-00005;Société Fournitures;2026-08-12;45000' },
    'import-employees': { header: 'firstName;lastName;jobTitle;baseSalary', row: 'Amine;Benali;Comptable;60000' },
    'import-payslips': { header: 'employeeName;period;netSalary', row: 'Amine Benali;2026-08;52000' },
    'import-contracts': { header: 'employeeName;type;startDate;baseSalary', row: 'Amine Benali;CDI;2026-01-01;60000' },
    'import-lots': { header: 'lotNumber;productId;quantity;expirationDate', row: 'LOT-MED-001;prod-...;50;2027-01-01' }
  },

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
      'orders:invoice': [{ key: 'genDeliveryNote', type: 'delivery_note', code: 'LIV', label: `${i18n.t('deliveryNote', 'Bon de livraison')} (LIV)` }, { key: 'genSalesOrder', type: 'purchase_order', code: 'BCV', label: `${i18n.t('bulkGenDocBCV', 'Bon de commande vente')} (BCV)` }],
      'orders:quote': [{ key: 'genInvoice', type: 'invoice', code: 'FAV', label: `${i18n.t('bulkGenDocFAV', 'Facture de vente')} (FAV)` }],
      'orders:purchase_order': [{ key: 'genDeliveryNote', type: 'delivery_note', code: 'LIV', label: `${i18n.t('deliveryNote', 'Bon de livraison')} (LIV)` }],
      'purchaseDocuments:purchase_invoice': [{ key: 'genPurchaseOrder', type: 'purchase_order', code: 'BCA', label: `${i18n.t('bulkGenDocBCA', 'Bon de commande achat')} (BCA)` }, { key: 'genGoodsReceipt', type: 'goods_receipt', code: 'REC', label: `${i18n.t('bulkGenDocREC', 'Bon de réception')} (REC)` }],
      'purchaseDocuments:purchase_order': [{ key: 'genGoodsReceipt', type: 'goods_receipt', code: 'REC', label: `${i18n.t('bulkGenDocREC', 'Bon de réception')} (REC)` }]
    };
    return map[key] || [];
  },

  async render(containerId = 'sari-main-view') {
    const c = document.getElementById(containerId);
    this.canWrite = auth.can('bulkImport', 'create') || auth.can('bulkImport', 'edit');
    this.loadConfig();
    this.state.profiles = await this.ensureBuiltins();
    this.state.profile = this.state.profiles.find(p => p.id === this.state.profile?.id) || this.state.profiles[0];
    c.innerHTML = `<div class="space-y-5"><section class="sari-tile p-5 sari-grid-pattern flex justify-between"><div><span class="sari-badge bg-sari-blue/10 text-sari-blue">${i18n.t('bulkImport', 'Import de masse')}</span><h2 class="text-2xl font-extrabold mt-2">${i18n.t('bulkImportHeading', 'CSV / Excel / JSON & grille en ligne')}</h2><p class="text-sm text-slate-500">${i18n.t('bulkImportSubtitle', 'Schémas configurables, test de validité avant import, génération de lots et de pièces liées.')}</p></div>${this.canWrite ? `<div class=\"flex gap-2\"><button title="${i18n.t('bulkNewSchemaHelp', 'Créer un nouveau schéma (vierge)')}" onclick=\"BulkImportModule.newProfile()\" class=\"doc-action\">+ ${i18n.t('bulkNewSchema', 'Nouveau schéma')}</button><button title="${i18n.t('bulkEditSchemaHelp', 'Modifier le schéma sélectionné ci-dessous')}" onclick=\"BulkImportModule.editProfile()\" class=\"sari-btn px-4 bg-slate-800 text-white\">${i18n.t('bulkEditSchema', 'Modifier le schéma')}</button></div>` : ''}</section><section class="sari-tile p-5"><label class="doc-label">${i18n.t('bulkRecordTypeLabel', 'Type de pièce / enregistrement')}<select onchange="BulkImportModule.selectProfile(this.value)" class="doc-input">${this.state.profiles.map(p => `<option value="${p.id}" ${p.id === this.state.profile?.id ? 'selected' : ''}>${SariUtils.escapeHtml(this.displayProfileName(p))} (${SariUtils.escapeHtml(p.recordType)}${p.documentType ? ':' + SariUtils.escapeHtml(p.documentType) : ''})</option>`).join('')}</select></label><div class="grid md:grid-cols-2 gap-4 mt-4"><div class="image-dropzone" ondragover="event.preventDefault();this.classList.add('dragging')" ondragleave="this.classList.remove('dragging')" ondrop="BulkImportModule.dropFile(event)"><i data-lucide="sheet" class="w-8 h-8 text-sari-blue"></i><b>${i18n.t('bulkDropFile', 'Déposer un fichier CSV, Excel ou JSON')}</b><small>${i18n.t('expectedColumns', 'Colonnes attendues :')} ${(this.state.profile?.columns || []).join(', ')}</small><label class="sari-btn px-4 py-2 bg-sari-blue text-white cursor-pointer">${i18n.t('chooseFile', 'Choisir un fichier')}<input type="file" accept=".csv,.json,.ndjson,.xlsx,.xls" class="hidden" onchange="BulkImportModule.readFile(this.files[0])"></label></div><div class="p-4 border rounded-xl"><h3 class="font-bold">${i18n.t('bulkPasteTitle', 'Copier-coller depuis Excel')}</h3><p class="text-xs text-slate-500">${i18n.t('bulkPasteHelp', 'Collez des cellules tabulées, une ligne par enregistrement.')}</p><textarea id="bulk-paste" class="doc-input h-28 mt-3 font-mono-tech" placeholder="${i18n.t('bulkPastePlaceholder', 'Valeur 1[TAB]Valeur 2…')}"></textarea><button onclick="BulkImportModule.pasteGrid()" class="sari-btn px-4 py-2 mt-2 bg-slate-800 text-white">${i18n.t('bulkLoadGrid', 'Charger la grille')}</button></div></div><div class="flex flex-wrap gap-2 mt-4"><button onclick="BulkImportModule.backupData('csv')" class="doc-action">${i18n.t('bulkBackupCsvNow', '💾 Backup CSV des données actuelles')}</button><button onclick="BulkImportModule.backupData('json')" class="doc-action">${i18n.t('bulkBackupJsonNow', '💾 Backup JSON des données actuelles')}</button><button onclick="BulkImportModule.downloadTemplate()" class="doc-action">${i18n.t('bulkTemplateCsv', '⬇ Modèle CSV du schéma')}</button></div></section>${this.configPanelHtml()}${this.gridHtml()}${this.state.result ? `<section class="sari-tile p-5"><h3 class="font-extrabold">${i18n.t('bulkResultTitle', 'Résultat')}</h3><p class="text-green-600 font-bold">${this.state.result.success} ${i18n.t('rowsImported', 'ligne(s) importée(s)')}${this.state.result.lotsCreated ? ` • ${this.state.result.lotsCreated} ${i18n.t('bulkLotsGenerated', 'lot(s) généré(s)')}` : ''}${this.state.result.generatedDocs ? ` • ${this.state.result.generatedDocs} ${i18n.t('bulkLinkedGenerated', 'pièce(s) liée(s) générée(s)')}` : ''}</p>${this.state.result.errors.map(e => `<p class="text-xs text-red-600">${i18n.t('rowLabel', 'Ligne')} ${e.row}: ${SariUtils.escapeHtml(e.message)}</p>`).join('')}</section>` : ''}</div>`;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  },

  configPanelHtml() {
    const profile = this.state.profile, cfg = this.config;
    if (!profile) return '';
    const gens = this.generatedDocTypes(profile);
    const check = (key, label) => `<label class="bulk-check"><input type="checkbox" ${cfg[key] ? 'checked' : ''} onchange="BulkImportModule.updateConfig('${key}',this.checked)"> ${label}</label>`;
    const num = (key, label, value) => `<label class="doc-label">${label}<input type="number" class="doc-input" value="${SariUtils.escapeHtml(String(value ?? ''))}" onchange="BulkImportModule.updateConfig('${key}',Number(this.value))"></label>`;
    const txt = (key, label, value) => `<label class="doc-label">${label}<input type="text" class="doc-input font-mono-tech" value="${SariUtils.escapeHtml(String(value ?? ''))}" onchange="BulkImportModule.updateConfig('${key}',this.value)"></label>`;
    const lots = profile.recordType === 'products' ? `<fieldset class="bulk-config-fieldset"><legend>${i18n.t('bulkGenLotsTitle', '📦 Génération des lots (produits importés)')}</legend>${check('generateLots', i18n.t('bulkGenerateLotPerProduct', 'Générer un lot par produit importé'))}<div class="grid md:grid-cols-2 gap-3 mt-2">${txt('lotPrefix', i18n.t('bulkLotPrefixPattern', 'Motif du n° de lot ({SEQ}, {SKU}, {YY})'), cfg.lotPrefix)}${num('lotExpiryDays', i18n.t('bulkLotExpiryDays', 'Péremption auto si absente (jours)'), cfg.lotExpiryDays)}${txt('lotWarehouseId', i18n.t('bulkLotWarehouse', 'Entrepôt du lot (vide = celui du produit)'), cfg.lotWarehouseId)}</div>${check('lotQtyFromStock', i18n.t('bulkLotQtyFromStock', 'Quantité du lot = stock du produit (sinon colonne lotQuantity)'))}</fieldset>` : '';
    const genDocs = gens.length ? `<fieldset class="bulk-config-fieldset"><legend>${i18n.t('bulkGenLinkedTitle', '🔗 Génération automatique de pièces liées')}</legend><p class="text-xs text-slate-500">${i18n.t('bulkGenLinkedFrom', 'À partir de chaque pièce importée')} (${SariUtils.escapeHtml(this.displayProfileName(profile))}), ${i18n.t('bulkGenLinkedCreate', 'créer automatiquement :')}</p>${gens.map(g => check(g.key, g.label)).join('')}<div class="grid md:grid-cols-2 gap-3 mt-2"><label class="doc-label">${i18n.t('bulkGenStatusLabel', 'Statut des pièces générées')}<select class="doc-input" onchange="BulkImportModule.updateConfig('genStatus',this.value)">${['draft', 'confirmed', 'quoted'].map(sv => `<option value="${sv}" ${cfg.genStatus === sv ? 'selected' : ''}>${sv}</option>`).join('')}</select></label>${num('genDateOffset', i18n.t('bulkGenDateOffset', 'Décalage de date (jours)'), cfg.genDateOffset)}</div></fieldset>` : '';
    return `<section class="sari-tile p-5"><h3 class="font-extrabold">${i18n.t('bulkConfigTitle', 'Configuration de l’import')}</h3><div class="grid lg:grid-cols-2 gap-4 mt-3">${lots}${genDocs}<fieldset class="bulk-config-fieldset"><legend>${i18n.t('bulkBackupTitle', '💾 Sauvegarde avant import')}</legend>${check('autoBackup', i18n.t('bulkAutoBackup', 'Backup automatique des données actuelles avant chaque import'))}<label class="doc-label mt-2">${i18n.t('bulkBackupFormat', 'Format du backup automatique')}<select class="doc-input" onchange="BulkImportModule.updateConfig('backupFormat',this.value)">${['json', 'csv'].map(f => `<option value="${f}" ${cfg.backupFormat === f ? 'selected' : ''}>${f === 'json' ? 'JSON' : 'CSV'}</option>`).join('')}</select></label><p class="text-xs text-slate-500 mt-2">${i18n.t('bulkBackupHelp', 'Le backup télécharge toutes les données actuelles du type sélectionné ({type}) avant que de nouveaux enregistrements ne soient créés.').replace('{type}', SariUtils.escapeHtml(profile.recordType))}</p></fieldset></div></section>`;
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
    return `<tr><th>#</th>${cols.map(c => `<th class="bulk-sortable" title="${i18n.t('bulkSortBy', 'Trier par')} ${SariUtils.escapeHtml(c)}" onclick="BulkImportModule.sortBy('${c}')">${SariUtils.escapeHtml(c)}${arrow(c)}</th>`).join('')}<th>${i18n.t('bulkStatusCol', 'Statut')}</th><th></th></tr>`;
  },

  previewBodyHtml() {
    const cols = this.state.profile?.columns || [];
    const rows = this.filteredRows();
    if (!rows.length) return `<tr><td colspan="${cols.length + 3}" class="text-center text-slate-400 py-4">${i18n.t('bulkNoRows', 'Aucune ligne à afficher (filtre ou fichier vide).')}</td></tr>`;
    return rows.map(({ row, i }) => {
      const rowErrors = this.state.errors.filter(e => e.row === i + 1);
      const rowWarnings = (this.state.warnings || []).filter(w => w.row === i + 1);
      const cls = rowErrors.length ? 'row-error' : rowWarnings.length ? 'row-warning' : '';
      const badge = rowErrors.length ? `<span class="sari-badge bg-red-100 text-red-700" title="${SariUtils.escapeHtml(rowErrors.map(e => e.message).join(' • '))}">${i18n.t('bulkErrorBadge', 'Erreur')}</span>` : rowWarnings.length ? `<span class="sari-badge bg-amber-100 text-amber-700" title="${SariUtils.escapeHtml(rowWarnings.map(w => w.message).join(' • '))}">${i18n.t('bulkWarningBadge', 'Avertissement')}</span>` : `<span class="sari-badge bg-green-100 text-green-700">${i18n.t('bulkValidBadge', 'Valide')}</span>`;
      return `<tr class="${cls}"><td>${i + 1}</td>${cols.map(c => `<td contenteditable="true" onblur="BulkImportModule.cell(${i},'${c}',this.textContent)">${SariUtils.escapeHtml(String(row[c] ?? ''))}</td>`).join('')}<td>${badge}</td><td><button onclick="BulkImportModule.removeRow(${i})" class="text-red-500">×</button></td></tr>`;
    }).join('');
  },

  summaryText() {
    const total = this.state.rows.length;
    const errRows = new Set(this.state.errors.map(e => e.row)).size;
    const warnRows = new Set((this.state.warnings || []).map(w => w.row)).size;
    const mapped = Object.keys(this.state.mapping || {}).length;
    const fileInfo = this.state.fileColumns?.length ? ` • ${i18n.t('bulkSummaryFile', 'Fichier : {count} colonne(s) détectée(s), {mapped} mappée(s) au schéma').replace('{count}', this.state.fileColumns.length).replace('{mapped}', mapped)}` : '';
    return `${total} ${i18n.t('bulkLinesWord', 'ligne(s)')} • ${Math.max(0, total - errRows)} ${i18n.t('bulkSummaryValid', 'valide(s)')} • ${errRows} ${i18n.t('bulkSummaryErrors', 'en erreur')} • ${warnRows} ${i18n.t('bulkSummaryWarnings', 'avertissement(s)')}${fileInfo}`;
  },

  refreshPreview() {
    const body = document.getElementById('bulk-preview-body'), head = document.getElementById('bulk-preview-head'), summary = document.getElementById('bulk-summary');
    if (body) body.innerHTML = this.previewBodyHtml();
    if (head) head.innerHTML = this.previewHeadHtml();
    if (summary) summary.textContent = this.summaryText();
  },

  gridHtml() {
    if (!this.state.rows.length) return '';
    return `<section class="sari-tile p-5"><header class="flex flex-wrap justify-between gap-3"><div><h3 class="font-extrabold">${i18n.t('bulkPreviewTitle', 'Aperçu des pièces à importer')}</h3><p class="text-xs text-slate-500">${i18n.t('bulkPreviewHelp', 'Cliquez dans une cellule pour la modifier, sur un en-tête pour trier. Rien n’est enregistré tant que vous n’avez pas validé.')}</p></div><div class="flex flex-wrap gap-2"><button onclick="BulkImportModule.addRow()" class="doc-action">${i18n.t('bulkAddRow', '+ Ligne')}</button><button onclick="BulkImportModule.testValidity()" class="doc-action">${i18n.t('bulkTestValidity', 'Tester la validité')}</button><button onclick="BulkImportModule.regenerateCodes()" class="doc-action">${i18n.t('bulkRegenerateCodes', 'Régénérer les codes')}</button><button onclick="BulkImportModule.clearRows()" class="doc-action text-red-600">${i18n.t('bulkClearRows', 'Vider')}</button><button onclick="BulkImportModule.commit()" class="sari-btn px-4 py-2 bg-sari-blue text-white">${i18n.t('bulkValidateImport', 'Valider & importer')}</button></div></header><div class="bulk-preview-tools mt-3"><input id="bulk-filter-text" class="doc-input" style="max-width:22rem" placeholder="${i18n.t('bulkFilterRows', '🔎 Filtrer les lignes…')}" value="${SariUtils.escapeHtml(this.state.filter)}" oninput="BulkImportModule.setFilter(this.value)"><select class="doc-input" style="max-width:12rem" onchange="BulkImportModule.setFilterStatus(this.value)"><option value="all" ${this.state.filterStatus === 'all' ? 'selected' : ''}>${i18n.t('bulkAllRows', 'Toutes les lignes')}</option><option value="valid" ${this.state.filterStatus === 'valid' ? 'selected' : ''}>${i18n.t('bulkValidOnly', 'Valides uniquement')}</option><option value="errors" ${this.state.filterStatus === 'errors' ? 'selected' : ''}>${i18n.t('bulkErrorsOnly', 'En erreur uniquement')}</option></select><span id="bulk-summary" class="text-xs font-bold text-slate-500">${this.summaryText()}</span></div><div class="overflow-auto mt-3" style="max-height:32rem"><table class="bulk-grid"><thead id="bulk-preview-head">${this.previewHeadHtml()}</thead><tbody id="bulk-preview-body">${this.previewBodyHtml()}</tbody></table></div></section>`;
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
    } catch (e) { app.showToast(i18n.t('bulkFileReadError', 'Lecture du fichier impossible : {error}').replace('{error}', e.message), 'error'); }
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
      objects = raw.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => { try { return JSON.parse(line); } catch (e) { throw new Error(i18n.t('bulkInvalidJsonLine', 'JSON invalide : {error}').replace('{error}', e.message)); } });
    }
    if (!objects.length) return [];
    const headers = [];
    for (const obj of objects) if (obj && typeof obj === 'object') for (const key of Object.keys(obj)) if (!headers.includes(key)) headers.push(key);
    if (!headers.length) throw new Error(i18n.t('bulkNoColumnsJson', 'Aucune colonne détectée dans le JSON.'));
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
      (profile.columns || []).filter(c => /date/i.test(c)).forEach(c => { const v = String(row[c] || '').trim(); if (v && Number.isNaN(Date.parse(v))) this.state.errors.push({ row: i + 1, message: `${c}: ${i18n.t('bulkInvalidDate', 'date invalide')} (${v})` }); });
      if (uniqueCol && String(row[uniqueCol] || '').trim() !== '') {
        const key = String(row[uniqueCol]).trim().toUpperCase();
        if (seenUnique.has(key)) this.state.errors.push({ row: i + 1, message: `${uniqueCol} ${i18n.t('bulkDuplicateInFile', 'en doublon dans le fichier (ligne {n})').replace('{n}', seenUnique.get(key))}` });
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
        if (value && existingValues.has(value.toUpperCase())) this.state.errors.push({ row: i + 1, source: 'db', message: `${uniqueCol} « ${value} » ${i18n.t('bulkExistsInDb', 'existe déjà dans la base')}` });
      });
      const refCheck = async (refStore, field, label) => {
        if (!this.state.rows.some(r => String(r[field] || '').trim() !== '')) return;
        const records = await sariDB.getAll(refStore).catch(() => []);
        const known = new Set(records.flatMap(r => [r.id, r.referenceCode, r.name, r.legalName, r.firstName && r.lastName ? `${r.firstName} ${r.lastName}` : ''].filter(Boolean).map(v => String(v).trim().toLowerCase())));
        this.state.rows.forEach((row, i) => { const v = String(row[field] || '').trim(); if (v && !known.has(v.toLowerCase())) this.state.warnings.push({ row: i + 1, message: `${label} ${i18n.t('bulkRefNotFound', 'introuvable : « {value} » (référence conservée telle quelle)').replace('{value}', v)}` }); });
      };
      if (store === 'orders') await refCheck('customers', 'customerId', i18n.t('bulkRefCustomer', 'Client'));
      if (store === 'purchaseDocuments') await refCheck('suppliers', 'supplierId', i18n.t('bulkRefSupplier', 'Fournisseur'));
      if (store === 'productLots') await refCheck('products', 'productId', i18n.t('bulkRefProduct', 'Produit'));
    } catch (_) { /* validation locale déjà appliquée */ }
    this.refreshPreview();
    return !this.state.errors.length;
  },

  async testValidity() {
    const ok = await this.validateAgainstDb();
    const errRows = new Set(this.state.errors.map(e => e.row)).size;
    app.showToast(ok ? i18n.t('bulkFileValid', 'Fichier valide : {n} ligne(s) prête(s) à importer.').replace('{n}', this.state.rows.length) : i18n.t('bulkFileInvalid', 'Validation : {errors} ligne(s) en erreur sur {total} (voir l’aperçu).').replace('{errors}', errRows).replace('{total}', this.state.rows.length), ok ? 'success' : 'error');
    this.refreshPreview();
  },

  async regenerateCodes() {
    const profile = this.state.profile;
    if (!profile?.codePrefix || !this.state.rows.length) return app.showToast(i18n.t('bulkNoCodePrefix', 'Ce schéma n’a pas de préfixe de code configuré (Configurer le schéma).'), 'error');
    if (!await DialogManager.confirm(i18n.t('bulkRegenerateConfirm', 'Régénérer les codes de toutes les lignes dans l’ordre actuel de l’aperçu (tri inclus) ? Les codes du fichier seront remplacés dans l’aperçu.'))) return;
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
    app.showToast(i18n.t('bulkCodesRegenerated', '{n} code(s) régénéré(s) selon l’ordre de l’aperçu.').replace('{n}', this.state.rows.length), 'success');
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
    for (const [key, value] of Object.entries(row)) {
      const match = String(key).match(/^(.+)_(ar|en|fr)$/i);
      if (match && value !== '' && value !== undefined) {
        const field = match[1].endsWith('I18n') ? match[1] : `${match[1]}I18n`;
        const current = (data[field] && typeof data[field] === 'object' && !Array.isArray(data[field])) ? data[field] : {};
        data[field] = { ...current, [match[2].toLowerCase()]: value };
        delete data[key];
      } else if (/_i18n$/i.test(key) && value) {
        try { data[key] = typeof value === 'string' ? JSON.parse(value) : value; } catch (_) {}
      }
    }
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
      generated.notes = `${data.notes ? data.notes + ' ' : ''}${i18n.t('bulkGeneratedNote', 'Généré automatiquement lors de l’import')} (${data.referenceCode || data.id}).`;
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
    app.showToast(i18n.t('bulkBackupDownloaded', 'Backup de {n} enregistrement(s) ({store}) téléchargé.').replace('{n}', records.length).replace('{store}', store), 'success');
  },

  downloadTemplate() {
    const profile = this.state.profile;
    if (!profile) return;
    this.downloadFile(`modele-import-${profile.recordType}.csv`, (profile.columns || []).join(';') + '\n', 'text/csv');
  },

  newProfile() { this.state.profile = null; this.editProfile(); },
  closeSchema() { document.getElementById('bulk-schema-root')?.remove(); },

  schemaChipsHtml(kind) {
    const items = this._schemaDraft?.[kind] || [];
    if (!items.length) return '<span class="text-xs text-slate-400">—</span>';
    return items.map((v, idx) => `<span class="multi-tag">${SariUtils.escapeHtml(v)}<button type="button" class="multi-tag-remove" onclick="BulkImportModule.removeSchemaChip('${kind}',${idx})">×</button></span>`).join('');
  },
  refreshSchemaChips(kind) { const el = document.getElementById(`bulk-schema-${kind}-chips`); if (el) el.innerHTML = this.schemaChipsHtml(kind); },
  addSchemaChip(kind, input) {
    const value = String(input.value || '').trim().replace(/,$/, '');
    if (!value) return;
    const list = this._schemaDraft[kind];
    if (!list.includes(value)) list.push(value);
    input.value = '';
    this.refreshSchemaChips(kind);
    this.refreshSchemaDatalists();
  },
  removeSchemaChip(kind, index) { this._schemaDraft[kind].splice(index, 1); this.refreshSchemaChips(kind); this.refreshSchemaDatalists(); },

  schemaFieldsOptions() {
    const store = this._schemaDraft?.recordType || '';
    const fields = [...(this.fieldCatalog[store] || [])];
    const translations = fields.filter(f => this.textFields.includes(f)).flatMap(f => [`${f}_ar`, `${f}_en`, `${f}_fr`]);
    return [...new Set([...fields, ...translations])].map(f => `<option value="${SariUtils.escapeHtml(f)}">`).join('');
  },
  schemaColsOptions() { return (this._schemaDraft?.columns || []).map(f => `<option value="${SariUtils.escapeHtml(f)}">`).join(''); },
  schemaCodesOptions() { return (this._documentCodes || []).map(d => `<option value="${SariUtils.escapeHtml(d.code)}" label="${SariUtils.escapeHtml(`${d.code} — ${d.mask || ''}${d.example ? ' (' + d.example + ')' : ''}`)}">`).join(''); },
  refreshSchemaDatalists() {
    const fields = document.getElementById('bulk-schema-fields'), cols = document.getElementById('bulk-schema-cols');
    if (fields) fields.innerHTML = this.schemaFieldsOptions();
    if (cols) cols.innerHTML = this.schemaColsOptions();
  },

  schemaExampleHtml() {
    const store = this._schemaDraft?.recordType || '', builtin = this.builtins.find(b => b.recordType === store);
    const example = this.examples[builtin?.id] || this.examples[store];
    const cols = (this._schemaDraft?.columns?.length ? this._schemaDraft.columns : (builtin?.columns || this.fieldCatalog[store] || []));
    const header = cols.join(';');
    const row = example?.row || cols.map(() => '…').join(';');
    const prefix = String(document.getElementById('bulk-schema-prefix')?.value || '').trim().toUpperCase();
    const matchingCodes = (this._documentCodes || []).filter(d => !prefix || String(d.code).toUpperCase().startsWith(prefix)).slice(0, 5);
    const codesHtml = matchingCodes.length ? matchingCodes.map(d => `<span class="bulk-schema-code-chip font-mono-tech">${SariUtils.escapeHtml(d.code)} <small>· ${SariUtils.escapeHtml(d.mask || '')} · ${i18n.t('bulkExampleAbbrev', 'ex.')} ${SariUtils.escapeHtml(d.example || '—')}</small></span>`).join('') : `<span class="text-xs text-slate-400">—</span>`;
    return `<b>${i18n.t('bulkExample', 'Exemple d’utilisation')}</b> <span class="font-mono-tech text-xs">(${SariUtils.escapeHtml(this.storeLabels[store] || store)} / ${SariUtils.escapeHtml(store)})</span><pre class="bulk-schema-example-pre">${SariUtils.escapeHtml(example?.header || header)}\n${SariUtils.escapeHtml(row)}</pre><b>${i18n.t('bulkExistingCodes', 'Codes existants')}</b><div class="flex flex-wrap gap-1.5 mt-1.5">${codesHtml}</div>`;
  },

  schemaTypeChanged(input) {
    const root = document.getElementById('bulk-schema-root');
    if (!root || !this._schemaDraft) return;
    const options = [...(root.querySelector('#bulk-schema-types')?.options || [])];
    const matched = options.find(o => o.value === input.value);
    const store = (matched?.dataset?.code || input.value || '').trim();
    this._schemaDraft.recordType = store;
    const fieldsList = root.querySelector('#bulk-schema-fields');
    if (fieldsList) fieldsList.innerHTML = this.schemaFieldsOptions();
    const docType = root.querySelector('#bulk-schema-doctype');
    if (docType) docType.disabled = !['orders', 'purchaseDocuments'].includes(store);
    const example = root.querySelector('#bulk-schema-example');
    if (example) example.innerHTML = this.schemaExampleHtml();
  },

  schemaPrefixChanged(input) {
    const root = document.getElementById('bulk-schema-root');
    if (!root) return;
    const help = root.querySelector('#bulk-schema-prefix-help');
    const example = root.querySelector('#bulk-schema-example');
    if (example) example.innerHTML = this.schemaExampleHtml();
    if (!help) return;
    const code = String(input.value || '').trim().toUpperCase();
    const def = (this._documentCodes || []).find(d => String(d.code).toUpperCase() === code);
    help.textContent = def ? `${i18n.t('bulkExistingCodes', 'Codes existants')} : ${def.code} — ${def.mask || ''}${def.example ? ' (' + def.example + ')' : ''}` : code ? `${code} : ${i18n.t('bulkCodeNotConfigured', 'code absent des types configurés')} (${i18n.t('bulkDocCodesSettings', 'Paramètres → Types & Numérotation')})` : i18n.t('bulkCodePrefixHelp', 'Codes existants du système : le masque configuré sera suivi.');
  },

  validateSchemaForm() {
    const root = document.getElementById('bulk-schema-root');
    const errors = [];
    const val = id => String(root?.querySelector(`#${id}`)?.value || '').trim();
    if (!val('bulk-schema-name')) errors.push(`<b>${i18n.t('bulkSchemaName', 'Nom du schéma')}</b> — ${i18n.t('bulkNameRequired', 'nom requis')}`);
    const store = this._schemaDraft?.recordType || '';
    if (!store || !/^[a-zA-Z0-9_-]+$/.test(store)) errors.push(`${i18n.t('bulkTypeInvalid', 'Type d’enregistrement invalide')}`);
    const cols = this._schemaDraft?.columns || [];
    if (!cols.length) errors.push(i18n.t('bulkColumns', 'Colonnes du schéma') + ' : ' + i18n.t('bulkAtLeastOneColumn', 'au moins une colonne requise'));
    const badRequired = (this._schemaDraft.required || []).filter(c => !cols.includes(c));
    if (badRequired.length) errors.push(`${i18n.t('bulkRequiredColumns', 'Colonnes obligatoires')} ${i18n.t('bulkOutsideSchema', 'hors schéma :')} ${SariUtils.escapeHtml(badRequired.join(', '))}`);
    const badNumeric = (this._schemaDraft.numeric || []).filter(c => !cols.includes(c));
    if (badNumeric.length) errors.push(`${i18n.t('bulkNumericColumns', 'Colonnes numériques')} ${i18n.t('bulkOutsideSchema', 'hors schéma :')} ${SariUtils.escapeHtml(badNumeric.join(', '))}`);
    const unique = val('bulk-schema-unique');
    if (unique && !cols.includes(unique)) errors.push(`${i18n.t('bulkUniqueColumn', 'Colonne unique')} « ${SariUtils.escapeHtml(unique)} » ${i18n.t('bulkUniqueAbsent', 'absente des colonnes')}`);
    const defaultsRaw = String(root?.querySelector('#bulk-schema-defaults')?.value || '').trim();
    if (defaultsRaw) { try { const parsed = JSON.parse(defaultsRaw); if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) errors.push(i18n.t('bulkDefaults', 'Valeurs par défaut') + ' : ' + i18n.t('bulkInvalidJson', 'JSON invalide') + ' (' + i18n.t('bulkJsonObjectExpected', 'objet attendu') + ')'); } catch (e) { errors.push(`${i18n.t('bulkInvalidJson', 'JSON invalide')} : ${SariUtils.escapeHtml(e.message)}`); } }
    return errors;
  },

  async saveSchemaProfile(event) {
    event?.preventDefault();
    const root = document.getElementById('bulk-schema-root');
    const errors = this.validateSchemaForm();
    const box = root?.querySelector('#bulk-schema-errors');
    if (errors.length) {
      if (box) { box.style.display = ''; box.innerHTML = `<b>${i18n.t('bulkFormErrors', 'Veuillez corriger :')}</b><ul>${errors.map(e => `<li>${e}</li>`).join('')}</ul>`; }
      return;
    }
    const val = id => String(root.querySelector(`#${id}`)?.value || '').trim();
    let defaults = {};
    if (val('bulk-schema-defaults')) { try { defaults = JSON.parse(val('bulk-schema-defaults')); } catch (_) {} }
    const profile = {
      id: this._schemaDraft.id || `import-${crypto.randomUUID()}`,
      name: val('bulk-schema-name'), recordType: this._schemaDraft.recordType,
      documentType: val('bulk-schema-doctype') || undefined,
      codePrefix: val('bulk-schema-prefix').toUpperCase(),
      codeColumn: 'referenceCode',
      uniqueColumn: val('bulk-schema-unique'),
      columns: [...this._schemaDraft.columns], requiredColumns: [...this._schemaDraft.required],
      numericColumns: [...this._schemaDraft.numeric], defaults
    };
    if (profile.recordType === 'productLots') profile.codeColumn = 'lotNumber';
    await sariDB.save('importProfiles', profile);
    this.state.profile = profile;
    this.closeSchema();
    app.showToast(i18n.t('bulkSchemaSaved', 'Schéma d’import enregistré.'), 'success');
    this.render();
  },

  async editProfile() {
    const old = this.state.profile || {};
    this._documentCodes = await sariDB.getAll('documentCodes').catch(() => []);
    this._schemaDraft = {
      id: old.id || '', recordType: old.recordType || 'products',
      columns: [...(old.columns || [])],
      required: [...(old.requiredColumns || [])],
      numeric: [...(old.numericColumns || [])]
    };
    if (!this._schemaDraft.columns.length) { const builtin = this.builtins.find(b => b.recordType === this._schemaDraft.recordType); this._schemaDraft.columns = [...(builtin?.columns || this.fieldCatalog[this._schemaDraft.recordType] || ['name'])]; }
    const t = (key, fallback) => i18n.t(key, fallback);
    const typeOptions = Object.entries(this.storeLabels).map(([store, label]) => `<option value="${SariUtils.escapeHtml(label)}" data-code="${store}">`).join('') + (old.recordType && !this.storeLabels[old.recordType] ? `<option value="${SariUtils.escapeHtml(old.recordType)}" data-code="${SariUtils.escapeHtml(old.recordType)}">` : '');
    const typeLabel = this.storeLabels[this._schemaDraft.recordType] || this._schemaDraft.recordType;
    const docTypeOptions = ['', 'invoice', 'quote', 'purchase_order', 'delivery_note', 'route_invoice', 'purchase_invoice', 'purchase_quote', 'goods_receipt'].map(v => `<option value="${v}" ${v === (old.documentType || '') ? 'selected' : ''}>${v || t('bulkNoDocumentType', '(aucun — selon le fichier)')}</option>`).join('');
    const chipEditor = (kind, labelKey, fallback, listId, helpKey, helpFallback) => `<label class="doc-label">${t(labelKey, fallback)}<span id="bulk-schema-${kind}-chips" class="multi-tags">${this.schemaChipsHtml(kind)}</span><input id="bulk-schema-${kind}-input" class="doc-input" list="${listId}" placeholder="${t('bulkAddColumn', 'Ajouter…')}" onkeydown="if(event.key==='Enter'||event.key===','){event.preventDefault();BulkImportModule.addSchemaChip('${kind}',this);}" onblur="BulkImportModule.addSchemaChip('${kind}',this)">${helpKey ? `<small>${t(helpKey, helpFallback)}</small>` : ''}</label>`;
    const root = document.createElement('div');
    root.id = 'bulk-schema-root';
    root.innerHTML = `<div class="bulk-schema-backdrop" role="dialog" aria-modal="true"><form class="bulk-schema-panel sari-grid-pattern" id="bulk-schema-form"><header class="bulk-schema-head"><span class="bulk-schema-icon"><i data-lucide="sliders-horizontal"></i></span><div><h3>${old.id ? t('bulkEditSchema', 'Modifier le schéma') : t('bulkNewSchema', 'Nouveau schéma')}</h3><p>${t('bulkSchemaSubtitle', 'Type de pièce, colonnes, validations et exemples.')}</p></div><button type="button" class="bulk-schema-close" onclick="BulkImportModule.closeSchema()" aria-label="${t('close', 'Fermer')}"><i data-lucide="x"></i></button></header><div class="bulk-schema-body"><div id="bulk-schema-errors" class="bulk-schema-errors" style="display:none"></div><div class="bulk-schema-grid"><label class="doc-label">${t('bulkSchemaName', 'Nom du schéma')} *<input id="bulk-schema-name" class="doc-input" value="${SariUtils.escapeHtml(old.name || '')}" placeholder="${t('bulkSchemaName', 'Nom du schéma')}…"></label><label class="doc-label">${t('bulkRecordType', 'Type d’enregistrement')} *<input id="bulk-schema-type" class="doc-input" list="bulk-schema-types" value="${SariUtils.escapeHtml(typeLabel)}" oninput="BulkImportModule.schemaTypeChanged(this)" autocomplete="off"><small>${t('bulkRecordTypeHelp', 'Choisissez parmi tous les types du système (saisie libre acceptée).')}</small></label><label class="doc-label">${t('bulkDocumentType', 'Type de document (ventes/achats)')}<select id="bulk-schema-doctype" class="doc-input" ${['orders', 'purchaseDocuments'].includes(this._schemaDraft.recordType) ? '' : 'disabled'}>${docTypeOptions}</select></label><label class="doc-label">${t('bulkCodePrefix', 'Préfixe de code')}<input id="bulk-schema-prefix" class="doc-input font-mono-tech" list="bulk-schema-codes" value="${SariUtils.escapeHtml(old.codePrefix || '')}" placeholder="FAV" oninput="BulkImportModule.schemaPrefixChanged(this)" autocomplete="off"><small id="bulk-schema-prefix-help">${t('bulkCodePrefixHelp', 'Codes existants du système : le masque configuré sera suivi.')}</small></label><label class="doc-label">${t('bulkUniqueColumn', 'Colonne unique (anti-doublon)')}<input id="bulk-schema-unique" class="doc-input font-mono-tech" list="bulk-schema-cols" value="${SariUtils.escapeHtml(old.uniqueColumn || '')}" placeholder="sku" autocomplete="off"></label></div><datalist id="bulk-schema-types">${typeOptions}</datalist><datalist id="bulk-schema-fields">${this.schemaFieldsOptions()}</datalist><datalist id="bulk-schema-cols">${this.schemaColsOptions()}</datalist><datalist id="bulk-schema-codes">${this.schemaCodesOptions()}</datalist>${chipEditor('columns', 'bulkColumns', 'Colonnes du schéma', 'bulk-schema-fields', 'bulkColumnsHelp', 'Ajoutez les colonnes du type sélectionné.')}${chipEditor('required', 'bulkRequiredColumns', 'Colonnes obligatoires', 'bulk-schema-cols')}${chipEditor('numeric', 'bulkNumericColumns', 'Colonnes numériques', 'bulk-schema-cols')}<label class="doc-label">${t('bulkDefaults', 'Valeurs par défaut (JSON)')}<textarea id="bulk-schema-defaults" class="doc-input font-mono-tech" rows="2" placeholder='{"status":"draft","currency":"DZD"}'>${SariUtils.escapeHtml(old.defaults && Object.keys(old.defaults).length ? JSON.stringify(old.defaults) : '')}</textarea></label><div id="bulk-schema-example" class="bulk-schema-example">${this.schemaExampleHtml()}</div></div><footer class="bulk-schema-foot"><button type="button" class="sari-btn" onclick="BulkImportModule.closeSchema()">${t('cancel', 'Annuler')}</button><button type="submit" class="sari-btn bg-sari-blue text-white"><i data-lucide="save"></i>${t('save', 'Enregistrer')}</button></footer></form></div>`;
    document.body.appendChild(root);
    if (typeof lucide !== 'undefined') lucide.createIcons();
    root.querySelector('#bulk-schema-form').addEventListener('submit', event => this.saveSchemaProfile(event));
    root.querySelector('.bulk-schema-backdrop').addEventListener('mousedown', event => { if (event.target === event.currentTarget) this.closeSchema(); });
    const typeInput = root.querySelector('#bulk-schema-type');
    if (typeInput) this.schemaTypeChanged(typeInput);
    setTimeout(() => root.querySelector('#bulk-schema-name')?.focus(), 50);
  }
};
window.BulkImportModule = BulkImportModule;

export {};
