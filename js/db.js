/**
 * SARI Système - IndexedDB Database Engine & Demo Dataset
 * Implements complete schema for Products, Warehouses, Suppliers, Shipments,
 * Tenders, Customers, Sales/Orders, Notifications, Settings, AuditLogs, and SyncQueue.
 */

class SariDB {
  // Previous schema marker retained for migration diagnostics: version = 21
  // version 24 adds the cnasDeclarationHistory / casnosDeclarationHistory stores
  // (full change history of CNAS/CASNOS declarations — every save/delete appends a snapshot).
  // version 23 adds the companyTypes store (configurable company/legal types).
  // version 22 adds the fiscalYears / fiscalYearReports stores (logical
  // separation of commercial pieces by fiscal year, see docs/fiscal-years.md).
  constructor(dbName = 'SariSystemeDB', version = 24) {
    this.dbName = dbName;
    this.version = version;
    this.db = null;
    this.initPromise = null;
  }

  async init() {
    if (this.db) return this.db;
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, this.version);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        const stores = [
          'products',
          'warehouses',
          'suppliers',
          'shipments',
          'tenders',
          'customers',
          'orders',
          'notifications',
          'settings',
          'auditLogs',
          'syncQueue',
          'checklistItems',
          'checklistTemplates',
          'documents',
          'employees',
          'missions',
          'jobPostings',
          'candidates',
          'tasks',
          'taskStages',
          'roles',
          'documentTemplates',
          'vatRates',
          'documentCodes',
          'sequenceCounters',
          'conversations',
          'messages',
          'careerRecords',
          'purchaseDocuments',
          'documentLinks',
          'paymentMethods',
          'banks',
          'bankAccounts',
          'coupons',
          'referrals',
          'taxRecords',
          'g50Payments',
          'attendance',
          'performanceRecords',
          'salaryHistory',
          'taskHistory',
          'clientTypes', 'supplierTypes', 'bankTypes', 'companyTypes', 'countries', 'productCategories',
          'salesStages', 'productLots', 'stockMovements', 'inventoryCounts',
          'importProfiles', 'apiTokens', 'apiEndpoints', 'logisticsStatuses', 'incoterms', 'paymentTransactions', 'reportAnnotations',
          'entityTranslations', 'translationTexts', 'gedCategories', 'gedModules', 'gedTags', 'gedTypes', 'configurableOptions', 'userProfiles', 'recordSequences', 'barcodeLabelSettings',
          'cnasDeclarations', 'cnasPayments', 'cnasDeclarationHistory', 'casnosDeclarations', 'casnosPayments', 'casnosDeclarationHistory', 'shareholders', 'shareholderHistory', 'companyRegisters', 'socialAccounts', 'companyMinutes', 'tradeRegisters', 'tradeRegisterHistory', 'commerceRequests', 'payslips',
          'leaveTypes', 'publicHolidays', 'leaveRequests', 'workedHolidays', 'paymentTypes', 'employmentContracts', 'ruleAcceptances', 'conflictDeclarations', 'workRules', 'occasionalWorkers', 'workerAssignments', 'onboardingStates', 'positionFunctions', 'workCertificates', 'certificateTemplates', 'contractTemplates', 'conflictDeclarationTemplates', 'jobPositions',
          'fiscalYears', 'fiscalYearReports'
        ];

        stores.forEach((storeName) => {
          if (!db.objectStoreNames.contains(storeName)) {
            const store = db.createObjectStore(storeName, { keyPath: 'id' });
            if (storeName === 'products') {
              store.createIndex('category', 'category', { unique: false });
              store.createIndex('warehouseId', 'warehouseId', { unique: false });
              store.createIndex('lotNumber', 'lotNumber', { unique: false });
              store.createIndex('sku', 'sku', { unique: true });
            } else if (storeName === 'tenders') {
              store.createIndex('status', 'status', { unique: false });
            } else if (storeName === 'shipments') {
              store.createIndex('status', 'status', { unique: false });
            } else if (storeName === 'orders') {
              store.createIndex('customerId', 'customerId', { unique: false });
            } else if (storeName === 'checklistItems') {
              store.createIndex('tenderId', 'tenderId', { unique: false });
              store.createIndex('status', 'status', { unique: false });
            } else if (storeName === 'documents') {
              store.createIndex('name', 'name', { unique: false });
            } else if (storeName === 'missions') {
              store.createIndex('employeeId', 'employeeId', { unique: false });
            } else if (storeName === 'candidates') {
              store.createIndex('jobPostingId', 'jobPostingId', { unique: false });
            } else if (storeName === 'tasks') {
              store.createIndex('assigneeId', 'assigneeId', { unique: false });
              store.createIndex('stageId', 'stageId', { unique: false });
            } else if (storeName === 'messages') {
              store.createIndex('conversationId', 'conversationId', { unique: false });
            } else if (storeName === 'careerRecords' || storeName === 'attendance' || storeName === 'performanceRecords' || storeName === 'salaryHistory') {
              store.createIndex('employeeId', 'employeeId', { unique: false });
            } else if (storeName === 'taskHistory') {
              store.createIndex('taskId', 'taskId', { unique: false });
            } else if (storeName === 'paymentTransactions') {
              store.createIndex('partnerId','partnerId',{unique:false});
            } else if (storeName === 'entityTranslations') {
              store.createIndex('entityKey','entityKey',{unique:false});
            } else if (storeName === 'translationTexts') {
              store.createIndex('scope','scope',{unique:false});store.createIndex('language','language',{unique:false});
            } else if (storeName === 'configurableOptions') {
              store.createIndex('listKey','listKey',{unique:false});
            } else if (storeName === 'productLots' || storeName === 'stockMovements') {
              store.createIndex('productId', 'productId', { unique: false });
            } else if (storeName === 'inventoryCounts') {
              store.createIndex('warehouseId', 'warehouseId', { unique: false });
            } else if (storeName === 'purchaseDocuments') {
              store.createIndex('supplierId', 'supplierId', { unique: false });
              store.createIndex('documentType', 'documentType', { unique: false });
            } else if (storeName === 'payslips') {
              store.createIndex('employeeId', 'employeeId', { unique: false });
              store.createIndex('period', 'period', { unique: false });
            } else if (storeName === 'leaveRequests' || storeName === 'ruleAcceptances' || storeName === 'conflictDeclarations' || storeName === 'onboardingStates' || storeName === 'employmentContracts') {
              store.createIndex('employeeId', 'employeeId', { unique: false });
            } else if (storeName === 'workedHolidays') {
              store.createIndex('employeeId', 'employeeId', { unique: false });
              store.createIndex('holidayId', 'holidayId', { unique: false });
            } else if (storeName === 'positionFunctions' || storeName === 'workCertificates') {
              store.createIndex(storeName === 'positionFunctions' ? 'position' : 'employeeId', storeName === 'positionFunctions' ? 'position' : 'employeeId', { unique: false });
            } else if (storeName === 'workerAssignments') {
              store.createIndex('workerId', 'workerId', { unique: false });
            } else if (storeName === 'cnasPayments' || storeName === 'casnosPayments') {
              store.createIndex('declarationId', 'declarationId', { unique: false });
            } else if (storeName === 'casnosDeclarations') {
              store.createIndex('shareholderId', 'shareholderId', { unique: false });
              store.createIndex('period', 'period', { unique: false });
            } else if (storeName === 'cnasDeclarations') {
              store.createIndex('period', 'period', { unique: false });
            } else if (storeName === 'shareholderHistory') {
              store.createIndex('shareholderId', 'shareholderId', { unique: false });
            } else if (storeName === 'tradeRegisterHistory') {
              store.createIndex('tradeRegisterId', 'tradeRegisterId', { unique: false });
            } else if (storeName === 'companyMinutes') {
              store.createIndex('meetingDate', 'meetingDate', { unique: false });
              store.createIndex('scope', 'scope', { unique: false });
            } else if (storeName === 'documentLinks') {
              store.createIndex('sourceId', 'sourceId', { unique: false });
              store.createIndex('targetId', 'targetId', { unique: false });
            }
          }
        });

        // v22: fiscal-year index on pre-existing commercial stores.
        try {
          const upgradeTx = event.target.transaction;
          for (const existingStore of ['orders', 'purchaseDocuments']) {
            if (db.objectStoreNames.contains(existingStore)) {
              const existingObjectStore = upgradeTx.objectStore(existingStore);
              if (!existingObjectStore.indexNames.contains('fiscalYearId')) existingObjectStore.createIndex('fiscalYearId', 'fiscalYearId', { unique: false });
            }
          }
        } catch (error) {
          console.warn('[SariDB] fiscalYearId index creation skipped:', error);
        }
      };

      request.onsuccess = async (event) => {
        this.db = event.target.result;
        // Check if database is empty -> seed demo dataset
        const productsCount = await this.count('products');
        if (productsCount === 0) {
          console.log('[SariDB] Empty IndexedDB detected. Seeding Algerian demo dataset...');
          await this.seedDemoData();
        }
        const templateCount = await this.count('checklistTemplates');
        if (templateCount === 0) await this.seedFeatureData();
        const vatCount = await this.count('vatRates');
        if (vatCount === 0) await this.seedEnterpriseData();
        const paymentCount = await this.count('paymentMethods');
        if (paymentCount === 0) await this.seedBusinessData();
        const masterCount = await this.count('clientTypes');
        if (masterCount === 0) await this.seedConfigurationData();
        else if (await this.count('logisticsStatuses') === 0) await this.seedConfigurationData();
        if (await this.count('companyTypes') === 0) await this.seedCompanyTypes();
        if (await this.count('countries') < 200 && globalThis.SARI_COUNTRIES) for (const country of globalThis.SARI_COUNTRIES) await this.save('countries',country);
        if (await this.count('paymentTransactions') === 0) await this.seedPaymentTransactions();
        if (!await this.getById('orders','order-multipage-sample')) await this.seedMultiPageInvoice();
        if (!await this.getById('documentTemplates','tpl-ready-html') && globalThis.TemplateEngine) await this.save('documentTemplates',{id:'tpl-ready-html',name:'HTML Professionnel',type:'all',paperFormat:'A4',accent:'#009CC5',layout:'html',templateMode:'html',htmlContent:TemplateEngine.defaultHtml(),versions:[]});if (!await this.getById('documentTemplates','tpl-ready-vat') && globalThis.TemplateEngine) await this.save('documentTemplates',{id:'tpl-ready-vat',name:'Facture TVA par article',type:'invoice',paperFormat:'A4',accent:'#009CC5',layout:'html',templateMode:'html',htmlContent:'<div style="font-family:Arial;padding:12mm"><header class="document-print-header" style="display:flex;justify-content:space-between;border-bottom:3px solid #009CC5"><div><h1>{{company.name}}</h1><p>{{company.address}}</p></div><div style="text-align:right"><h2>{{document.title}}</h2><b>{{document.reference}}</b><p>{{document.date}}</p></div></header><section style="padding:12px;background:#f8fafc;margin:18px 0"><h3>{{partner.name}}</h3><p>{{partner.details}}</p></section><h3 style="font-size:13px;margin:12px 0 6px">Détail des lignes (TVA par article)</h3>{{lineItemsVatTable}}<div style="display:flex;justify-content:space-between;margin-top:18px"><div style="width:52%"><h3 style="font-size:12px">Ventilation TVA</h3>{{vatBreakdownTable}}</div><div style="width:42%">{{totalsTable}}</div></div><p>{{amountInWords}}</p><footer style="display:flex;justify-content:space-between;margin-top:24px"><div>{{verificationUrl}}</div><div>{{document.barcode}}</div><div>{{document.qr}}</div></footer></div>',versions:[]});
        if (await this.count('gedCategories') === 0 || await this.count('gedTypes') === 0 || !await this.getById('configurableOptions','documentStatus-quoted')) await this.seedTranslationData();
        await this.seedTranslationTexts();
        if(!await this.getById('barcodeLabelSettings','default'))await this.save('barcodeLabelSettings',{id:'default',name:'Étiquette produit standard',showProductName:true,showSku:true,showCategory:true,showLot:true,showExpiry:true,showCertification:true,showWarehouse:true,showPrice:true,showOrigin:true,showBarcode:true,showQr:true,includeHash:true,qrPattern:'http://sari-systeme.com/verification/{code}/{hash}',updatedAt:new Date().toISOString()});else{const bc=await this.getById('barcodeLabelSettings','default');if(!bc.qrPattern){bc.qrPattern='http://sari-systeme.com/verification/{code}/{hash}';await this.rawPut('barcodeLabelSettings',bc);}}
        await this.ensureSariReferencePrefixes();
        // (fiscal years are ensured after enhancement seeders, before reference backfill)
        await this.ensureTemplateTranslations();
        await this.ensureEnhancement222Data();
        await this.ensureEnhancement300Data();
        await this.backfillNumericIdsAndReferences();
        resolve(this.db);
      };

      request.onerror = (event) => {
        console.error('[SariDB] IndexedDB initialization error:', event.target.error);
        reject(event.target.error);
      };
    });

    return this.initPromise;
  }

  async rawGetAll(storeName){return new Promise((resolve,reject)=>{const request=this.db.transaction([storeName],'readonly').objectStore(storeName).getAll();request.onsuccess=()=>resolve(request.result||[]);request.onerror=()=>reject(request.error);});}
  async rawPut(storeName,data){return new Promise((resolve,reject)=>{const request=this.db.transaction([storeName],'readwrite').objectStore(storeName).put(data);request.onsuccess=()=>resolve(data);request.onerror=()=>reject(request.error);});}
  referenceOrderStores(){return new Set(['products','suppliers','banks','bankAccounts','customers','shipments','tenders','orders','purchaseDocuments','jobPostings','employees','missions','documentTemplates','taxRecords','stockMovements','inventoryCounts','paymentTransactions','cnasDeclarations','casnosDeclarations','shareholders','companyRegisters','socialAccounts','companyMinutes','tradeRegisters','commerceRequests','payslips','leaveRequests','employmentContracts','occasionalWorkers']);}
  usesReferenceOrder(storeName){return this.referenceOrderStores().has(storeName);}
  async resequenceReferenceStore(storeName,movingRecord=null,requestedOrder=null){if(!this.usesReferenceOrder(storeName))return movingRecord;const rows=await this.rawGetAll(storeName),moving=movingRecord||null,ordered=moving?window.SariCore.ordering.resequenceRecords(rows,moving,requestedOrder):window.SariCore.ordering.stableOrder(rows).map((row,index)=>({...row,order:index+1}));for(const row of ordered){const previous=rows.find(item=>item.id===row.id);await this.applyDerivedReference(storeName,row);if(!moving||row.id!==moving.id){if(!previous||previous.order!==row.order||previous.referenceCode!==row.referenceCode){await this.rawPut(storeName,row);if(window.dbAdapter?.currentDriver!=='indexeddb'&&window.dbAdapter?.driverConfig?.serverManaged){try{await window.syncController?.enqueueExternalOnly(storeName,'save',row);}catch(error){console.warn('[SariDB] enqueueExternalOnly(resequence) failed',storeName,error);}}}}}return moving?ordered.find(row=>row.id===moving.id):null;}
  async nextNumericId(storeName){return new Promise((resolve,reject)=>{const tx=this.db.transaction(['recordSequences'],'readwrite'),store=tx.objectStore('recordSequences'),get=store.get(storeName);get.onsuccess=()=>{const value=Number(get.result?.value||0)+1;store.put({id:storeName,value,updatedAt:new Date().toISOString()});resolve(value);};get.onerror=()=>reject(get.error);});}
  async referenceDefinition(storeName,record){let code='',context={recordId:record.numericId};if(storeName==='products'){code='PRO';const category=record.category?await this.getById('productCategories',record.category):null;context.subType=category?.code||'01';context.categoryNumericId=category?.numericId??'';context.categoryCode=category?.code||context.subType;}else if(storeName==='suppliers'){code='FOU';context.subType=['international','manufacturer'].includes(record.type)?'04':record.type==='local'?'02':'03';}else if(storeName==='banks'){code='BAN';context.subType='01';}else if(storeName==='bankAccounts'){code='BAN';const bankType=record.accountType?await this.getById('bankTypes',record.accountType):null;context.subType=bankType?.code||({bank:'01',cash:'02',online:'03'}[record.accountType]||'01');}else if(storeName==='customers'){code='CLI';context.subType=['public_hospital','government'].includes(record.type)?'01':['private_clinic','pharmacy'].includes(record.type)?'02':'03';}else if(storeName==='shipments'){code=record.type==='export'?'EXP':'IMP';context.country=record.partnerCountryCode||'DZA';}else if(storeName==='tenders'){code='CON';context.date=record.submissionDeadline;}else if(storeName==='orders'){code=({invoice:'FAV',quote:'DVV',purchase_order:'BCV',delivery_note:'LIV',route_invoice:'FAR'})[record.documentType]||'FAV';context.date=record.documentDate||record.createdAt;const customer=record.customerId?await this.getById('customers',record.customerId):null;context.customerNumericId=customer?.numericId??'';context.customerRef=customer?.referenceCode||'';context.customerCode=customer?.referenceCode||'';const orderWarehouse=record.warehouseId?await this.getById('warehouses',record.warehouseId):null;context.warehouseNumericId=orderWarehouse?.numericId??'';context.warehouseCode=orderWarehouse?.code||orderWarehouse?.id||'';}else if(storeName==='purchaseDocuments'){code=({purchase_invoice:'FAC',purchase_quote:'DVA',goods_receipt:'REC',purchase_order:'BCA'})[record.documentType]||'FAC';context.date=record.documentDate||record.createdAt;const supplier=record.supplierId?await this.getById('suppliers',record.supplierId):null;context.supplierNumericId=supplier?.numericId??'';context.supplierRef=supplier?.referenceCode||'';context.supplierCode=supplier?.referenceCode||'';const purchaseWarehouse=record.warehouseId?await this.getById('warehouses',record.warehouseId):null;context.warehouseNumericId=purchaseWarehouse?.numericId??'';context.warehouseCode=purchaseWarehouse?.code||purchaseWarehouse?.id||'';}else if(storeName==='jobPostings'){code='JOB';context.date=record.publishedAt||record.createdAt;}else if(storeName==='employees'){code='EMP';context.date=record.hireDate;}else if(storeName==='missions'){code='MIS';context.date=record.startDate;}else if(storeName==='documentTemplates'){code='TEM';context.templateType=({invoice:'FAV',quote:'DVV',purchase_order:'BCA',delivery_note:'LIV'})[record.type]||'DOC';}else if(storeName==='taxRecords'){code=record.type==='G50'?'G50':record.type==='IBS'?'FIS':'RAP';context.date=String(record.period||'').length===7?record.period+'-01':undefined;}else if(storeName==='stockMovements')code=record.type==='out'?'STS':'STE';else if(storeName==='inventoryCounts')code='INV';else if(storeName==='productLots'){code='LOT';context.date=record.manufacturingDate||record.createdAt;const product=record.productId?await this.getById('products',record.productId):null;const category=product?.category?await this.getById('productCategories',product.category):null;context.subType=category?.code||'01';context.productCode=product?.sku||product?.referenceCode||'';context.productRef=product?.referenceCode||'';context.productNumericId=product?.numericId||'';context.categoryNumericId=category?.numericId??'';context.categoryCode=category?.code||context.subType;const lotWarehouse=record.warehouseId?await this.getById('warehouses',record.warehouseId):null;context.warehouseNumericId=lotWarehouse?.numericId??'';context.warehouseCode=lotWarehouse?.code||lotWarehouse?.id||'';}else if(storeName==='paymentTransactions')code=record.direction==='out'?'CHA':'REV';else if(storeName==='cnasDeclarations'){code='CNS';context.date=record.filingDate||record.createdAt;}else if(storeName==='cnasPayments'){code='CNP';context.date=record.paymentDate||record.createdAt;const declaration=record.declarationId?await this.getById('cnasDeclarations',record.declarationId):null;context.declarationRef=declaration?.referenceCode||'';context.declarationNumericId=declaration?.numericId??'';}else if(storeName==='casnosDeclarations'){code='CSN';context.date=record.filingDate||record.createdAt;}else if(storeName==='casnosPayments'){code='CSP';context.date=record.paymentDate||record.createdAt;const declaration=record.declarationId?await this.getById('casnosDeclarations',record.declarationId):null;context.declarationRef=declaration?.referenceCode||'';context.declarationNumericId=declaration?.numericId??'';}else if(storeName==='shareholders')code='ACT';else if(storeName==='companyRegisters')code='RGC';else if(storeName==='socialAccounts'){code='SOC';context.date=`${record.fiscalYear||new Date().getFullYear()}-01-01`;}else if(storeName==='companyMinutes'){code='PVE';context.date=record.meetingDate;}else if(storeName==='tradeRegisters')code='REG';else if(storeName==='commerceRequests'){code='REQ';context.date=record.submissionDate||record.createdAt;}else if(storeName==='payslips'){code='PAY';context.date=record.paymentDate||(`${record.period||''}-01`);const paymentType=record.paymentTypeId?await this.getById('paymentTypes',record.paymentTypeId):null;context.paymentType=paymentType?(window.SariCore?.leave?.paymentTypeCode?.(paymentType.cycle)||String(paymentType.cycle||'monthly').slice(0,2).toUpperCase()):'MO';const employee=record.employeeId?await this.getById('employees',record.employeeId):null;context.employeeSequence=String(employee?.numericId||record.numericId||0).padStart(5,'0');context.employeeNumericId=employee?.numericId??'';context.employeeRef=employee?.referenceCode||'';}else if(storeName==='leaveRequests'){code='CONG';context.date=record.startDate;}else if(storeName==='employmentContracts'){code='CTT';context.date=record.startDate;}else if(storeName==='occasionalWorkers'){code='OCC';context.date=record.hireDate||record.createdAt;}return code?{code,context}:null;}
  async applyDerivedReference(storeName,record){if(!record.numericId||!globalThis.ReferenceCodeManager)return record;if(storeName==='productLots'&&record.referenceCode&&record.lotNumber===record.referenceCode)return record;const definition=await this.referenceDefinition(storeName,record);if(!definition)return record;const mask=await this.getById('documentCodes',definition.code),sequence=Number(record.fiscalSequence)>0?Number(record.fiscalSequence):(record.documentType==='route_invoice'?(Number(record.farOrder)||Number(record.numericId)):(Number(record.order)||Number(record.numericId)));if(mask)record.referenceCode=ReferenceCodeManager.render(mask,sequence,{...definition.context,fiscalYearCode:record.fiscalYearCode||definition.context.fiscalYearCode,recordId:record.numericId,order:sequence});if(storeName==='products'&&record.skuAuto&&record.referenceCode)record.sku=record.referenceCode;return record;}
  async ensureTemplateTranslations(){const presets={'doc-tpl-classic':{fr:'SARI Classique',ar:'ساري كلاسيكي',en:'SARI Classic'},'doc-tpl-clinical':{fr:'SARI Clinique',ar:'ساري طبي',en:'SARI Clinical'},'tpl-ready-modern':{fr:'Médical moderne',ar:'طبي عصري',en:'Modern Medical'},'tpl-ready-compact':{fr:'Institution compact',ar:'مؤسسة مختصرة',en:'Compact Institution'},'tpl-ready-letter':{fr:'International Letter',ar:'دولي Letter',en:'International Letter'},'tpl-ready-html':{fr:'HTML Professionnel',ar:'HTML احترافي',en:'Professional HTML'},'tpl-ready-vat':{fr:'Facture TVA par article',ar:'فاتورة بالضريبة لكل صنف',en:'Per-Item VAT Invoice'}};for(const template of await this.getAll('documentTemplates')){if(!template.nameI18n)template.nameI18n=presets[template.id]||{fr:template.name,ar:template.name,en:template.name};await this.rawPut('documentTemplates',template);}}
  async ensureEnhancement222Data(){
    const purchaseStages=[
      {id:'purchaseStage-quote',listKey:'purchaseStage',value:'quote',name:{fr:'Devis',ar:'عرض سعر',en:'Quote'},color:'#64748B',order:1,isActive:true},
      {id:'purchaseStage-order',listKey:'purchaseStage',value:'order',name:{fr:'Commande',ar:'طلبية',en:'Order'},color:'#EBB51A',order:2,isActive:true},
      {id:'purchaseStage-receipt',listKey:'purchaseStage',value:'receipt',name:{fr:'Réception',ar:'استلام',en:'Goods receipt'},color:'#C6DA34',order:3,isActive:true},
      {id:'purchaseStage-invoice',listKey:'purchaseStage',value:'invoice',name:{fr:'Facture',ar:'فاتورة',en:'Invoice'},color:'#009CC5',order:4,isActive:true},
      {id:'purchaseStage-payment',listKey:'purchaseStage',value:'payment',name:{fr:'Paiement',ar:'دفع',en:'Payment'},color:'#8B5CF6',order:5,isActive:true}
    ];
    for(const stage of purchaseStages)if(!await this.getById('configurableOptions',stage.id))await this.save('configurableOptions',stage);
    const currencies=[
      {id:'currency-DZD',listKey:'currency',value:'DZD',code:'DZD',symbol:'DA',name:{fr:'Dinar algérien',ar:'دينار جزائري',en:'Algerian Dinar'},order:1,isActive:true},
      {id:'currency-EUR',listKey:'currency',value:'EUR',code:'EUR',symbol:'€',name:{fr:'Euro',ar:'يورو',en:'Euro'},order:2,isActive:true},
      {id:'currency-USD',listKey:'currency',value:'USD',code:'USD',symbol:'$',name:{fr:'Dollar américain',ar:'دولار أمريكي',en:'US Dollar'},order:3,isActive:true},
      {id:'currency-CNY',listKey:'currency',value:'CNY',code:'CNY',symbol:'¥',name:{fr:'Yuan chinois',ar:'يوان صيني',en:'Chinese Yuan'},order:4,isActive:true}
    ];
    for(const currency of currencies)if(!await this.getById('configurableOptions',currency.id))await this.save('configurableOptions',currency);
    const complianceOptions={
      complianceStatus:[['draft','Brouillon','مسودة','Draft'],['submitted','Déposée','مودعة','Submitted'],['accepted','Acceptée','مقبولة','Accepted'],['paid','Payée','مدفوعة','Paid'],['closed','Clôturée','مغلقة','Closed']],
      casnosPeriodicity:[['quarterly','Trimestrielle','فصلية','Quarterly'],['annual','Annuelle','سنوية','Annual'],['other','Autre périodicité','دورية أخرى','Other periodicity']],
      commerceRequestType:[['register_copy','Copie du registre','نسخة من السجل','Register copy'],['modification','Modification statutaire','تعديل قانوني','Statutory amendment'],['social_accounts','Dépôt des comptes sociaux','إيداع الحسابات الاجتماعية','Social accounts filing'],['authorization','Autorisation commerciale','ترخيص تجاري','Trade authorization']],
      pvType:[['ordinary_general_assembly','Assemblée générale ordinaire','الجمعية العامة العادية','Ordinary General Meeting'],['extraordinary_general_assembly','Assemblée générale extraordinaire','الجمعية العامة غير العادية','Extraordinary General Meeting'],['board_meeting','Conseil d’administration','مجلس الإدارة','Board Meeting'],['shareholder_decision','Décision des associés','قرار الشركاء','Shareholder Decision']],
      shareholderType:[['natural','Personne physique','شخص طبيعي','Natural person'],['legal','Personne morale','شخص معنوي','Legal entity']],
      shareholderFunction:[['president','Président','رئيس','President'],['general_manager','Gérant','مدير عام','General manager'],['administrator','Administrateur','عضو مجلس الإدارة','Administrator'],['associate','Associé','شريك','Associate'],['director','Directeur','مدير','Director'],['secretary','Secrétaire','أمين السر','Secretary'],['treasurer','Trésorier','أمين الصندوق','Treasurer'],['representative','Représentant','ممثل','Representative']],
      registerType:[['trade','Registre de commerce','السجل التجاري','Trade register'],['shareholders','Registre des actionnaires','سجل المساهمين','Shareholder register'],['corporate','Registre de société','سجل الشركة','Company register'],['minutes','Registre des PV','سجل المحاضر','Minutes register']]
    };
    for(const[listKey,rows]of Object.entries(complianceOptions))for(let order=0;order<rows.length;order++){const[value,fr,ar,en]=rows[order],id=`${listKey}-${value}`;if(!await this.getById('configurableOptions',id))await this.save('configurableOptions',{id,listKey,value,name:{fr,ar,en},order:order+1,isActive:true,templateHtml:listKey==='pvType'?`<h1>${fr}</h1><p>Date : {date}</p><h2>Participants</h2><p>{participants}</p><h2>Résolutions</h2><p>{resolutions}</p>`:'',templateHtmlI18n:listKey==='pvType'?{fr:`<h1>${fr}</h1><p>Date : {date}</p><h2>Participants</h2><p>{participants}</p><h2>Résolutions</h2><p>{resolutions}</p>`,ar:`<div dir="rtl"><h1>${ar}</h1><p>التاريخ: {date}</p><h2>المشاركون</h2><p>{participants}</p><h2>القرارات</h2><p>{resolutions}</p></div>`,en:`<h1>${en}</h1><p>Date: {date}</p><h2>Participants</h2><p>{participants}</p><h2>Resolutions</h2><p>{resolutions}</p>`}:{}});}
    const governanceGedModules=[['cnasDeclaration','CNAS','الضمان الاجتماعي CNAS','CNAS'],['casnosDeclaration','CASNOS','الضمان الاجتماعي CASNOS','CASNOS'],['socialAccount','Comptes sociaux','الحسابات الاجتماعية','Social accounts'],['companyMinute','Procès-verbaux','المحاضر','Company minutes'],['tradeRegister','Registres de commerce','السجلات التجارية','Trade registers'],['commerceRequest','Demandes commerce','طلبات التجارة','Trade requests'],['shareholder','Actionnaires','المساهمون','Shareholders'],['companyRegister','Registres société','سجلات الشركة','Company registers'],['payslip','Fiches de paie','قسائم الرواتب','Payslips']];for(let order=0;order<governanceGedModules.length;order++){const[id,fr,ar,en]=governanceGedModules[order];if(!await this.getById('gedModules',id))await this.save('gedModules',{id,code:id,name:{fr,ar,en},order:20+order,isActive:true});}
    if(!await this.getById('gedTypes','payslip'))await this.save('gedTypes',{id:'payslip',code:'payslip',name:{fr:'Fiche de paie',ar:'قسيمة راتب',en:'Payslip'},order:20,isActive:true});
    if(!await this.getById('documentTemplates','doc-tpl-payslip-classic'))await this.save('documentTemplates',{id:'doc-tpl-payslip-classic',name:'Fiche de paie SARI classique',nameI18n:{fr:'Fiche de paie SARI classique',ar:'قسيمة راتب SARI الكلاسيكية',en:'SARI Classic Payslip'},type:'payslip',paperFormat:'A4',accent:'#009CC5',layout:'designer',templateMode:'designer',fontFamily:'Plus Jakarta Sans',isDefault:true,lineItemsColumns:[],versions:[],elements:[{id:'pay-logo',kind:'field',field:'documentLogo',content:'Logo',x:35,y:25,w:150,h:70},{id:'pay-company',kind:'field',field:'companyHeader',content:'Entreprise',x:200,y:25,w:555,h:80},{id:'pay-title',kind:'field',field:'payslipTitle',content:'FICHE DE PAIE',x:35,y:120,w:720,h:45,background:'#e6f7fb',color:'#007d9e'},{id:'pay-employee',kind:'field',field:'employeeIdentity',content:'Salarié',x:35,y:185,w:440,h:130,background:'#f8fafc'},{id:'pay-period',kind:'field',field:'payPeriod',content:'Période',x:495,y:185,w:260,h:60},{id:'pay-work',kind:'field',field:'workTime',content:'Temps travaillé',x:495,y:255,w:260,h:60},{id:'pay-earnings',kind:'field',field:'earningsTable',content:'Gains',x:35,y:340,w:350,h:330},{id:'pay-deductions',kind:'field',field:'deductionsTable',content:'Retenues',x:405,y:340,w:350,h:330},{id:'pay-cnas',kind:'field',field:'cnasBreakdown',content:'CNAS',x:35,y:690,w:350,h:100},{id:'pay-net',kind:'field',field:'netPayable',content:'NET À PAYER',x:405,y:690,w:350,h:100,background:'#dcfce7',color:'#166534'},{id:'pay-leave',kind:'field',field:'leaveBalance',content:'Congés',x:35,y:815,w:250,h:55},{id:'pay-payment',kind:'field',field:'paymentDetails',content:'Paiement',x:305,y:815,w:450,h:55}]});
    const inspectionOffices=[
      {id:'taxInspectionOffice-alger-est',listKey:'taxInspectionOffice',value:'alger-est',code:'DIW-16E',name:{fr:'Inspection des impôts Alger Est',ar:'مفتشية الضرائب الجزائر شرق',en:'Algiers East Tax Inspection'},address:'Bab Ezzouar, Alger',wilaya:'16',order:1,isActive:true},
      {id:'taxInspectionOffice-alger-centre',listKey:'taxInspectionOffice',value:'alger-centre',code:'DIW-16C',name:{fr:'Inspection des impôts Alger Centre',ar:'مفتشية الضرائب الجزائر وسط',en:'Algiers Centre Tax Inspection'},address:'Alger Centre',wilaya:'16',order:2,isActive:true},
      {id:'taxInspectionOffice-oran',listKey:'taxInspectionOffice',value:'oran',code:'DIW-31',name:{fr:'Inspection des impôts Oran',ar:'مفتشية الضرائب وهران',en:'Oran Tax Inspection'},address:'Oran',wilaya:'31',order:3,isActive:true}
    ];
    for(const office of inspectionOffices)if(!await this.getById('configurableOptions',office.id))await this.save('configurableOptions',office);
    const wilayaCatalogue=[{id:"wilaya-01",listKey:"wilaya",value:"01-Adrar",code:"01",name:{fr:"Adrar",ar:"أدرار",en:"Adrar"},order:1,isActive:true},
{id:"wilaya-02",listKey:"wilaya",value:"02-Chlef",code:"02",name:{fr:"Chlef",ar:"الشلف",en:"Chlef"},order:2,isActive:true},
{id:"wilaya-03",listKey:"wilaya",value:"03-Laghouat",code:"03",name:{fr:"Laghouat",ar:"الأغواط",en:"Laghouat"},order:3,isActive:true},
{id:"wilaya-04",listKey:"wilaya",value:"04-Oum El Bouaghi",code:"04",name:{fr:"Oum El Bouaghi",ar:"أم البواقي",en:"Oum El Bouaghi"},order:4,isActive:true},
{id:"wilaya-05",listKey:"wilaya",value:"05-Batna",code:"05",name:{fr:"Batna",ar:"باتنة",en:"Batna"},order:5,isActive:true},
{id:"wilaya-06",listKey:"wilaya",value:"06-Béjaïa",code:"06",name:{fr:"Béjaïa",ar:"بجاية",en:"Béjaïa"},order:6,isActive:true},
{id:"wilaya-07",listKey:"wilaya",value:"07-Biskra",code:"07",name:{fr:"Biskra",ar:"بسكرة",en:"Biskra"},order:7,isActive:true},
{id:"wilaya-08",listKey:"wilaya",value:"08-Béchar",code:"08",name:{fr:"Béchar",ar:"بشار",en:"Béchar"},order:8,isActive:true},
{id:"wilaya-09",listKey:"wilaya",value:"09-Blida",code:"09",name:{fr:"Blida",ar:"البليدة",en:"Blida"},order:9,isActive:true},
{id:"wilaya-10",listKey:"wilaya",value:"10-Bouira",code:"10",name:{fr:"Bouira",ar:"البويرة",en:"Bouira"},order:10,isActive:true},
{id:"wilaya-11",listKey:"wilaya",value:"11-Tamanrasset",code:"11",name:{fr:"Tamanrasset",ar:"تمنراست",en:"Tamanrasset"},order:11,isActive:true},
{id:"wilaya-12",listKey:"wilaya",value:"12-Tébessa",code:"12",name:{fr:"Tébessa",ar:"تبسة",en:"Tébessa"},order:12,isActive:true},
{id:"wilaya-13",listKey:"wilaya",value:"13-Tlemcen",code:"13",name:{fr:"Tlemcen",ar:"تلمسان",en:"Tlemcen"},order:13,isActive:true},
{id:"wilaya-14",listKey:"wilaya",value:"14-Tiaret",code:"14",name:{fr:"Tiaret",ar:"تيارت",en:"Tiaret"},order:14,isActive:true},
{id:"wilaya-15",listKey:"wilaya",value:"15-Tizi Ouzou",code:"15",name:{fr:"Tizi Ouzou",ar:"تيزي وزو",en:"Tizi Ouzou"},order:15,isActive:true},
{id:"wilaya-16",listKey:"wilaya",value:"16-Alger",code:"16",name:{fr:"Alger",ar:"الجزائر",en:"Alger"},order:16,isActive:true},
{id:"wilaya-17",listKey:"wilaya",value:"17-Djelfa",code:"17",name:{fr:"Djelfa",ar:"الجلفة",en:"Djelfa"},order:17,isActive:true},
{id:"wilaya-18",listKey:"wilaya",value:"18-Jijel",code:"18",name:{fr:"Jijel",ar:"جيجل",en:"Jijel"},order:18,isActive:true},
{id:"wilaya-19",listKey:"wilaya",value:"19-Sétif",code:"19",name:{fr:"Sétif",ar:"سطيف",en:"Sétif"},order:19,isActive:true},
{id:"wilaya-20",listKey:"wilaya",value:"20-Saïda",code:"20",name:{fr:"Saïda",ar:"سعيدة",en:"Saïda"},order:20,isActive:true},
{id:"wilaya-21",listKey:"wilaya",value:"21-Skikda",code:"21",name:{fr:"Skikda",ar:"سكيكدة",en:"Skikda"},order:21,isActive:true},
{id:"wilaya-22",listKey:"wilaya",value:"22-Sidi Bel Abbès",code:"22",name:{fr:"Sidi Bel Abbès",ar:"سيدي بلعباس",en:"Sidi Bel Abbès"},order:22,isActive:true},
{id:"wilaya-23",listKey:"wilaya",value:"23-Annaba",code:"23",name:{fr:"Annaba",ar:"عنابة",en:"Annaba"},order:23,isActive:true},
{id:"wilaya-24",listKey:"wilaya",value:"24-Guelma",code:"24",name:{fr:"Guelma",ar:"قالمة",en:"Guelma"},order:24,isActive:true},
{id:"wilaya-25",listKey:"wilaya",value:"25-Constantine",code:"25",name:{fr:"Constantine",ar:"قسنطينة",en:"Constantine"},order:25,isActive:true},
{id:"wilaya-26",listKey:"wilaya",value:"26-Médéa",code:"26",name:{fr:"Médéa",ar:"المدية",en:"Médéa"},order:26,isActive:true},
{id:"wilaya-27",listKey:"wilaya",value:"27-Mostaganem",code:"27",name:{fr:"Mostaganem",ar:"مستغانم",en:"Mostaganem"},order:27,isActive:true},
{id:"wilaya-28",listKey:"wilaya",value:"28-M'Sila",code:"28",name:{fr:"M'Sila",ar:"المسيلة",en:"M'Sila"},order:28,isActive:true},
{id:"wilaya-29",listKey:"wilaya",value:"29-Mascara",code:"29",name:{fr:"Mascara",ar:"معسكر",en:"Mascara"},order:29,isActive:true},
{id:"wilaya-30",listKey:"wilaya",value:"30-Ouargla",code:"30",name:{fr:"Ouargla",ar:"ورقلة",en:"Ouargla"},order:30,isActive:true},
{id:"wilaya-31",listKey:"wilaya",value:"31-Oran",code:"31",name:{fr:"Oran",ar:"وهران",en:"Oran"},order:31,isActive:true},
{id:"wilaya-32",listKey:"wilaya",value:"32-El Bayadh",code:"32",name:{fr:"El Bayadh",ar:"البيض",en:"El Bayadh"},order:32,isActive:true},
{id:"wilaya-33",listKey:"wilaya",value:"33-Illizi",code:"33",name:{fr:"Illizi",ar:"إليزي",en:"Illizi"},order:33,isActive:true},
{id:"wilaya-34",listKey:"wilaya",value:"34-Bordj Bou Arréridj",code:"34",name:{fr:"Bordj Bou Arréridj",ar:"برج بوعريريج",en:"Bordj Bou Arréridj"},order:34,isActive:true},
{id:"wilaya-35",listKey:"wilaya",value:"35-Boumerdès",code:"35",name:{fr:"Boumerdès",ar:"بومرداس",en:"Boumerdès"},order:35,isActive:true},
{id:"wilaya-36",listKey:"wilaya",value:"36-El Tarf",code:"36",name:{fr:"El Tarf",ar:"الطارف",en:"El Tarf"},order:36,isActive:true},
{id:"wilaya-37",listKey:"wilaya",value:"37-Tindouf",code:"37",name:{fr:"Tindouf",ar:"تندوف",en:"Tindouf"},order:37,isActive:true},
{id:"wilaya-38",listKey:"wilaya",value:"38-Tissemsilt",code:"38",name:{fr:"Tissemsilt",ar:"تيسمسيلت",en:"Tissemsilt"},order:38,isActive:true},
{id:"wilaya-39",listKey:"wilaya",value:"39-El Oued",code:"39",name:{fr:"El Oued",ar:"الوادي",en:"El Oued"},order:39,isActive:true},
{id:"wilaya-40",listKey:"wilaya",value:"40-Khenchela",code:"40",name:{fr:"Khenchela",ar:"خنشلة",en:"Khenchela"},order:40,isActive:true},
{id:"wilaya-41",listKey:"wilaya",value:"41-Souk Ahras",code:"41",name:{fr:"Souk Ahras",ar:"سوق أهراس",en:"Souk Ahras"},order:41,isActive:true},
{id:"wilaya-42",listKey:"wilaya",value:"42-Tipaza",code:"42",name:{fr:"Tipaza",ar:"تيبازة",en:"Tipaza"},order:42,isActive:true},
{id:"wilaya-43",listKey:"wilaya",value:"43-Mila",code:"43",name:{fr:"Mila",ar:"ميلة",en:"Mila"},order:43,isActive:true},
{id:"wilaya-44",listKey:"wilaya",value:"44-Aïn Defla",code:"44",name:{fr:"Aïn Defla",ar:"عين الدفلى",en:"Aïn Defla"},order:44,isActive:true},
{id:"wilaya-45",listKey:"wilaya",value:"45-Naâma",code:"45",name:{fr:"Naâma",ar:"النعامة",en:"Naâma"},order:45,isActive:true},
{id:"wilaya-46",listKey:"wilaya",value:"46-Aïn Témouchent",code:"46",name:{fr:"Aïn Témouchent",ar:"عين تموشنت",en:"Aïn Témouchent"},order:46,isActive:true},
{id:"wilaya-47",listKey:"wilaya",value:"47-Ghardaïa",code:"47",name:{fr:"Ghardaïa",ar:"غرداية",en:"Ghardaïa"},order:47,isActive:true},
{id:"wilaya-48",listKey:"wilaya",value:"48-Relizane",code:"48",name:{fr:"Relizane",ar:"غليزان",en:"Relizane"},order:48,isActive:true},
{id:"wilaya-49",listKey:"wilaya",value:"49-Timimoun",code:"49",name:{fr:"Timimoun",ar:"تيميمون",en:"Timimoun"},order:49,isActive:true},
{id:"wilaya-50",listKey:"wilaya",value:"50-Bordj Badji Mokhtar",code:"50",name:{fr:"Bordj Badji Mokhtar",ar:"برج باجي مختار",en:"Bordj Badji Mokhtar"},order:50,isActive:true},
{id:"wilaya-51",listKey:"wilaya",value:"51-Ouled Djellal",code:"51",name:{fr:"Ouled Djellal",ar:"أولاد جلال",en:"Ouled Djellal"},order:51,isActive:true},
{id:"wilaya-52",listKey:"wilaya",value:"52-Béni Abbès",code:"52",name:{fr:"Béni Abbès",ar:"بني عباس",en:"Béni Abbès"},order:52,isActive:true},
{id:"wilaya-53",listKey:"wilaya",value:"53-In Salah",code:"53",name:{fr:"In Salah",ar:"عين صالح",en:"In Salah"},order:53,isActive:true},
{id:"wilaya-54",listKey:"wilaya",value:"54-In Guezzam",code:"54",name:{fr:"In Guezzam",ar:"عين قزام",en:"In Guezzam"},order:54,isActive:true},
{id:"wilaya-55",listKey:"wilaya",value:"55-Touggourt",code:"55",name:{fr:"Touggourt",ar:"تقرت",en:"Touggourt"},order:55,isActive:true},
{id:"wilaya-56",listKey:"wilaya",value:"56-Djanet",code:"56",name:{fr:"Djanet",ar:"جانت",en:"Djanet"},order:56,isActive:true},
{id:"wilaya-57",listKey:"wilaya",value:"57-El M'Ghair",code:"57",name:{fr:"El M'Ghair",ar:"المغير",en:"El M'Ghair"},order:57,isActive:true},
{id:"wilaya-58",listKey:"wilaya",value:"58-El Meniaa",code:"58",name:{fr:"El Meniaa",ar:"المنيعة",en:"El Meniaa"},order:58,isActive:true}];
    for(const wilayaRow of wilayaCatalogue)if(!await this.getById('configurableOptions',wilayaRow.id))await this.save('configurableOptions',wilayaRow);
    for(const office of await this.getAll('configurableOptions')){if(office.listKey!=='taxInspectionOffice')continue;let changed=false;const wilayaRow=wilayaCatalogue.find(row=>row.value===office.wilaya)||wilayaCatalogue.find(row=>row.code===String(office.wilaya||'').trim().padStart(2,'0'));if(wilayaRow&&office.wilaya!==wilayaRow.value){office.wilaya=wilayaRow.value;changed=true;}if(!office.directionImpots&&wilayaRow){office.directionImpots=`Direction des Impôts de ${wilayaRow.name.fr}`;changed=true;}if(changed)await this.rawPut('configurableOptions',office);}
    for(const profile of await this.getAll('importProfiles')){if(['products','orders','purchaseDocuments'].includes(profile.recordType)&&!profile.columns?.includes('order')){profile.columns=['order',...(profile.columns||[])];await this.rawPut('importProfiles',profile);}}
    if(!await this.getById('documentTemplates','doc-tpl-sari-total'))await this.save('documentTemplates',{
      id:'doc-tpl-sari-total',name:'SARI Total',nameI18n:{fr:'SARI Total',ar:'ساري الإجمالي',en:'SARI Total'},type:'invoice',paperFormat:'A4',accent:'#009CC5',layout:'designer',templateMode:'designer',isDefault:false,
      lineItemsColumns:['index','designation','qty','price','discountAmount','vat','ht','ttc'],versions:[],
      elements:[
        {id:'total-logo',kind:'field',field:'documentLogo',content:'SARI LOGO',x:35,y:30,w:160,h:70},
        {id:'total-number',kind:'field',field:'documentNumber',content:'Référence',x:510,y:35,w:245,h:45},
        {id:'total-date',kind:'field',field:'documentDate',content:'Date',x:510,y:85,w:245,h:35},
        {id:'total-client',kind:'field',field:'customerName',content:'Client',x:35,y:140,w:430,h:60,background:'#f8fafc',borderColor:'#009CC5'},
        {id:'total-lines',kind:'field',field:'lineItemsConfigurable',content:'Table lignes configurable',x:35,y:230,w:720,h:390},
        {id:'total-vat',kind:'field',field:'vatBreakdown',content:'Ventilation TVA',x:35,y:650,w:330,h:110},
        {id:'total-summary',kind:'field',field:'totals',content:'TOTAL TTC',x:500,y:650,w:255,h:110,background:'#e6f7fb'},
        {id:'total-words',kind:'field',field:'amountInWords',content:'Montant en lettres',x:35,y:785,w:500,h:65},
        {id:'total-qr',kind:'field',field:'qrCode',content:'QR vérification',x:35,y:885,w:105,h:105},
        {id:'total-barcode',kind:'field',field:'barcode',content:'Code-barres',x:165,y:910,w:220,h:60}
      ]
    });
  }
  async ensureEnhancement300Data(){
    // Section 300–305 reference codes (leave, contracts, occasional workers)
    const codes300=[['CONG','Demande de congé','طلب إجازة','Leave request'],['CTT','Contrat de travail','عقد عمل','Employment contract'],['OCC','Travailleur occasionnel','عامل عرضي','Occasional worker']];
    for(const[code,fr,ar,en]of codes300)if(!await this.getById('documentCodes',code))await this.save('documentCodes',{id:code,code,designation:fr,designationI18n:{fr,ar,en},description:en,mask:`SARI-${code}{YY}-{SEQ}`,example:`SARI-${code}26-00001`,maskType:'Standard',sequenceMinDigits:5,resetFrequency:'yearly',isActive:true,subTypeOptions:[]});
    // GED integration
    const ged300=[['leaveRequest','Congés & absences','الإجازات والغيابات','Leave & absences'],['employmentContract','Contrats de travail','عقود العمل','Employment contracts'],['workerAssignment','Missions occasionnelles','مهام عرضية','Occasional assignments']];
    for(const[id,fr,ar,en]of ged300)if(!await this.getById('gedModules',id))await this.save('gedModules',{id,code:id,name:{fr,ar,en},order:30,isActive:true});
    for(const id of['leaveRequest','employmentContract','workerAssignment'])if(!await this.getById('gedTypes',id))await this.save('gedTypes',{id,code:id,name:{fr:{leaveRequest:'Demande de congé',employmentContract:'Contrat de travail',workerAssignment:'Mission occasionnelle'}[id],ar:{leaveRequest:'طلب إجازة',employmentContract:'عقد عمل',workerAssignment:'مهمة عرضية'}[id],en:{leaveRequest:'Leave request',employmentContract:'Employment contract',workerAssignment:'Occasional assignment'}[id]},order:30,isActive:true});
    // 300.1 Leave types
    const leaveTypes=[
      {id:'lt-annual',code:'annual',name:{fr:'Congé annuel payé',ar:'إجازة سنوية مدفوعة',en:'Annual paid leave'},daysPerYear:30,isPaid:true,deductsBalance:true,requiresJustification:false,maxDaysPerRequest:30,color:'#009CC5',order:1,isActive:true},
      {id:'lt-sick',code:'sick',name:{fr:'Congé maladie',ar:'إجازة مرضية',en:'Sick leave'},daysPerYear:15,isPaid:true,deductsBalance:true,requiresJustification:true,maxDaysPerRequest:15,color:'#EBB51A',order:2,isActive:true},
      {id:'lt-unpaid',code:'unpaid',name:{fr:'Congé sans solde',ar:'إجازة بدون أجر',en:'Unpaid leave'},daysPerYear:0,isPaid:false,deductsBalance:false,requiresJustification:true,maxDaysPerRequest:90,color:'#EF4444',order:3,isActive:true},
      {id:'lt-maternity',code:'maternity',name:{fr:'Congé de maternité (14 semaines)',ar:'إجازة أمومة (14 أسبوعًا)',en:'Maternity leave (14 weeks)'},daysPerYear:98,isPaid:true,deductsBalance:false,requiresJustification:true,maxDaysPerRequest:98,color:'#C6DA34',order:4,isActive:true},
      {id:'lt-marriage',code:'marriage',name:{fr:'Congé de mariage',ar:'إجازة زواج',en:'Marriage leave'},daysPerYear:3,isPaid:true,deductsBalance:true,requiresJustification:false,maxDaysPerRequest:3,color:'#8B5CF6',order:5,isActive:true},
      {id:'lt-compassionate',code:'compassionate',name:{fr:'Congé exceptionnel (décès / événement familial)',ar:'إجازة استثنائية (وفاة / حدث عائلي)',en:'Compassionate leave'},daysPerYear:3,isPaid:true,deductsBalance:false,requiresJustification:true,maxDaysPerRequest:3,color:'#64748B',order:6,isActive:true}
    ];
    for(const type of leaveTypes)if(!await this.getById('leaveTypes',type.id))await this.save('leaveTypes',type);
    // 301 Algerian public holiday calendar (fixed dates + variable religious dates for 2026)
    const holidays=[
      {id:'ph-2026-newyear',date:'2026-01-01',name:{fr:'Jour de l’an',ar:'رأس السنة الميلادية',en:'New Year’s Day'},isFixed:true,order:1,baseKey:'new_year',source:'auto'},
      {id:'ph-2026-yennayer',date:'2026-01-12',name:{fr:'Yennayer (Nouvel an amazigh)',ar:'يناير (رأس السنة الأمازيغية)',en:'Yennayer (Amazigh New Year)'},isFixed:true,order:2,baseKey:'yennayer',source:'auto'},
      {id:'ph-2026-eid-fitr-1',date:'2026-03-20',name:{fr:'Aïd el-Fitr (1er jour)',ar:'عيد الفطر (اليوم الأول)',en:'Eid al-Fitr (1st day)'},isFixed:false,order:3,baseKey:'eid_fitr_1',source:'auto'},
      {id:'ph-2026-eid-fitr-2',date:'2026-03-21',name:{fr:'Aïd el-Fitr (2e jour)',ar:'عيد الفطر (اليوم الثاني)',en:'Eid al-Fitr (2nd day)'},isFixed:false,order:4,baseKey:'eid_fitr_2',source:'auto'},
      {id:'ph-2026-labour',date:'2026-05-01',name:{fr:'Fête du Travail',ar:'عيد العمال',en:'Labour Day'},isFixed:true,order:5,baseKey:'labour_day',source:'auto'},
      {id:'ph-2026-eid-adha-1',date:'2026-05-27',name:{fr:'Aïd el-Adha (1er jour)',ar:'عيد الأضحى (اليوم الأول)',en:'Eid al-Adha (1st day)'},isFixed:false,order:6,baseKey:'eid_adha_1',source:'auto'},
      {id:'ph-2026-eid-adha-2',date:'2026-05-28',name:{fr:'Aïd el-Adha (2e jour)',ar:'عيد الأضحى (اليوم الثاني)',en:'Eid al-Adha (2nd day)'},isFixed:false,order:7,baseKey:'eid_adha_2',source:'auto'},
      {id:'ph-2026-muharram',date:'2026-06-16',name:{fr:'Awal Moharram (Nouvel an hégirien)',ar:'أول محرم (رأس السنة الهجرية)',en:'Awal Muharram (Islamic New Year)'},isFixed:false,order:8,baseKey:'awal_muharram',source:'auto'},
      {id:'ph-2026-ashura',date:'2026-06-25',name:{fr:'Achoura',ar:'عاشوراء',en:'Ashura'},isFixed:false,order:9,baseKey:'ashura',source:'auto'},
      {id:'ph-2026-independence',date:'2026-07-05',name:{fr:'Fête de l’Indépendance',ar:'عيد الاستقلال',en:'Independence Day'},isFixed:true,order:10,baseKey:'independence_day',source:'auto'},
      {id:'ph-2026-mawlid',date:'2026-08-26',name:{fr:'Mawlid Ennabaoui',ar:'المولد النبوي الشريف',en:'Mawlid Ennabaoui'},isFixed:false,order:11,baseKey:'mawlid',source:'auto'},
      {id:'ph-2026-revolution',date:'2026-11-01',name:{fr:'Fête de la Révolution (1er novembre)',ar:'عيد الثورة (1 نوفمبر)',en:'Revolution Day (November 1st)'},isFixed:true,order:12,baseKey:'revolution_day',source:'auto'}
    ];
    for(const holiday of holidays){const existing=await this.getById('publicHolidays',holiday.id);if(existing){if(!existing.baseKey||!existing.source||!existing.year){existing.baseKey=holiday.baseKey;existing.source=existing.source||'auto';existing.year=2026;await this.rawPut('publicHolidays',existing);}}else await this.save('publicHolidays',{...holiday,year:2026,isWorkable:true,notes:holiday.isFixed?'':'Date religieuse variable : ajustable selon l’annonce officielle (calcul automatique disponible).'});}
    // 300.4 Payment types (with Algerian pigiste rules)
    const paymentTypes=[
      {id:'pt-daily',code:'daily',name:{fr:'Journalier',ar:'يومي',en:'Daily'},cycle:'daily',isPiecework:false,cnasApplicable:true,irgApplicable:true,irgWithholdingRate:null,legalNotesI18n:{fr:'Rémunération calculée par journée de travail ; déclarée CNAS et soumise à l’IRG selon le barème salarial.',ar:'أجر يُحسب عن كل يوم عمل؛ يُصرح به لدى CNAS ويخضع لـ IRG وفق سلم الرواتب.',en:'Pay computed per working day; declared under CNAS and subject to IRG under the salary scale.'},order:1,isActive:true},
      {id:'pt-weekly',code:'weekly',name:{fr:'Hebdomadaire',ar:'أسبوعي',en:'Weekly'},cycle:'weekly',isPiecework:false,cnasApplicable:true,irgApplicable:true,irgWithholdingRate:null,legalNotesI18n:{fr:'Rémunération hebdomadaire dans le cadre d’un contrat salarié (CNAS + IRG barème).',ar:'أجر أسبوعي ضمن عقد عمل (CNAS + IRG حسب السلم).',en:'Weekly pay under a salaried contract (CNAS + IRG scale).'},order:2,isActive:true},
      {id:'pt-monthly',code:'monthly',name:{fr:'Mensuel',ar:'شهري',en:'Monthly'},cycle:'monthly',isPiecework:false,cnasApplicable:true,irgApplicable:true,irgWithholdingRate:null,legalNotesI18n:{fr:'Salaire mensuel standard : cotisations CNAS salarié 9 % / employeur 26 % et retenue IRG progressive.',ar:'الراتب الشهري القياسي: اشتراكات CNAS العامل 9% / رب العمل 26% واقتطاع IRG تصاعدي.',en:'Standard monthly salary: CNAS 9% employee / 26% employer contributions and progressive IRG withholding.'},order:3,isActive:true},
      {id:'pt-annual',code:'annual',name:{fr:'Annuel',ar:'سنوي',en:'Annual'},cycle:'annual',isPiecework:false,cnasApplicable:true,irgApplicable:true,irgWithholdingRate:null,legalNotesI18n:{fr:'Rémunération annuelle contractuelle (dirigeants ou conventions spécifiques), versée par échéances.',ar:'أجر سنوي تعاقدي (مسيّرون أو اتفاقيات خاصة) يُدفع على أقساط.',en:'Contractual annual remuneration (executives or specific agreements), paid in instalments.'},order:4,isActive:true},
      {id:'pt-piecework',code:'piecework',name:{fr:'Occasionnel / Pigiste (tâche)',ar:'عرضي / بالمهمة (Pigiste)',en:'Occasional / Piece-work (Pigiste)'},cycle:'piecework',isPiecework:true,cnasApplicable:false,irgApplicable:true,irgWithholdingRate:0.15,legalNotesI18n:{fr:'Personne rémunérée pour une mission précise (pigiste / tâcheron) : NON déclarée CNAS. Retenue à la source IRG sur le montant brut (15 % par défaut, taux configurable), justificatif contractuel ou facture requis, aucune indemnité de congés payés ni couverture sociale salariée. Régime distinct du salariat classique.',ar:'شخص يُكافأ عن مهمة محددة (بالقطعة / متعاقد عرضي): غير مُصرح به لدى CNAS. اقتطاع IRG من المصدر على المبلغ الإجمالي (15% افتراضيًا، نسبة قابلة للتعديل)، مع اشتراط عقد أو فاتورة، وبدون تعويض عطلة مدفوعة أو تغطية اجتماعية للعمال. نظام مختلف عن الأجر الكلاسيكي.',en:'Person paid for a specific job (piece-work / freelancer): NOT declared under CNAS. IRG withheld at source on the gross amount (15% default, configurable), contract or invoice justification required, no paid-leave indemnity and no salaried social coverage. A regime distinct from regular salaried employment.'},order:5,isActive:true}
    ];
    for(const type of paymentTypes)if(!await this.getById('paymentTypes',type.id))await this.save('paymentTypes',type);
    // 304.2 / 314 Work rules & general terms (detailed article-by-article templates, version 2)
    const policies=globalThis.SariCore?.hrPolicies;const rulesLatest=(await this.getAll('workRules')).filter(rule=>rule.kind==='rules').sort((a,b)=>Number(b.version)-Number(a.version))[0],termsLatest=(await this.getAll('workRules')).filter(rule=>rule.kind==='terms').sort((a,b)=>Number(b.version)-Number(a.version))[0];if(!rulesLatest||Number(rulesLatest.version)<2)await this.save('workRules',{id:`rules-v2-${crypto.randomUUID()}`,kind:'rules',version:2,titleI18n:policies?policies.workRulesPolicy.title:{fr:'Règlement intérieur SARI SYSTÈME',ar:'النظام الداخلي SARI SYSTÈME',en:'SARI SYSTÈME Internal Work Rules'},contentI18n:{fr:policies?policies.policyHtml(policies.workRulesPolicy,'fr'):'<h2>Règlement intérieur — SARI SYSTÈME</h2>',ar:policies?policies.policyHtml(policies.workRulesPolicy,'ar'):'<h2>النظام الداخلي</h2>',en:policies?policies.policyHtml(policies.workRulesPolicy,'en'):'<h2>Internal Work Rules</h2>'},publishedAt:new Date().toISOString()});if(!termsLatest||Number(termsLatest.version)<2)await this.save('workRules',{id:`terms-v2-${crypto.randomUUID()}`,kind:'terms',version:2,titleI18n:policies?policies.generalTermsPolicy.title:{fr:'Conditions générales d’utilisation des outils SARI',ar:'الشروط العامة لاستخدام أدوات SARI',en:'General Terms of Use for SARI Tools'},contentI18n:{fr:policies?policies.policyHtml(policies.generalTermsPolicy,'fr'):'<h2>Conditions générales d’utilisation</h2>',ar:policies?policies.policyHtml(policies.generalTermsPolicy,'ar'):'<h2>الشروط العامة</h2>',en:policies?policies.policyHtml(policies.generalTermsPolicy,'en'):'<h2>General terms of use</h2>'},publishedAt:new Date().toISOString()});
// 304.1 Employment contracts for the demo staff (two signed, one awaiting signature)
    if(!await this.getById('employmentContracts','ctt-emp-admin'))await this.save('employmentContracts',{id:'ctt-emp-admin',employeeId:'emp-admin',employeeName:'Amel Bensaïd',type:'CDI',title:'Contrat de travail à durée indéterminée — Directrice générale',position:'Directrice générale',department:'Direction',startDate:'2021-03-01',endDate:'',trialPeriodMonths:3,baseSalary:180000,weeklyHours:40,paymentTypeId:'pt-monthly',clausesHtml:'<p>Le salarié exerce ses fonctions conformément au règlement intérieur.</p>',status:'signed',sentAt:'2021-03-01',signature:{name:'Amel Bensaïd',userId:'usr-admin',signedAt:'2021-03-01',device:'SARI Onboarding'}});
    if(!await this.getById('employmentContracts','ctt-emp-stock'))await this.save('employmentContracts',{id:'ctt-emp-stock',employeeId:'emp-stock',employeeName:'Nadir Khelifi',type:'CDI',title:'Contrat de travail à durée indéterminée — Gestionnaire stocks',position:'Gestionnaire stocks',department:'Logistique',startDate:'2023-06-12',endDate:'',trialPeriodMonths:3,baseSalary:95000,weeklyHours:40,paymentTypeId:'pt-monthly',clausesHtml:'<p>Respect des procédures de traçabilité des lots et de la chaîne du froid.</p>',status:'signed',sentAt:'2023-06-12',signature:{name:'Nadir Khelifi',userId:'usr-stock',signedAt:'2023-06-12',device:'SARI Onboarding'}});
    if(!await this.getById('employmentContracts','ctt-emp-sales'))await this.save('employmentContracts',{id:'ctt-emp-sales',employeeId:'emp-sales',employeeName:'Lina Mansouri',type:'CDI',title:'Contrat de travail à durée indéterminée — Commerciale B2B',position:'Commerciale B2B',department:'Commercial',startDate:'2024-01-15',endDate:'',trialPeriodMonths:3,baseSalary:105000,weeklyHours:40,paymentTypeId:'pt-monthly',clausesHtml:'<p>Objectifs commerciaux annuels et confidentialité du portefeuille clients.</p>',status:'sent',sentAt:'2024-01-15'});
    // 304.3 Conflict-of-interest declaration (admin already completed, others pending)
    if(!await this.getById('conflictDeclarations','cd-emp-admin'))await this.save('conflictDeclarations',{id:'cd-emp-admin',employeeId:'emp-admin',ethicsCommitment:true,confidentiality:true,noConflicts:true,hasExternalEngagements:false,externalEngagementsHtml:'',declaredAt:'2026-01-10',updatedAt:'2026-01-10'});
    // 304.4 Onboarding snapshot (rules read & accepted by admin only)
    if(!await this.getById('ruleAcceptances','ra-admin-rules'))await this.save('ruleAcceptances',{id:'ra-admin-rules',employeeId:'emp-admin',kind:'rules',version:1,acceptedAt:'2026-01-10',signature:{name:'Amel Bensaïd',userId:'usr-admin',signedAt:'2026-01-10',device:'SARI Onboarding'}});
    if(!await this.getById('ruleAcceptances','ra-admin-terms'))await this.save('ruleAcceptances',{id:'ra-admin-terms',employeeId:'emp-admin',kind:'terms',version:1,acceptedAt:'2026-01-10',signature:{name:'Amel Bensaïd',userId:'usr-admin',signedAt:'2026-01-10',device:'SARI Onboarding'}});
    // 300.2 / 302 Demo leave requests (paid approved + unpaid submitted for the auto-adjustment flow)
    if(!await this.getById('leaveRequests','lv-emp-sales-annual'))await this.save('leaveRequests',{id:'lv-emp-sales-annual',employeeId:'emp-sales',employeeName:'Lina Mansouri',department:'Commercial',typeId:'lt-annual',isPaid:true,startDate:'2026-09-02',endDate:'2026-09-06',durationDays:3,status:'approved',reason:'Repos estival',requestedAt:'2026-08-02',decidedBy:'emp-admin',decidedAt:'2026-08-03'});
    if(!await this.getById('leaveRequests','lv-emp-stock-unpaid'))await this.save('leaveRequests',{id:'lv-emp-stock-unpaid',employeeId:'emp-stock',employeeName:'Nadir Khelifi',department:'Logistique',typeId:'lt-unpaid',isPaid:false,startDate:'2026-08-24',endDate:'2026-08-26',durationDays:3,status:'approved',reason:'Démarches personnelles',requestedAt:'2026-08-10',decidedBy:'emp-admin',decidedAt:'2026-08-11'});
    // 303 Temporary / occasional worker demo
    if(!await this.getById('occasionalWorkers','occ-demo'))await this.save('occasionalWorkers',{id:'occ-demo',firstName:'Karim',lastName:'Bouzid',cin:'1098765432',phone:'+213 555 12 34 56',email:'karim.bouzid@example.dz',skill:'Inventaire physique dépôt',rate:3500,paymentTypeId:'pt-piecework',status:'active',hiredAt:'2026-08-10',notes:'Pigiste — inventaire annuel du dépôt central.'});
    if(!await this.getById('workerAssignments','wa-demo'))await this.save('workerAssignments',{id:'wa-demo',workerId:'occ-demo',workerName:'Karim Bouzid',title:'Inventaire physique — Dépôt Central Alger',descriptionHtml:'<p>Comptage physique des lots de consommables (2 jours) et rapprochement avec le stock théorique.</p>',startDate:'2026-08-17',endDate:'2026-08-18',amount:7000,irgRate:0.15,irgAmount:1050,netAmount:5950,invoiceReference:'',paymentMethod:'',paymentDate:'',status:'completed',createdAt:new Date().toISOString()});
    // 312 Payslip template library (Section 299/312): modern bordered default + 3 additional designs,
    // each with a configurable header (company logo) and footer (address + document reference).
    const header306=`<div class="modern-hr-header" dir="{{documentDirection}}"><div class="modern-hr-company">{{documentLogo}}<div><b>{{companyName}}</b><small>{{companyFiscal}}</small></div></div><div class="modern-hr-title"><b>FICHE DE PAIE</b><span>{{employeeHeader}}</span><small>{{documentReference}}</small></div></div>`;
    const footer306=`<div style="display:flex;justify-content:space-between;border-top:1px solid #cbd5e1;padding-top:6px;margin-top:14px;font-size:10px"><span>{{companyFooter}}</span><span><b>{{documentReference}}</b></span></div>`;
    const tplDesigns=[
      {id:'doc-tpl-payslip-modern',name:'Fiche de paie moderne',nameI18n:{fr:'Fiche de paie moderne',ar:'قسيمة راتب عصرية',en:'Modern payslip'},accent:'#009CC5',isDefault:true,band:'#0f172a',bandText:'#ffffff'},
      {id:'doc-tpl-payslip-clinical',name:'Fiche de paie clinique',nameI18n:{fr:'Fiche de paie clinique',ar:'قسيمة راتب سريرية',en:'Clinical payslip'},accent:'#0D9488',isDefault:false,band:'#0D9488',bandText:'#ffffff'},
      {id:'doc-tpl-payslip-amber',name:'Fiche de paie ambre',nameI18n:{fr:'Fiche de paie ambre',ar:'قسيمة راتب كهرمانية',en:'Amber payslip'},accent:'#EBB51A',isDefault:false,band:'#EBB51A',bandText:'#0f172a'},
      {id:'doc-tpl-payslip-midnight',name:'Fiche de paie nuit',nameI18n:{fr:'Fiche de paie nuit',ar:'قسيمة راتب ليلية',en:'Midnight payslip'},accent:'#38BDF8',isDefault:false,band:'#0F172A',bandText:'#38BDF8'}
    ];
    for(const design of tplDesigns){if(!await this.getById('documentTemplates',design.id))await this.save('documentTemplates',{id:design.id,name:design.name,nameI18n:design.nameI18n,type:'payslip',paperFormat:'A4',accent:design.accent,layout:'designer',templateMode:'designer',fontFamily:'Plus Jakarta Sans',isDefault:design.isDefault,headerHtml:header306,footerHtml:footer306,lineItemsColumns:[],versions:[],elements:[
      {id:'logo',kind:'field',field:'documentLogo',content:'Logo',x:35,y:22,w:130,h:54},
      {id:'company',kind:'field',field:'companyHeader',content:'Entreprise',x:180,y:22,w:380,h:58,color:'#0f172a'},
      {id:'band',kind:'static',content:'<div style="background:'+design.band+';color:'+design.bandText+';padding:14px 22px;border-radius:8px"><b style="font-size:20px">FICHE DE PAIE</b></div>',x:35,y:92,w:724,h:52},
      {id:'employee',kind:'field',field:'employeeIdentity',content:'Salarié',x:35,y:160,w:350,h:88,background:'#f8fafc',borderColor:'#cbd5e1'},
      {id:'period',kind:'field',field:'payPeriod',content:'Période',x:400,y:160,w:180,h:44,borderColor:'#cbd5e1'},
      {id:'work',kind:'field',field:'workTime',content:'Jours / heures',x:595,y:160,w:164,h:44,borderColor:'#cbd5e1'},
      {id:'earnings',kind:'field',field:'earningsTable',content:'Gains',x:35,y:268,w:350,h:300},
      {id:'deductions',kind:'field',field:'deductionsTable',content:'Retenues',x:409,y:268,w:350,h:300},
      {id:'cnas',kind:'field',field:'cnasBreakdown',content:'CNAS',x:35,y:588,w:350,h:90,background:'#f8fafc',borderColor:'#cbd5e1'},
      {id:'net',kind:'field',field:'netPayable',content:'NET À PAYER',x:409,y:588,w:350,h:90,background:design.accent+'1a',borderColor:design.accent},
      {id:'leave',kind:'field',field:'leaveBalance',content:'Solde congés',x:35,y:700,w:350,h:40},
      {id:'payment',kind:'field',field:'paymentDetails',content:'Paiement',x:409,y:700,w:350,h:40}
    ]});}
    for(const id of ['doc-tpl-payslip-modern','doc-tpl-payslip-clinical','doc-tpl-payslip-amber','doc-tpl-payslip-midnight']){const template=await this.getById('documentTemplates',id);if(template&&Number(template.hrHeaderVersion||0)<2){template.headerHtml=header306;template.footerHtml=footer306;template.hrHeaderVersion=2;await this.rawPut('documentTemplates',template);}}
    for(const id of ['doc-tpl-payslip-modern','doc-tpl-payslip-clinical','doc-tpl-payslip-amber','doc-tpl-payslip-midnight']){const template=await this.getById('documentTemplates',id);if(template&&Number(template.compactLayoutVersion||0)<2){const layout={earnings:{y:246,h:248},deductions:{y:246,h:248},cnas:{y:508,h:72},net:{y:508,h:72},leave:{y:594,h:38},payment:{y:594,h:38}};template.elements=(template.elements||[]).map(element=>layout[element.id]?{...element,...layout[element.id]}:element);template.compactLayoutVersion=2;await this.rawPut('documentTemplates',template);}}
    const consultationHtml=`<div class="payslip-consultation-print consultation-v4" dir="{{documentDirection}}"><header class="consultation-v4-header"><section class="consultation-v4-company"><div class="consultation-v4-logo">{{documentLogo}}</div><div><strong>{{companyName}}</strong><div class="consultation-v4-fiscal">{{companyFiscal}}</div></div></section><section class="consultation-v4-title"><h1>FICHE DE PAIE</h1><b>{{documentReference}}</b><p>{{employeePeriodHeader}}</p><small class="consultation-v4-period">{{payPeriodRange}}</small><small class="consultation-v4-notice">{{noticeDateValue}}</small></section></header><section class="payslip-consult-metrics consultation-v4-metrics"><div class="consult-metric">{{baseSalaryCard}}</div><div class="consult-metric">{{grossSalaryCard}}</div><div class="consult-metric">{{totalDeductionsCard}}</div><div class="consult-metric consult-metric-net">{{netPayableCard}}</div></section><section class="consultation-v4-details"><div class="payslip-info-panel consultation-v4-employee"><h3>Informations du salarié</h3>{{employeeIdentity}}</div><div class="payslip-info-panel compact-pay-table"><h3>Gains</h3>{{earningsTable}}</div><div class="payslip-info-panel compact-pay-table"><h3>Retenues</h3>{{deductionsTable}}</div></section><section class="consultation-v4-work"><div class="consult-metric">{{workedDaysCard}}</div><div class="consult-metric">{{workedHoursCard}}</div><div class="consult-metric">{{leaveBalanceCard}}</div><div class="consult-metric">{{paymentCard}}</div></section>{{payslipNotes}}<footer class="consultation-v4-footer"><div><b>{{companyName}}</b><small>{{companyFooter}}</small><code>{{documentReference}}</code></div>{{authenticityQR}}</footer></div>`;
    const consultationTemplate=await this.getById('documentTemplates','doc-tpl-payslip-consultation');if(!consultationTemplate)await this.save('documentTemplates',{id:'doc-tpl-payslip-consultation',name:'Fiche identique à la consultation',nameI18n:{fr:'Style consultation',ar:'نمط المعاينة',en:'Consultation style'},type:'payslip',paperFormat:'A4',templateMode:'html',fontFamily:"'IBM Plex Mono', 'IBM Plex Sans Arabic', monospace",isDefault:false,htmlContent:consultationHtml,consultationStyleVersion:6,versions:[]});else if(Number(consultationTemplate.consultationStyleVersion||0)<6){consultationTemplate.htmlContent=consultationHtml;consultationTemplate.templateMode='html';consultationTemplate.fontFamily="'IBM Plex Mono', 'IBM Plex Sans Arabic', monospace";consultationTemplate.consultationStyleVersion=6;consultationTemplate.headerHtml='';consultationTemplate.footerHtml='';await this.rawPut('documentTemplates',consultationTemplate);}
    const classicTpl=await this.getById('documentTemplates','doc-tpl-payslip-classic');if(classicTpl&&(await this.getById('documentTemplates','doc-tpl-payslip-modern'))){classicTpl.isDefault=false;if(!classicTpl.headerHtml)classicTpl.headerHtml=header306;if(!classicTpl.footerHtml)classicTpl.footerHtml=footer306;await this.rawPut('documentTemplates',classicTpl);}
    // 310 Fiscal identifiers per trade register (multiple RC support)
    if((await this.getAll('tradeRegisters')).length===0)await this.save('tradeRegisters',{id:'trade-register-main',registerKind:'principal',isDefault:true,registerNumber:'16/00-0987654B19',legalName:'SARI SYSTÈME',legalForm:'SARL',activity:'Distribution de matériel médical et consommables',address:'Lotissement Medical, Bab Ezzouar, 16024 Alger',nif:'001616098765432',nai:'1602409876',nis:'001616012345678',issueDate:'2019-01-01',status:'active',notesHtml:''});
    const registers=await this.getAll('tradeRegisters');if(registers.length&&!registers.some(x=>x.registerKind==='principal')){registers[0].registerKind='principal';await this.rawPut('tradeRegisters',registers[0]);}if(registers.length&&!registers.some(x=>x.isDefault)){const principal=registers.find(x=>x.registerKind==='principal')||registers[0];principal.isDefault=true;await this.rawPut('tradeRegisters',principal);}
    // 309.4 Holiday source configuration (default: automatic religious calculation)
    if(!await this.getById('settings','holiday-config'))await this.save('settings',{id:'holiday-config',religiousSource:'auto',autoFetchServer:true,importMapping:{csv:{date:'date',fr:'name_fr',ar:'name_ar',en:'name_en',isFixed:'is_fixed',notes:'notes'},json:{date:'date',fr:'name.fr',ar:'name.ar',en:'name.en',isFixed:'isFixed',notes:'notes'}},updatedAt:new Date().toISOString()});
    // 319/321 — reusable position responsibilities and certificate types.
    const functionSeeds=[
      {id:'fn-stock-1',position:'Gestionnaire stocks',title:'Assurer la réception, le stockage et la traçabilité des lots',description:'Contrôler les mouvements, dates de péremption et conditions de conservation.',isActive:true,order:1},
      {id:'fn-sales-1',position:'Commerciale B2B',title:'Développer et suivre le portefeuille clients',description:'Préparer les offres, assurer le suivi commercial et respecter la confidentialité.',isActive:true,order:1}
    ];for(const row of functionSeeds)if(!await this.getById('positionFunctions',row.id))await this.save('positionFunctions',row);
    const certificateSeeds=[
      {id:'cert-with-salary',name:{fr:'Attestation avec salaire',ar:'شهادة عمل مع الراتب',en:'Certificate with salary'},includeSalary:true,includeFunctions:false,isActive:true},
      {id:'cert-without-salary',name:{fr:'Attestation sans salaire',ar:'شهادة عمل بدون راتب',en:'Certificate without salary'},includeSalary:false,includeFunctions:false,isActive:true},
      {id:'cert-with-functions',name:{fr:'Attestation avec fonctions et tâches',ar:'شهادة عمل مع المهام',en:'Certificate with job functions'},includeSalary:false,includeFunctions:true,isActive:true}
    ];for(const row of certificateSeeds)if(!await this.getById('certificateTemplates',row.id))await this.save('certificateTemplates',row);
    // 323–331 configurable HR document/content templates.
    if(!await this.getById('contractTemplates','contract-template-algeria-default'))await this.save('contractTemplates',{id:'contract-template-algeria-default',name:'Contrat algérien standard',contractType:'CDI',description:'Modèle notarial conforme aux clauses SARI',clausesHtml:'<p>Les clauses légales et les fonctions du poste sont injectées automatiquement.</p>',isActive:true,isDefault:true,createdAt:new Date().toISOString()});
    if(!await this.getById('conflictDeclarationTemplates','conflict-template-default'))await this.save('conflictDeclarationTemplates',{id:'conflict-template-default',name:'Déclaration standard de conflits d’intérêts',isActive:true,isDefault:true,steps:[{id:'identity',title:'Identification'},{id:'questions',title:'Questions'},{id:'commitments',title:'Engagements'}],questions:[{id:'external',label:'Exercez-vous une activité externe ?',inputType:'text',required:false},{id:'conflict',label:'Avez-vous un intérêt susceptible de créer un conflit ?',inputType:'checkbox',required:true}],commitments:[{id:'ethics',label:'Conduite éthique et loyale'},{id:'confidentiality',label:'Confidentialité'},{id:'noConflicts',label:'Absence de conflit non déclaré'}],createdAt:new Date().toISOString()});
    const positions=[{id:'position-stock',name:'Gestionnaire stocks',department:'Logistique',isActive:true},{id:'position-sales',name:'Commerciale B2B',department:'Commercial',isActive:true},{id:'position-director',name:'Directrice générale',department:'Direction',isActive:true}];for(const row of positions)if(!await this.getById('jobPositions',row.id))await this.save('jobPositions',row);
    // 304.5 Portal access policy default (restriction disabled until an Administrator enables it)
    const settings=await this.getById('settings','app-settings')||{id:'app-settings'};
    if(!settings.portalAccessPolicy){settings.portalAccessPolicy={enabled:false,blockedModules:['payslips','tasks','documents','messages'],exemptRoles:['admin'],messageI18n:{fr:'Votre espace est restreint tant que le parcours d’intégration (règlement, CGU, signature et déclaration) n’est pas terminé.',ar:'مساحتك مقيدة حتى إتمام مسار الاندماج (النظام الداخلي، الشروط العامة، التوقيع والتصريح).',en:'Your workspace is restricted until the onboarding process (rules, terms, signature and declaration) is completed.'}};await this.save('settings',settings);}
    // Grant view-only access on the new HR screens to observers so the calendar stays consultable.
    const roles=await this.getAll('roles');for(const role of roles){if(role.id==='admin')continue;const additions=role.id==='readonly'?['leaves.view','contracts.view','occasionalWorkers.view']:['leaves.view'];role.permissions=[...new Set([...(role.permissions||[]),...additions])];await this.save('roles',role);}
  }
  async ensureSariReferencePrefixes(){const labels={FAV:{fr:'Facture vente',ar:'فاتورة بيع',en:'Sales invoice'},FAC:{fr:'Facture achat',ar:'فاتورة شراء',en:'Purchase invoice'},DVV:{fr:'Devis vente',ar:'عرض سعر بيع',en:'Sales quote'},DVA:{fr:'Devis achat',ar:'عرض سعر شراء',en:'Purchase quote'},BCV:{fr:'Commande vente',ar:'طلبية بيع',en:'Sales order'},BCA:{fr:'Commande achat',ar:'طلبية شراء',en:'Purchase order'},LIV:{fr:'Bon de livraison',ar:'وصل تسليم',en:'Delivery note'},REC:{fr:'Bon de réception',ar:'وصل استلام',en:'Goods receipt'},FAR:{fr:'Facture de route',ar:'فاتورة الطريق',en:'Route invoice'},LOT:{fr:'Lot / Batch',ar:'دفعة / لوت',en:'Lot / Batch'},JOB:{fr:'Offre d’emploi',ar:'عرض عمل',en:'Job posting'},CHA:{fr:'Charge / Dépense',ar:'عبء / مصروف',en:'Expense / Charge'},REV:{fr:'Revenu',ar:'إيراد',en:'Revenue'},MIS:{fr:'Mission',ar:'مهمة',en:'Mission'},CAT:{fr:'Catalogue',ar:'كتالوج',en:'Catalogue'},DOC:{fr:'Document',ar:'مستند',en:'Document'},RAP:{fr:'Rapport',ar:'تقرير',en:'Report'},LET:{fr:'Lettre / Courrier',ar:'خطاب / مراسلة',en:'Letter'},MOD:{fr:'Modèle de document',ar:'نموذج مستند',en:'Document template'},FIS:{fr:'Dossier fiscal',ar:'ملف جبائي',en:'Fiscal record'},STE:{fr:'Entrée de stock',ar:'إدخال المخزون',en:'Stock entry'},STS:{fr:'Sortie de stock',ar:'إخراج المخزون',en:'Stock exit'},CON:{fr:'Consultation / Appel d’offres',ar:'استشارة / مناقصة',en:'Tender'},EMP:{fr:'Employé',ar:'موظف',en:'Employee'},ADM:{fr:'Administration',ar:'إدارة',en:'Administration'},REG:{fr:'Registre de commerce',ar:'سجل تجاري',en:'Trade register'},PVE:{fr:'Procès-verbal',ar:'محضر',en:'Minutes'},NIS:{fr:'N° statistique (NIS)',ar:'الرقم الإحصائي (NIS)',en:'Statistical ID (NIS)'},NIF:{fr:'N° fiscal (NIF)',ar:'الرقم الجبائي (NIF)',en:'Tax ID (NIF)'},NAI:{fr:'Article fiscal (NAI)',ar:'المادة الجبائية (NAI)',en:'Tax article (NAI)'},INV:{fr:'Inventaire',ar:'جرد',en:'Inventory'},CLI:{fr:'Client',ar:'زبون',en:'Customer'},FOU:{fr:'Fournisseur',ar:'مورّد',en:'Supplier'},PRO:{fr:'Produit',ar:'منتج',en:'Product'},BAN:{fr:'Compte bancaire',ar:'حساب بنكي',en:'Bank account'},IMP:{fr:'Import',ar:'استيراد',en:'Import'},EXP:{fr:'Export',ar:'تصدير',en:'Export'},G50:{fr:'Déclaration G50',ar:'تصريح G50',en:'G50 declaration'},TEM:{fr:'Modèle de document',ar:'نموذج مستند',en:'Document template'}};if(!await this.getById('documentCodes','FAR'))await this.save('documentCodes',{id:'FAR',code:'FAR',designation:'Facture de route',designationI18n:labels.FAR,description:'Document commercial de route réservé aux administrateurs autorisés.',mask:'SARI-FAR{YY}-{SEQ}',example:'SARI-FAR26-00001',maskType:'Standard',sequenceMinDigits:5,resetFrequency:'yearly',isActive:true,subTypeOptions:[]});if(!await this.getById('documentCodes','JOB'))await this.save('documentCodes',{id:'JOB',code:'JOB',designation:'Offre d’emploi',designationI18n:{fr:'Offre d’emploi',ar:'عرض عمل',en:'Job posting'},description:'Recruitment job posting',mask:'SARI-JOB{YY}-{SEQ}',example:'SARI-JOB26-00001',maskType:'Standard',sequenceMinDigits:5,resetFrequency:'yearly',isActive:true,subTypeOptions:[]});if(!await this.getById('documentCodes','LOT'))await this.save('documentCodes',{id:'LOT',code:'LOT',designation:'Lot / Batch',designationI18n:labels.LOT,description:'Numéro de lot / batch — traçabilité des produits (masque configurable dans Types de documents).',mask:'SARI-LOT{YY}-{SEQ}',example:'SARI-LOT26-00001',maskType:'Standard',sequenceMinDigits:5,resetFrequency:'yearly',isActive:true,subTypeOptions:[]});const complianceCodes=[['CNS','Déclaration CNAS','تصريح CNAS','CNAS declaration'],['CNP','Paiement CNAS','دفع CNAS','CNAS payment'],['CSN','Déclaration CASNOS','تصريح CASNOS','CASNOS declaration'],['CSP','Paiement CASNOS','دفع CASNOS','CASNOS payment'],['ACT','Actionnaire','مساهم','Shareholder'],['RGC','Registre société','سجل الشركة','Company register'],['SOC','Compte social','حساب اجتماعي','Social account'],['REQ','Demande commerce','طلب تجاري','Trade request'],['PAY','Fiche de paie','قسيمة الراتب','Payslip']];for(const[code,fr,ar,en]of complianceCodes)if(!await this.getById('documentCodes',code))await this.save('documentCodes',{id:code,code,designation:fr,designationI18n:{fr,ar,en},description:en,mask:`SARI-${code}{YY}-{SEQ}`,example:`SARI-${code}26-00001`,maskType:'Standard',sequenceMinDigits:5,resetFrequency:'yearly',isActive:true,subTypeOptions:[]});try{for(const item of await this.getAll('casnosPayments'))if(!item.referenceCode){await this.applyDerivedReference('casnosPayments',item);if(item.referenceCode)await this.save('casnosPayments',item);}}catch(error){console.warn('CASNOS payment reference backfill failed',error);}try{for(const item of await this.getAll('cnasPayments'))if(!item.referenceCode){await this.applyDerivedReference('cnasPayments',item);if(item.referenceCode)await this.save('cnasPayments',item);}}catch(error){console.warn('CNAS payment reference backfill failed',error);}const csp=await this.getById('documentCodes','CSP');if(csp&&(csp.mask==='SARI-CSP{YY}-{SEQ}'||csp.mask==='SARI-{DECLARATIONREF}-P{SEQ}')){csp.mask='{DECLARATIONREF}-P{SEQ}';csp.example='SARI-CSN26-00007-P00012';csp.description='CASNOS payment: declaration reference + payment sequence (e.g. SARI-CSN26-00007-P00012).';await this.rawPut('documentCodes',csp);try{for(const item of await this.getAll('casnosPayments')){await this.applyDerivedReference('casnosPayments',item);await this.save('casnosPayments',item);}}catch(error){console.warn('CASNOS payment code migration failed',error);}}const cnp=await this.getById('documentCodes','CNP');if(cnp&&(cnp.mask==='SARI-CNP{YY}-{SEQ}'||cnp.mask==='SARI-{DECLARATIONREF}-P{SEQ}')){cnp.mask='{DECLARATIONREF}-P{SEQ}';cnp.example='SARI-CNS26-00007-P00012';cnp.description='CNAS payment: declaration reference + payment sequence (e.g. SARI-CNS26-00007-P00012).';await this.rawPut('documentCodes',cnp);try{for(const item of await this.getAll('cnasPayments')){await this.applyDerivedReference('cnasPayments',item);await this.save('cnasPayments',item);}}catch(error){console.warn('CNAS payment code migration failed',error);}}const pay=await this.getById('documentCodes','PAY');if(pay){pay.mask='SARI-PAY{YY}{MM}{PAYTYPE}{DD}-{EMPSEQ}';pay.example='SARI-PAY2603MO05-00042';pay.description='Section 306 : année, mois, type de paiement, jour de paiement et séquence employé.';pay.maskType='Standard';pay.resetFrequency='monthly';await this.rawPut('documentCodes',pay);}for(const definition of await this.getAll('documentCodes')){const snapshot=JSON.stringify([definition.designation,definition.description,definition.designationI18n,definition.mask,definition.example]);if(labels[definition.code]){const hadFrench=Boolean(definition.designationI18n?.fr);definition.designationI18n={...labels[definition.code],...(definition.designationI18n||{})};if(!definition.designationI18n.fr)definition.designationI18n.fr=labels[definition.code].fr;if(!hadFrench)definition.designation=labels[definition.code].fr;if(definition.code==='FAR'){definition.designation=labels.FAR.fr;definition.description='Document commercial de route réservé aux administrateurs autorisés.';}}if(!String(definition.mask||'').startsWith('SARI-')&&!String(definition.mask||'').startsWith('{')){definition.mask=`SARI-${definition.mask}`;definition.example=definition.example?.startsWith('SARI-')?definition.example:`SARI-${definition.example||definition.code}`;}if(JSON.stringify([definition.designation,definition.description,definition.designationI18n,definition.mask,definition.example])!==snapshot)await this.save('documentCodes',definition);else await this.rawPut('documentCodes',definition);}}
  async backfillNumericIdsAndReferences(){const stores=Array.from(this.db.objectStoreNames).filter(name=>!['recordSequences'].includes(name));for(const storeName of stores){const sourceRows=await this.rawGetAll(storeName),rows=this.usesReferenceOrder(storeName)?window.SariCore.ordering.stableOrder(sourceRows):sourceRows,seen=new Set();let next=Math.max(0,...rows.map(row=>Number(row.numericId)||0))+1;for(let index=0;index<rows.length;index++){const row=rows[index];let numericId=Number(row.numericId);if(!Number.isInteger(numericId)||numericId<1||seen.has(numericId)){while(seen.has(next))next++;numericId=next++;row.numericId=numericId;}seen.add(numericId);if(this.usesReferenceOrder(storeName))row.order=index+1;await this.applyDerivedReference(storeName,row);await this.rawPut(storeName,row);}await this.rawPut('recordSequences',{id:storeName,value:Math.max(0,...seen),updatedAt:new Date().toISOString()});}}

  /* ---- Fiscal years: logical separation of pieces by year (docs/fiscal-years.md) ---- */
  fiscalCore(){return globalThis.SariCore?.fiscal||null;}
  async loadFiscalYears(force=false){
    if(this._fiscalYearsCache&&!force)return this._fiscalYearsCache;
    try{this._fiscalYearsCache=await this.rawGetAll('fiscalYears');}catch(error){this._fiscalYearsCache=[];}
    return this._fiscalYearsCache||[];
  }
  fiscalYearPrivileged(){try{return Boolean(window.auth?.can?.('fiscalYears','reopen')||window.auth?.can?.('fiscalYears','close'));}catch(error){return false;}}
  async ensureFiscalYearRecordForDate(dateStr,years){
    const core=this.fiscalCore();if(!core)return null;
    const match=String(dateStr||'').match(/^(\d{4})-/);if(!match)return null;
    const code=match[1],id=core.fiscalYearIdForCode(code);
    const existing=(this._fiscalYearsCache||years||[]).find(year=>year.id===id);
    if(existing)return existing;
    const previous=[...(this._fiscalYearsCache||years||[])].filter(year=>String(year.endDate)<`${code}-01-01`).sort((a,b)=>String(b.endDate).localeCompare(String(a.endDate)))[0];
    const record=core.createFiscalYear(code,{previousFiscalYearId:previous?.id||null,openedAt:new Date().toISOString(),openedBy:window.auth?.currentUser?.id||'system',history:[{toStatus:'open',at:new Date().toISOString(),by:window.auth?.currentUser?.name||'system',reason:'Ouverture automatique au premier rattachement de pièce (date métier hors exercice configuré).'}]});
    await this.rawPut('fiscalYears',record);
    this._fiscalYearsCache=[...(this._fiscalYearsCache||[]),record];
    return record;
  }
  async ensureFiscalYears(){
    const core=this.fiscalCore();if(!core)return[];
    const existing=await this.rawGetAll('fiscalYears');
    const byId=new Map(existing.map(year=>[year.id,year]));
    const candidates=[new Date().toISOString().slice(0,10)];
    for(const storeName of['orders','purchaseDocuments','taxRecords','payslips']){
      for(const row of await this.rawGetAll(storeName))candidates.push(core.businessDateOf(storeName,row));
    }
    const codes=core.fiscalYearCodesFromDates(candidates).map(Number).filter(value=>Number.isInteger(value));
    const currentYear=new Date().getFullYear();
    const minYear=codes.length?Math.min(...codes,currentYear):currentYear;
    const maxYear=Math.max(currentYear,...codes);
    for(let yearNumber=minYear;yearNumber<=maxYear;yearNumber++){
      const code=String(yearNumber),id=core.fiscalYearIdForCode(code);
      if(!byId.has(id)){
        const record=core.createFiscalYear(code,{status:'open',previousFiscalYearId:yearNumber>minYear?core.fiscalYearIdForCode(String(yearNumber-1)):null,openedAt:new Date().toISOString(),openedBy:'system',history:[{toStatus:'open',at:new Date().toISOString(),by:'system',reason:'Création automatique (rétro-compatibilité des pièces existantes).'}]});
        await this.rawPut('fiscalYears',record);byId.set(id,record);
      }
    }
    for(const year of byId.values()){
      if(!year.previousFiscalYearId){
        const previousId=core.fiscalYearIdForCode(String(Number(year.code)-1));
        if(byId.has(previousId)){year.previousFiscalYearId=previousId;await this.rawPut('fiscalYears',year);}
      }
    }
    this._fiscalYearsCache=[...byId.values()];
    // Roles already entitled to taxes/reports can view fiscal years.
    try{
      const roles=await this.rawGetAll('roles');
      for(const role of roles){
        if(role.id==='admin')continue;
        const permissions=role.permissions||[];
        const entitled=permissions.includes('taxes.view')||permissions.includes('taxes.*')||permissions.includes('reports.view')||permissions.includes('reports.*')||permissions.includes('settings.view')||permissions.includes('settings.*');
        if(entitled&&!permissions.includes('fiscalYears.view')){role.permissions=[...permissions,'fiscalYears.view'];await this.rawPut('roles',role);}
      }
    }catch(error){console.warn('[SariDB] fiscalYears.view role grant skipped:',error);}
    return this._fiscalYearsCache;
  }
  async assignFiscalYearFields(){
    const core=this.fiscalCore();if(!core)return 0;
    const years=await this.loadFiscalYears(true);
    if(!years.length)return 0;
    let updated=0;
    for(const storeName of core.FISCAL_STORES){
      const rows=await this.rawGetAll(storeName);
      if(['orders','purchaseDocuments'].includes(storeName)){
        const assignments=core.assignFiscalSequences(rows,years,storeName);
        for(const row of rows){
          const assignment=assignments.get(row.id);if(!assignment)continue;
          if(row.fiscalYearId!==assignment.fiscalYearId||row.fiscalYearCode!==assignment.fiscalYearCode||row.fiscalSequence!==assignment.fiscalSequence){
            Object.assign(row,assignment);await this.rawPut(storeName,row);updated++;
          }
        }
      }else{
        for(const row of rows){
          const year=core.resolveRecordFiscalYear(row,years,storeName);if(!year)continue;
          if(row.fiscalYearId!==year.id||row.fiscalYearCode!==year.code){row.fiscalYearId=year.id;row.fiscalYearCode=year.code;await this.rawPut(storeName,row);updated++;}
        }
      }
    }
    return updated;
  }
  async stampFiscalYear(storeName,data,existing){
    const core=this.fiscalCore();
    if(!core||!core.FISCAL_STORES.has(storeName)||!data)return data;
    let years=await this.loadFiscalYears();
    const businessDate=core.businessDateOf(storeName,data);
    if(businessDate&&years.length&&!core.resolveFiscalYear(years,businessDate)){
      await this.ensureFiscalYearRecordForDate(businessDate,years);
      years=this._fiscalYearsCache||years;
    }
    const privileged=this.fiscalYearPrivileged();
    const storedYear=existing?(core.fiscalYearById(years,existing.fiscalYearId)||core.resolveFiscalYear(years,core.businessDateOf(storeName,existing))):null;
    if(storedYear&&!core.canModifyFiscalYear(storedYear,privileged))throw new Error(`Exercice fiscal ${storedYear.code} verrouillé (${storedYear.status}) : modification interdite. Réouverture via la permission fiscalYears.reopen uniquement.`);
    const targetYear=businessDate?core.resolveFiscalYear(years,businessDate):storedYear;
    if(targetYear&&targetYear.id!==storedYear?.id&&!core.canModifyFiscalYear(targetYear,privileged))throw new Error(`Exercice fiscal ${targetYear.code} verrouillé (${targetYear.status}) : création ou rattachement interdit dans un exercice clôturé.`);
    if(targetYear){data.fiscalYearId=targetYear.id;data.fiscalYearCode=targetYear.code;}
    if(['orders','purchaseDocuments'].includes(storeName)&&targetYear){
      const yearChanged=Boolean(existing&&existing.fiscalYearId&&existing.fiscalYearId!==targetYear.id);
      if(!existing?.fiscalSequence||yearChanged){
        const rows=await this.rawGetAll(storeName);
        data.fiscalSequence=core.nextFiscalSequence(rows,years,storeName,data);
      }else{
        data.fiscalSequence=existing.fiscalSequence;
      }
    }
    return data;
  }

  async getAll(storeName) {
    await this.init();
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([storeName], 'readonly');
      const store = transaction.objectStore(storeName);
      const request = store.getAll();

      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async getById(storeName, id) {
    await this.init();
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([storeName], 'readonly');
      const store = transaction.objectStore(storeName);
      const request = store.get(id);

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async migrateGedDocumentsToDisk(){const documents=await this.rawGetAll('documents');let migrated=0;for(const document of documents){let stored=document;if(document.data&&!document.storagePath)stored=await this.persistDocumentToDisk(document);else if(document.storagePath&&Number(document.fileNamingVersion||0)<2)stored=await this.syncDocumentDiskMetadata({...document,fileNamingVersion:2},{...document,fileCode:'__legacy__'});if(stored.storageMode==='disk'&&JSON.stringify(stored)!==JSON.stringify(document)){stored.fileNamingVersion=2;await this.rawPut('documents',stored);migrated++;}}if(migrated)console.info(`[GED] ${migrated} document(s) migrated/renamed in the local GED folder.`);return migrated;}
  documentFileCode(data={}){const name=String(data.name||'document').replace(/\.[^.]+$/,'');return String(data.referenceCode||data.code||data.fileCode||name||data.id||'GED').trim();}
  async persistDocumentToDisk(data){if(!data?.data)return data;try{const response=await fetch('/api/ged/files',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:data.id,name:data.name,fileCode:this.documentFileCode(data),documentType:data.documentType||data.category||'autre',mimeType:data.mimeType,data:data.data})});if(!response.ok)throw Error((await response.json()).error||'GED disk write failed');const result=await response.json();return{...data,data:'',storagePath:result.storagePath,diskPath:result.diskPath,fileName:result.fileName,fileCode:result.fileCode||this.documentFileCode(data),size:result.size||data.size,storageMode:'disk',fileNamingVersion:2};}catch(error){console.warn('[GED] Disk storage unavailable; retaining offline IndexedDB content.',error);return{...data,storageMode:'indexeddb-fallback'};}}
  async syncDocumentDiskMetadata(data,existing){if(!existing?.storagePath)return data;const fileCode=this.documentFileCode(data),documentType=data.documentType||data.category||'autre';if(fileCode===existing.fileCode&&documentType===(existing.documentType||existing.category||'autre')&&data.name===existing.name)return data;try{const response=await fetch('/api/ged/files',{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({storagePath:existing.storagePath,id:data.id,name:data.name,fileCode,documentType})});if(!response.ok)throw Error((await response.json()).error||'GED disk rename failed');const result=await response.json();return{...data,storagePath:result.storagePath,diskPath:result.diskPath,fileName:result.fileName,fileCode:result.fileCode,storageMode:'disk',fileNamingVersion:2};}catch(error){console.warn('[GED] Disk rename failed',error);return data;}}
  async removeDocumentFromDisk(record){if(!record?.storagePath)return;try{await fetch('/api/ged/files',{method:'DELETE',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({storagePath:record.storagePath})});}catch(error){console.warn('[GED] Disk delete failed',error);}}

  async save(storeName, data) {
    await this.init();
    const existing=storeName!=='recordSequences'&&data.id?await this.getById(storeName,data.id):null;
    if(storeName==='fiscalYears')this._fiscalYearsCache=null;
    if(storeName==='documents')data=data.data?await this.persistDocumentToDisk(data):await this.syncDocumentDiskMetadata(data,existing);
    if(storeName!=='recordSequences'){if(existing?.numericId)data.numericId=existing.numericId;else if(!Number.isInteger(data.numericId)||data.numericId<1)data.numericId=await this.nextNumericId(storeName);data=await this.stampFiscalYear(storeName,data,existing);if(this.usesReferenceOrder(storeName))data=await this.resequenceReferenceStore(storeName,data,data.order);else await this.applyDerivedReference(storeName,data);}
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([storeName], 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.put(data);

      request.onsuccess = async () => {try{if(window.dbAdapter?.currentDriver!=='indexeddb'&&window.dbAdapter?.driverConfig?.serverManaged&&!window.syncController?.suppressBridge&&window.SariCore?.db?.isExternalSyncStore(storeName)!==false)await window.syncController?.enqueueExternalOnly(storeName,'save',data);}catch(error){console.warn('[SariDB] enqueueExternalOnly(save) failed',storeName,error);}resolve(data);};
      request.onerror = () => reject(request.error);
    });
  }

  async delete(storeName, id) {
    await this.init();
    const existing=await this.getById(storeName,id);
    const fiscalCore=this.fiscalCore();
    if(fiscalCore&&fiscalCore.FISCAL_STORES.has(storeName)&&existing){
      const years=await this.loadFiscalYears();
      const year=fiscalCore.fiscalYearById(years,existing.fiscalYearId)||fiscalCore.resolveRecordFiscalYear(existing,years,storeName);
      if(year&&!fiscalCore.canModifyFiscalYear(year,this.fiscalYearPrivileged()))throw new Error(`Exercice fiscal ${year.code} verrouillé (${year.status}) : suppression interdite sur une pièce clôturée. Utilisez un avoir, une facture rectificative ou une écriture de régularisation sur l'exercice suivant.`);
    }
    if(storeName==='documents'&&existing?.storagePath)await this.removeDocumentFromDisk(existing);
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([storeName], 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.delete(id);

      request.onsuccess = async () => {try{if(existing&&window.dbAdapter?.currentDriver!=='indexeddb'&&window.dbAdapter?.driverConfig?.serverManaged&&!window.syncController?.suppressBridge&&window.SariCore?.db?.isExternalSyncStore(storeName)!==false)await window.syncController?.enqueueExternalOnly(storeName,'delete',{id,numericId:existing.numericId});}catch(error){console.warn('[SariDB] enqueueExternalOnly(delete) failed',storeName,error);}try{if(this.usesReferenceOrder(storeName))await this.resequenceReferenceStore(storeName);}catch(error){console.warn('[SariDB] resequence after delete failed',storeName,error);}resolve(true);};
      request.onerror = () => reject(request.error);
    });
  }

  async count(storeName) {
    await this.init();
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([storeName], 'readonly');
      const store = transaction.objectStore(storeName);
      const request = store.count();

      request.onsuccess = () => resolve(request.result || 0);
      request.onerror = () => reject(request.error);
    });
  }

  async clearStore(storeName) {
    await this.init();
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([storeName], 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.clear();

      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  }

  async exportJSON() {
    await this.init();
    const stores = [
      'products',
      'warehouses',
      'suppliers',
      'shipments',
      'tenders',
      'customers',
      'orders',
      'notifications',
      'settings',
      'auditLogs',
      'checklistItems', 'checklistTemplates', 'documents', 'employees', 'missions',
      'jobPostings', 'candidates', 'tasks', 'taskStages', 'roles', 'documentTemplates',
      'vatRates', 'documentCodes', 'sequenceCounters', 'conversations', 'messages', 'careerRecords',
      'purchaseDocuments', 'documentLinks', 'paymentMethods', 'banks', 'bankAccounts', 'coupons', 'referrals',
      'taxRecords', 'g50Payments', 'attendance', 'performanceRecords', 'salaryHistory', 'taskHistory',
      'clientTypes', 'supplierTypes', 'bankTypes', 'companyTypes', 'countries', 'productCategories', 'salesStages',
      'productLots', 'stockMovements', 'inventoryCounts', 'importProfiles', 'apiTokens', 'apiEndpoints', 'logisticsStatuses', 'incoterms', 'paymentTransactions', 'reportAnnotations', 'entityTranslations', 'translationTexts', 'gedCategories', 'gedModules', 'gedTags', 'gedTypes', 'configurableOptions', 'userProfiles', 'barcodeLabelSettings', 'cnasDeclarations', 'cnasPayments', 'casnosDeclarations', 'casnosPayments', 'shareholders', 'shareholderHistory', 'companyRegisters', 'socialAccounts', 'companyMinutes', 'tradeRegisters', 'tradeRegisterHistory', 'commerceRequests', 'payslips', 'leaveTypes', 'publicHolidays', 'leaveRequests', 'workedHolidays', 'paymentTypes', 'employmentContracts', 'ruleAcceptances', 'conflictDeclarations', 'workRules', 'occasionalWorkers', 'workerAssignments', 'onboardingStates', 'positionFunctions', 'workCertificates', 'certificateTemplates', 'contractTemplates', 'conflictDeclarationTemplates', 'jobPositions'
    ];
    const exportData = {
      exportedAt: new Date().toISOString(),
      appName: 'SARI Système - ERP Medical Distribution Algérie',
      data: {}
    };

    for (const s of stores) {
      exportData.data[s] = await this.getAll(s);
    }
    return exportData;
  }

  async exportSQL() {
    await this.init();const stores=Array.from(this.db.objectStoreNames).filter(name=>!['recordSequences'].includes(name)),escape=value=>String(value??'').replace(/\\/g,'\\\\').replace(/'/g,"''").replace(/\0/g,'');let sql=`-- SARI Système complete MySQL dump\n-- Generated ${new Date().toISOString()}\nSET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\n\n`;
    for(const storeName of stores){const table=`sari_${storeName.replace(/([a-z])([A-Z])/g,'$1_$2').replace(/[^a-z0-9_]/gi,'_').toLowerCase()}`,rows=await this.getAll(storeName);sql+=`DROP TABLE IF EXISTS \`${table}\`;\nCREATE TABLE \`${table}\` (\n  \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,\n  \`legacy_uid\` VARCHAR(255) NULL,\n  \`reference_code\` VARCHAR(180) NULL,\n  \`payload_json\` JSON NOT NULL,\n  \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,\n  PRIMARY KEY (\`id\`), UNIQUE KEY \`uq_${table}_legacy_uid\` (\`legacy_uid\`)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n`;
      if(rows.length){const values=rows.map(row=>`(${Number(row.numericId)||'NULL'},'${escape(row.id)}',${row.referenceCode?`'${escape(row.referenceCode)}'`:'NULL'},'${escape(JSON.stringify(row))}')`);sql+=`INSERT INTO \`${table}\` (\`id\`,\`legacy_uid\`,\`reference_code\`,\`payload_json\`) VALUES\n${values.join(',\n')};\n`; }sql+='\n';
    }return sql+'SET FOREIGN_KEY_CHECKS=1;\n';
  }

  async importJSON(jsonData) {
    await this.init();
    if (!jsonData || !jsonData.data) {
      throw new Error('Invalid JSON backup file structure');
    }
    const stores = Object.keys(jsonData.data);
    for (const storeName of stores) {
      if (this.db.objectStoreNames.contains(storeName)) {
        await this.clearStore(storeName);
        const records = jsonData.data[storeName];
        for (const item of records) {
          await this.save(storeName, item);
        }
      }
    }
    console.log('[SariDB] Successfully imported backup data');
    return true;
  }

  async seedTranslationTexts(){const hash=value=>{let h=5381;for(const char of value)h=((h<<5)+h)^char.charCodeAt(0);return(h>>>0).toString(36);};for(const [language,values] of Object.entries(TRANSLATIONS))for(const [key,value] of Object.entries(values)){const id=`ui:${key}:${language}`;if(!await this.getById('translationTexts',id))await this.save('translationTexts',{id,scope:'ui',translationKey:key,sourceText:TRANSLATIONS.fr[key]||value,language,value,updatedAt:new Date().toISOString()});}if(globalThis.UICopy)for(const [source,values] of Object.entries(UICopy.phrases))for(const language of ['fr','ar','en']){const value=language==='fr'?source:values[language];if(!value)continue;const id=`copy:${hash(source)}:${language}`;if(!await this.getById('translationTexts',id))await this.save('translationTexts',{id,scope:'copy',translationKey:hash(source),sourceText:source,language,value,updatedAt:new Date().toISOString()});}}

  async seedTranslationData() {
    const name=(fr,ar,en)=>({fr,ar,en});
    const categories=[['invoices','Factures & commandes','الفواتير والطلبيات','Invoices & orders'],['imports','Importations','الواردات','Imports'],['exports','Exportations','الصادرات','Exports'],['fiscal','Fiscalité','الجباية','Tax & fiscal'],['consultations','Consultations','الاستشارات','Consultations'],['hr','Ressources humaines','الموارد البشرية','Human resources'],['other','Autres documents','وثائق أخرى','Other documents']].map(([id,fr,ar,en],order)=>({id,code:id,name:name(fr,ar,en),order,isActive:true}));
    const modules=[['order','Ventes / factures','المبيعات / الفواتير','Sales / invoices'],['purchaseDocument','Achats','المشتريات','Purchases'],['shipmentImport','Import','الاستيراد','Import'],['shipmentExport','Export','التصدير','Export'],['taxRecord','Fiscalité','الجباية','Tax'],['tender','Consultations','الاستشارات','Tenders'],['employee','Employés','الموظفون','Employees'],['mission','Missions','المهمات','Missions'],['candidate','Recrutement','التوظيف','Recruitment'],['bankAccount','Banques','البنوك','Banking']].map(([id,fr,ar,en],order)=>({id,code:id,name:name(fr,ar,en),order,isActive:true}));
    const tags=[['draft','Brouillon','مسودة','Draft'],['approved','Approuvé','موافق عليه','Approved'],['paid','Payé','مدفوع','Paid'],['closed','Clôturé','مغلق','Closed'],['urgent','Urgent','عاجل','Urgent'],['certification','Certification','شهادة','Certification'],['contract','Contrat','عقد','Contract']].map(([id,fr,ar,en],order)=>({id,code:id,name:name(fr,ar,en),order,isActive:true}));
    const types=[['other','Autre document','وثيقة أخرى','Other document'],['contract','Contrat','عقد','Contract'],['certification','Certification','شهادة','Certification'],['invoice','Facture','فاتورة','Invoice'],['identity','Pièce d’identité','وثيقة هوية','Identity document'],['diploma','Diplôme','شهادة دراسية','Diploma'],['tender_spec','Cahier des charges','دفتر الشروط','Tender specification'],['payment_proof','Preuve de paiement','إثبات الدفع','Payment proof'],['report','Rapport','تقرير','Report']].map(([id,fr,ar,en],order)=>({id,code:id,name:name(fr,ar,en),order,isActive:true}));
    for(const row of categories)await this.save('gedCategories',row);for(const row of modules)await this.save('gedModules',row);for(const row of tags)await this.save('gedTags',row);for(const row of types)await this.save('gedTypes',row);
    const lists={documentStatus:[['draft','Brouillon','مسودة','Draft'],['approved','Approuvé','موافق عليه','Approved'],['received','Réceptionné','مستلم','Received'],['quoted','Devis émis','تم إصدار العرض','Quoted'],['confirmed','Confirmé','مؤكد','Confirmed'],['delivered','Livré','تم التسليم','Delivered'],['invoiced','Facturé','تمت الفوترة','Invoiced'],['paid','Payé','مدفوع','Paid'],['closed','Clôturé','مغلق','Closed']],taskPriority:[['low','Faible','منخفض','Low'],['normal','Normale','عادي','Normal'],['high','Haute','مرتفع','High'],['urgent','Urgente','عاجل','Urgent']],missionStatus:[['planned','Planifiée','مخططة','Planned'],['approved','Approuvée','موافق عليها','Approved'],['in_progress','En cours','قيد التنفيذ','In progress'],['completed','Terminée','منتهية','Completed']],candidateStage:[['applied','Candidature','ترشح','Applied'],['interviewing','Entretien','مقابلة','Interviewing'],['offer','Offre','عرض','Offer'],['hired','Recruté','تم التوظيف','Hired'],['rejected','Refusé','مرفوض','Rejected']],contractType:[['CDI','CDI','عقد دائم','Permanent'],['CDD','CDD','عقد محدد','Fixed-term'],['internship','Stage','تربص','Internship']],taxStatus:[['draft','Brouillon','مسودة','Draft'],['submitted','Déposé','مودع','Submitted'],['paid','Payé','مدفوع','Paid'],['closed','Clôturé','مغلق','Closed']]};
    for(const [listKey,rows] of Object.entries(lists))for(const [value,fr,ar,en] of rows)await this.save('configurableOptions',{id:`${listKey}-${value}`,listKey,value,name:name(fr,ar,en),isActive:true,order:rows.findIndex(x=>x[0]===value)});
  }

  async seedCompanyTypes() {
    const localized = (fr, ar, en) => ({ fr, ar, en });
    const rows = [
      {id:'epic',code:'01',name:localized('Établissement public (EPIC/EPA)','مؤسسة عمومية','Public establishment (EPIC/EPA)'),isActive:true},
      {id:'spa',code:'02',name:localized('SPA — Société par actions','شركة مساهمة','SPA — Joint-stock company'),isActive:true},
      {id:'sarl',code:'03',name:localized('SARL','شركة ذات مسؤولية محدودة','SARL (Ltd)'),isActive:true},
      {id:'eurl',code:'04',name:localized('EURL','شركة ذات مسؤولية وحيدة','EURL (single-member Ltd)'),isActive:true},
      {id:'snc',code:'05',name:localized('SNC / SCS','شركة تضامن','SNC / SCS (partnership)'),isActive:true},
      {id:'administration',code:'06',name:localized('Administration publique','إدارة عمومية','Public administration'),isActive:true},
      {id:'association',code:'07',name:localized('Association / ONG','جمعية','Association / NGO'),isActive:true},
      {id:'personne_physique',code:'08',name:localized('Personne physique','شخص طبيعي','Individual'),isActive:true}
    ];
    for (let index = 0; index < rows.length; index += 1) { rows[index].order = index + 1; await this.save('companyTypes', rows[index]); }
  }

  async seedConfigurationData() {
    const localized = (fr, ar, en) => ({ fr, ar, en });
    const clientTypes = [
      {id:'public_hospital',code:'01',name:localized('Hôpital public','مستشفى عمومي','Public hospital'),isActive:true},
      {id:'private_clinic',code:'02',name:localized('Clinique privée','عيادة خاصة','Private clinic'),isActive:true},
      {id:'pharmacy',code:'02',name:localized('Pharmacie','صيدلية','Pharmacy'),isActive:true},
      {id:'government',code:'03',name:localized('Organisme public','هيئة عمومية','Government organization'),isActive:true},
      {id:'international',code:'04',name:localized('Client international','عميل دولي','International client'),isActive:true}
    ];
    const supplierTypes = [
      {id:'local',code:'02',name:localized('Fournisseur national','مورد وطني','National supplier'),isActive:true},
      {id:'distributor',code:'03',name:localized('Distributeur / organisme','موزع / هيئة','Distributor / organization'),isActive:true},
      {id:'international',code:'04',name:localized('Fournisseur international','مورد دولي','International supplier'),isActive:true},
      {id:'manufacturer',code:'04',name:localized('Fabricant international','مصنع دولي','International manufacturer'),isActive:true}
    ];
    const companyTypes = [
      {id:'epic',code:'01',name:localized('Établissement public (EPIC/EPA)','مؤسسة عمومية','Public establishment (EPIC/EPA)'),isActive:true},
      {id:'spa',code:'02',name:localized('SPA — Société par actions','شركة مساهمة','SPA — Joint-stock company'),isActive:true},
      {id:'sarl',code:'03',name:localized('SARL','شركة ذات مسؤولية محدودة','SARL (Ltd)'),isActive:true},
      {id:'eurl',code:'04',name:localized('EURL','شركة ذات مسؤولية وحيدة','EURL (single-member Ltd)'),isActive:true},
      {id:'snc',code:'05',name:localized('SNC / SCS','شركة تضامن','SNC / SCS (partnership)'),isActive:true},
      {id:'administration',code:'06',name:localized('Administration publique','إدارة عمومية','Public administration'),isActive:true},
      {id:'association',code:'07',name:localized('Association / ONG','جمعية','Association / NGO'),isActive:true},
      {id:'personne_physique',code:'08',name:localized('Personne physique','شخص طبيعي','Individual'),isActive:true}
    ];
    const bankTypes = [
      {id:'bank',code:'01',name:localized('Compte bancaire','حساب بنكي','Bank account'),isActive:true},
      {id:'cash',code:'02',name:localized('Caisse','صندوق نقدي','Petty cash'),isActive:true},
      {id:'online',code:'03',name:localized('Paiement électronique','دفع إلكتروني','Online payment'),isActive:true}
    ];
    const countries = globalThis.SARI_COUNTRIES || [
      ['DZA','DZ',localized('Algérie','الجزائر','Algeria'),'DZD'],['FRA','FR',localized('France','فرنسا','France'),'EUR'],
      ['CHN','CN',localized('Chine','الصين','China'),'CNY'],['DEU','DE',localized('Allemagne','ألمانيا','Germany'),'EUR'],
      ['USA','US',localized('États-Unis','الولايات المتحدة','United States'),'USD']
    ].map(([iso3,iso2,name,currency])=>({id:iso3,code:iso3,iso2,iso3,name,currency,isActive:true}));
    const productCategories = [
      {id:'diagnostic',code:'03',name:localized('Équipement de diagnostic','معدات التشخيص','Diagnostic equipment'),isActive:true},
      {id:'consumables',code:'02',name:localized('Consommable médical','مستهلك طبي','Medical consumable'),isActive:true},
      {id:'furniture',code:'03',name:localized('Mobilier hospitalier','أثاث استشفائي','Hospital furniture'),isActive:true},
      {id:'sterilization',code:'03',name:localized('Stérilisation & laboratoire','التعقيم والمختبر','Sterilization & laboratory'),isActive:true},
      {id:'ppe',code:'01',name:localized('Protection individuelle','الحماية الفردية','PPE'),isActive:true},
      {id:'surgical',code:'04',name:localized('Chirurgie / pièce','الجراحة / قطعة غيار','Surgical / spare part'),isActive:true},
      {id:'service',code:'05',name:localized('Service','خدمة','Service'),isActive:true}
    ];
    const logisticsStatuses = [
      {id:'orderPlaced',order:1,name:localized('Commande passée','تم تقديم الطلب','Order placed'),color:'#64748B',isActive:true},
      {id:'inTransit',order:2,name:localized('En transit','قيد النقل','In transit'),color:'#009CC5',isActive:true},
      {id:'customsClearance',order:3,name:localized('Dédouanement','التخليص الجمركي','Customs clearance'),color:'#EBB51A',isActive:true},
      {id:'received',order:4,name:localized('Réceptionné','تم الاستلام','Received'),color:'#9BB024',isActive:true},
      {id:'exported',order:5,name:localized('Exporté / livré','تم التصدير / التسليم','Exported / delivered'),color:'#8B5CF6',isActive:true}
    ];
    const incoterms = ['EXW','FCA','FOB','CFR','CIF','DAP','DDP'].map(code=>({id:code,code,name:{fr:code,ar:code,en:code},isActive:true}));
    const salesStages = [
      {id:'quote',order:1,name:localized('Devis','عرض سعر','Quote'),color:'#64748B'},
      {id:'order',order:2,name:localized('Commande','طلبية','Order'),color:'#009CC5'},
      {id:'delivery',order:3,name:localized('Livraison','تسليم','Delivery'),color:'#EBB51A'},
      {id:'invoice',order:4,name:localized('Facture','فاتورة','Invoice'),color:'#8B5CF6'},
      {id:'payment',order:5,name:localized('Paiement','دفع','Payment'),color:'#9BB024'}
    ];
    for(const [store,rows] of [['clientTypes',clientTypes],['supplierTypes',supplierTypes],['bankTypes',bankTypes],['companyTypes',companyTypes],['countries',countries],['productCategories',productCategories],['logisticsStatuses',logisticsStatuses],['incoterms',incoterms],['salesStages',salesStages]]) for(const row of rows) await this.save(store,row);
    const products = await this.getAll('products');
    for(const product of products) await this.save('productLots',{id:`lot-${product.id}`,productId:product.id,lotNumber:product.lotNumber||`LOT-${product.id}`,warehouseId:product.warehouseId,quantity:Number(product.stock||0),manufacturingDate:product.manufacturingDate||'',expirationDate:product.expirationDate||'',status:'active',createdAt:new Date().toISOString()});
    const profiles = [
      {id:'import-products',recordType:'products',name:'Import Produits',columns:['order','sku','name','category','purchasePrice','sellingPrice','stock','warehouseId']},
      {id:'import-orders',recordType:'orders',name:'Import Commandes',columns:['order','referenceCode','customerId','currency','status','total']},
      {id:'import-purchases',recordType:'purchaseDocuments',name:'Import Documents Achat',columns:['order','referenceCode','supplierId','documentType','currency','status','total']}
    ]; for(const row of profiles) await this.save('importProfiles',row);
    await this.save('apiEndpoints',{id:'api-config',basePath:'/api/v1',isEnabled:true,endpoints:[{name:'products',path:'products',store:'products'},{name:'customers',path:'customers',store:'customers'},{name:'suppliers',path:'suppliers',store:'suppliers'},{name:'sales',path:'sales',store:'orders'},{name:'purchases',path:'purchases',store:'purchaseDocuments'}]});
    const roles=await this.getAll('roles');for(const role of roles){if(role.id==='admin')continue;role.permissions=[...new Set([...(role.permissions||[]),'masterData.view',role.id==='inventory'?'bulkImport.*':'bulkImport.view','api.view',role.id==='inventory'?'inventoryOps.*':'inventoryOps.view'])];await this.save('roles',role);}
  }

  async seedMultiPageInvoice(){if(!globalThis.ReferenceCodeManager)return;const products=await this.getAll('products'),customer=(await this.getAll('customers'))[0];if(!products.length||!customer)return;const items=Array.from({length:58},(_,i)=>{const p=products[i%products.length],qty=i%4+1,unitPrice=Number(p.sellingPrice||1000);return{productId:p.id,name:`${p.name} — Ligne ${i+1}`,qty,unitPrice,discountExpression:i%9===0?'5%':'0',discountPercent:i%9===0?5:0,vatRate:.19,total:unitPrice*qty*(i%9===0?.95:1)}}),subtotal=items.reduce((s,x)=>s+x.total,0),taxAmount=subtotal*.19,total=subtotal+taxAmount;const referenceCode=await ReferenceCodeManager.generate('FAV');const order={id:'order-multipage-sample',referenceCode,referenceCodes:{invoice:referenceCode},customerId:customer.id,customerName:customer.name,warehouseId:'wh-alger',items,subtotal,discountAmount:0,shippingFee:25000,taxAmount,total:total+25000,currency:'DZD',documentType:'invoice',status:'draft',paymentMethod:'bank_transfer',printHeader:'SARI SYSTÈME • FACTURE MULTI-PAGE • En-tête de continuation',documentNote:'Échantillon de validation pagination (58 lignes).',createdAt:new Date().toISOString()};if(globalThis.DocumentSecurity)await DocumentSecurity.sign(order);await this.save('orders',order);}

  async seedPaymentTransactions(){if(!globalThis.ReferenceCodeManager)return;const order=(await this.getAll('orders'))[0],purchase=(await this.getAll('purchaseDocuments'))[0];if(order&&!await this.getById('paymentTransactions','payment-client-demo'))await this.save('paymentTransactions',{id:'payment-client-demo',referenceCode:await ReferenceCodeManager.generate('REV'),partnerType:'customer',partnerId:order.customerId,partnerName:order.customerName,documentType:'order',documentId:order.id,documentReference:order.referenceCode||order.id,direction:'in',amount:Number(order.total||0),currency:order.currency||'DZD',paymentMethod:order.paymentMethod||'bank_transfer',bankAccountId:'account-bna-001',status:'completed',transactionDate:'2026-08-12',notes:'Règlement client'});if(purchase&&!await this.getById('paymentTransactions','payment-supplier-demo'))await this.save('paymentTransactions',{id:'payment-supplier-demo',referenceCode:await ReferenceCodeManager.generate('CHA'),partnerType:'supplier',partnerId:purchase.supplierId,partnerName:purchase.supplierName,documentType:'purchaseDocument',documentId:purchase.id,documentReference:purchase.referenceCode,direction:'out',amount:Number(purchase.total||0),currency:purchase.currency||'DZD',paymentMethod:'bank_transfer',bankAccountId:'account-bna-001',status:'completed',transactionDate:'2026-08-13',notes:'Paiement fournisseur'});}

  async seedBusinessData() {
    const methods = [
      { id:'pay-transfer', code:'bank_transfer', label:{fr:'Virement bancaire',ar:'تحويل بنكي',en:'Bank transfer'}, isActive:true },
      { id:'pay-check', code:'check', label:{fr:'Chèque',ar:'شيك',en:'Check'}, isActive:true },
      { id:'pay-cash', code:'cash', label:{fr:'Espèces',ar:'نقداً',en:'Cash'}, isActive:true },
      { id:'pay-card', code:'card', label:{fr:'Carte bancaire',ar:'بطاقة بنكية',en:'Card'}, isActive:true }
    ];
    for (const item of methods) await this.save('paymentMethods', item);
    const readyTemplates=[
      {id:'tpl-ready-modern',name:'Modern Médical',type:'invoice',paperFormat:'A4',accent:'#009CC5',layout:'designer',elements:[{id:'m1',kind:'field',field:'documentLogo',content:'SARI LOGO',x:35,y:30,w:150,h:70},{id:'m2',kind:'field',field:'documentNumber',content:'SARI-FAV26-00001',x:530,y:35,w:220,h:45},{id:'m3',kind:'field',field:'customerName',content:'Client',x:35,y:140,w:340,h:60},{id:'m4',kind:'field',field:'lineItems',content:'Table lignes',x:35,y:240,w:720,h:360},{id:'m5',kind:'field',field:'totals',content:'Totaux',x:510,y:650,w:245,h:100},{id:'m6',kind:'field',field:'qrCode',content:'QR',x:35,y:800,w:110,h:110},{id:'m7',kind:'field',field:'barcode',content:'Barcode',x:170,y:825,w:260,h:60}]},
      {id:'tpl-ready-compact',name:'Compact Institution',type:'all',paperFormat:'A4',accent:'#0D9488',layout:'designer',elements:[{id:'c1',kind:'field',field:'documentNumber',content:'Référence',x:35,y:35,w:260,h:45},{id:'c2',kind:'field',field:'customerName',content:'Client',x:35,y:100,w:300,h:50},{id:'c3',kind:'field',field:'lineItems',content:'Lignes',x:35,y:180,w:720,h:420},{id:'c4',kind:'field',field:'vatBreakdown',content:'TVA',x:460,y:630,w:295,h:100},{id:'c5',kind:'field',field:'amountInWords',content:'Montant en lettres',x:35,y:760,w:500,h:70}]},
      {id:'tpl-ready-letter',name:'International Letter',type:'all',paperFormat:'Letter',accent:'#334155',layout:'designer',templateMode:'designer',elements:[{id:'l1',kind:'field',field:'documentLogo',content:'Logo',x:35,y:30,w:150,h:70},{id:'l2',kind:'field',field:'supplierName',content:'Supplier',x:35,y:130,w:300,h:50},{id:'l3',kind:'field',field:'lineItems',content:'Items',x:35,y:230,w:745,h:350},{id:'l4',kind:'field',field:'totals',content:'Total',x:540,y:640,w:240,h:90},{id:'l5',kind:'field',field:'qrCode',content:'Verify',x:35,y:780,w:110,h:110}]},
      {id:'tpl-ready-html',name:'HTML Professionnel',type:'all',paperFormat:'A4',accent:'#009CC5',layout:'html',templateMode:'html',htmlContent:'<div style="font-family:Arial;padding:12mm"><header class="document-print-header" style="display:flex;justify-content:space-between;border-bottom:3px solid #009CC5"><h1>{{company.name}}</h1><div><b>{{document.title}}</b><br>{{document.reference}}</div></header><section style="padding:12px;background:#f8fafc;margin:18px 0"><h3>{{partner.name}}</h3><p>{{partner.details}}</p></section>{{lineItemsTable}}<div style="margin-left:auto;width:42%;margin-top:18px">{{totalsTable}}</div><p>{{amountInWords}}</p><footer>{{verificationUrl}}</footer></div>',versions:[]},
      {id:'tpl-ready-vat',name:'Facture TVA par article',type:'invoice',paperFormat:'A4',accent:'#009CC5',layout:'html',templateMode:'html',htmlContent:'<div style="font-family:Arial;padding:12mm"><header class="document-print-header" style="display:flex;justify-content:space-between;border-bottom:3px solid #009CC5"><div><h1>{{company.name}}</h1><p>{{company.address}}</p></div><div style="text-align:right"><h2>{{document.title}}</h2><b>{{document.reference}}</b><p>{{document.date}}</p></div></header><section style="padding:12px;background:#f8fafc;margin:18px 0"><h3>{{partner.name}}</h3><p>{{partner.details}}</p></section><h3 style="font-size:13px;margin:12px 0 6px">Détail des lignes (TVA par article)</h3>{{lineItemsVatTable}}<div style="display:flex;justify-content:space-between;margin-top:18px"><div style="width:52%"><h3 style="font-size:12px">Ventilation TVA</h3>{{vatBreakdownTable}}</div><div style="width:42%">{{totalsTable}}</div></div><p>{{amountInWords}}</p><footer style="display:flex;justify-content:space-between;margin-top:24px"><div>{{verificationUrl}}</div><div>{{document.barcode}}</div><div>{{document.qr}}</div></footer></div>',versions:[]}
    ];for(const tpl of readyTemplates)if(!await this.getById('documentTemplates',tpl.id))await this.save('documentTemplates',tpl);
    await this.save('banks',{id:'bank-bna',name:'Banque Nationale d’Algérie',swift:'BNALDZAL',country:'DZA',isActive:true});
    await this.save('bankAccounts',{id:'account-bna-001',bankId:'bank-bna',name:'Compte exploitation DZD',iban:'00100161609876543209',currency:'DZD',isDefault:true,isActive:true});
    await this.save('coupons',{id:'coupon-welcome',code:'SARI10',label:'Remise institution partenaire',discountType:'percentage',value:10,scope:'invoice',productId:'',clientIds:[],validFrom:'2026-01-01',validTo:'2026-12-31',usageLimit:100,usageCount:0,isActive:true});
    await this.save('referrals',{id:'ref-direct',name:'Vente directe SARI',type:'channel',employeeId:'emp-sales',commissionPercent:0,isActive:true});
    await this.save('attendance',{id:'attendance-demo',employeeId:'emp-sales',date:'2026-08-11',clockIn:'08:12',clockOut:'17:06',status:'present',notes:''});
    await this.save('performanceRecords',{id:'perf-demo',employeeId:'emp-sales',period:'2026-S1',evaluationDate:'2026-07-05',score:88,goals:'Développer le portefeuille CHU',kpis:'CA, nouveaux clients, taux conversion',notes:'Objectifs atteints.',status:'completed'});
    await this.save('taxRecords',{id:'tax-g50-demo',referenceCode:'G502026-08-R01',type:'G50',period:'2026-08',status:'draft',taxableRevenue:1200000,vatCollected:228000,vatDeductible:95000,amountDue:133000,createdAt:new Date().toISOString()});
    if (globalThis.ReferenceCodeManager) {
      const docs = [
        { id:'pdoc-demo-quote', documentType:'purchase_quote', code:'DVA', supplierId:'sup-de', supplierName:'BioMed Diagnostics GmbH', status:'draft', currency:'EUR', items:[{productId:'prod-002',name:'ECG 12 pistes',qty:2,unitPrice:1400,vatRate:.19,discountPercent:0,total:2800}], subtotal:2800,taxAmount:532,total:3332,createdAt:new Date().toISOString() },
        { id:'pdoc-demo-receipt', documentType:'goods_receipt', code:'REC', supplierId:'sup-cn', supplierName:'Shenzhen MediCare Tech Ltd', status:'received', currency:'USD', items:[{productId:'prod-001',name:'Moniteur patient',qty:10,unitPrice:900,vatRate:.19,discountPercent:0,total:9000}], subtotal:9000,taxAmount:1710,total:10710,createdAt:new Date().toISOString() }
      ];
      for(const doc of docs){doc.referenceCode=await globalThis.ReferenceCodeManager.generate(doc.code);await this.save('purchaseDocuments',doc);}
      await this.seedPaymentTransactions();
    }
    const roles=await this.getAll('roles');for(const role of roles){if(role.id!=='admin')role.permissions=[...new Set([...(role.permissions||[]),role.id==='import_export'?'purchases.*':role.id==='sales'?'purchases.create':'purchases.view','purchases.view','ged.view'])];await this.save('roles',role);}
  }

  async seedEnterpriseData() {
    const vats = [
      { id: 'vat-0', label: 'Exonéré / 0%', name:{fr:'Exonéré',ar:'معفى',en:'Exempt'}, percentage: 0, isDefault: false, isActive: true },
      { id: 'vat-9', label: 'TVA réduite 9%', name:{fr:'TVA réduite',ar:'ضريبة مخفضة',en:'Reduced VAT'}, percentage: 9, isDefault: false, isActive: true },
      { id: 'vat-19', label: 'TVA normale 19%', name:{fr:'TVA normale',ar:'ضريبة عادية',en:'Standard VAT'}, percentage: 19, isDefault: true, isActive: true }
    ];
    const standard = ['FAC|Purchase invoice','FAV|Sales invoice','BCA|Purchase order','CHA|Expense / Charge','REV|Revenue','MIS|Mission','CAT|Catalogue','DOC|Document','RAP|Report','LET|Letter','MOD|Model document','FIS|Fiscal record','DVV|Sales quote','BCV|Sales order','DVA|Purchase quote','LIV|Delivery note','REC|Goods receipt','STE|Stock entry','STS|Stock exit','CON|Consultation / Tender','EMP|Employee','ADM|Administration','REG|Trade register','PVE|Minutes','NIS|Statistical ID','NIF|Tax ID','NAI|Tax article','INV|Inventory','JOB|Job posting','LOT|Lot / Batch'];
    const subtypeLists = {
      CLI: [{code:'01',label:'National / Public'},{code:'02',label:'National / Private'},{code:'03',label:'National / Organization'},{code:'04',label:'International'}],
      FOU: [{code:'01',label:'National / Public'},{code:'02',label:'National / Private'},{code:'03',label:'National / Organization'},{code:'04',label:'International'}],
      PRO: [{code:'01',label:'Standard product'},{code:'02',label:'Consumable product'},{code:'03',label:'Equipment'},{code:'04',label:'Spare part'},{code:'05',label:'Service'}],
      BAN: [{code:'01',label:'Standard bank account'},{code:'02',label:'Petty cash'},{code:'03',label:'Online payment account'}]
    };
    const codes = standard.map(row => { const [code, designation] = row.split('|'); return { id: code, code, designation, description: designation, mask: `SARI-${code}{YY}-{SEQ}`, example: `SARI-${code}26-00001`, maskType: 'Standard', sequenceMinDigits: 5, resetFrequency: 'yearly', isActive: true, subTypeOptions: [] }; });
    Object.entries(subtypeLists).forEach(([code, subTypeOptions]) => codes.push({ id: code, code, designation: {CLI:'Client',FOU:'Supplier',PRO:'Product',BAN:'Bank account'}[code], description: 'Sub-type based reference', mask: `SARI-${code}{SUBTYPE}-{SEQ}`, example: `SARI-${code}01-00001`, maskType: 'SubTypeBased', sequenceMinDigits: 5, resetFrequency: 'never', isActive: true, subTypeOptions }));
    ['IMP','EXP'].forEach(code => codes.push({ id: code, code, designation: code === 'IMP' ? 'Import' : 'Export', description: 'Country-based reference', mask: `SARI-${code}{YY}{COUNTRY3}-{SEQ}`, example: `SARI-${code}26DZA-00001`, maskType: 'CountryBased', sequenceMinDigits: 5, resetFrequency: 'yearly', isActive: true, subTypeOptions: [] }));
    codes.push({ id:'G50',code:'G50',designation:'G50 Algerian tax declaration',description:'Monthly registry reference',mask:'SARI-G50{YYYY}-{MM}-R{REGISTRY}',example:'SARI-G502026-08-R12',maskType:'DateBased',sequenceMinDigits:2,resetFrequency:'monthly',isActive:true,subTypeOptions:[] });
    codes.push({ id:'TEM',code:'TEM',designation:'Document template',description:'Template type reference',mask:'SARI-TEM{TEMPLATE3}-{SEQ}',example:'SARI-TEMFAC-00001',maskType:'TemplateBased',sequenceMinDigits:5,resetFrequency:'never',isActive:true,subTypeOptions:[] });
    for (const x of vats) await this.save('vatRates', x);
    for (const x of codes) await this.save('documentCodes', x);
    if (globalThis.ReferenceCodeManager) {
      const mappings = [
        ['products','PRO', item => ({ subType: item.category === 'consumables' ? '02' : ['diagnostic','furniture','sterilization'].includes(item.category) ? '03' : '01' })],
        ['tenders','CON', item => ({ date: item.submissionDeadline })], ['orders','FAV', () => ({})],
        ['customers','CLI', item => ({ subType: ['public_hospital','government'].includes(item.type) ? '01' : '02' })],
        ['suppliers','FOU', item => ({ subType: ['international','manufacturer'].includes(item.type) ? '04' : '02' })],
        ['shipments','IMP', item => ({ country: item.supplierName?.slice(0,3) || 'DZA' })],
        ['employees','EMP', item => ({ date: item.hireDate })], ['missions','MIS', item => ({ date: item.startDate })]
      ];
      for (const [store, code, context] of mappings) for (const item of await this.getAll(store)) if (!item.referenceCode) { item.referenceCode = await globalThis.ReferenceCodeManager.generate(code, context(item)); await this.save(store, item); }
    }
    await this.save('careerRecords',  { id:'career-001', employeeId:'emp-sales', type:'promotion', date:'2025-01-15', title:'Promotion Commerciale B2B', description:'Évolution vers le portefeuille institutions de santé.', rating: 4 });
    await this.save('careerRecords', { id:'career-002', employeeId:'emp-stock', type:'evaluation', date:'2026-06-30', title:'Évaluation semestrielle', description:'Excellente maîtrise de la traçabilité des lots.', rating: 5 });
    await this.save('conversations', { id:'conv-hr-team', title:'RH • Équipe SARI', participantUserIds:['usr-admin','usr-stock','usr-sales'], updatedAt:new Date().toISOString() });
    await this.save('messages', { id:'msg-welcome', conversationId:'conv-hr-team', senderUserId:'usr-admin', body:'Bienvenue dans votre nouvel espace collaborateur SARI.', createdAt:new Date().toISOString(), readBy:['usr-admin'] });
    const roles = await this.getAll('roles');
    for (const role of roles) {
      if (role.id !== 'admin') role.permissions = [...new Set([...(role.permissions || []), 'portal.view', role.id === 'readonly' ? 'messages.view' : 'messages.*'])];
      await this.save('roles', role);
    }
  }

  async seedFeatureData() {
    const checklistTemplates = [{
      id: 'tpl-tender-standard', name: 'Dossier standard appel d’offres', description: 'Pièces administratives et techniques usuelles en Algérie',
      items: [
        { label: 'Cahier des charges lu, paraphé et signé', dueOffsetDays: -10 },
        { label: 'Déclaration de candidature', dueOffsetDays: -9 },
        { label: 'Fiches techniques et catalogues', dueOffsetDays: -7 },
        { label: 'Agrément MSPRH à jour', dueOffsetDays: -7 },
        { label: 'Offre financière et BPU', dueOffsetDays: -3 },
        { label: 'Caution de soumission bancaire', dueOffsetDays: -2 }
      ], createdAt: new Date().toISOString()
    }];
    const checklistLabels = ['Cahier des charges lu, paraphé et signé', 'Déclaration de candidature', 'Fiches techniques et catalogues', 'Agrément MSPRH à jour', 'Offre financière et BPU', 'Caution de soumission bancaire'];
    const tenderChecklistStates = {
      'AO-2026-CHU-01': ['done','done','done','done','done','done'],
      'AO-2026-DSP-04': ['done','done','in_progress','done','in_progress','todo'],
      'AO-2025-EHS-09': ['done','done','done','done','done','not_applicable'],
      'AO-2026-MIL-02': ['todo','todo','todo','todo','todo','todo']
    };
    const checklistItems = Object.entries(tenderChecklistStates).flatMap(([tenderId, states]) => checklistLabels.map((label, index) => ({ id: `chk-${tenderId}-${index + 1}`, tenderId, label, status: states[index], dueDate: `2026-08-${20 + index}`, notes: '', createdAt: new Date().toISOString() })));
    const employees = [
      { id: 'emp-admin', userId: 'usr-admin', firstName: 'Amel', lastName: 'Bensaïd', email: 'amel@sarisysteme.dz', dateOfBirth:'1985-04-12', gender:'Female', postalAddress:'Alger', cnasNumber:'CNAS-160001', phone: '+213 550 10 20 30', position: 'Directrice générale', department: 'Direction', contractType: 'CDI', salary: 180000, hireDate: '2021-03-01', status: 'active', managerId: '' },
      { id: 'emp-stock', userId: 'usr-stock', firstName: 'Nadir', lastName: 'Khelifi', email: 'nadir@sarisysteme.dz', dateOfBirth:'1991-09-20', gender:'Male', postalAddress:'Alger', cnasNumber:'CNAS-160002', phone: '+213 550 22 33 44', position: 'Gestionnaire stocks', department: 'Logistique', contractType: 'CDI', salary: 95000, hireDate: '2023-06-12', status: 'active', managerId: 'emp-admin' },
      { id: 'emp-sales', userId: 'usr-sales', firstName: 'Lina', lastName: 'Mansouri', email: 'lina@sarisysteme.dz', dateOfBirth:'1994-02-08', gender:'Female', postalAddress:'Blida', cnasNumber:'CNAS-160003', phone: '+213 550 55 66 77', position: 'Commerciale B2B', department: 'Commercial', contractType: 'CDI', salary: 105000, hireDate: '2024-01-15', status: 'active', managerId: 'emp-admin' }
    ];
    const stages = [
      { id: 'todo', label: { fr: 'À faire', ar: 'للإنجاز', en: 'To Do' }, color: '#64748B', order: 1 },
      { id: 'in_progress', label: { fr: 'En cours', ar: 'قيد التنفيذ', en: 'In Progress' }, color: '#009CC5', order: 2 },
      { id: 'review', label: { fr: 'Révision', ar: 'مراجعة', en: 'Review' }, color: '#EBB51A', order: 3 },
      { id: 'done', label: { fr: 'Terminé', ar: 'مكتمل', en: 'Done' }, color: '#9BB024', order: 4 }
    ];
    const tasks = [
      { id: 'task-001', title: 'Finaliser le BPU DSP Blida', description: 'Vérifier les prix et la TVA.', assigneeId: 'emp-sales', stageId: 'in_progress', priority: 'high', dueDate: '2026-08-27', relatedType: 'tender', relatedId: 'AO-2026-DSP-04', createdAt: new Date().toISOString() },
      { id: 'task-002', title: 'Contrôler le lot de seringues', description: 'Vérifier date et traçabilité.', assigneeId: 'emp-stock', stageId: 'todo', priority: 'urgent', dueDate: '2026-08-15', relatedType: 'product', relatedId: 'prod-003', createdAt: new Date().toISOString() }
    ];
    const roles = Object.entries({
      admin: ['*'], inventory: ['dashboard.view','inventory.view','inventory.create','inventory.edit','documents.*','tasks.*','portal.view','messages.*'],
      import_export: ['dashboard.view','importExport.*','suppliers.*','documents.*','tasks.*','portal.view','messages.*'],
      tenders: ['dashboard.view','tenders.*','documents.*','tasks.*','portal.view','messages.*'], sales: ['dashboard.view','sales.*','customers.*','documents.*','tasks.*','portal.view','messages.*'],
      readonly: ['dashboard.view','inventory.view','tenders.view','importExport.view','sales.view','reports.view','tasks.view','portal.view','messages.view']
    }).map(([id, permissions]) => ({ id, name: SARI_CONFIG.USER_ROLES[id]?.fr || id, permissions }));
    const documentTemplates = [
      { id: 'doc-tpl-classic', name: 'SARI Classique', type: 'all', accent: '#009CC5', layout: 'classic', isDefault: true },
      { id: 'doc-tpl-clinical', name: 'SARI Clinique', type: 'all', accent: '#0D9488', layout: 'compact', isDefault: false }
    ];
    const missions = [{ id: 'mission-001', employeeId: 'emp-sales', destination: 'Oran', startDate: '2026-09-03', endDate: '2026-09-05', purpose: 'Visite clients et prospection pharmacies', expenses: 45000, status: 'approved' }];
    const jobs = [{ id: 'job-001', title: 'Responsable qualité dispositifs médicaux', department: 'Qualité', location: 'Alger', status: 'open', publishedAt: '2026-08-01' }];
    const candidates = [{ id: 'cand-001', jobPostingId: 'job-001', name: 'Samir Haddad', email: 'samir@example.dz', dateOfBirth:'1990-06-15', stage: 'interviewing', notes: 'Entretien technique planifié.' }];
    for (const x of checklistTemplates) await this.save('checklistTemplates', x);
    for (const x of checklistItems) await this.save('checklistItems', x);
    for (const x of employees) await this.save('employees', x);
    for (const x of stages) await this.save('taskStages', x);
    for (const x of tasks) await this.save('tasks', x);
    for (const x of roles) await this.save('roles', x);
    for (const x of documentTemplates) await this.save('documentTemplates', x);
    for (const x of missions) await this.save('missions', x);
    for (const x of jobs) await this.save('jobPostings', x);
    for (const x of candidates) await this.save('candidates', x);
  }

  async seedDemoData() {
    await this.init();

    // 1. Warehouses (Dépôts)
    const warehouses = [
      { id: 'wh-alger', name: 'Dépôt Central Alger (Bab Ezzouar)', wilaya: '16', address: 'Zone Industrielle Bab Ezzouar, 16024 Alger', type: 'Central / Chaine Froid' },
      { id: 'wh-oran', name: 'Dépôt Ouest Oran (Es-Sénia)', wilaya: '31', address: 'Boulevard Emir Abdelkader, Es-Sénia, Oran', type: 'Régional Consommables' },
      { id: 'wh-const', name: 'Dépôt Est Constantine (El Khroub)', wilaya: '25', address: 'Zone d\'Activité El Khroub, Constantine', type: 'Régional Équipement' },
      { id: 'wh-south', name: 'Dépôt Sud Ouargla (Hassi Messaoud)', wilaya: '30', address: 'Route Principale, Base Médicale Hassi Messaoud', type: 'Point d\'Urgence EPI' }
    ];

    // 2. Suppliers
    const suppliers = [
      { id: 'sup-cn', name: 'Shenzhen MediCare Tech Ltd', country: 'Chine', type: 'international', contactInfo: 'sales@medicare-shenzhen.com | +86 755 8899 1122', currency: 'USD', incoterms: 'FOB', certifications: 'CE 0123, ISO 13485', notes: 'Fournisseur principal pour moniteurs patients et ECG.' },
      { id: 'sup-de', name: 'BioMed Diagnostics GmbH', country: 'Allemagne', type: 'manufacturer', contactInfo: 'export@biomed-germany.de | +49 89 234 5678', currency: 'EUR', incoterms: 'CIF', certifications: 'CE marking, TÜV Rheinland', notes: 'Qualité premium - dispositifs de diagnostic et réactifs.' },
      { id: 'sup-dz-1', name: 'Saidal Distribution Algérie', country: 'Algérie', type: 'local', contactInfo: 'contact@saidal.dz | +213 21 54 33 22', currency: 'DZD', incoterms: 'EXW', certifications: 'Agrément Ministère de la Santé DZ', notes: 'Partenaire national pour consommables et accessoires de chirurgie.' },
      { id: 'sup-fr', name: 'EuroSurgical Instruments Paris', country: 'France', type: 'international', contactInfo: 'export@eurosurgical.fr | +33 1 42 68 90 00', currency: 'EUR', incoterms: 'CIF', certifications: 'CE 0459, ISO 9001', notes: 'Spécialiste stérilisation et mobilier de bloc opératoire.' },
      { id: 'sup-dz-2', name: 'Algerian Medical Equipments EURL', country: 'Algérie', type: 'distributor', contactInfo: 'info@algeriamedical.dz | +213 555 43 21 00', currency: 'DZD', incoterms: 'DDP', certifications: 'Homologation MSPRH #2024-88', notes: 'Mobilier hospitalier fabrication locale et import.' }
    ];

    // 3. Products (Equipment & Consumables with real Lot numbers, CE refs, expiry dates)
    const now = new Date();
    const nextMonth = new Date();
    nextMonth.setDate(now.getDate() + 20); // Near-Expiry test product

    const products = [
      {
        id: 'prod-001',
        sku: 'DIA-MON-101',
        barcode: '3614271000101',
        name: 'Moniteur Patient Multiparamétrique CE/ISO 12" LCD',
        category: 'diagnostic',
        manufacturer: 'Shenzhen MediCare Tech Ltd',
        countryOfOrigin: 'Chine',
        unit: 'piece',
        purchasePrice: 125000,
        sellingPrice: 185000,
        stock: 35,
        minimumStock: 10,
        lotNumber: 'LOT-MON-202501',
        manufacturingDate: '2025-01-15',
        expirationDate: '2030-01-15',
        certificationRef: 'CE 0123 / MSPRH-DZ-2024-411',
        storageConditions: 'Température ambiante 10°C - 30°C',
        warehouseId: 'wh-alger',
        notes: 'Moniteur avec ECG, SpO2, PNI, Temp et Respiration.'
      },
      {
        id: 'prod-002',
        sku: 'DIA-ECG-012',
        barcode: '3614271000102',
        name: 'Électrocardiographe (ECG) 12 Pistes Numérique avec Imprimante',
        category: 'diagnostic',
        manufacturer: 'BioMed Diagnostics GmbH',
        countryOfOrigin: 'Allemagne',
        unit: 'piece',
        purchasePrice: 210000,
        sellingPrice: 295000,
        stock: 18,
        minimumStock: 5,
        lotNumber: 'LOT-ECG-2409',
        manufacturingDate: '2024-09-10',
        expirationDate: '2032-09-10',
        certificationRef: 'TÜV CE 0197',
        storageConditions: 'Sec et protégé de la poussière',
        warehouseId: 'wh-alger',
        notes: 'Écran tactile 10 pouces, batterie lithium rechargeable.'
      },
      {
        id: 'prod-003',
        sku: 'CON-SER-005',
        barcode: '3614271000103',
        name: 'Seringues Stériles 5ml à Usage Unique (Boîte de 100 pcs)',
        category: 'consumables',
        manufacturer: 'Saidal Distribution Algérie',
        countryOfOrigin: 'Algérie',
        unit: 'box',
        purchasePrice: 1250,
        sellingPrice: 1950,
        stock: 450,
        minimumStock: 100,
        lotNumber: 'LOT-SER-2026-A',
        manufacturingDate: '2024-05-01',
        expirationDate: nextMonth.toISOString().split('T')[0], // Near expiration!
        certificationRef: 'Homologation MSPRH #DZ/2023/102',
        storageConditions: 'À conserver au sec < 25°C',
        warehouseId: 'wh-oran',
        notes: 'Aiguille 21G incluse, stérilisation Oxyde d\'Éthylène.'
      },
      {
        id: 'prod-004',
        sku: 'CON-GLO-100',
        barcode: '3614271000104',
        name: 'Gants d\'Examen en Nitrile Non-Poudrés Bleu - Taille L (Boîte de 100)',
        category: 'consumables',
        manufacturer: 'BioMed Diagnostics GmbH',
        countryOfOrigin: 'Allemagne',
        unit: 'box',
        purchasePrice: 1600,
        sellingPrice: 2400,
        stock: 320,
        minimumStock: 150,
        lotNumber: 'LOT-GLO-202511',
        manufacturingDate: '2025-02-10',
        expirationDate: '2028-02-10',
        certificationRef: 'CE EN 455-1/2/3/4',
        storageConditions: 'À l\'abri de la lumière solaire directe',
        warehouseId: 'wh-alger',
        notes: 'Haute résistance à la déchirure, hypoallergénique.'
      },
      {
        id: 'prod-005',
        sku: 'FUR-BED-303',
        barcode: '3614271000105',
        name: 'Lit d\'Hospitalisation Électrique 3 Fonctions avec Roulettes et Ridelles',
        category: 'furniture',
        manufacturer: 'Algerian Medical Equipments EURL',
        countryOfOrigin: 'Algérie',
        unit: 'piece',
        purchasePrice: 180000,
        sellingPrice: 245000,
        stock: 12,
        minimumStock: 4,
        lotNumber: 'LOT-BED-2025-04',
        manufacturingDate: '2025-04-20',
        expirationDate: '2035-04-20',
        certificationRef: 'Norme NF EN 60601-2-52',
        storageConditions: 'Entrepôt couvert',
        warehouseId: 'wh-const',
        notes: 'Moteurs silencieux TiMOTION, charge max 250 kg.'
      },
      {
        id: 'prod-006',
        sku: 'STE-AUT-050',
        barcode: '3614271000106',
        name: 'Autoclave de Stérilisation Vapeur 50 Litres - Classe B Automatique',
        category: 'sterilization',
        manufacturer: 'EuroSurgical Instruments Paris',
        countryOfOrigin: 'France',
        unit: 'piece',
        purchasePrice: 420000,
        sellingPrice: 580000,
        stock: 7,
        minimumStock: 2,
        lotNumber: 'LOT-AUT-202506',
        manufacturingDate: '2025-06-01',
        expirationDate: '2035-06-01',
        certificationRef: 'CE 0459 - Directive 93/42/CEE',
        storageConditions: 'Endroit ventilé',
        warehouseId: 'wh-alger',
        notes: 'Imprimante thermique intégrée pour rapports de cycle.'
      },
      {
        id: 'prod-007',
        sku: 'PPE-MSK-050',
        barcode: '3614271000107',
        name: 'Masque Chirurgical Type IIR 3 Plis à Lanières/Élastiques (Boîte de 50)',
        category: 'ppe',
        manufacturer: 'Saidal Distribution Algérie',
        countryOfOrigin: 'Algérie',
        unit: 'box',
        purchasePrice: 480,
        sellingPrice: 750,
        stock: 1200,
        minimumStock: 300,
        lotNumber: 'LOT-MSK-202601',
        manufacturingDate: '2026-01-10',
        expirationDate: '2029-01-10',
        certificationRef: 'EN 14683 Type IIR',
        storageConditions: 'Sec < 30°C',
        warehouseId: 'wh-south',
        notes: 'Filtration BFE > 98%, résistance aux éclaboussures.'
      },
      {
        id: 'prod-008',
        sku: 'SUR-KIT-009',
        barcode: '3614271000108',
        name: 'Kit de Suture Chirurgicale Stérile (Fil Résorbable 3/0 Aiguille 26mm)',
        category: 'surgical',
        manufacturer: 'EuroSurgical Instruments Paris',
        countryOfOrigin: 'France',
        unit: 'box',
        purchasePrice: 5400,
        sellingPrice: 7800,
        stock: 85,
        minimumStock: 25,
        lotNumber: 'LOT-SUT-202509',
        manufacturingDate: '2025-09-01',
        expirationDate: '2028-09-01',
        certificationRef: 'CE 0123 / Agrément MSPRH DZ-2025-11',
        storageConditions: 'Température < 25°C',
        warehouseId: 'wh-alger',
        notes: 'Acide polyglycolique (PGA) haute résistance.'
      }
    ];

    // 4. Shipments (Import/Export)
    const shipments = [
      {
        id: 'SHIP-2026-001',
        supplierId: 'sup-cn',
        supplierName: 'Shenzhen MediCare Tech Ltd',
        type: 'import',
        status: 'inTransit',
        currency: 'USD',
        foreignAmount: 28500,
        exchangeRate: 134.20,
        purchaseCostDZD: 3824700,
        freightCost: 310000,
        customsCost: 480000,
        insuranceCost: 95000,
        totalLandedCostDZD: 4709700,
        incoterm: 'CIF',
        expectedArrival: '2026-08-25',
        actualArrival: '',
        documents: ['Facture Pro-forma #SH-2601', 'Packing List', 'Certificat d\'Origine', 'Bill of Lading #BL-99120'],
        notes: '20x Moniteurs Patients + 10x ECG en mer vers Port d\'Alger.'
      },
      {
        id: 'SHIP-2026-002',
        supplierId: 'sup-de',
        supplierName: 'BioMed Diagnostics GmbH',
        type: 'import',
        status: 'customsClearance',
        currency: 'EUR',
        foreignAmount: 14200,
        exchangeRate: 145.50,
        purchaseCostDZD: 2066100,
        freightCost: 180000,
        customsCost: 320000,
        insuranceCost: 65000,
        totalLandedCostDZD: 2631100,
        incoterm: 'FOB',
        expectedArrival: '2026-08-14',
        actualArrival: '2026-08-11',
        documents: ['Facture Commerciale #BM-0988', 'Certificat Conformité CE', 'Déclaration en Douane D10'],
        notes: 'Dédouanement en cours au Port d\'Alger (Zone Sous-Douane).'
      },
      {
        id: 'SHIP-2026-003',
        supplierId: 'sup-fr',
        supplierName: 'EuroSurgical Instruments Paris',
        type: 'import',
        status: 'received',
        currency: 'EUR',
        foreignAmount: 32000,
        exchangeRate: 145.50,
        purchaseCostDZD: 4656000,
        freightCost: 290000,
        customsCost: 610000,
        insuranceCost: 110000,
        totalLandedCostDZD: 5666000,
        incoterm: 'DDP',
        expectedArrival: '2026-07-28',
        actualArrival: '2026-07-28',
        documents: ['Bon de Réception BR-0032', 'Attestation de Garantie'],
        notes: 'Stérilisateurs Autoclaves livrés au Dépôt Central Alger.'
      }
    ];

    // 5. Tenders (Appels d'Offres - Public/Private Consultations)
    const tenders = [
      {
        id: 'AO-2026-CHU-01',
        title: 'Acquisition de Moniteurs Multiparamétriques & Équipements de Réanimation',
        issuingOrganization: 'CHU Mustapha Pacha - Alger',
        category: 'diagnostic',
        estimatedValue: 18500000,
        submissionDeadline: '2026-09-15',
        openingDate: '2026-09-18',
        status: 'submitted',
        linkedProductIds: ['prod-001', 'prod-002'],
        documents: [
          { name: 'Cahier des Charges CHU Mustapha.pdf', status: 'ready' },
          { name: 'Offre Technique SARI.pdf', status: 'ready' },
          { name: 'Offre Financière & Soumission.pdf', status: 'ready' },
          { name: 'Caution de Soumission (1%).pdf', status: 'ready' }
        ],
        notes: 'Soumission déposée le 10/08/2026 au bureau des marchés publics CHU Alger.'
      },
      {
        id: 'AO-2026-DSP-04',
        title: 'Fourniture de Consommables Médicaux Stériles & EPI Année 2026/2027',
        issuingOrganization: 'Direction de la Santé et de la Population (DSP) - Blida',
        category: 'consumables',
        estimatedValue: 7200000,
        submissionDeadline: '2026-08-30',
        openingDate: '2026-09-02',
        status: 'inPreparation',
        linkedProductIds: ['prod-003', 'prod-004', 'prod-007'],
        documents: [
          { name: 'Cahier des Charges DSP Blida.pdf', status: 'ready' },
          { name: 'Fiches Techniques Consommables.pdf', status: 'ready' },
          { name: 'Agrément MSPRH à jour.pdf', status: 'ready' },
          { name: 'Bordereau des Prix Unitaires (BPU).pdf', status: 'in_progress' }
        ],
        notes: 'Marge bénéficiaire cible: 24%. Préparation en cours.'
      },
      {
        id: 'AO-2025-EHS-09',
        title: 'Équipement de Stérilisation et Mobilier pour Bloc Opératoire',
        issuingOrganization: 'EHS Pierre et Marie Curie (CPMC) - Alger',
        category: 'sterilization',
        estimatedValue: 12400000,
        submissionDeadline: '2025-11-15',
        openingDate: '2025-11-20',
        status: 'won',
        linkedProductIds: ['prod-005', 'prod-006'],
        documents: [
          { name: 'Attestation Attribution Marché #2025-99.pdf', status: 'ready' },
          { name: 'Ordre de Service (ODS).pdf', status: 'ready' }
        ],
        notes: 'Appel d\'offres remporté avec succès ! Livraisons cadencées sur 4 trimestres.'
      },
      {
        id: 'AO-2026-MIL-02',
        title: 'Consultation Privée - Mobilier et Chariots Médicaux pour Hôpital Central de l\'Armée',
        issuingOrganization: 'Hôpital Central de l\'Armée (HCA) - Aïn Naadja',
        category: 'furniture',
        estimatedValue: 9800000,
        submissionDeadline: '2026-09-28',
        openingDate: '2026-10-01',
        status: 'watching',
        linkedProductIds: ['prod-005'],
        documents: [
          { name: 'Avis de Consultation #HCA-02.pdf', status: 'ready' }
        ],
        notes: 'Analyse de faisabilité. Compétitivité forte sur le mobilier.'
      }
    ];

    // 6. Customers
    const customers = [
      {
        id: 'cust-chu-alger',
        name: 'CHU Mustapha Pacha Alger',
        type: 'public_hospital',
        wilaya: '16',
        contactInfo: 'Direction des Équipements | Place du 1er Mai, 16000 Alger | +213 21 23 45 67',
        taxId: 'NIF: 000016001234567 / RC: 16-A-098712',
        paymentTerms: 'Virement Trésor Public - 60 Jours',
        creditLimit: 30000000,
        notes: 'Client institutionnel prioritaire.'
      },
      {
        id: 'cust-pharma-oran',
        name: 'Pharmacie Centrale El-Shifa (Dr. Benali)',
        type: 'pharmacy',
        wilaya: '31',
        contactInfo: 'Dr. Benali Ahmed | Rue Larbi Ben M\'hidi, 31000 Oran | +213 41 33 22 11',
        taxId: 'NIF: 000031009876543 / RC: 31-B-334455',
        paymentTerms: 'Chèque / Espèces - 30 Jours',
        creditLimit: 5000000,
        notes: 'Commandes régulières de seringues et gants en nitrile.'
      },
      {
        id: 'cust-clin-const',
        name: 'Clinique Privée Ibn Sina',
        type: 'private_clinic',
        wilaya: '25',
        contactInfo: 'Service Achats | Cité Zouaghi, 25000 Constantine | +213 31 66 55 44',
        taxId: 'NIF: 000025001122334 / RC: 25-C-998877',
        paymentTerms: 'Virement Bancaire - 15 Jours',
        creditLimit: 8000000,
        notes: 'Clinique de chirurgie cardiaque et orthopédie.'
      },
      {
        id: 'cust-dsp-setif',
        name: 'Direction de la Santé (DSP) de la Wilaya de Sétif',
        type: 'government',
        wilaya: '19',
        contactInfo: 'Bureau des Marchés Publics | Rue de l\'ALN, Sétif',
        taxId: 'NIF: 000019000000999',
        paymentTerms: 'Mandat Administratif Trésor Public',
        creditLimit: 25000000,
        notes: 'Contrat cadre en cours pour EPI et petit équipement.'
      }
    ];

    // 7. Sales / Orders (POS + B2B)
    const orders = [
      {
        id: 'ORD-2026-001',
        customerId: 'cust-chu-alger',
        customerName: 'CHU Mustapha Pacha Alger',
        warehouseId: 'wh-alger',
        items: [
          { productId: 'prod-001', name: 'Moniteur Patient Multiparamétrique CE/ISO', qty: 10, unitPrice: 185000, total: 1850000 },
          { productId: 'prod-005', name: 'Lit d\'Hospitalisation Électrique 3 Fonctions', qty: 5, unitPrice: 245000, total: 1225000 }
        ],
        subtotal: 3075000,
        taxAmount: 584250, // 19% TVA
        total: 3659250,
        paymentMethod: 'bank_transfer',
        status: 'delivered',
        createdAt: '2026-08-05T10:30:00.000Z',
        notes: 'Bon de Livraison BL-2608-001 émis. En attente de paiement du trésor.'
      },
      {
        id: 'ORD-2026-002',
        customerId: 'cust-pharma-oran',
        customerName: 'Pharmacie Centrale El-Shifa (Dr. Benali)',
        warehouseId: 'wh-oran',
        items: [
          { productId: 'prod-003', name: 'Seringues Stériles 5ml à Usage Unique (Boîte)', qty: 50, unitPrice: 1950, total: 97500 },
          { productId: 'prod-004', name: 'Gants d\'Examen en Nitrile Non-Poudrés (Boîte)', qty: 30, unitPrice: 2400, total: 72000 }
        ],
        subtotal: 169500,
        taxAmount: 32205, // 19% TVA
        total: 201705,
        paymentMethod: 'check',
        status: 'paid',
        createdAt: '2026-08-09T14:15:00.000Z',
        notes: 'Chèque BNA encaissé le 10/08/2026.'
      },
      {
        id: 'ORD-2026-003',
        customerId: 'cust-clin-const',
        customerName: 'Clinique Privée Ibn Sina',
        warehouseId: 'wh-alger',
        items: [
          { productId: 'prod-002', name: 'Électrocardiographe (ECG) 12 Pistes Numérique', qty: 2, unitPrice: 295000, total: 590000 }
        ],
        subtotal: 590000,
        taxAmount: 112100, // 19% TVA
        total: 702100,
        paymentMethod: 'bank_transfer',
        status: 'confirmed',
        createdAt: '2026-08-11T09:00:00.000Z',
        notes: 'Préparation d\'expédition par transporteur sanitaire vers Constantine.'
      }
    ];

    // 8. Notifications
    const notifications = [
      {
        id: 'notif-01',
        type: 'near_expiry',
        title: 'Alerte Péremption Proche - Consommables',
        titleI18n: { fr: 'Alerte Péremption Proche - Consommables', ar: 'تنبيه قرب الانتهاء - المستهلكات', en: 'Near-expiry alert - Consumables' },
        message: 'Produit [CON-SER-005] Seringues Stériles 5ml (Lot LOT-SER-2026-A) expire dans moins de 30 jours !',
        messageI18n: { fr: 'Produit [CON-SER-005] Seringues Stériles 5ml (Lot LOT-SER-2026-A) expire dans moins de 30 jours !', ar: 'المنتج [CON-SER-005] محاقن معقمة 5مل (الدفعة LOT-SER-2026-A) ينتهي في أقل من 30 يوماً!', en: 'Product [CON-SER-005] Sterile Syringes 5ml (Lot LOT-SER-2026-A) expires in less than 30 days!' },
        isRead: false,
        createdAt: '2026-08-11T08:00:00.000Z'
      },
      {
        id: 'notif-02',
        type: 'tender_deadline',
        title: 'Échéance Appel d\'Offres Proche',
        titleI18n: { fr: 'Échéance Appel d\'Offres Proche', ar: 'اقتراب أجل المناقصة', en: 'Tender deadline approaching' },
        message: 'L\'appel d\'offres [AO-2026-DSP-04] DSP Blida doit être soumissionné avant le 30/08/2026.',
        messageI18n: { fr: 'L\'appel d\'offres [AO-2026-DSP-04] DSP Blida doit être soumissionné avant le 30/08/2026.', ar: 'يجب تقديم المناقصة [AO-2026-DSP-04] DSP البليدة قبل 30/08/2026.', en: 'Tender [AO-2026-DSP-04] DSP Blida must be submitted before 30/08/2026.' },
        isRead: false,
        createdAt: '2026-08-10T11:20:00.000Z'
      },
      {
        id: 'notif-03',
        type: 'shipment',
        title: 'Expédition en Dédouanement - Port d\'Alger',
        titleI18n: { fr: 'Expédition en Dédouanement - Port d\'Alger', ar: 'شحنة في الجمرك - ميناء الجزائر', en: 'Shipment in customs - Port of Algiers' },
        message: 'Le navire [SHIP-2026-002] BioMed Diagnostics est arrivé en douane. Documents D10 requis.',
        messageI18n: { fr: 'Le navire [SHIP-2026-002] BioMed Diagnostics est arrivé en douane. Documents D10 requis.', ar: 'وصلت الشحنة [SHIP-2026-002] BioMed Diagnostics إلى الجمرك. وثائق D10 مطلوبة.', en: 'Shipment [SHIP-2026-002] BioMed Diagnostics has arrived in customs. D10 documents required.' },
        isRead: true,
        createdAt: '2026-08-09T16:45:00.000Z'
      }
    ];

    // 9. Settings
    const settings = {
      id: 'app-settings',
      language: 'fr', // Default French LTR, can switch to AR RTL or EN LTR
      theme: 'light',
      currency: 'DZD',
      taxRate: 0.19,
      companyName: 'SARI Système',
      defaultWarehouseId: 'wh-alger',
      verificationBaseUrl: 'https://sari-systeme.com/verification',
      verificationSecret: 'SARI-CHANGE-ME'
    };

    // 10. Audit Logs
    const auditLogs = [
      {
        id: 'audit-001',
        user: 'Administrator',
        role: 'admin',
        action: 'INIT_SYSTEM',
        module: 'System',
        description: 'Initialisation du système SARI Système et chargement des données de référence Algérie.',
        timestamp: '2026-08-01T08:00:00.000Z'
      },
      {
        id: 'audit-002',
        user: 'Tenders Manager',
        role: 'tenders',
        action: 'SUBMIT_TENDER',
        module: 'Tenders',
        description: 'Dépôt officiel du dossier de soumission pour l\'appel d\'offres AO-2026-CHU-01 au CHU Mustapha Pacha.',
        timestamp: '2026-08-10T10:15:00.000Z'
      },
      {
        id: 'audit-003',
        user: 'Import Manager',
        role: 'import_export',
        action: 'UPDATE_SHIPMENT',
        module: 'ImportExport',
        description: 'Mise à jour du statut dédouanement pour l\'expédition SHIP-2026-002 (BioMed Diagnostics GmbH).',
        timestamp: '2026-08-11T08:45:00.000Z'
      }
    ];

    // Save all to IndexedDB
    for (const w of warehouses) await this.save('warehouses', w);
    for (const s of suppliers) await this.save('suppliers', s);
    for (const p of products) await this.save('products', p);
    for (const sh of shipments) await this.save('shipments', sh);
    for (const t of tenders) await this.save('tenders', t);
    for (const c of customers) await this.save('customers', c);
    for (const o of orders) await this.save('orders', o);
    for (const n of notifications) await this.save('notifications', n);
    for (const l of auditLogs) await this.save('auditLogs', l);
    await this.save('settings', settings);

    console.log('[SariDB] Demo dataset seeded successfully with Algerian medical distribution context!');
    return true;
  }
}

const sariDB = new SariDB();
if (typeof window !== 'undefined') {
  window.sariDB = sariDB;
}

export {};
