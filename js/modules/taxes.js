/** Algerian fiscal management: G50, IBS, bilans, inspections and GED payment evidence. */
const TaxesModule = {
  state:{records:[],payments:[],accounts:[],orders:[],purchases:[],customers:[],suppliers:[],products:[],inspections:[],settings:{},tab:'g50',editing:null},
  BILAN_LINES:{
    actif:[
      ['actif_non_courant','ACTIF NON COURANT',true],['ecart_acquisition_goodwill','Écart d’acquisition / goodwill'],['immobilisations_incorporelles','Immobilisations incorporelles'],['immobilisations_corporelles','Immobilisations corporelles'],['terrains','Terrains'],['constructions','Constructions'],['concessions','Concessions'],['installations_techniques','Installations techniques, matériel et outillage'],['autres_immobilisations_corporelles','Autres immobilisations corporelles'],['immobilisations_en_cours','Immobilisations en cours'],['immobilisations_financieres','Immobilisations financières'],['titres_participation','Titres mis en équivalence / participations'],['autres_participations_creances','Autres participations et créances rattachées'],['autres_titres_immobilises','Autres titres immobilisés'],['prets_actifs_non_courants','Prêts et autres actifs financiers non courants'],['impots_differes_actif','Impôts différés actif'],
      ['actif_courant','ACTIF COURANT',true],['stocks_encours','Stocks et encours'],['creances_emplois_assimiles','Créances et emplois assimilés'],['clients','Clients'],['autres_debiteurs','Autres débiteurs'],['impots_taxes_actif','Impôts et taxes assimilés'],['autres_creances_actifs_courants','Autres créances et actifs courants'],['disponibilites_assimiles','Disponibilités et assimilés'],['placements_financiers','Placements et autres actifs financiers courants'],['tresorerie_actif','Trésorerie actif']
    ],
    passif:[
      ['capitaux_propres','CAPITAUX PROPRES',true],['capital_emis','Capital émis'],['capital_non_appele','Capital non appelé'],['primes_reserves','Primes et réserves'],['ecart_reevaluation','Écart de réévaluation'],['ecart_equivalence','Écart d’équivalence'],['resultat_net','Résultat net'],['autres_capitaux_propres','Autres capitaux propres / report à nouveau'],
      ['passif_non_courant','PASSIF NON COURANT',true],['emprunts_dettes_financieres','Emprunts et dettes financières'],['impots_differes_passif','Impôts différés passif'],['autres_dettes_non_courantes','Autres dettes non courantes'],['provisions_produits_constates','Provisions et produits constatés d’avance'],
      ['passif_courant','PASSIF COURANT',true],['fournisseurs_comptes_rattaches','Fournisseurs et comptes rattachés'],['impots_taxes_passif','Impôts et taxes'],['autres_dettes','Autres dettes'],['tresorerie_passif','Trésorerie passif']
    ]
  },
  lineLabel(code,fallback){return i18n.t(`bilanLine_${code}`,fallback);},
  declarationTitle(type){return i18n.t(type==='G50'?'newG50':type==='IBS'?'newIBS':type==='BILAN'?'newBilan':'newFiscalDeclaration',`Nouvelle déclaration ${type}`);},
  async render(containerId='sari-main-view'){
    const container=document.getElementById(containerId);if(!container)return;
    [this.state.records,this.state.payments,this.state.accounts,this.state.orders,this.state.purchases,this.state.customers,this.state.suppliers,this.state.products,this.state.settings,this.state.tradeRegisters]=await Promise.all(['taxRecords','g50Payments','bankAccounts','orders','purchaseDocuments','customers','suppliers','products','settings','tradeRegisters'].map(store=>store==='settings'?sariDB.getById('settings','app-settings'):sariDB.getAll(store)));
    await window.FiscalYearManager?.init?.().catch(()=>[]);
    this.state.inspections=OptionCatalog.options('taxInspectionOffice');
    const rows=window.SariCore.ordering.stableOrder(this.filteredRecords());
    container.innerHTML=`<div class="space-y-5"><section class="sari-tile p-5 sari-grid-pattern flex flex-col md:flex-row justify-between gap-4"><div><span class="sari-badge bg-sari-blue/10 text-sari-blue">${i18n.t('taxes','Fiscalité algérienne')}</span><h2 class="text-2xl font-extrabold mt-2">${i18n.t('taxDeclarationsTitle','Déclarations & obligations fiscales')}</h2><p class="text-sm text-slate-500">${i18n.t('taxDeclarationsSubtitle','G50, IBS, bilans algériens, paiements et preuves GED.')}</p><label class="flex items-center gap-2 mt-2 text-xs font-bold">${i18n.t('taxRegimeWord','Régime fiscal')}<select onchange="TaxesModule.setTaxRegime(this.value)" class="doc-input !w-auto !py-1 text-xs"><option value="reel" ${this.state.settings?.taxRegime==='reel'||!this.state.settings?.taxRegime?'selected':''}>${i18n.t('regimeReel','Bénéfice réel')}</option><option value="reel_simplifie" ${this.state.settings?.taxRegime==='reel_simplifie'?'selected':''}>${i18n.t('regimeReelSimplifie','Réel simplifié')}</option><option value="forfaitaire" ${this.state.settings?.taxRegime==='forfaitaire'?'selected':''}>${i18n.t('regimeForfaitaire','Forfaitaire (IFU)')}</option></select></label><p class="text-[11px] text-slate-400">${i18n.t('taxRegimeHelp','Le régime pilote les échéances et alertes : réel = G50 le 20 du mois suivant + acomptes IBS + bilan au 30/04 ; forfaitaire = IFU G12 au 30/06.')}</p></div><div class="flex flex-wrap gap-2"><button onclick="TaxesModule.manageInspections()" class="sari-btn px-4 py-2 bg-sari-lime text-slate-900"><i data-lucide="building-2"></i>${i18n.t('taxInspections','Inspections fiscales')}</button></div></section>
      <nav class="sari-tile p-2 flex flex-wrap gap-2">${[['g50','G50'],['ibs','IBS'],['statements',i18n.t('taxStatementsOther','Bilans & autres')]].map(([id,label])=>`<button onclick="TaxesModule.state.tab='${id}';TaxesModule.render();window.app?.syncDeepNav('taxes')" class="sari-btn px-4 py-2 ${this.state.tab===id?'bg-sari-blue text-white':''}">${label}</button>`).join('')}</nav>
      ${this.state.tab==='g50'?`<div class="flex justify-end"><button onclick="TaxesModule.openEditor('', 'G50')" class="sari-btn px-4 py-2 bg-sari-blue text-white">+ G50</button></div>`:this.state.tab==='ibs'?`<div class="flex justify-end"><button onclick="TaxesModule.openEditor('', 'IBS')" class="sari-btn px-4 py-2 bg-sari-amber text-slate-900">+ IBS</button></div>`:`<div class="flex justify-end"><button onclick="TaxesModule.openEditor('', 'BILAN')" class="sari-btn px-4 py-2 bg-slate-800 text-white">${i18n.t('addBilan','+ Bilan')}</button></div>`}
      <section class="sari-tile overflow-x-auto">${BatchSelect.toolbar('taxes','TaxesModule',[{id:'export',label:'Exporter CSV',icon:'download'},{id:'delete',label:'Supprimer',icon:'trash-2',danger:true}])}<table class="w-full sari-table text-sm"><thead><tr>${BatchSelect.header('taxes',rows.map(r=>r.id),'TaxesModule.render()')}<th class="p-3 text-center">${i18n.t('orderLabel','Ordre')}</th><th class="p-3 text-left">Référence</th><th>Période</th><th>Type</th><th>${i18n.t('inspection','Inspection')}</th><th>${i18n.t('baseRevenue','Base/CA')}</th><th>${i18n.t('amountDue','Montant dû')}</th><th>${i18n.t('balance','Solde')}</th><th>Statut</th><th>Actions</th></tr></thead><tbody>${rows.map(record=>{const balance=this.remaining(record),office=this.inspectionLabel(record.taxInspectionOfficeId);return`<tr class="border-t">${BatchSelect.cell('taxes',record.id,'TaxesModule.render()')}<td class="p-3 text-center font-mono-tech font-bold text-sari-blue">${record.order||'—'}</td><td class="p-3 font-mono-tech text-sari-blue font-bold">${record.referenceCode||record.id}</td><td>${record.period||'—'}</td><td>${record.type}</td><td>${SariUtils.escapeHtml(office)}</td><td>${i18n.formatCurrency(record.taxableRevenue||record.taxableProfit||this.bilanTotal(record,'actif'))}</td><td class="font-bold">${i18n.formatCurrency(record.amountDue||0)}</td><td class="font-bold ${balance>0?'text-sari-amber':'text-green-600'}">${i18n.formatCurrency(balance)}</td><td><span class="sari-badge">${OptionCatalog.label('taxStatus',record.status)}</span></td><td><div class="flex flex-wrap gap-1"><button onclick="TaxesModule.viewRecord('${record.id}')" class="doc-action">Voir</button><button onclick="TaxesModule.openEditor('${record.id}')" class="doc-action">Modifier</button><button onclick="TaxesModule.printRecord('${record.id}')" class="doc-action">Imprimer</button>${record.type==='G50'?`<button onclick="TaxesModule.generateG50Official('${record.id}','pdf')" class="doc-action"><i data-lucide="file-down"></i>${i18n.t('g50OfficialPdf','G50 (PDF)')}</button><button onclick="TaxesModule.generateG50Official('${record.id}','xlsx')" class="doc-action"><i data-lucide="file-spreadsheet"></i>${i18n.t('g50OfficialExcel','G50 (Excel)')}</button><button onclick="TaxesModule.openG50Partners('${record.id}')" class="doc-action"><i data-lucide="users-round"></i>${i18n.t('g50ClientsSuppliers','Clients & fournisseurs')}</button>`:''}${['G50','IBS','BILAN'].includes(record.type)?`<button onclick="TaxesModule.addPayment('${record.id}')" class="doc-action">Paiement</button>`:''}<button onclick="DocumentManager.open('taxRecord','${record.id}','${record.referenceCode||record.id}')" class="doc-action"><i data-lucide="folder-open"></i>GED</button><button onclick="TaxesModule.deleteRecord('${record.id}')" class="doc-action text-red-600">Supprimer</button></div></td></tr>`;}).join('')}</tbody></table></section>
      ${this.paymentsOverview(rows)}${this.state.tab==='g50'?this.g50AnnualTrackingHtml():''}<div id="tax-modal"></div></div>`;
    window.SariIcons?.hydrate();
  },
  async setTaxRegime(value){const settings=this.state.settings?.id?this.state.settings:((await sariDB.getById('settings','app-settings').catch(()=>null))||{id:'app-settings'});settings.taxRegime=value;await sariDB.save('settings',settings);this.state.settings=settings;try{const cfg=await sariDB.getById('settings','notification-alert-config').catch(()=>null);await sariDB.save('settings',{...(cfg||{}),id:'notification-alert-config',taxRegime:value});}catch(error){}app.showToast(i18n.t('taxRegimeSaved','Régime fiscal enregistré — les alertes seront recalculées dans le centre de notifications.'),'success');},
  filteredRecords(){return this.state.records.filter(record=>(!window.FiscalYearManager||window.FiscalYearManager.matches(record,'taxRecords'))&&(this.state.tab==='g50'?record.type==='G50':this.state.tab==='ibs'?record.type==='IBS':['BILAN','ADMIN'].includes(record.type)));},
  inspectionLabel(id){const office=this.state.inspections.find(item=>item.id===id||item.value===id);return office?.name?.[i18n.currentLang]||office?.name?.fr||id||'—';},
  paymentsFor(recordId){return this.state.payments.filter(payment=>payment.taxRecordId===recordId).sort((a,b)=>new Date(b.paymentDate)-new Date(a.paymentDate));},
  paid(recordId){return window.SariCore.fiscal.paidAmount(recordId,this.state.payments);},
  remaining(record){return window.SariCore.fiscal.remainingBalance(record,this.state.payments);},
  bilanTotal(record,side){const codes=(this.BILAN_LINES[side]||[]).filter(([, ,header])=>!header).map(([code])=>code);return window.SariCore.fiscal.bilanSideTotal(record.bilanLines,codes);},
  paymentsOverview(records){const ids=new Set(records.map(record=>record.id)),payments=this.state.payments.filter(payment=>ids.has(payment.taxRecordId));return `<section class="sari-tile p-5"><h3 class="font-extrabold">Historique des paiements fiscaux</h3><div class="grid md:grid-cols-2 xl:grid-cols-3 gap-3 mt-3">${payments.map(payment=>{const record=this.state.records.find(item=>item.id===payment.taxRecordId);return`<article class="tax-payment-card"><div><span class="sari-badge">${record?.type||'FISCAL'}</span><b>${i18n.formatCurrency(payment.amount)}</b></div><p>${record?.referenceCode||payment.taxRecordId} • ${i18n.formatDate(payment.paymentDate)} • ${payment.method}</p><small>${SariUtils.escapeHtml(payment.paymentReference||'Sans référence bancaire')}</small><div class="flex gap-1 mt-2">${payment.proofDocumentId?`<button type="button" onclick="DocumentManager.preview('${payment.proofDocumentId}')" class="doc-action"><i data-lucide="eye"></i>Voir preuve</button><button type="button" onclick="DocumentManager.download('${payment.proofDocumentId}')" class="doc-action"><i data-lucide="download"></i>Télécharger</button>`:'<span class="text-xs text-slate-400">Aucune preuve</span>'}</div></article>`;}).join('')||'<p class="text-sm text-slate-400">Aucun paiement pour cette vue.</p>'}</div></section>`;},
  defaultRecord(type){return{id:`tax-${crypto.randomUUID()}`,type,status:'draft',period:type==='G50'?new Date().toISOString().slice(0,7):String(new Date().getFullYear()),taxableRevenue:0,taxableProfit:0,vatCollected:0,vatDeductible:0,amountDue:0,nif:this.state.settings?.nif||SARI_CONFIG.COMPANY_NIF||'',nai:this.state.settings?.ai||SARI_CONFIG.COMPANY_AI||'',taxInspectionOfficeId:'',filingDate:'',associatedSalesInvoiceIds:[],associatedPurchaseInvoiceIds:[],associatedProductIds:[],bilanLines:{},notesHtml:''};},
  async openEditor(id='',type='G50',draft=null){
    const old=draft||(id?await sariDB.getById('taxRecords',id):this.defaultRecord(type));if(!this.state.tradeRegisters)this.state.tradeRegisters=await sariDB.getAll('tradeRegisters').catch(()=>[]);if(!this.state.registerHistory)this.state.registerHistory=await sariDB.getAll('tradeRegisterHistory').catch(()=>[]);this.state.editing=SariUtils.deepClone(old);const record=this.state.editing,root=document.getElementById('tax-modal')||document.getElementById('sari-modal-root'),isG50=record.type==='G50',isBilan=record.type==='BILAN';
    root.innerHTML=`<div class="fixed inset-0 z-[105] sari-modal-backdrop flex items-center justify-center p-3"><form onsubmit="TaxesModule.saveRecord(event)" class="sari-tile w-full max-w-6xl max-h-[95vh] overflow-y-auto p-6"><header class="flex justify-between border-b pb-3"><div><span class="sari-badge">${record.type}</span><h2 class="text-xl font-extrabold mt-2">${record.referenceCode||this.declarationTitle(record.type)}</h2></div><button type="button" onclick="TaxesModule.closeModal()"><i data-lucide="x"></i></button></header><div class="grid md:grid-cols-4 gap-3 mt-5"><label class="doc-label">ID technique<input readonly value="${record.numericId||i18n.t('assignedToRecord','Attribué à l’enregistrement')}" class="doc-input bg-slate-100"></label><label class="doc-label">Ordre / séquence<input id="tax-order" type="number" min="1" value="${record.order||this.state.records.length+1}" class="doc-input"></label><label class="doc-label">Type<select id="tax-type" class="doc-input" onchange="TaxesModule.switchEditorType(this.value)">${['G50','IBS','BILAN','ADMIN'].map(value=>`<option ${record.type===value?'selected':''}>${value}</option>`).join('')}</select></label><label class="doc-label">${i18n.t('docTradeRegister','Registre de commerce')}<select id="tax-rc" class="doc-input">${(this.state.tradeRegisters||[]).map(r=>`<option value="${r.id}" ${record.rcId===r.id?'selected':''}>${SariUtils.escapeHtml(r.registerNumber||r.legalName||r.id)}${r.registerKind==='annexe'?' (annexe)':''}</option>`).join('')}</select></label><label class="doc-label">Période<input id="tax-period" value="${SariUtils.escapeHtml(record.period||'')}" class="doc-input" required></label><label class="doc-label">NIF<input id="tax-nif" value="${SariUtils.escapeHtml(record.nif||'')}" class="doc-input" required></label><label class="doc-label">${i18n.t('taxArticleNumber','N° article fiscal (NAI)')}<input id="tax-nai" value="${SariUtils.escapeHtml(record.nai||'')}" class="doc-input"></label><label class="doc-label md:col-span-2">${i18n.t('taxInspection','Inspection fiscale')}${ManagedAutocomplete.html({id:'tax-inspection',items:this.state.inspections,selected:record.taxInspectionOfficeId||'',valueFor:item=>item.id,labelFor:item=>(item.name?.[i18n.currentLang]||item.name?.fr)+' • '+(item.code||''),required:false,className:'doc-input mt-1'})}</label><label class="doc-label">${i18n.t('filingDate','Date de dépôt')}<input id="tax-filing-date" type="date" value="${record.filingDate||''}" class="doc-input"></label><label class="doc-label">Statut<select id="tax-status" class="doc-input">${OptionCatalog.html('taxStatus',record.status)}</select></label></div>
      ${isBilan?this.bilanEditor(record):`<section class="grid md:grid-cols-4 gap-3 mt-5 p-4 border rounded-xl"><label class="doc-label">${isG50?i18n.t('taxableRevenue','Chiffre d’affaires taxable'):i18n.t('taxableProfit','Bénéfice imposable')}<input id="tax-base" type="number" value="${record.taxableRevenue||record.taxableProfit||0}" class="doc-input"></label>${isG50?`<label class="doc-label">${i18n.t('collectedVat','TVA collectée')}<input id="tax-vat-collected" type="number" value="${record.vatCollected||0}" class="doc-input"></label><label class="doc-label">${i18n.t('deductibleVat','TVA déductible')}<input id="tax-vat-deductible" type="number" value="${record.vatDeductible||0}" class="doc-input"></label>`:''}${isG50?`<fieldset class="md:col-span-4 grid md:grid-cols-4 gap-3 p-3 border border-dashed rounded-xl"><legend class="text-[11px] font-bold px-1">${i18n.t('g50BoxesHelp','Montants par case de la déclaration (générés depuis les pièces si laissés à 0)')}</legend>
<label class="doc-label">TAP — CA réfaction 50% (C1A11)<input id="tax-tap-base50" type="number" value="${record.tapBase50||0}" class="doc-input"></label>
<label class="doc-label">TAP — CA réfaction 30% (C1A12)<input id="tax-tap-base30" type="number" value="${record.tapBase30||0}" class="doc-input"></label>
<label class="doc-label">TAP — CA sans réfaction (C1A13)<input id="tax-tap-base" type="number" value="${record.tapBase||0}" class="doc-input"></label>
<label class="doc-label">TAP — Recettes professionnelles (C1A20)<input id="tax-tap-pro-base" type="number" value="${record.tapProfessionalBase||0}" class="doc-input"></label>
<label class="doc-label">TAP — Montant à payer<input id="tax-tap-amount" type="number" value="${record.tapAmount||0}" class="doc-input"></label>
<label class="doc-label">VF — Base<input id="tax-vf-base" type="number" value="${record.vfBase||0}" class="doc-input"></label>
<label class="doc-label">VF — Montant (2%)<input id="tax-vf-amount" type="number" value="${record.vfAmount||0}" class="doc-input"></label>
<label class="doc-label">IRG salaires — Base<input id="tax-irg-base" type="number" value="${record.irgSalariesBase||0}" class="doc-input"></label>
<label class="doc-label">IRG salaires — Retenue<input id="tax-irg-amount" type="number" value="${record.irgSalariesAmount||0}" class="doc-input"></label>
<label class="doc-label">AP/IBS — Acomptes (E1M10)<input id="tax-ibs-advance" type="number" value="${record.ibsAdvanceAmount||0}" class="doc-input"></label>
<label class="doc-label">AP/IBS — Solde de liquidation (E1M20)<input id="tax-ibs-balance" type="number" value="${record.ibsBalanceAmount||0}" class="doc-input"></label>
<label class="doc-label">Droit de timbre — Montant<input id="tax-stamp-amount" type="number" value="${record.stampDutyAmount||0}" class="doc-input"></label>
<label class="doc-label">TIC — Montant<input id="tax-tic-amount" type="number" value="${record.ticAmount||0}" class="doc-input"></label>
<label class="doc-label">TVA — Achats biens amortissables (E3B93)<input id="tax-vat-assets" type="number" value="${record.vatOnAssets||0}" class="doc-input"></label>
</fieldset>`:''}<label class="doc-label">${i18n.t('totalAmountDue','Montant total dû')}<input id="tax-amount-due" type="number" value="${record.amountDue||0}" class="doc-input" required></label></section>`}
      ${isG50?this.associationEditor(record):''}<section class="mt-5">${RichTextEditor.html('tax-notes-html',record.notesHtml||record.notes||'',i18n.t('detailedNotes','Notes détaillées'))}</section>${record.createdAt?this.paymentHistory(record,this.paymentsFor(record.id)):''}<footer class="flex justify-end gap-2 mt-5 pt-4 border-t"><button type="button" onclick="TaxesModule.closeModal()" class="sari-btn px-4 bg-slate-200">Annuler</button><button class="sari-btn px-5 bg-sari-blue text-white">Enregistrer</button></footer></form></div>`;
    window.SariIcons?.hydrate();
  },
  switchEditorType(type){const current=this.state.editing||this.defaultRecord(type),draft={...this.defaultRecord(type),...current,type};this.openEditor('',type,draft);},
  associationEditor(record){const selected=record.associatedProductIds||[],salesAll=this.state.orders.filter(order=>window.SariCore.commerce.normalizeSalesDocumentType(order)==='invoice'),sales=selected.length?salesAll.filter(order=>(order.items||[]).some(item=>selected.includes(item.productId))):salesAll,purchases=this.state.purchases.filter(doc=>doc.documentType==='purchase_invoice');return `<section class="mt-5 p-4 border rounded-xl"><h3 class="font-extrabold">${i18n.t('productsCoveredG50','Produits concernés par la G50')}</h3><div class="flex gap-2 mt-2"><input id="tax-product-search" list="tax-product-options" class="doc-input" placeholder="${i18n.t('searchSelectProduct','Rechercher ou sélectionner un produit')}"><datalist id="tax-product-options">${this.state.products.map(product=>`<option value="${SariUtils.escapeHtml(product.referenceCode||product.sku)}">${SariUtils.escapeHtml(product.name)}</option>`).join('')}</datalist><button type="button" onclick="TaxesModule.addAssociatedProduct()" class="sari-btn px-4 bg-sari-blue text-white">Ajouter</button></div><div class="flex flex-wrap gap-1 mt-3">${selected.map(id=>{const product=this.state.products.find(item=>item.id===id);return`<button type="button" onclick="TaxesModule.removeAssociatedProduct('${id}')" class="sari-badge">${SariUtils.escapeHtml(product?.name||id)} ×</button>`;}).join('')||`<span class="text-xs text-slate-400">${i18n.t('noProductFilter','Aucun filtre produit : toutes les factures de vente sont affichées.')}</span>`}</div></section><section class="grid lg:grid-cols-2 gap-4 mt-5"><div class="tax-association-list"><h3>${i18n.t('associatedSalesInvoices','Factures de vente associées')}</h3>${sales.map(order=>`<label><input type="checkbox" name="tax-sales-invoice" value="${order.id}" ${(record.associatedSalesInvoiceIds||[]).includes(order.id)?'checked':''}><span><b>${order.referenceCode||order.id}</b><small>${SariUtils.escapeHtml(order.customerName||'')} • ${i18n.formatCurrency(order.total,order.currency||'DZD')}</small></span></label>`).join('')||`<p>${i18n.t('noInvoice','Aucune facture')}</p>`}</div><div class="tax-association-list"><h3>${i18n.t('associatedPurchaseInvoices','Factures d’achat associées')}</h3>${purchases.map(doc=>`<label><input type="checkbox" name="tax-purchase-invoice" value="${doc.id}" ${(record.associatedPurchaseInvoiceIds||[]).includes(doc.id)?'checked':''}><span><b>${doc.referenceCode||doc.id}</b><small>${SariUtils.escapeHtml(doc.supplierName||'')} • ${i18n.formatCurrency(doc.total,doc.currency||'DZD')}</small></span></label>`).join('')||`<p>${i18n.t('noInvoice','Aucune facture')}</p>`}</div></section>`;},
  addAssociatedProduct(){const query=(document.getElementById('tax-product-search')?.value||'').toLowerCase(),product=this.state.products.find(item=>[item.referenceCode,item.sku,item.barcode].some(value=>String(value||'').toLowerCase()===query)||item.name.toLowerCase().includes(query));if(!product)return app.showToast('Produit introuvable.','warning');this.state.editing.associatedProductIds=[...new Set([...(this.state.editing.associatedProductIds||[]),product.id])];this.openEditor('',this.state.editing.type,this.state.editing);},
  removeAssociatedProduct(id){this.state.editing.associatedProductIds=(this.state.editing.associatedProductIds||[]).filter(value=>value!==id);this.openEditor('',this.state.editing.type,this.state.editing);},
  bilanEditor(record){return `<section class="grid xl:grid-cols-2 gap-5 mt-5">${['actif','passif'].map(side=>`<div class="bilan-editor-side"><h3>${side==='actif'?i18n.t('assets','ACTIF'):i18n.t('liabilities','PASSIF')}</h3>${this.BILAN_LINES[side].map(([code,label,header])=>header?`<h4>${this.lineLabel(code,label)}</h4>`:`<label><span>${this.lineLabel(code,label)}</span><input type="number" step="0.01" data-bilan-line="${code}" value="${record.bilanLines?.[code]||0}" class="doc-input"></label>`).join('')}<div class="bilan-side-total">${side==='actif'?i18n.t('totalAssets','Total actif'):i18n.t('totalLiabilities','Total passif')} <b id="bilan-${side}-total">${i18n.formatCurrency(this.bilanTotal(record,side))}</b></div></div>`).join('')}<label class="doc-label xl:col-span-2">${i18n.t('fiscalAmountPayment','Montant fiscal dû / paiement associé')}<input id="tax-amount-due" type="number" value="${record.amountDue||0}" class="doc-input"></label></section>`;},
  async saveRecord(event){event.preventDefault();const record=this.state.editing,type=document.getElementById('tax-type').value;Object.assign(record,{type,order:Number(document.getElementById('tax-order').value),period:document.getElementById('tax-period').value.trim(),nif:document.getElementById('tax-nif').value.trim(),nai:document.getElementById('tax-nai').value.trim(),taxInspectionOfficeId:document.getElementById('tax-inspection').value,rcId:document.getElementById('tax-rc')?.value||record.rcId||'',filingDate:document.getElementById('tax-filing-date').value,status:document.getElementById('tax-status').value,amountDue:Number(document.getElementById('tax-amount-due')?.value||0),notesHtml:RichTextEditor.value('tax-notes-html'),updatedAt:new Date().toISOString(),createdAt:record.createdAt||new Date().toISOString()});if(type==='G50'){record.taxableRevenue=Number(document.getElementById('tax-base').value||0);Object.assign(record,{tapBase50:Number(document.getElementById('tax-tap-base50')?.value||0),tapBase30:Number(document.getElementById('tax-tap-base30')?.value||0),tapBase:Number(document.getElementById('tax-tap-base')?.value||0),tapProfessionalBase:Number(document.getElementById('tax-tap-pro-base')?.value||0),tapAmount:Number(document.getElementById('tax-tap-amount')?.value||0),vfBase:Number(document.getElementById('tax-vf-base')?.value||0),vfAmount:Number(document.getElementById('tax-vf-amount')?.value||0),irgSalariesBase:Number(document.getElementById('tax-irg-base')?.value||0),irgSalariesAmount:Number(document.getElementById('tax-irg-amount')?.value||0),ibsAdvanceAmount:Number(document.getElementById('tax-ibs-advance')?.value||0),ibsBalanceAmount:Number(document.getElementById('tax-ibs-balance')?.value||0),stampDutyAmount:Number(document.getElementById('tax-stamp-amount')?.value||0),ticAmount:Number(document.getElementById('tax-tic-amount')?.value||0),vatOnAssets:Number(document.getElementById('tax-vat-assets')?.value||0)});record.vatCollected=Number(document.getElementById('tax-vat-collected').value||0);record.vatDeductible=Number(document.getElementById('tax-vat-deductible').value||0);record.associatedSalesInvoiceIds=[...document.querySelectorAll('[name="tax-sales-invoice"]:checked')].map(input=>input.value);record.associatedPurchaseInvoiceIds=[...document.querySelectorAll('[name="tax-purchase-invoice"]:checked')].map(input=>input.value);record.associatedClientIds=[...new Set(this.state.orders.filter(order=>record.associatedSalesInvoiceIds.includes(order.id)).map(order=>order.customerId).filter(Boolean))];record.associatedSupplierIds=[...new Set(this.state.purchases.filter(doc=>record.associatedPurchaseInvoiceIds.includes(doc.id)).map(doc=>doc.supplierId).filter(Boolean))];}else if(type==='IBS'){record.taxableProfit=Number(document.getElementById('tax-base').value||0);}else if(type==='BILAN'){record.bilanLines=Object.fromEntries([...document.querySelectorAll('[data-bilan-line]')].map(input=>[input.dataset.bilanLine,Number(input.value||0)]));record.taxableRevenue=this.bilanTotal(record,'actif');}if(!record.referenceCode){const code=type==='G50'?'G50':type==='IBS'?'FIS':'RAP';record.referenceCode=await ReferenceCodeManager.generate(code,{date:String(record.period).length===7?`${record.period}-01`:`${String(record.period).slice(0,4)}-01-01`});}await sariDB.save('taxRecords',record);this.closeModal();app.showToast(`${type} enregistré.`,'success');await this.render();},
  async generate(){return this.openEditor('','G50');},async editRecord(id='',type='IBS'){return this.openEditor(id,type);},
  associationRows(record){const sales=(record.associatedSalesInvoiceIds||[]).map(id=>{const order=this.state.orders.find(item=>item.id===id),customer=this.state.customers.find(item=>item.id===order?.customerId);return{kind:'Vente',reference:order?.referenceCode||id,partner:customer?.name||order?.customerName||'—',total:order?.total||0,currency:order?.currency||'DZD'};}),purchases=(record.associatedPurchaseInvoiceIds||[]).map(id=>{const doc=this.state.purchases.find(item=>item.id===id),supplier=this.state.suppliers.find(item=>item.id===doc?.supplierId);return{kind:'Achat',reference:doc?.referenceCode||id,partner:supplier?.name||doc?.supplierName||'—',total:doc?.total||0,currency:doc?.currency||'DZD'};});return[...sales,...purchases];},
  async viewRecord(id){const record=await sariDB.getById('taxRecords',id);if(!record)return;const payments=this.paymentsFor(id),associations=this.associationRows(record),office=this.inspectionLabel(record.taxInspectionOfficeId),root=document.getElementById('sari-modal-root');root.innerHTML=`<div class="fixed inset-0 z-[105] sari-modal-backdrop flex items-center justify-center p-3"><article id="tax-consultation-sheet" class="tax-consultation w-full max-w-6xl max-h-[95vh] overflow-y-auto"><header class="tax-consultation-header"><div><span class="sari-badge bg-white/15 text-white">${record.type}</span><h2>${record.referenceCode||record.id}</h2><p>Période ${record.period||'—'} • Dépôt ${i18n.formatDate(record.filingDate)} • Ordre ${record.order||'—'} • ID technique ${record.numericId||'—'}</p></div><button onclick="app.closeModalRoot()" class="purchase-header-action no-print"><i data-lucide="x"></i></button></header><div class="tax-consultation-body"><section class="grid sm:grid-cols-2 lg:grid-cols-4 gap-3"><div class="tax-info-card"><small>NIF</small><b>${SariUtils.escapeHtml(record.nif||'—')}</b></div><div class="tax-info-card"><small>NAI</small><b>${SariUtils.escapeHtml(record.nai||'—')}</b></div><div class="tax-info-card"><small>${i18n.t('taxInspection','Inspection fiscale')}</small><b>${SariUtils.escapeHtml(office)}</b></div><div class="tax-info-card accent"><small>Solde restant</small><b>${i18n.formatCurrency(this.remaining(record))}</b></div></section>${record.type==='BILAN'?this.bilanConsultation(record):this.fiscalAmounts(record)}${record.type==='G50'?`<section class="mt-5"><h3 class="tax-section-title">Factures, clients et fournisseurs associés</h3><div class="overflow-x-auto"><table class="w-full sari-table tax-advanced-table"><thead><tr><th>Flux</th><th>Facture</th><th>Client / fournisseur</th><th>Total</th></tr></thead><tbody>${associations.map(row=>`<tr><td>${row.kind}</td><td class="font-mono-tech text-sari-blue">${row.reference}</td><td>${SariUtils.escapeHtml(row.partner)}</td><td>${i18n.formatCurrency(row.total,row.currency)}</td></tr>`).join('')||'<tr><td colspan="4">Aucune facture associée.</td></tr>'}</tbody></table></div></section>`:''}${this.paymentHistory(record,payments)}<section class="tax-notes rich-content"><h3 class="tax-section-title">Notes</h3>${RichTextEditor.sanitize(record.notesHtml||record.notes||'<p>—</p>')}</section><footer class="flex flex-wrap justify-end gap-2 mt-5 pt-4 border-t no-print"><button onclick="TaxesModule.addPayment('${record.id}')" class="sari-btn px-4 bg-sari-lime text-slate-900">Ajouter un paiement</button><button onclick="DocumentManager.open('taxRecord','${record.id}','${record.referenceCode}')" class="sari-btn px-4 bg-slate-800 text-white">GED</button>${record.type==='G50'?`<button onclick="TaxesModule.openG50Partners('${record.id}')" class="sari-btn px-4 bg-sari-amber text-slate-900"><i data-lucide="users-round"></i>${i18n.t('g50ClientsSuppliers','Clients & fournisseurs')}</button>`:''}<button onclick="SariUtils.openPrintWindow('tax-consultation-sheet','A4','${record.referenceCode}')" class="sari-btn px-4 bg-sari-blue text-white">Imprimer / PDF</button></footer></div></article></div>`;window.SariIcons?.hydrate();},
  fiscalAmounts(record){return `<section class="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-5"><div class="tax-amount-card"><span>${i18n.t('baseRevenue','Base / CA')}</span><b>${i18n.formatCurrency(record.taxableRevenue||record.taxableProfit||0)}</b></div>${record.type==='G50'?`<div class="tax-amount-card"><span>${i18n.t('collectedVat','TVA collectée')}</span><b>${i18n.formatCurrency(record.vatCollected||0)}</b></div><div class="tax-amount-card"><span>${i18n.t('deductibleVat','TVA déductible')}</span><b>${i18n.formatCurrency(record.vatDeductible||0)}</b></div>`:''}<div class="tax-amount-card primary"><span>${i18n.t('totalAmountDue','Montant total dû')}</span><b>${i18n.formatCurrency(record.amountDue||0)}</b></div></section>`;},
  bilanConsultation(record){return `<section class="grid xl:grid-cols-2 gap-5 mt-5">${['actif','passif'].map(side=>`<div class="bilan-consult-side"><h3>${side==='actif'?i18n.t('assets','ACTIF'):i18n.t('liabilities','PASSIF')}</h3><table><tbody>${this.BILAN_LINES[side].map(([code,label,header])=>header?`<tr class="bilan-group"><th colspan="2">${this.lineLabel(code,label)}</th></tr>`:`<tr><td>${this.lineLabel(code,label)}</td><td>${i18n.formatCurrency(record.bilanLines?.[code]||0)}</td></tr>`).join('')}</tbody><tfoot><tr><th>${side==='actif'?i18n.t('totalAssets','Total actif'):i18n.t('totalLiabilities','Total passif')}</th><th>${i18n.formatCurrency(this.bilanTotal(record,side))}</th></tr></tfoot></table></div>`).join('')}<div class="xl:col-span-2 bilan-balance ${Math.abs(this.bilanTotal(record,'actif')-this.bilanTotal(record,'passif'))<.01?'balanced':'unbalanced'}">Écart Actif / Passif : <b>${i18n.formatCurrency(this.bilanTotal(record,'actif')-this.bilanTotal(record,'passif'))}</b></div></section>`;},
  paymentHistory(record,payments){return `<section class="mt-5"><div class="flex justify-between"><h3 class="tax-section-title">Historique des paiements</h3><span class="sari-badge">Payé ${i18n.formatCurrency(this.paid(record.id))} / ${i18n.formatCurrency(record.amountDue||0)}</span></div><div class="overflow-x-auto"><table class="w-full sari-table tax-advanced-table"><thead><tr><th>Date</th><th>Montant</th><th>Mode</th><th>Référence</th><th>Compte</th><th>Preuve GED</th></tr></thead><tbody>${payments.map(payment=>`<tr><td>${i18n.formatDate(payment.paymentDate)}</td><td class="font-bold">${i18n.formatCurrency(payment.amount)}</td><td>${payment.method}</td><td class="font-mono-tech">${SariUtils.escapeHtml(payment.paymentReference||'—')}</td><td>${SariUtils.escapeHtml(this.state.accounts.find(account=>account.id===payment.bankAccountId)?.name||'—')}</td><td>${payment.proofDocumentId?`<button type="button" onclick="DocumentManager.preview('${payment.proofDocumentId}')" class="doc-action">Voir</button><button type="button" onclick="DocumentManager.download('${payment.proofDocumentId}')" class="doc-action">Télécharger</button>`:'—'}</td></tr>`).join('')||'<tr><td colspan="6">Aucun paiement enregistré.</td></tr>'}</tbody></table></div></section>`;},
  async addPayment(recordId){const record=await sariDB.getById('taxRecords',recordId),remaining=this.remaining(record),root=document.getElementById('sari-modal-root');root.innerHTML=`<div class="fixed inset-0 z-[120] sari-modal-backdrop flex items-center justify-center p-3"><form onsubmit="TaxesModule.savePayment(event,'${recordId}')" class="sari-tile w-full max-w-2xl p-6"><header class="flex justify-between border-b pb-3"><div><span class="sari-badge">${record.type}</span><h3 class="text-xl font-extrabold mt-2">Paiement • ${record.referenceCode}</h3><p class="text-xs text-slate-500">Total ${i18n.formatCurrency(record.amountDue||0)} • déjà payé ${i18n.formatCurrency(this.paid(recordId))}</p></div><button type="button" onclick="app.closeModalRoot()"><i data-lucide="x"></i></button></header><div class="grid md:grid-cols-2 gap-3 mt-5"><label class="doc-label">Montant<input id="tax-payment-amount" type="number" step="0.01" min="0.01" value="${remaining.toFixed(2)}" class="doc-input" required></label><label class="doc-label">Date<input id="tax-payment-date" type="date" value="${new Date().toISOString().slice(0,10)}" class="doc-input" required></label><label class="doc-label">Mode<select id="tax-payment-method" class="doc-input"><option>Virement</option><option>Chèque</option><option>Espèces</option><option>Télérèglement</option></select></label><label class="doc-label">Référence bancaire / quittance<input id="tax-payment-reference" class="doc-input" placeholder="N° transaction / quittance"></label><label class="doc-label md:col-span-2">Compte société<select id="tax-payment-account" class="doc-input"><option value="">—</option>${this.state.accounts.map(account=>`<option value="${account.id}">${SariUtils.escapeHtml(account.name)}</option>`).join('')}</select></label><label class="doc-label md:col-span-2">Preuve de paiement GED<input id="tax-payment-proof" type="file" class="doc-input" accept="image/*,.pdf,.doc,.docx" required><small class="field-helper">Le fichier sera renommé et lié à ${record.referenceCode} dans la GED.</small></label></div><footer class="flex justify-end gap-2 mt-5 pt-4 border-t"><button type="button" onclick="app.closeModalRoot()" class="sari-btn px-4 bg-slate-200">Annuler</button><button class="sari-btn px-5 bg-sari-blue text-white">Enregistrer le paiement</button></footer></form></div>`;window.SariIcons?.hydrate();},
  async savePayment(event,recordId){event.preventDefault();const record=await sariDB.getById('taxRecords',recordId),file=document.getElementById('tax-payment-proof').files[0],amount=Number(document.getElementById('tax-payment-amount').value);if(!file||!amount)return app.showToast('Montant et preuve de paiement requis.','error');if(file.size>10*1024*1024)return app.showToast('La preuve ne doit pas dépasser 10 Mo.','error');const paymentId=`taxpay-${crypto.randomUUID()}`,paymentReference=document.getElementById('tax-payment-reference').value.trim(),proofId=`doc-${crypto.randomUUID()}`,proofName=`${record.referenceCode}-PREUVE-${file.name}`;const proof={id:proofId,name:proofName,mimeType:file.type||'application/octet-stream',size:file.size,data:await DocumentManager.readFile(file),documentType:'payment_proof',category:'fiscal',notes:`Preuve de paiement ${record.type} ${record.referenceCode}${paymentReference?' • '+paymentReference:''}`,tags:['payment-proof',record.type.toLowerCase(),record.referenceCode],uploaderId:auth.currentUser?.id,uploaderName:auth.currentUser?.name,links:[{recordType:'taxRecord',recordId},{recordType:'taxPayment',recordId:paymentId}],version:1,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};await sariDB.save('documents',proof);await sariDB.save('g50Payments',{id:paymentId,taxRecordId:recordId,recordType:record.type,recordReference:record.referenceCode,amount,paymentDate:document.getElementById('tax-payment-date').value,method:document.getElementById('tax-payment-method').value,paymentReference,bankAccountId:document.getElementById('tax-payment-account').value,proofDocumentId:proofId,createdBy:auth.currentUser?.id,createdByName:auth.currentUser?.name,createdAt:new Date().toISOString()});app.closeModalRoot();app.showToast('Paiement et preuve GED enregistrés.','success');await this.render();},
  async batchAction(action){const ids=BatchSelect.ids('taxes');if(!ids.length)return;if(action==='export')return BatchSelect.exportCsv('sari-documents-fiscaux-selection.csv',this.state.records.filter(r=>ids.includes(r.id)));if(action==='delete'){if(!await BatchSelect.confirmDelete(ids.length))return;let done=0;for(const id of ids){await sariDB.delete('taxRecords',id);done++;}BatchSelect.clear('taxes');app.showToast(done+' document(s) fiscal(aux) supprimé(s).','success');this.render();}},
   async deleteRecord(id){if(await DialogManager.confirm('Supprimer ce document fiscal ?')){await sariDB.delete('taxRecords',id);this.render();}},
  async printRecord(id){await this.viewRecord(id);setTimeout(()=>SariUtils.openPrintWindow('tax-consultation-sheet','A4',this.state.records.find(record=>record.id===id)?.referenceCode||'document-fiscal'),50);},
  closeModal(){const root=document.getElementById('tax-modal');if(root)root.innerHTML='';else app.closeModalRoot();this.state.editing=null;},
  async manageInspections(){await this.renderInspectionManager();},
  async renderInspectionManager(){this.state.inspections=OptionCatalog.options('taxInspectionOffice');const root=document.getElementById('sari-modal-root');root.innerHTML=`<div class="fixed inset-0 z-[110] sari-modal-backdrop flex items-center justify-center p-3"><section class="sari-tile w-full max-w-4xl max-h-[92vh] overflow-y-auto p-6"><header class="flex justify-between border-b pb-3"><div><span class="sari-badge">Liste configurable</span><h2 class="text-xl font-extrabold mt-2">${i18n.t('taxInspections','Inspections fiscales')}</h2></div><button onclick="app.closeModalRoot()"><i data-lucide="x"></i></button></header><button onclick="TaxesModule.editInspection()" class="sari-btn px-4 py-2 mt-4 bg-sari-blue text-white">+ Nouvelle inspection</button><div class="mt-4 space-y-2">${this.state.inspections.map(office=>`<article class="p-4 border rounded-xl flex justify-between gap-3"><div><b>${SariUtils.escapeHtml(office.name?.[i18n.currentLang]||office.name?.fr||office.value)}</b><p class="text-xs text-slate-500">${office.code||''} • ${SariUtils.escapeHtml(office.address||'')} • Wilaya ${SariUtils.escapeHtml(OptionCatalog.wilayaNormalize(office.wilaya)||'—')}${office.directionImpots?` • ${SariUtils.escapeHtml(office.directionImpots)}`:''}</p></div><div><button onclick="TaxesModule.editInspection('${office.id}')" class="doc-action">Modifier</button><button onclick="TaxesModule.deleteInspection('${office.id}')" class="doc-action text-red-600">Supprimer</button></div></article>`).join('')}</div></section></div>`;window.SariIcons?.hydrate();},
  async inspectionRcChanged(select){const register=(this.state.tradeRegisters||[]).find(item=>item.id===select.value);if(!register)return;const form=select.closest('form'),set=(name,value)=>{const el=form?.elements?.[name];if(el)el.value=value||'';};set('wilaya',OptionCatalog.wilayaNormalize(register.wilaya));set('directionImpots',register.directionImpots||OptionCatalog.wilayaDirection(register.wilaya));set('address',register.address||'');},
  async editInspection(id=''){if(!this.state.tradeRegisters?.length)this.state.tradeRegisters=await sariDB.getAll('tradeRegisters');await OptionCatalog.init();const old=this.state.inspections.find(item=>item.id===id)||{};const rcOptions=(this.state.tradeRegisters||[]).map(register=>`<option value="${register.id}" ${old.rcId===register.id?'selected':''}>${SariUtils.escapeHtml(register.registerNumber||register.id)} — ${SariUtils.escapeHtml(register.legalName||'')}</option>`).join('');const values=await DialogManager.form(id?'Modifier l’inspection':'Nouvelle inspection',[{name:'code',label:'Code',value:old.code||'',required:true},{name:'fr',label:'Nom français',value:old.name?.fr||'',required:true},{name:'ar',label:'Nom arabe',value:old.name?.ar||''},{name:'en',label:'Nom anglais',value:old.name?.en||''},{name:'rcId',label:'Registre de commerce lié',type:'html',value:`<label class="doc-label">Registre de commerce lié (optionnel)<select name="rcId" class="doc-input" onchange="TaxesModule.inspectionRcChanged(this)"><option value="">— Aucun (saisie manuelle) —</option>${rcOptions}</select><small class="text-slate-400">Choisir un RC remplit Wilaya, Direction des Impôts et Adresse ci-dessous (infos fiscales du RC, modifiables ensuite).</small></label>`},{name:'address',label:'Adresse',value:old.address||''},{name:'wilaya',label:'Wilaya',type:'html',value:`<label class="doc-label">Wilaya<input name="wilaya" class="doc-input" list="inspection-wilayas" autocomplete="off" placeholder="Ex. 16-Alger" value="${SariUtils.escapeHtml(OptionCatalog.wilayaNormalize(old.wilaya||''))}"><datalist id="inspection-wilayas">${OptionCatalog.wilayaOptions().map(option=>`<option value="${SariUtils.escapeHtml(option.value)}">`).join('')}</datalist><small class="text-slate-400">Format N°-Nom de wilaya (liste configurable « wilaya »). Saisie libre possible.</small></label>`},{name:'directionImpots',label:'Direction des Impôts de',value:old.directionImpots||''}]);if(!values)return;const value=old.value||values.code.toLowerCase().replace(/[^a-z0-9]+/g,'-'),record={...old,id:id||`taxInspectionOffice-${crypto.randomUUID()}`,listKey:'taxInspectionOffice',value,code:values.code,name:{fr:values.fr,ar:values.ar,en:values.en},address:values.address,wilaya:OptionCatalog.wilayaNormalize(values.wilaya),directionImpots:values.directionImpots||'',rcId:values.rcId||'',isActive:true,order:old.order||this.state.inspections.length+1};await sariDB.save('configurableOptions',record);await OptionCatalog.init();await this.renderInspectionManager();},  async deleteInspection(id){if(!await DialogManager.confirm('Supprimer cette inspection fiscale ?'))return;await sariDB.delete('configurableOptions',id);await OptionCatalog.init();await this.renderInspectionManager();},
  /* ---------------- G50 officielle (registre principal / annexe) ---------------- */
  g50Round2(value){return Math.round(Number(value||0)*100)/100;},
  g50DocAmountsOf(doc){
    const ttc=Number(doc?.total||0),tva=Number(doc?.taxAmount||0);
    let ht=Number(doc?.subtotal||0)-Number(doc?.discountAmount||0)+Number(doc?.shippingFee||0);
    if(!ht&&ttc)ht=ttc-tva;
    return{ht,tva,ttc:ttc||ht+tva};
  },
  g50Boxes(record,payslips=[]){
    const tapBase50=Number(record.tapBase50||0),tapBase30=Number(record.tapBase30||0);
    const tapBase=Number(record.tapBase||record.taxableRevenue||0);
    const tapProBase=Number(record.tapProfessionalBase||0);
    const tapImposable=tapBase50*0.5+tapBase30*0.7+tapBase+tapProBase;
    const tapAmount=Number(record.tapAmount||0)||this.g50Round2(tapImposable*0.015);
    const grossSalaries=payslips.reduce((sum,p)=>sum+Number(p.grossSalary||0),0);
    const vfBase=Number(record.vfBase||grossSalaries||0);
    const vfAmount=Number(record.vfAmount||0)||this.g50Round2(vfBase*0.02);
    const irgBase=Number(record.irgSalariesBase||grossSalaries||0);
    const irgAmount=Number(record.irgSalariesAmount||0)||this.g50Round2(payslips.reduce((sum,p)=>sum+Number(p.irgAmount||0),0));
    const irgOtherBase=Number(record.irgOtherBase||0),irgOtherAmount=Number(record.irgOtherAmount||0);
    const ibsAdvance=Number(record.ibsAdvanceAmount||0),ibsBalance=Number(record.ibsBalanceAmount||0);
    const stampBase=Number(record.stampBase||0),stampAmount=Number(record.stampDutyAmount||0);
    const ticAmount=Number(record.ticAmount||0),autresAmount=Number(record.autresTaxesAmount||0);
    return{tapBase50,tapBase30,tapBase,tapProBase,tapExemptBase:Number(record.tapExemptBase||0),tapImposable,tapAmount,
      vfBase,vfAmount,irgBase,irgAmount,irgOtherBase,irgOtherAmount,ibsAdvance,ibsBalance,stampBase,stampAmount,ticAmount,autresAmount,
      apIbsTotal:ibsAdvance+ibsBalance,irTotal:irgAmount+irgOtherAmount};
  },
  async resolveG50Register(record){
    const settings=(this.state.settings&&Object.keys(this.state.settings).length?this.state.settings:(await sariDB.getById('settings','app-settings').catch(()=>null)))||{};
    let registers=[];
    try{registers=(await sariDB.getAll('tradeRegisters')).filter(item=>item.status!=='archived');}catch(error){registers=[];}
    const selected=(record?.rcId?registers.find(item=>item.id===record.rcId):null)
      ||registers.find(item=>item.id===settings.selectedTradeRegisterId)
      ||registers.find(item=>item.isDefault)
      ||registers.find(item=>item.registerKind==='principal')
      ||registers[0]||null;
    return{settings,registers,selected,kind:selected?.registerKind==='annexe'?'annexe':'principal'};
  },
  async g50OfficialData(record,{register=null,kind='principal',settings=null}={}){
    const resolvedSettings=settings||this.state.settings||await sariDB.getById('settings','app-settings').catch(()=>null)||{};
    const period=String(record.period||'');
    const inPeriod=doc=>String(doc.documentDate||doc.createdAt||'').slice(0,7)===period;
    const commerce=window.SariCore?.commerce;
    const isInvoice=doc=>commerce?.normalizeSalesDocumentType?commerce.normalizeSalesDocumentType(doc)==='invoice':(doc.documentType==='invoice'||doc.status==='invoiced');
    const isCredit=doc=>doc.documentType==='credit_note';
    let salesDocs=(record.associatedSalesInvoiceIds||[]).map(id=>this.state.orders.find(item=>item.id===id)).filter(Boolean);
    if(!salesDocs.length){
      salesDocs=this.state.orders.filter(doc=>inPeriod(doc)&&(isInvoice(doc)||isCredit(doc))&&!String(doc.referenceCode||'').toUpperCase().includes('FAR'));
      if(window.FiscalYearManager)salesDocs=salesDocs.filter(doc=>window.FiscalYearManager.matches(doc,'orders'));
    }
    let purchaseDocs=(record.associatedPurchaseInvoiceIds||[]).map(id=>this.state.purchases.find(item=>item.id===id)).filter(Boolean);
    if(!purchaseDocs.length){
      purchaseDocs=this.state.purchases.filter(doc=>inPeriod(doc)&&String(doc.documentType||'purchase_invoice')==='purchase_invoice');
      if(window.FiscalYearManager)purchaseDocs=purchaseDocs.filter(doc=>window.FiscalYearManager.matches(doc,'purchaseDocuments'));
    }
    if(register?.id&&window.SariCore?.commerce?.filterByRegister){const g50Registers=await sariDB.getAll('tradeRegisters').catch(()=>[]);salesDocs=window.SariCore.commerce.filterByRegister(salesDocs,g50Registers,register.id);purchaseDocs=window.SariCore.commerce.filterByRegister(purchaseDocs,g50Registers,register.id);}
    const payslipsAll=await sariDB.getAll('payslips').catch(()=>[]);
    const payslips=(payslipsAll||[]).filter(p=>String(p.period||'')===period&&p.status!=='cancelled');
    const boxes=this.g50Boxes(record,payslips);
    const vatCollected=Number(record.vatCollected||0)||this.g50Round2(salesDocs.reduce((sum,doc)=>sum+(isCredit(doc)?-1:1)*this.g50DocAmountsOf(doc).tva,0));
    const vatDeductible=Number(record.vatDeductible||0)||this.g50Round2(purchaseDocs.reduce((sum,doc)=>sum+this.g50DocAmountsOf(doc).tva,0));
    boxes.vatCollected=vatCollected;boxes.vatDeductible=vatDeductible;
    boxes.caHt=Number(record.taxableRevenue||0)||this.g50Round2(salesDocs.reduce((sum,doc)=>sum+(isCredit(doc)?-1:1)*this.g50DocAmountsOf(doc).ht,0));
    const rateHt={'9':0,'19':0,'other':0};
    salesDocs.forEach(doc=>{
      const sign=isCredit(doc)?-1:1;
      (doc.items||[]).forEach(line=>{
        const totals=commerce?.lineTotals?commerce.lineTotals(line):{ht:Number(line.total||0)};
        const rate=Number(line.vatRate??.19);
        const key=(rate===0.09||rate===9)?'9':(rate===0.19||rate===19)?'19':'other';
        rateHt[key]+=sign*Number(totals.ht||0);
      });
    });
    boxes.rateHt=rateHt;
    const tvaRows=[
      ['E3B11','Biens produits et denrées (art. 23 du CTVA)',9,0],
      ['E3B12','Prestations de services (art. 23 du CTVA)',9,rateHt['9']],
      ['E3B13','Opérations immobilières (art. 23 du CTVA)',9,0],
      ['E3B14','Actes médicaux',9,0],
      ['E3B15','Commissionnaires & courtiers',9,0],
      ['E3B16','Fourniture d’énergie',9,0],
      ['E3B21','Production : biens, produits, denrées',19,0],
      ['E3B22','Revente en l’état : biens, produits, denrées',19,rateHt['19']],
      ['E3B23','Travaux immobiliers autres que ceux de 7%',19,0],
      ['E3B24','Professions libérales',19,0],
      ['E3B25','Opérations de banques et assurances',19,0],
      ['E3B26','Prestations de téléphone et télex',19,0],
      ['E3B28','Autres prestations de services',19,rateHt['other']],
      ['E3B31','Débits de boissons',19,0],
      ['E3B32','Production biens et denrées (art. 21 CTVA)',19,0],
      ['E3B33','Reventes en l’état (art. 21 CTVA)',19,0],
      ['E3B34','Tabacs et allumettes',19,0],
      ['E3B35','Spectacles, jeux et divertissements',19,0],
      ['E3B36','Autres prestations (art. 21 CTVA)',19,0],
      ['E3B37','Consommations sur place',19,0]
    ].map(([code,label,rate,ht])=>({code,label,rate,total:this.g50Round2(ht),exempt:0,taxable:this.g50Round2(ht),rights:this.g50Round2(ht*rate/100)}));
    if(!salesDocs.length&&vatCollected>0)tvaRows.find(row=>row.code==='E3B22').rights=vatCollected;
    boxes.tvaRows=tvaRows;
    boxes.tvaRightsTotal=this.g50Round2(tvaRows.reduce((sum,row)=>sum+row.rights,0)||vatCollected);
    const prevPeriod=(()=>{const[y,m]=period.split('-').map(Number);if(!y||!m)return'';const d=new Date(y,m-2,1);return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;})();
    const previous=this.state.records.find(item=>item.type==='G50'&&String(item.period||'')===prevPeriod);
    const precompteAnterieur=previous?Math.max(0,this.g50Round2(Number(previous.vatDeductible||0)-Number(previous.vatCollected||0))):0;
    const deductions=[
      ['E3B91','Précompte antérieur',precompteAnterieur],
      ['E3B92','TVA / achats de matières et services (art. 29 CTALL)',vatDeductible],
      ['E3B93','TVA / achats de biens amortissables (art. 38 CTALL)',Number(record.vatOnAssets||0)],
      ['E3B94','Régularisation prorata de déduction (art. 40 CTALL)',Number(record.vatProrataAdjustment||0)],
      ['E3B95','TVA / factures annulées ou impayées (art. 18 CTALL)',Number(record.vatCancelledInvoices||0)],
      ['E3B96','Autres déductions (notification de précompte, etc.)',Number(record.otherVatDeductions||0)]
    ].map(([code,label,amount])=>({code,label,amount:this.g50Round2(amount)}));
    const deductionsTotal=this.g50Round2(deductions.reduce((sum,row)=>sum+row.amount,0));
    const tvaAPayer=Math.max(0,this.g50Round2(boxes.tvaRightsTotal-deductionsTotal));
    const precompteReporter=Math.max(0,this.g50Round2(deductionsTotal-boxes.tvaRightsTotal));
    boxes.deductions=deductions;boxes.deductionsTotal=deductionsTotal;boxes.tvaAPayer=tvaAPayer;boxes.precompteReporter=precompteReporter;
    boxes.tvaRate9=this.g50Round2(rateHt['9']);boxes.tvaRate19=this.g50Round2(rateHt['19']);
    const totalAPayer=this.g50Round2(boxes.tapAmount+boxes.apIbsTotal+boxes.vfAmount+boxes.irTotal+boxes.stampAmount+boxes.ticAmount+boxes.autresAmount+tvaAPayer);
    boxes.totalAPayer=totalAPayer;
    const clientGroups=new Map();
    salesDocs.forEach(doc=>{
      const sign=isCredit(doc)?-1:1;
      const customer=this.state.customers.find(item=>item.id===doc.customerId);
      const key=doc.customerId||doc.customerName||'—';
      const group=clientGroups.get(key)||{name:customer?.name||doc.customerName||'—',taxId:customer?.taxId||customer?.nif||'—',contact:[customer?.address,customer?.contactInfo].filter(Boolean).join(' • ')||'—',wilaya:customer?.wilaya||'',count:0,ht:0,tva:0,ttc:0};
      const amounts=this.g50DocAmountsOf(doc);
      if(sign>0)group.count+=1;
      group.ht+=sign*amounts.ht;group.tva+=sign*amounts.tva;group.ttc+=sign*amounts.ttc;
      clientGroups.set(key,group);
    });
    const supplierRows=purchaseDocs.map(doc=>{
      const supplier=this.state.suppliers.find(item=>item.id===doc.supplierId);
      const amounts=this.g50DocAmountsOf(doc);
      return{date:doc.documentDate||doc.createdAt||'',reference:doc.referenceCode||doc.id,name:supplier?.name||doc.supplierName||'—',taxId:supplier?.taxId||supplier?.nif||'—',contact:[supplier?.address,supplier?.contactInfo].filter(Boolean).join(' • ')||'—',ht:amounts.ht,tva:amounts.tva,ttc:amounts.ttc};
    }).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
    const supplierGroups=new Map();
    supplierRows.forEach(row=>{
      const group=supplierGroups.get(row.name)||{name:row.name,taxId:row.taxId,contact:row.contact,count:0,ht:0,tva:0,ttc:0};
      group.count+=1;group.ht+=row.ht;group.tva+=row.tva;group.ttc+=row.ttc;
      supplierGroups.set(row.name,group);
    });
    const office=this.state.inspections.find(item=>item.id===record.taxInspectionOfficeId||item.value===record.taxInspectionOfficeId);
    const signature=record.signatureDataUrl||''; // applied only when the user clicked « Signer » on this declaration
    const neant=!salesDocs.length&&!purchaseDocs.length&&!payslips.length&&Number(boxes.totalAPayer||0)===0&&Number(boxes.caHt||0)===0;
    const fiscalRegister=(()=>{if(!register)return null;const resolvedG50=window.SariCore.payroll.resolveFiscalIdentifiersAt(resolvedSettings,register,this.state.registerHistory||[],`${period}-31`);return resolvedG50.changed&&resolvedSettings.fiscalMismatchBehavior!=='latest'?(resolvedG50.register||register):register;})();
    return{
      record,kind,boxes,period,year:period.slice(0,4),month:period.slice(5,7),
      register:register||null,
      header:{
        legalName:fiscalRegister?.legalName||resolvedSettings.companyName||'SARI SYSTÈME',
        activity:fiscalRegister?.activity||resolvedSettings.activity||'',
        address:fiscalRegister?.address||resolvedSettings.address||'',
        nif:fiscalRegister?.nif||record.nif||resolvedSettings.nif||'',
        nis:fiscalRegister?.nis||resolvedSettings.nis||'',
        nai:fiscalRegister?.nai||fiscalRegister?.ai||record.nai||resolvedSettings.ai||resolvedSettings.nai||'',
        rcNumber:fiscalRegister?.registerNumber||resolvedSettings.rc||'',
        wilaya:OptionCatalog.wilayaNormalize(fiscalRegister?.wilaya||office?.wilaya||resolvedSettings.wilaya||''),
        directionImpots:fiscalRegister?.directionImpots||office?.directionImpots||resolvedSettings.directionImpots||'',
        inspection:fiscalRegister?.taxInspection||(office?(office.name?.[i18n.currentLang]||office.name?.fr||office.code||'—'):'—'),
        recette:fiscalRegister?.taxRecette||office?.recette||resolvedSettings.taxRecette||'',
        commune:fiscalRegister?.commune||office?.address||''
      },
      clients:[...clientGroups.values()].sort((a,b)=>String(a.name).localeCompare(String(b.name))),
      salesDocuments:salesDocs.map(doc=>{const amounts=this.g50DocAmountsOf(doc);const customer=this.state.customers.find(item=>item.id===doc.customerId);return{id:doc.id,date:doc.documentDate||doc.createdAt||'',reference:doc.referenceCode||doc.id,customerId:doc.customerId||'',customerName:doc.customerName||customer?.name||'—',taxId:customer?.taxId||customer?.nif||'—',credit:isCredit(doc),ht:this.g50Round2(amounts.ht),tva:this.g50Round2(amounts.tva),ttc:this.g50Round2(amounts.ttc)};}),
      supplierRows,supplierGroups:[...supplierGroups.values()].sort((a,b)=>String(a.name).localeCompare(String(b.name))),
      signature,neant
    };
  },
  g50FmtDA(value){const n=Math.round(Number(value||0));return n?new Intl.NumberFormat('fr-DZ').format(n):'-';},
  g50FormCss(){return`.g50f{font-family:Arial,sans-serif;color:#000;background:#fff;font-size:10px}
  .g50f table{border-collapse:collapse;width:100%}
  .g50f td,.g50f th{border:1px solid #000;padding:3px 6px;vertical-align:middle;line-height:1.45;overflow-wrap:break-word}
  .g50f .c{text-align:center}.g50f .r{text-align:right}.g50f .b{font-weight:800}
  .g50f .sec{background:#fff;font-weight:800;text-align:center}
  .g50f .tot td{background:#f1f5f9;font-weight:800;border-top:2px solid #000}
  .g50f .blank{border-bottom:1px dotted #000;min-width:90px;display:inline-block}
  .g50f h1{font-size:13px;font-weight:800;text-align:center;margin:2px 0 4px}
  .g50f p{margin:4px 0 8px;line-height:1.45}
  .g50f .box{border:2px solid #000;padding:5px 7px}
  .g50-neant-bar{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;overflow:hidden;pointer-events:none;background:linear-gradient(to bottom right,transparent calc(50% - 2px),rgba(185,28,28,.5) calc(50% - 2px),rgba(185,28,28,.5) calc(50% + 2px),transparent calc(50% + 2px)),linear-gradient(to top right,transparent calc(50% - 2px),rgba(185,28,28,.5) calc(50% - 2px),rgba(185,28,28,.5) calc(50% + 2px),transparent calc(50% + 2px))}
  .g50-neant-bar span{transform:rotate(-30deg);font-size:96px;font-weight:900;letter-spacing:10px;color:rgba(185,28,28,.32);background:rgba(255,255,255,.55);padding:2px 34px;border-top:5px solid rgba(185,28,28,.45);border-bottom:5px solid rgba(185,28,28,.45)}`;},
  g50HeaderHtml(data){
    const h=data.header;
    const esc=value=>SariUtils.escapeHtml(value??'');
    const blank=value=>value?esc(value):'<span class="blank">&nbsp;</span>';
    return `<div style="display:grid;grid-template-columns:1.1fr .8fr 1.5fr .9fr;gap:8px;align-items:start">
      <div>
        <div class="b">DIRECTION GENERALE DES IMPOTS</div>
        <div>Direction des Impôts de : ${blank(h.directionImpots)}</div>
        <div>Wilaya de : <span class="blank" style="min-width:70px">${esc(h.wilaya||'')}</span></div>
        <div>Inspection des impôts de : ${blank(h.inspection)}</div>
        <div>Recette des impôts de : ${blank(h.recette)}</div>
        <div>Commune: ${blank(h.commune)}</div>
      </div>
      <div>
        <div class="box">Année: <span class="blank" style="min-width:90px">${esc(data.year)}</span></div>
        <div class="box" style="margin-top:6px">Mois : <span class="blank" style="min-width:90px">${esc(data.month)}</span></div>
        <div style="margin-top:4px">Trimestre : <span class="blank" style="min-width:70px">&nbsp;</span></div>
        <div class="box c" style="margin-top:8px">A rappeler<br>obligatoirement</div>
      </div>
      <div>
        <div class="box c b">IMPOTS ET TAXES PERCUS AU COMPTANT<br>OU PAR VOIE DE RETENUE A LA SOURCE<br><span style="font-size:9px;font-weight:400">DECLARATION TENANT LIEU DE BORDEREAU-AVIS DE VERSEMENT</span></div>
        <div style="margin-top:8px">M. <span class="blank" style="min-width:230px">${esc(h.legalName)}</span></div>
        <div style="margin-top:4px">Activité: <span class="blank" style="min-width:210px">${esc(h.activity)}</span></div>
        <div style="margin-top:4px">Adresse: <span class="blank" style="min-width:215px">${esc(h.address)}</span></div>
      </div>
      <div>
        <div style="text-align:right;font-size:10px">Serie G. N°50 (2004)</div>
        <div class="box c" style="margin-top:4px;font-size:10px">La présente déclaration doit être déposée à la recette des impôts dans les <b>VINGT PREMIERS JOURS DU MOIS</b></div>
        <div style="margin-top:6px;text-align:right">CODE ACTIVITE <span class="blank" style="min-width:80px">&nbsp;</span></div>
      </div>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:end;margin:8px 0 2px">
      <div><div>Identifiant fiscal / N.I.S</div><div><span class="blank" style="min-width:200px">${esc([h.nif,h.nis].filter(Boolean).join(' / ')||'')}</span></div></div>
      <div style="text-align:right"><div>Article d’imposition</div><div><span class="blank" style="min-width:180px">${esc(h.nai)}</span></div></div>
    </div>`;
  },
  g50SectionTapHtml(data){
    const b=data.boxes,f=v=>data.neant&&Number(v||0)===0?'NEANT':this.g50FmtDA(v);
    const rows=[
      ['Affaires bénéficiant d’une réfaction de 50%',b.tapBase50,b.tapBase50*0.5,'1,5%',b.tapBase50*0.5*0.015],
      ['Affaires bénéficiant d’une réfaction de 30%',b.tapBase30,b.tapBase30*0.7,'1,5%',b.tapBase30*0.7*0.015],
      ['Affaires sans réfaction',b.tapBase,b.tapBase,'1,5%',b.tapBase*0.015],
      ['Affaires exonérées',b.tapExemptBase,0,'0%',0],
      ['Recettes professionnelles (Professions libérales)',b.tapProBase,b.tapProBase,'1,5%',b.tapProBase*0.015]
    ];
    const totBrut=rows.reduce((s,r)=>s+Number(r[1]||0),0),totImp=rows.reduce((s,r)=>s+Number(r[2]||0),0);
    return `<table><thead><tr><th rowspan="2" style="width:11%" class="c">Nature<br>des impôts</th><th rowspan="2" style="width:9%" class="c">Code</th><th rowspan="2">Opérations imposables</th><th colspan="2" class="c">Chiffre d’affaires</th><th rowspan="2" class="c" style="width:8%">Taux</th><th rowspan="2" class="c" style="width:13%">Montant à payer (D.A)</th></tr><tr><th class="c">Brut</th><th class="c">Imposable</th></tr></thead><tbody>
    <tr><td rowspan="6" class="sec" style="vertical-align:middle">TAP<br><br>1</td><td class="c">C1A11</td><td>${rows[0][0]}</td><td class="r">${f(rows[0][1])}</td><td class="r">${f(rows[0][2])}</td><td class="c">${rows[0][3]}</td><td class="r">${f(rows[0][4])}</td></tr>
    <tr><td class="c">C1A12</td><td>${rows[1][0]}</td><td class="r">${f(rows[1][1])}</td><td class="r">${f(rows[1][2])}</td><td class="c">${rows[1][3]}</td><td class="r">${f(rows[1][4])}</td></tr>
    <tr><td class="c">C1A13</td><td>${rows[2][0]}</td><td class="r">${f(rows[2][1])}</td><td class="r">${f(rows[2][2])}</td><td class="c">${rows[2][3]}</td><td class="r">${f(rows[2][4])}</td></tr>
    <tr><td class="c">C1A14</td><td>${rows[3][0]}</td><td class="r">${f(rows[3][1])}</td><td class="r">${f(rows[3][2])}</td><td class="c">${rows[3][3]}</td><td class="r">${f(rows[3][4])}</td></tr>
    <tr><td class="c">C1A20</td><td>${rows[4][0]}</td><td class="r">${f(rows[4][1])}</td><td class="r">${f(rows[4][2])}</td><td class="c">${rows[4][3]}</td><td class="r">${f(rows[4][4])}</td></tr>
    <tr class="tot"><td colspan="2" class="c">TOTAL</td><td class="r">${f(totBrut)}</td><td class="r">${f(totImp)}</td><td></td><td class="r">${f(b.tapAmount)}</td></tr>
    </tbody></table>`;
  },
  g50SectionIbsHtml(data){
    const b=data.boxes,f=v=>data.neant&&Number(v||0)===0?'NEANT':this.g50FmtDA(v);
    return `<table><tbody>
    <tr><td rowspan="3" style="width:11%" class="sec">AP / IBS<br><br>2</td><td class="c" style="width:9%">E1M10<br>E1M20</td><td style="width:34%">Acomptes et solde I.B.S</td><td>Détermination des acomptes et du solde de liquidation</td><td class="c" style="width:14%">A payer (D.A)</td></tr>
    <tr><td></td><td>Solde de liquidation</td><td></td><td class="r">${f(b.ibsAdvance+b.ibsBalance)}</td></tr>
    <tr class="tot"><td colspan="3" class="c">TOTAL</td><td class="r">${f(b.ibsAdvance)}</td><td class="r">${f(b.ibsBalance)}</td></tr>
    </tbody></table>`;
  },
  g50SectionVfHtml(data){
    const b=data.boxes,f=v=>data.neant&&Number(v||0)===0?'NEANT':this.g50FmtDA(v);
    return `<table><tbody>
    <tr><td rowspan="3" style="width:11%" class="sec">VF<br><br>3</td><td class="c" style="width:9%">C1C10</td><td style="width:44%">Catégories de revenus soumis au versement forfaitaire</td><td class="c" style="width:16%">Revenu imposable</td><td class="c" style="width:8%">Taux</td><td class="c" style="width:13%">A payer (D.A)</td></tr>
    <tr><td></td><td>Traitements, salaires, émoluments, rémunérations diverses</td><td class="r">${f(b.vfBase)}</td><td class="c">2%</td><td class="r">${f(b.vfAmount)}</td></tr>
    <tr class="tot"><td colspan="2" class="c">TOTAL</td><td class="r">${f(b.vfBase)}</td><td></td><td class="r">${f(b.vfAmount)}</td></tr>
    </tbody></table>`;
  },
  g50SectionIrHtml(data,simplified=false){
    const b=data.boxes,f=v=>data.neant&&Number(v||0)===0?'NEANT':this.g50FmtDA(v);
    const rows=simplified?[
      ['E1L20','IRG / Traitements, salaires, pensions et rentes viagères','Barème',b.irgBase,b.irgAmount],
      ['E1L80','IRG / Autres retenues à la source','20%',b.irgOtherBase,b.irgOtherAmount],
      ['E1M20','IBS / Entreprises étrangères non installées (Prest. services)','24%',0,0]
    ]:[
      ['E1L20','IRG / Traitements, salaires, pensions et rentes viagères','Barème',b.irgBase,b.irgAmount],
      ['E1L30','IRG / RCDC (titres nominatifs)','10%',0,0],
      ['E1L40','IRG / Bénéfices distribués par les sociétés de capitaux','15%',0,0],
      ['E1L60','IRG / Revenus des bons de caisse anonymes','30%',0,0],
      ['E1L80','IRG / Autres retenues à la source','20%',b.irgOtherBase,b.irgOtherAmount],
      ['E1M30','IBS / Entreprises étrangères non installées (Prest. services)','24%',0,0],
      ['E1M40','IBS / Autres retenues à la source','',0,0]
    ];
    const natureCell=simplified
      ? `<td rowspan="${rows.length+2}" style="width:11%" class="sec">IRG/Salaires<br>Autres<br>retenues<br>IRG<br><br>Retenues<br>IBS<br><br>4</td>`
      : `<td rowspan="${rows.length+3}" style="width:11%" class="sec">IRG/Salaires<br>Autres<br>retenues<br>IRG<br><br>Retenues<br>IBS<br><br>4</td>`;
    const body=rows.map(([code,label,rate,base,amount],index)=>`<tr>${index===0?natureCell:''}<td class="c">${code}</td><td>${label}</td><td class="r">${f(base)}</td><td class="c">${rate||'-'}</td><td class="r">${f(amount)}</td></tr>`).join('');
    return `<table><thead><tr><th colspan="3" class="c">Catégories de revenus soumis à une retenue à la source</th><th class="c" style="width:16%">Revenu imposable</th><th class="c" style="width:8%">Taux</th><th class="c" style="width:13%">A payer (D.A)</th></tr></thead><tbody>${body}
    ${simplified?'':`<tr><td colspan="3">(1) Joindre relevé détaillé des retenues</td><td></td><td></td><td></td></tr>`}
    <tr class="tot"><td colspan="3" class="c">TOTAL</td><td class="r">${f(b.irgBase+b.irgOtherBase)}</td><td></td><td class="r">${f(b.irTotal)}</td></tr>
    </tbody></table>`;
  },
  g50RecapRows(data){
    const b=data.boxes;
    if(data.kind==='annexe'){
      return[
        ['1 - TAP','C/500026/A',b.tapAmount],
        ['3 - VF','C/500026/C',b.vfAmount],
        ['4/1 - IRG/Salaires','C/201001/100',b.irgAmount],
        ['4/2 - IRG/Autres retenues','C/201001/A,B,C',b.irgOtherAmount],
        ['4/3 - IBS Ret. à la source','C/201001/M2 et 3',0]
      ];
    }
    return[
      ['1 - TAP','C/500026/A',b.tapAmount],
      ['2 - AP/IBS','C/201001/M1',b.apIbsTotal],
      ['3 - VF','C/500026/C',b.vfAmount],
      ['4/1 - IRG/Salaires','C/201001/100',b.irgAmount],
      ['4/2 - IRG/Autres retenues','C/201001/A,B,C',b.irgOtherAmount],
      ['4/3 - IBS Ret. à la source','C/201001/M2 et 3',0],
      ['- TIC','C/201003/303/A/B',b.ticAmount],
      ['5 - Droit de timbre','C/201002/201',b.stampAmount],
      ['6 - Impôts et taxes non repris ci-dessus','',b.autresAmount],
      ['7 - TVA','C/201003/300/A/B/C',b.tvaAPayer]
    ];
  },
  g50CadresHtml(data){
    const signature=data.signature?`<img src="${data.signature}" alt="" style="max-height:52px;max-width:170px;display:block;margin-top:4px">`:'<span class="blank" style="min-width:150px">&nbsp;</span>';
    return `<table><tbody><tr>
      <td style="width:27%;vertical-align:top"><div><b>Certifie sincère et véritable</b><br>le contenu de la présente<br>déclaration conforme<br>aux documents comptables<br><br>A : <span class="blank" style="min-width:110px">&nbsp;</span><br>le : <span class="blank" style="min-width:110px">&nbsp;</span><br><br>Cachet,&nbsp;&nbsp;&nbsp;&nbsp;Signature<br>${signature}</div></td>
      <td style="width:27%;vertical-align:top"><b>Reçu ce jour la présente</b><br>déclaration enregistrée<br>sous le n°………………<br><b>Payée par</b><br>Chq banque N°………………<br>du ……………Agence…………<br>Chq poste……… du……………<br>En numéraire………………<br><b>Prise en recette</b><br>par quit. N°………………<br>A ……………le………………<br>Le receveur des impôts<br>Cachet,&nbsp;&nbsp;Signature</td>
      <td style="width:20%;vertical-align:top"><b>Enregistrée le :</b>……………………<br><br>Observations éventuelles<br><br>………………………………………………<br>………………………………………………<br>………………………………………………</td>
    </tr></tbody></table>`;
  },
  g50OfficialHtml(data){
    const b=data.boxes,neant=Boolean(data.neant),f=v=>neant&&Number(v||0)===0?'NEANT':this.g50FmtDA(v);
    const esc=value=>SariUtils.escapeHtml(value??'');
    const simplified=data.kind==='annexe';
    const header=this.g50HeaderHtml(data);
    const neantBar=neant?'<div class="g50-neant-bar"><span>NEANT</span></div>':'';
    const recapRows=this.g50RecapRows(data).map(([label,code,amount])=>`<tr><td>${esc(label)}</td><td class="c" style="font-size:9px">${esc(code)}</td><td class="r">${f(amount)}</td></tr>`).join('');
    const recapTable=`<table><thead><tr><th colspan="3" class="c">RECAPITULATION (EN D.A)</th></tr></thead><tbody>${recapRows}<tr class="tot"><td colspan="2">MONTANT TOTAL A PAYER</td><td class="r">${f(b.totalAPayer)}</td></tr></tbody></table>`;
    const page2Sections=`<table><tbody>
      <tr><td rowspan="2" style="width:11%" class="sec">Droit de<br>Timbre<br>Sur Etat<br><br>5</td><td class="c" style="width:9%">E2E00</td><td style="width:36%">Opérations imposables</td><td class="c">CA imposable</td><td class="c" style="width:7%">Taux</td><td class="c" style="width:13%">A payer (D.A)</td></tr>
      <tr><td></td><td>Timbre de quittances</td><td class="r">${f(b.stampBase)}</td><td class="c">-</td><td class="r">${f(b.stampAmount)}</td></tr>
      <tr class="tot"><td colspan="3" class="c">TOTAL</td><td class="r">${f(b.stampBase)}</td><td></td><td class="r">${f(b.stampAmount)}</td></tr>
      </tbody></table>
      <table style="margin-top:8px"><tbody>
      <tr><td rowspan="2" style="width:11%" class="sec">Impôts et taxes<br>non repris<br>ci-dessus<br><br>6</td><td style="width:36%">Opérations imposables</td><td class="c">CA imposable</td><td class="c" style="width:7%">Taux</td><td class="c" style="width:13%">A payer (D.A)</td></tr>
      <tr><td>TIC</td><td class="r">-</td><td class="c">-</td><td class="r">${f(b.ticAmount)}</td></tr>
      <tr class="tot"><td class="c">TOTAL</td><td></td><td></td><td class="r">${f(b.ticAmount)}</td></tr>
      </tbody></table>`;
    const cadres=this.g50CadresHtml(data);
    const tvaPage=`<h1>TAXE SUR LA VALEUR AJOUTEE</h1>
      <p style="font-size:9px;margin:2px 0">Les chiffres d’affaires et les revenus sont inscrits en dinars, le dernier chiffre étant ramené au zéro. Exemple 325.626 DA = 325.620</p>
      <p class="c b" style="margin:4px 0">A/ Chiffres d’affaires imposables</p>
      <table><thead><tr><th class="c" style="width:9%">Code</th><th>Opérations assujetties à la TVA</th><th class="c" style="width:13%">Chiffre d’affaires Total</th><th class="c" style="width:13%">Chiffre d’affaires Exonéré</th><th class="c" style="width:13%">Chiffre d’affaires Imposable</th><th class="c" style="width:7%">Taux</th><th class="c" style="width:13%">Montant des droits (en DA)</th></tr></thead><tbody>
      ${b.tvaRows.map(row=>`<tr><td class="c">${row.code}</td><td>${esc(row.label)}</td><td class="r">${f(row.total)}</td><td class="r">${f(row.exempt)}</td><td class="r">${f(row.taxable)}</td><td class="c">${row.rate}%</td><td class="r">${f(row.rights)}</td></tr>`).join('')}
      <tr class="tot"><td colspan="2" class="c">TOTAL GENERAL DES C.A</td><td class="r">${f(b.tvaRows.reduce((s,r)=>s+r.total,0))}</td><td class="r">${f(b.tvaRows.reduce((s,r)=>s+r.exempt,0))}</td><td class="r">${f(b.tvaRows.reduce((s,r)=>s+r.taxable,0))}</td><td></td><td class="r">${f(b.tvaRightsTotal)}</td></tr>
      </tbody></table>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px">
        <div>
          <p class="b" style="margin:2px 0">B/ Déductions à opérer</p>
          <table><thead><tr><th class="c" style="width:16%">Code</th><th>NATURE DES DEDUCTIONS</th><th class="c" style="width:26%">MONTANT</th></tr></thead><tbody>
          ${b.deductions.map(row=>`<tr><td class="c">${row.code}</td><td>${esc(row.label)}</td><td class="r">${f(row.amount)}</td></tr>`).join('')}
          <tr class="tot"><td colspan="2">Total des déductions à opérer (B)</td><td class="r">${f(b.deductionsTotal)}</td></tr>
          </tbody></table>
        </div>
        <div>
          <p class="b" style="margin:2px 0">C/ TVA à Payer</p>
          <table><tbody>
          <tr><td class="c" style="width:14%">E3B97</td><td>C — Total des droits dus</td><td class="r" style="width:28%">${f(b.tvaRightsTotal)}</td></tr>
          <tr><td></td><td>- Régularisation du prorata (art. 40 CTALL)</td><td></td></tr>
          <tr><td class="c">E3B98</td><td>- Reversement (art. 40 CTALL)</td><td></td></tr>
          <tr class="tot"><td></td><td>TOTAL A RAPPELER (C)</td><td class="r">${f(b.tvaRightsTotal)}</td></tr>
          <tr><td class="c">B</td><td>- Total des déductions</td><td class="r">${f(b.deductionsTotal)}</td></tr>
          <tr><td class="c">E3B00</td><td>A PAYER au titre du mois (C-B)</td><td class="r">${f(b.tvaAPayer)}</td></tr>
          <tr><td class="c">E3B99</td><td>(A porter dans cadre récapitulation)<br>PRECOMPTE à reporter (B-C)</td><td class="r">${f(b.precompteReporter)}</td></tr>
          </tbody></table>
        </div>
      </div>`;
    const clientsPage=`<h1>ANNEXE — ÉTAT DÉTAILLÉ DES VENTES PAR CLIENT</h1>
      <p class="c" style="margin:4px 0 8px">G50 — Période ${esc(data.period)} • ${esc(data.record.referenceCode||'')} • ${esc(data.header.legalName)} (NIF : ${esc(data.header.nif||'—')})</p>
      <table><thead><tr><th>Client</th><th style="width:23%">Coordonnées fiscales (NIF / NIS / RC)</th><th style="width:24%">Adresse / Contact</th><th class="c" style="width:8%">Factures</th><th class="c" style="width:13%">CA HT (DA)</th><th class="c" style="width:12%">TVA (DA)</th><th class="c" style="width:13%">TTC (DA)</th></tr></thead><tbody>
      ${data.clients.map(c=>`<tr><td>${esc(c.name)}</td><td>${esc(c.taxId)}</td><td>${esc(c.contact)}${c.wilaya?` • Wilaya ${esc(c.wilaya)}`:''}</td><td class="c">${c.count}</td><td class="r">${f(c.ht)}</td><td class="r">${f(c.tva)}</td><td class="r">${f(c.ttc)}</td></tr>`).join('')||'<tr><td colspan="7" class="c">Aucune vente sur la période</td></tr>'}
      <tr class="tot"><td colspan="3">TOTAL DES VENTES</td><td class="c">${data.clients.reduce((s,c)=>s+c.count,0)}</td><td class="r">${f(data.clients.reduce((s,c)=>s+c.ht,0))}</td><td class="r">${f(data.clients.reduce((s,c)=>s+c.tva,0))}</td><td class="r">${f(data.clients.reduce((s,c)=>s+c.ttc,0))}</td></tr>
      </tbody></table>`;
    const fournisseursPage=`<h1>ANNEXE — ÉTAT DÉTAILLÉ DES ACHATS &amp; TVA DÉDUCTIBLE (FOURNISSEURS)</h1>
      <p class="c" style="margin:4px 0 8px">G50 — Période ${esc(data.period)} • ${esc(data.record.referenceCode||'')} • ${esc(data.header.legalName)} (NIF : ${esc(data.header.nif||'—')})</p>
      <table><thead><tr><th style="width:10%">Date</th><th style="width:13%">Facture</th><th>Fournisseur</th><th style="width:20%">Coordonnées fiscales (NIF / RC)</th><th class="c" style="width:13%">Montant HT (DA)</th><th class="c" style="width:13%">TVA déductible (DA)</th><th class="c" style="width:13%">TTC (DA)</th></tr></thead><tbody>
      ${data.supplierRows.map(r=>`<tr><td>${esc(i18n.formatDate(r.date)||r.date||'')}</td><td>${esc(r.reference)}</td><td>${esc(r.name)}</td><td>${esc(r.taxId)}<br><span style="font-size:9px">${esc(r.contact)}</span></td><td class="r">${f(r.ht)}</td><td class="r">${f(r.tva)}</td><td class="r">${f(r.ttc)}</td></tr>`).join('')||'<tr><td colspan="7" class="c">Aucun achat sur la période</td></tr>'}
      <tr class="tot"><td colspan="4">TOTAL DES ACHATS</td><td class="r">${f(data.supplierRows.reduce((s,r)=>s+r.ht,0))}</td><td class="r">${f(data.supplierRows.reduce((s,r)=>s+r.tva,0))}</td><td class="r">${f(data.supplierRows.reduce((s,r)=>s+r.ttc,0))}</td></tr>
      </tbody></table>
      <h1 style="font-size:13px;margin-top:14px">SYNTHÈSE PAR FOURNISSEUR</h1>
      <table><thead><tr><th>Fournisseur</th><th style="width:24%">Coordonnées fiscales (NIF / RC)</th><th class="c" style="width:8%">Factures</th><th class="c" style="width:15%">Total HT (DA)</th><th class="c" style="width:15%">TVA déductible (DA)</th><th class="c" style="width:15%">Total TTC (DA)</th></tr></thead><tbody>
      ${data.supplierGroups.map(g=>`<tr><td>${esc(g.name)}</td><td>${esc(g.taxId)}</td><td class="c">${g.count}</td><td class="r">${f(g.ht)}</td><td class="r">${f(g.tva)}</td><td class="r">${f(g.ttc)}</td></tr>`).join('')||'<tr><td colspan="6" class="c">—</td></tr>'}
      </tbody></table>`;
    return `<style>${this.g50FormCss()}</style><div class="g50f">
      <div id="g50-p1" style="${neant?'position:relative':''}">${neantBar}${header}
        <div style="display:grid;gap:8px;margin-top:6px">
          ${this.g50SectionTapHtml(data)}
          ${simplified?'':this.g50SectionIbsHtml(data)}
          ${this.g50SectionVfHtml(data)}
          ${this.g50SectionIrHtml(data,simplified)}
        </div>
        ${simplified?`<div style="display:grid;grid-template-columns:1.2fr .8fr .8fr;margin-top:8px;gap:0;border:1px solid #000"><div>${recapTable}</div><div style="border-left:1px solid #000">${cadres}</div></div>`:''}
      </div>
      ${simplified?'':`<div id="g50-p2" style="page-break-before:always;break-before:page;margin-top:10px${neant?';position:relative':''}">${neantBar}
        ${page2Sections}
        <div style="margin-top:8px">${recapTable}</div>
        <div style="margin-top:8px">${cadres}</div>
      </div>
      <div id="g50-tva" style="page-break-before:always;break-before:page;margin-top:10px${neant?';position:relative':''}">${neantBar}${tvaPage}</div>`}
      <div id="g50-annex-clients" style="page-break-before:always;break-before:page;margin-top:10px${neant?';position:relative':''}">${neantBar}${clientsPage}</div>
      <div id="g50-annex-fourn" style="page-break-before:always;break-before:page;margin-top:10px${neant?';position:relative':''}">${neantBar}${fournisseursPage}</div>
    </div>`;
  },
  openG50OfficialPreview(data){
    this.state.g50OfficialData=data;
    const root=document.getElementById('sari-modal-root');
    const kindLabel=data.kind==='annexe'?i18n.t('g50AnnexForm','Registre annexe — G50 simplifiée'):i18n.t('g50PrincipalForm','Registre principal — G50 complète (3 pages)');
    root.innerHTML=`<div class="fixed inset-0 z-[120] sari-modal-backdrop flex items-center justify-center p-3"><section class="sari-tile w-full max-w-6xl max-h-[94vh] overflow-y-auto p-5">
      <header class="flex flex-wrap justify-between gap-3 border-b pb-3">
        <div><span class="sari-badge bg-sari-blue/10 text-sari-blue">${SariUtils.escapeHtml(kindLabel)}</span><h3 class="text-xl font-extrabold mt-2">${i18n.t('g50OfficialTitle','Générer la G50')} — ${SariUtils.escapeHtml(data.record.referenceCode||data.period)}</h3><p class="text-xs text-slate-500">${SariUtils.escapeHtml(data.header.legalName)} • NIF ${SariUtils.escapeHtml(data.header.nif||'—')} • RC ${SariUtils.escapeHtml(data.header.rcNumber||'—')} • Total à payer : <b>${i18n.formatCurrency(data.boxes.totalAPayer)}</b></p></div>
        <div class="flex flex-wrap items-start gap-2">
          <button onclick="TaxesModule.downloadG50Pdf()" class="sari-btn sari-btn-primary px-5 bg-sari-blue text-white"><i data-lucide="file-down"></i>${i18n.t('g50OfficialPdf','G50 (PDF)')}</button>
          <button onclick="TaxesModule.downloadG50Excel()" class="sari-btn sari-btn-secondary px-5 bg-slate-800 text-white"><i data-lucide="file-spreadsheet"></i>${i18n.t('g50OfficialExcel','G50 (Excel)')}</button>
          <button onclick="app.closeModalRoot()" class="sari-btn sari-btn-secondary px-5 bg-slate-200 text-slate-800"><i data-lucide="x"></i>${i18n.t('close','Fermer')}</button>
        </div>
      </header>
      <section class="mt-4 p-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-600">
        <div class="flex flex-wrap justify-between gap-2 items-center"><p class="text-sm font-bold flex items-center gap-2"><i data-lucide="signature" class="w-4 h-4 text-sari-blue"></i>${i18n.t('signature','Signature')}</p><span class="text-xs text-slate-400">${i18n.t('g50SignatureHelp','La déclaration n’est signée que si vous dessinez puis cliquez sur Signer — aucune signature automatique.')}</span></div>
        <div class="grid md:grid-cols-[1fr_auto] gap-3 mt-2 items-start">
          <canvas id="g50-signature-canvas" width="640" height="160" class="w-full rounded-xl border bg-white cursor-crosshair touch-none" style="max-height:130px"></canvas>
          <div class="flex md:flex-col gap-2">
            <button onclick="TaxesModule.clearG50Signature()" class="sari-btn sari-btn-secondary px-4 bg-slate-200 text-slate-800"><i data-lucide="eraser"></i>${i18n.t('clearSignature','Effacer')}</button>
            <button onclick="TaxesModule.saveG50Signature()" class="sari-btn sari-btn-primary px-4 bg-sari-blue text-white"><i data-lucide="pen-line"></i>${i18n.t('g50SignButton','Signer la déclaration')}</button>
          </div>
        </div>
        ${data.signature?`<p class="text-[11px] text-slate-400 mt-2">Signature ✓ <img src="${data.signature}" alt="" class="h-10 bg-white rounded border px-2"></p>`:''}
      </section>
      <div id="g50-official-doc" class="mt-4">${this.g50OfficialHtml(data)}</div>
    </section></div>`;
    if(typeof lucide!=='undefined')lucide.createIcons();
    this.initG50SignatureCanvas();
  },
  async downloadG50Pdf(){
    const data=this.state.g50OfficialData;
    const sheet=document.getElementById('g50-official-doc');
    if(!data||!sheet)return;
    try{await window.SariVendors?.loadPdf();}catch(error){console.warn('[Taxes] PDF engine load failed',error);}
    if(!window.jspdf?.jsPDF||typeof html2canvas==='undefined'){app.showToast('Moteur PDF indisponible : utilisez le document Excel.','warning');return;}
    const partIds=data.kind==='annexe'?['g50-p1','g50-annex-clients','g50-annex-fourn']:['g50-p1','g50-p2','g50-tva','g50-annex-clients','g50-annex-fourn'];
    const styleEl=sheet.querySelector('style');
    const parts=[];
    for(const id of partIds){
      const source=sheet.querySelector(`#${id}`);
      if(!source)continue;
      const wrap=document.createElement('div');
      wrap.className='g50f';
      if(styleEl)wrap.appendChild(styleEl.cloneNode(true));
      const clone=source.cloneNode(true);
      clone.removeAttribute('id');
      clone.style.pageBreakBefore='';clone.style.breakBefore='';clone.style.marginTop='0';
      wrap.appendChild(clone);
      Object.assign(wrap.style,{position:'fixed',left:'-10000px',top:'0',width:'1123px',maxWidth:'none',background:'#fff',padding:'0',margin:'0'});
      document.body.appendChild(wrap);
      let canvas=null;
      try{canvas=await html2canvas(wrap,{scale:1.5,useCORS:true,backgroundColor:'#ffffff',windowWidth:wrap.scrollWidth,windowHeight:wrap.scrollHeight});}
      catch(error){console.warn('[Taxes] G50 part capture failed',id,error);}
      wrap.remove();
      if(canvas)parts.push({id,canvas});
    }
    if(!parts.length)return;
    const pdf=new window.jspdf.jsPDF({orientation:'landscape',unit:'mm',format:'a4',compress:true});
    const pageW=297,pageH=210,marginX=8,top=14,bottom=10,contentW=pageW-marginX*2,capacity=pageH-top-bottom;
    const segments=[];let page=1,used=0;
    parts.forEach((part,index)=>{
      part.imgH=part.canvas.height*(contentW/part.canvas.width);
      part.fitScale=part.imgH>capacity&&part.imgH<=capacity*1.45?capacity/part.imgH:1;
      part.imgW=contentW*part.fitScale;
      part.imgH*=part.fitScale;
      part.img=part.canvas.toDataURL('image/jpeg',0.95);
      if(index>0&&used>0){page+=1;used=0;}
      let offset=0;
      while(offset<part.imgH){
        const available=capacity-used;
        if(available<=0.01){page+=1;used=0;continue;}
        const height=Math.min(available,part.imgH-offset);
        segments.push({page,index,y:used,offset,height});
        offset+=height;used+=height;
        if(offset<part.imgH){page+=1;used=0;}
      }
    });
    const totalPages=page;
    const byPage=new Map();
    segments.forEach(segment=>{if(!byPage.has(segment.page))byPage.set(segment.page,[]);byPage.get(segment.page).push(segment);});
    const reference=`g50-officielle-${data.period}-${data.kind}`;
    for(let current=1;current<=totalPages;current+=1){
      if(current>1)pdf.addPage('a4','landscape');
      const pageSegments=byPage.get(current)||[];
      pageSegments.forEach(segment=>{
        const part=parts[segment.index];
        pdf.addImage(part.img,'JPEG',marginX+(contentW-part.imgW)/2,top+segment.y-segment.offset,part.imgW,part.imgH,undefined,'FAST');
      });
      pdf.setFillColor(255,255,255);
      pdf.rect(0,0,pageW,top,'F');
      const last=pageSegments[pageSegments.length-1];
      const contentBottom=last?top+last.y+last.height:top;
      pdf.rect(0,contentBottom,pageW,pageH-bottom-contentBottom,'F');
      pdf.rect(0,pageH-bottom,pageW,bottom,'F');
      if(current>1){
        pdf.setTextColor(15,23,42);pdf.setFontSize(9);pdf.setFont('helvetica','bold');
        pdf.text(`${['G50',data.header.legalName,data.record.referenceCode,data.period].filter(Boolean).join(' — ')} — Page ${current}/${totalPages}`,marginX,7);
        pdf.setDrawColor(0,156,197);pdf.line(marginX,8.5,pageW-marginX,8.5);
      }
      pdf.setFontSize(8);pdf.setFont('helvetica','normal');pdf.setTextColor(100);
      pdf.text(`Page ${current} sur ${totalPages}`,pageW/2,pageH-5,{align:'center'});
    }
    pdf.save(`${reference}.pdf`);
  },
  async downloadG50Excel(){
    const data=this.state.g50OfficialData;
    if(!data)return;
    const writer=window.SariXlsxWriter;
    if(!writer){app.showToast('Moteur Excel indisponible.','error');return;}
    const b=data.boxes;
    const sheets=[];
    const addSheet=(name,rows,widths)=>{const sheet={name,rows,widths};sheets.push(sheet);return sheet;};
    const h=data.header;
    const p1=[
      ['DIRECTION GENERALE DES IMPOTS','','Direction des Impôts','','Serie G. N°50 (2004)'],
      ['Direction des Impôts de :',h.directionImpots||'','Année :',data.year,'La présente déclaration doit être déposée dans les VINGT PREMIERS JOURS DU MOIS'],
      ['Wilaya de :',h.wilaya||'','Mois :',data.month,''],
      ['Inspection des impôts de :',h.inspection,'Trimestre :','','CODE ACTIVITE :'],
      ['Recette des impôts de :',h.recette||'','M. (contribuable)',h.legalName,''],
      ['Commune :',h.commune||'','','',''],
      ['','','Activité :',h.activity,''],
      ['','','Adresse :',h.address,''],
      [`Identifiant fiscal / N.I.S : ${[h.nif,h.nis].filter(Boolean).join(' / ')}`,'','',`Article d’imposition : ${h.nai||''}`,''],
      ['','Nature des impôts','Code','Opérations imposables','Brut / Base','Imposable','Taux','Montant à payer (DA)'],
      ['1','TAP','C1A11','Affaires bénéficiant d’une réfaction de 50%',b.tapBase50,b.tapBase50*0.5,'1,5%',this.g50Round2(b.tapBase50*0.5*0.015)],
      ['','TAP','C1A12','Affaires bénéficiant d’une réfaction de 30%',b.tapBase30,b.tapBase30*0.7,'1,5%',this.g50Round2(b.tapBase30*0.7*0.015)],
      ['','TAP','C1A13','Affaires sans réfaction',b.tapBase,b.tapBase,'1,5%',this.g50Round2(b.tapBase*0.015)],
      ['','TAP','C1A14','Affaires exonérées',b.tapExemptBase,0,'0%',0],
      ['','TAP','C1A20','Recettes professionnelles (Professions libérales)',b.tapProBase,b.tapProBase,'1,5%',this.g50Round2(b.tapProBase*0.015)],
      ['','TAP','TOTAL','','','','',b.tapAmount]
    ];
    if(data.kind!=='annexe')p1.push(
      ['2','AP / IBS','E1M10','Acomptes et solde I.B.S (acomptes)','','','','',b.ibsAdvance],
      ['','AP / IBS','E1M20','Solde de liquidation','','','','',b.ibsBalance],
      ['','AP / IBS','TOTAL','','','','',b.apIbsTotal]
    );
    p1.push(
      ['3','VF','C1C10','Traitements, salaires, émoluments, rémunérations diverses','',b.vfBase,'2%',b.vfAmount],
      ['4','IRG/Salaires','E1L20','IRG / Traitements, salaires, pensions et rentes viagères','',b.irgBase,'Barème',b.irgAmount],
      ['','IRG Autres retenues','E1L80','IRG / Autres retenues à la source','',b.irgOtherBase,'20%',b.irgOtherAmount],
      [data.kind==='annexe'?'':'','IBS Retenues',data.kind==='annexe'?'E1M20':'E1M30','IBS / Entreprises étrangères non installées (Prest. services)','',0,'24%',0],
      ['','TOTAL IRG / Retenues','','','','','',b.irTotal]
    );
    const firstSheet=addSheet(data.kind==='annexe'?'G50 simplifiée':'G.50-1',p1,[26,22,18,52,15,15,10,18]);firstSheet.merges=[[1,0,1,1],[9,0,9,2]];
    if(data.kind!=='annexe'){
      const cadreCont=['Certifie sincère et véritable','le contenu de la présente','déclaration conforme','aux documents comptables','','A : ………………………','le : ………………………','','Cachet, Signature'];
      const cadreRec=['Reçu ce jour la présente','déclaration enregistrée','sous le n°…','Payée par','Chq banque N°…','du … Agence …','Chq poste … du …','En numéraire …','Prise en recette','par quit. N° …','A … le …','Le receveur des impôts','Cachet, Signature'];
      const cadreInsp=['Enregistrée le : …','Observations éventuelles','','','','','','','','','',''];
      const recapRows=this.g50RecapRows(data);
      const p2=[
        ['Droit de Timbre Sur Etat','E2E00','Opérations imposables','CA imposable','Taux','Montant à payer (DA)'],
        ['','E2E00','Timbre de quittances',b.stampBase,'-',b.stampAmount],
        ['TOTAL','','','','',b.stampAmount],
        ['Impôts et taxes non repris ci-dessus','TIC','Opérations imposables','CA imposable','Taux','Montant à payer (DA)'],
        ['','TIC','TIC','','','',b.ticAmount],
        ['TOTAL','','','','',b.ticAmount],
        [''],
        ['RECAPITULATION (EN D.A)','','Montant (DA)','Cadre réservé au contribuable','Cadre réservé à la recette',"Cadre réservé à l'inspection"]
      ];
      recapRows.forEach((row,i)=>p2.push([row[0],row[1],row[2],cadreCont[i]||'',cadreRec[i]||'',cadreInsp[i]||'']));
      p2.push(['MONTANT TOTAL A PAYER','',b.totalAPayer,cadreCont[recapRows.length]||'',cadreRec[recapRows.length]||'',cadreInsp[recapRows.length]||'']);
      const cadreMax=Math.max(cadreCont.length,cadreRec.length,cadreInsp.length);
      for(let i=recapRows.length+1;i<cadreMax;i++)p2.push(['','','',cadreCont[i]||'',cadreRec[i]||'',cadreInsp[i]||'']);
      addSheet('G.50-2',p2,[36,18,18,38,38,38]);
    }else{
      addSheet('Récapitulatif',[
        ['RECAPITULATION (EN D.A)','','Montant (DA)'],
        ...this.g50RecapRows(data),
        ['MONTANT TOTAL A PAYER','',b.totalAPayer],
        [''],
        ['Cadre réservé au contribuable'],
        ['Certifie sincère et véritable le contenu de la présente déclaration conforme aux documents comptables'],
        ['Cadre réservé à la recette','Reçu ce jour la présente déclaration enregistrée sous le n°…'],
        ['Cadre réservé à l’inspection','Enregistrée le : … Observations éventuelles']
      ],[46,26,20]);
    }
    if(data.kind!=='annexe'){
      addSheet('G.50-3',[
        ['TAXE SUR LA VALEUR AJOUTEE'],
        ['A/ Chiffres d’affaires imposables'],
        ['Code','Opérations assujetties à la TVA','CA Total','CA Exonéré','CA Imposable','Taux','Montant des droits (DA)'],
        ...b.tvaRows.map(row=>[row.code,row.label,row.total,row.exempt,row.taxable,`${row.rate}%`,row.rights]),
        ['','TOTAL GENERAL DES C.A',b.tvaRows.reduce((s,r)=>s+r.total,0),b.tvaRows.reduce((s,r)=>s+r.exempt,0),b.tvaRows.reduce((s,r)=>s+r.taxable,0),'',b.tvaRightsTotal],
        [''],
        ['B/ Déductions à opérer'],
        ['Code','Nature des déductions','Montant (DA)'],
        ...b.deductions.map(row=>[row.code,row.label,row.amount]),
        ['','Total des déductions (B)',b.deductionsTotal],
        [''],
        ['C/ TVA à Payer'],
        ['C','Total des droits dus',b.tvaRightsTotal],
        ['','TOTAL A RAPPELER (C)',b.tvaRightsTotal],
        ['B','Total des déductions',b.deductionsTotal],
        ['E3B00','A PAYER au titre du mois (C-B)',b.tvaAPayer],
        ['E3B99','PRECOMPTE à reporter (B-C)',b.precompteReporter]
      ],[12,58,16,16,16,10,22]);
    }
    addSheet('Annexe Clients',[
      ['ANNEXE — ÉTAT DÉTAILLÉ DES VENTES PAR CLIENT'],
      ['Période',data.period,'Référence G50',data.record.referenceCode||''],
      ['Client','Coordonnées fiscales (NIF / NIS / RC)','Adresse / Contact','Factures','CA HT (DA)','TVA (DA)','TTC (DA)'],
      ...data.clients.map(c=>[c.name,c.taxId,`${c.contact}${c.wilaya?` • Wilaya ${c.wilaya}`:''}`,c.count,this.g50Round2(c.ht),this.g50Round2(c.tva),this.g50Round2(c.ttc)]),
      ['TOTAL','','',data.clients.reduce((s,c)=>s+c.count,0),this.g50Round2(data.clients.reduce((s,c)=>s+c.ht,0)),this.g50Round2(data.clients.reduce((s,c)=>s+c.tva,0)),this.g50Round2(data.clients.reduce((s,c)=>s+c.ttc,0))]
    ],[34,34,34,10,16,16,16]);
    addSheet('Annexe Fournisseurs',[
      ['ANNEXE — ÉTAT DÉTAILLÉ DES ACHATS & TVA DÉDUCTIBLE (FOURNISSEURS)'],
      ['Période',data.period,'Référence G50',data.record.referenceCode||''],
      ['Date','Facture','Fournisseur','Coordonnées fiscales (NIF / RC)','Montant HT (DA)','TVA déductible (DA)','TTC (DA)'],
      ...data.supplierRows.map(r=>[r.date,r.reference,r.name,r.taxId,this.g50Round2(r.ht),this.g50Round2(r.tva),this.g50Round2(r.ttc)]),
      ['TOTAL','','','',this.g50Round2(data.supplierRows.reduce((s,r)=>s+r.ht,0)),this.g50Round2(data.supplierRows.reduce((s,r)=>s+r.tva,0)),this.g50Round2(data.supplierRows.reduce((s,r)=>s+r.ttc,0))],
      [''],
      ['SYNTHÈSE PAR FOURNISSEUR'],
      ['Fournisseur','Coordonnées fiscales (NIF / RC)','Factures','Total HT (DA)','TVA déductible (DA)','Total TTC (DA)'],
      ...data.supplierGroups.map(g=>[g.name,g.taxId,g.count,this.g50Round2(g.ht),this.g50Round2(g.tva),this.g50Round2(g.ttc)])
    ],[13,16,32,32,16,18,16]);
    const tracking=this.g50AnnualRows();
    addSheet('Suivi annuel',[
      ['SUIVI ANNUEL DES DÉCLARATIONS G50'],
      ['Période','Référence','CA HT','TVA collectée','TVA déductible','TVA nette','TAP','VF','IRG','AP/IBS','Total dû','Payé','Reste'],
      ...tracking.map(row=>[row.record.period,row.record.referenceCode||'',row.caHt,row.vatCollected,row.vatDeductible,row.tvaNet,row.tap,row.vf,row.irg,row.apIbs,row.total,row.paid,row.remaining])
    ],[12,20,15,15,15,15,13,13,13,13,16,16,16]);
    if(data.neant){
      sheets.forEach(sheet=>{
        if(sheet.name==='Suivi annuel')return;
        sheet.rows.unshift(['NEANT — AUCUNE ACTIVITÉ','','','','','','','']);
        sheet.merges=[...(sheet.merges||[]),[1,0,1,7]];
        sheet.rows=sheet.rows.map((row,rowIndex)=>rowIndex===0?row:row.map(cell=>typeof cell==='number'&&cell===0?'NEANT':cell));
      });
    }
    sheets.forEach(sheet=>{
      sheet.borders=true;sheet.rowStyles={};sheet.colStyles={};
      (sheet.rows||[]).forEach((row,rowIndex)=>{
        const joined=(row||[]).map(cell=>typeof cell==='string'?cell:'').join(' ');
        if(/^NEANT/.test(joined.trim()))sheet.rowStyles[rowIndex]='neant';
        else if(rowIndex===0&&/ANNEXE|TAXE SUR LA VALEUR|RECAPITULATION/.test(joined))sheet.rowStyles[rowIndex]='title';
        else if(/TOTAL/i.test(joined))sheet.rowStyles[rowIndex]='total';
        else if(/RECAPITULATION \(EN D\.A\)/.test(joined))sheet.rowStyles[rowIndex]='header';
        else if(/Nature des impôts|Opérations imposables|Coordonnées fiscales|NATURE DES DEDUCTIONS|Opérations assujetties/i.test(joined))sheet.rowStyles[rowIndex]='header';
        else if(/^[A-C]\//.test(joined.trim()))sheet.rowStyles[rowIndex]='bold';
        (row||[]).forEach((cell,colIndex)=>{if(typeof cell==='number')sheet.colStyles[colIndex]='money';});
      });
    });
    writer.writeWorkbook(sheets,`g50-officielle-${data.period}-${data.kind}.xlsx`);
    app.showToast('G50 Excel généré.','success');
  },
  async generateG50Official(id,format='pdf'){
    const record=this.state.records.find(item=>item.id===id)||await sariDB.getById('taxRecords',id).catch(()=>null);
    if(!record||record.type!=='G50')return;
    const resolved=await this.resolveG50Register(record);
    const values=await DialogManager.form(i18n.t('g50OfficialTitle','Générer la G50'),[
      {name:'registerId',label:'Registre de commerce',type:'select',options:resolved.registers.map(r=>({value:r.id,label:`${r.registerNumber||''} — ${r.legalName||''} (${r.registerKind==='principal'?i18n.t('g50PrincipalForm','Registre principal — G50 complète (3 pages)'):i18n.t('g50AnnexForm','Registre annexe — G50 simplifiée')})`})),value:resolved.selected?.id||''},
      {name:'registerKind',label:i18n.t('g50RegisterForm','Type de formulaire G50'),type:'select',options:[{value:'principal',label:i18n.t('g50PrincipalForm','Registre principal — G50 complète (3 pages)')},{value:'annexe',label:i18n.t('g50AnnexForm','Registre annexe — G50 simplifiée')}],value:resolved.kind}
    ]);
    if(!values)return;
    const register=resolved.registers.find(item=>item.id===values.registerId)||resolved.selected;
    const data=await this.g50OfficialData(record,{register,kind:values.registerKind==='annexe'?'annexe':'principal',settings:resolved.settings});
    this.state.g50OfficialData=data;
    if(format==='xlsx')await this.downloadG50Excel();
    else this.openG50OfficialPreview(data);
  },
  g50AnnualRows(){
    const records=this.state.records.filter(item=>item.type==='G50').sort((a,b)=>String(a.period||'').localeCompare(String(b.period||'')));
    return records.map(record=>{
      const boxes=this.g50Boxes(record,[]);
      const tvaNet=Math.max(0,this.g50Round2(Number(record.vatCollected||0)-Number(record.vatDeductible||0)));
      const total=Number(record.amountDue||0)||this.g50Round2(boxes.tapAmount+boxes.apIbsTotal+boxes.vfAmount+boxes.irTotal+boxes.stampAmount+boxes.ticAmount+boxes.autresAmount+tvaNet);
      const paid=this.g50Round2(this.paymentsFor(record.id).reduce((sum,p)=>sum+Number(p.amount||0),0));
      return{record,caHt:Number(record.taxableRevenue||0),vatCollected:Number(record.vatCollected||0),vatDeductible:Number(record.vatDeductible||0),tvaNet,tap:boxes.tapAmount,vf:boxes.vfAmount,irg:boxes.irTotal,apIbs:boxes.apIbsTotal,total,paid,remaining:this.g50Round2(total-paid)};
    });
  },
  g50AnnualTrackingHtml(){
    const rows=this.g50AnnualRows();
    const money=value=>i18n.formatCurrency(Number(value||0));
    const paidByMonth=new Map();
    this.state.payments.forEach(payment=>{
      const month=String(payment.paymentDate||'').slice(0,7);
      if(!month)return;
      paidByMonth.set(month,(paidByMonth.get(month)||0)+Number(payment.amount||0));
    });
    const chartMonths=[...paidByMonth.entries()].sort(([a],[b])=>a.localeCompare(b));
    const maxPaid=Math.max(0,...chartMonths.map(([,value])=>value));
    const chart=chartMonths.length?`<div class="flex items-end gap-2 h-44 mt-3 px-1">${chartMonths.map(([month,value])=>`<div class="flex-1 flex flex-col items-center gap-1 min-w-0"><span class="text-[10px] font-bold">${money(value)}</span><div class="w-full rounded-t-lg bg-sari-blue/85" style="height:${maxPaid?Math.max(4,Math.round(value/maxPaid*120)):4}px" title="${month}"></div><span class="text-[10px] text-slate-500">${month}</span></div>`).join('')}</div>`:'<p class="text-sm text-slate-400 mt-2">Aucun paiement G50 enregistré.</p>';
    const purchaseIds=new Set();
    rows.forEach(row=>(row.record.associatedPurchaseInvoiceIds||[]).forEach(id=>purchaseIds.add(id)));
    let purchaseDocs=[...purchaseIds].map(id=>this.state.purchases.find(item=>item.id===id)).filter(Boolean);
    if(!purchaseDocs.length){
      const year=rows.length?String(rows[rows.length-1].record.period||'').slice(0,4):'';
      purchaseDocs=this.state.purchases.filter(doc=>String(doc.documentDate||doc.createdAt||'').startsWith(year)&&String(doc.documentType||'purchase_invoice')==='purchase_invoice');
    }
    const trackingRegisterId=rows.find(row=>row.record.rcId)?.record.rcId||this.state.settings?.selectedTradeRegisterId||undefined;
    if(window.SariCore?.commerce?.filterByRegister)purchaseDocs=window.SariCore.commerce.filterByRegister(purchaseDocs,this.state.tradeRegisters||[],trackingRegisterId);
    const supplierRows=purchaseDocs.map(doc=>{
      const supplier=this.state.suppliers.find(item=>item.id===doc.supplierId);
      const amounts=this.g50DocAmountsOf(doc);
      return{id:doc.id,date:doc.documentDate||doc.createdAt||'',reference:doc.referenceCode||doc.id,name:supplier?.name||doc.supplierName||'—',taxId:supplier?.taxId||supplier?.nif||'—',ht:amounts.ht,tva:amounts.tva,ttc:amounts.ttc};
    }).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
    const esc=value=>SariUtils.escapeHtml(value??'');
    return `<section class="sari-tile p-5">
      <h3 class="font-extrabold">${i18n.t('g50AnnualTracking','SUIVI ANNUEL DES DÉCLARATIONS G50')} — par mois</h3>
      <div class="overflow-x-auto mt-3"><table class="w-full sari-table text-sm min-w-[980px]"><thead><tr class="text-left text-xs uppercase text-slate-400"><th class="p-2">Période</th><th>Référence</th><th class="text-right">CA HT</th><th class="text-right">TVA collectée</th><th class="text-right">TVA déductible</th><th class="text-right">TVA nette</th><th class="text-right">TAP</th><th class="text-right">VF</th><th class="text-right">IRG</th><th class="text-right">AP/IBS</th><th class="text-right">Total dû</th><th class="text-right">${i18n.t('g50Paid','Payé')}</th><th class="text-right">${i18n.t('g50Remaining','Reste à payer')}</th></tr></thead><tbody>
      ${rows.map(row=>`<tr class="border-t"><td class="p-2 font-mono-tech font-bold text-sari-blue">${esc(row.record.period||'—')}</td><td>${esc(row.record.referenceCode||'—')}</td><td class="text-right">${money(row.caHt)}</td><td class="text-right">${money(row.vatCollected)}</td><td class="text-right">${money(row.vatDeductible)}</td><td class="text-right">${money(row.tvaNet)}</td><td class="text-right">${money(row.tap)}</td><td class="text-right">${money(row.vf)}</td><td class="text-right">${money(row.irg)}</td><td class="text-right">${money(row.apIbs)}</td><td class="text-right font-bold">${money(row.total)}</td><td class="text-right text-green-700">${money(row.paid)}</td><td class="text-right ${row.remaining>0?'text-amber-600 font-bold':'text-green-700'}">${money(row.remaining)}</td></tr>`).join('')||'<tr><td colspan="13" class="p-6 text-center text-slate-400">Aucune déclaration G50.</td></tr>'}
      <tr class="border-t-2 font-extrabold"><td class="p-2" colspan="2">TOTAL ANNUEL</td><td class="text-right">${money(rows.reduce((s,r)=>s+r.caHt,0))}</td><td class="text-right">${money(rows.reduce((s,r)=>s+r.vatCollected,0))}</td><td class="text-right">${money(rows.reduce((s,r)=>s+r.vatDeductible,0))}</td><td class="text-right">${money(rows.reduce((s,r)=>s+r.tvaNet,0))}</td><td class="text-right">${money(rows.reduce((s,r)=>s+r.tap,0))}</td><td class="text-right">${money(rows.reduce((s,r)=>s+r.vf,0))}</td><td class="text-right">${money(rows.reduce((s,r)=>s+r.irg,0))}</td><td class="text-right">${money(rows.reduce((s,r)=>s+r.apIbs,0))}</td><td class="text-right">${money(rows.reduce((s,r)=>s+r.total,0))}</td><td class="text-right">${money(rows.reduce((s,r)=>s+r.paid,0))}</td><td class="text-right">${money(rows.reduce((s,r)=>s+r.remaining,0))}</td></tr>
      </tbody></table></div>
      <h4 class="font-extrabold mt-5">${i18n.t('g50PaidByMonth','Total G50 payé par mois')}</h4>
      ${chart}
    </section>
    <section class="sari-tile p-5">
      <h3 class="font-extrabold">${i18n.t('purchasesVatAnnex','ANNEXE — ÉTAT DÉTAILLÉ DES ACHATS & TVA DÉDUCTIBLE (FOURNISSEURS)')}</h3>
      <div class="overflow-x-auto mt-3"><table class="w-full sari-table text-sm min-w-[900px]"><thead><tr class="text-left text-xs uppercase text-slate-400"><th class="p-2">Date</th><th>Facture</th><th>Fournisseur</th><th>Coordonnées fiscales (NIF / RC)</th><th class="text-right">Montant HT</th><th class="text-right">TVA déductible</th><th class="text-right">TTC</th></tr></thead><tbody>
      ${supplierRows.map(row=>`<tr class="border-t"><td class="p-2">${esc(i18n.formatDate(row.date)||row.date||'')}</td><td class="font-mono-tech">${esc(row.reference)}</td><td>${esc(row.name)}</td><td>${esc(row.taxId)}</td><td class="text-right">${money(row.ht)}</td><td class="text-right">${money(row.tva)}</td><td class="text-right">${money(row.ttc)}</td></tr>`).join('')||'<tr><td colspan="7" class="p-6 text-center text-slate-400">Aucun achat.</td></tr>'}
      <tr class="border-t-2 font-extrabold"><td class="p-2" colspan="4">TOTAL</td><td class="text-right">${money(supplierRows.reduce((s,r)=>s+r.ht,0))}</td><td class="text-right">${money(supplierRows.reduce((s,r)=>s+r.tva,0))}</td><td class="text-right">${money(supplierRows.reduce((s,r)=>s+r.ttc,0))}</td></tr>
      </tbody></table></div>
    </section>`;
  },

  /* Signature manuelle (aucune signature automatique) */
  initG50SignatureCanvas(){
    const canvas=document.getElementById('g50-signature-canvas');
    if(!canvas)return;
    const ctx=canvas.getContext('2d');
    ctx.lineWidth=2.4;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#0f172a';
    canvas._fyDrawn=false;
    canvas._fyClear=()=>{ctx.clearRect(0,0,canvas.width,canvas.height);canvas._fyDrawn=false;};
    let drawing=false,last=null;
    const position=event=>{
      const rect=canvas.getBoundingClientRect();
      const touch=event.touches?.[0]||event.changedTouches?.[0];
      const clientX=touch?touch.clientX:event.clientX;
      const clientY=touch?touch.clientY:event.clientY;
      return{x:(clientX-rect.left)*canvas.width/Math.max(rect.width,1),y:(clientY-rect.top)*canvas.height/Math.max(rect.height,1)};
    };
    const start=event=>{drawing=true;last=position(event);canvas._fyDrawn=true;event.preventDefault();};
    const move=event=>{
      if(!drawing||!last)return;
      const point=position(event);
      ctx.beginPath();ctx.moveTo(last.x,last.y);ctx.lineTo(point.x,point.y);ctx.stroke();
      last=point;canvas._fyDrawn=true;event.preventDefault();
    };
    const stop=()=>{drawing=false;last=null;};
    canvas.addEventListener('mousedown',start);
    canvas.addEventListener('mousemove',move);
    window.addEventListener('mouseup',stop);
    canvas.addEventListener('touchstart',start,{passive:false});
    canvas.addEventListener('touchmove',move,{passive:false});
    canvas.addEventListener('touchend',stop);
  },
  clearG50Signature(){document.getElementById('g50-signature-canvas')?._fyClear?.();},
  async saveG50Signature(){
    const canvas=document.getElementById('g50-signature-canvas');
    const data=this.state.g50OfficialData;
    if(!canvas||!data)return;
    if(!canvas._fyDrawn)return app.showToast(i18n.t('drawSignatureFirst','Dessinez d’abord la signature sur le canvas.'),'error');
    const url=canvas.toDataURL('image/png');
    data.signature=url;
    data.record.signatureDataUrl=url;
    data.record.updatedAt=new Date().toISOString();
    try{await sariDB.save('taxRecords',data.record);}catch(error){console.warn('[Taxes] signature persist failed',error);}
    const host=document.getElementById('g50-official-doc');
    if(host)host.innerHTML=this.g50OfficialHtml(data);
    app.showToast(i18n.t('signatureSaved','Signature enregistrée et intégrée au bilan.'),'success');
    this.initG50SignatureCanvas();
  },

  /* Sous-liste clients / fournisseurs + fichiers attachés + paiements */
  async openG50Partners(id){
    const record=this.state.records.find(item=>item.id===id)||await sariDB.getById('taxRecords',id).catch(()=>null);
    if(!record)return;
    const cached=this.state.g50OfficialData;
    const data=(cached&&cached.record?.id===record.id)?cached:await this.g50OfficialData(record,{kind:record.registerKind||'principal'});
    const documents=await sariDB.getAll('documents').catch(()=>[]);
    const gedCount=recordId=>(documents||[]).filter(doc=>(doc.links||[]).some(link=>link.recordId===recordId)).length;
    const esc=value=>SariUtils.escapeHtml(value??'');
    const money=value=>i18n.formatCurrency(Number(value||0));
    const gedButton=(type,recordId,reference)=>`<button class="doc-action" onclick="DocumentManager.open('${type}','${recordId}','${esc(reference)}')"><i data-lucide="paperclip"></i>GED (${gedCount(recordId)})</button>`;
    const payments=this.paymentsFor(record.id);
    const root=document.getElementById('sari-modal-root');
    root.innerHTML=`<div class="fixed inset-0 z-[120] sari-modal-backdrop flex items-center justify-center p-3"><section class="sari-tile w-full max-w-6xl max-h-[94vh] overflow-y-auto p-6">
      <header class="flex justify-between border-b pb-3"><div><span class="sari-badge bg-sari-blue/10 text-sari-blue">${esc(i18n.t('g50PartnersTitle','Clients, fournisseurs & paiements de la G50'))}</span><h3 class="text-xl font-extrabold mt-2">${esc(record.referenceCode||record.id)} • ${esc(record.period||'')}</h3><p class="text-xs text-slate-500">${data.clients.length} client(s) • ${data.supplierRows.length} facture(s) fournisseur • ${payments.length} paiement(s)</p></div><button onclick="app.closeModalRoot()" class="p-2"><i data-lucide="x"></i></button></header>
      <section class="mt-5">
        <h4 class="font-extrabold flex items-center gap-2"><i data-lucide="users-round" class="w-4 h-4 text-sari-blue"></i>${esc(i18n.t('g50DetailedClients','Clients en détail'))}</h4>
        <div class="overflow-x-auto mt-2"><table class="w-full sari-table text-sm min-w-[900px]"><thead><tr class="text-left text-xs uppercase text-slate-400"><th class="p-2">Client</th><th>Coordonnées fiscales (NIF / NIS / RC)</th><th>Facture</th><th>Date</th><th class="text-right">CA HT</th><th class="text-right">TVA</th><th class="text-right">TTC</th><th>Fichiers attachés</th></tr></thead><tbody>
        ${(data.salesDocuments||[]).map(doc=>`<tr class="border-t"><td class="p-2 font-bold">${esc(doc.customerName||'—')}</td><td>${esc(doc.taxId||'—')}</td><td class="font-mono-tech">${esc(doc.reference)}${doc.credit?' (avoir)':''}</td><td>${esc(i18n.formatDate(doc.date)||doc.date||'')}</td><td class="text-right">${money(doc.ht)}</td><td class="text-right">${money(doc.tva)}</td><td class="text-right font-bold">${money(doc.ttc)}</td><td>${gedButton('order',doc.id,doc.reference)}</td></tr>`).join('')||'<tr><td colspan="8" class="p-5 text-center text-slate-400">Aucune facture de vente.</td></tr>'}
        </tbody></table></div>
        ${data.clients.length?`<p class="text-xs text-slate-400 mt-2">Synthèse par client : ${data.clients.map(c=>`${esc(c.name)} (${money(c.ttc)})`).join(' • ')}</p>`:''}
      </section>
      <section class="mt-6">
        <h4 class="font-extrabold flex items-center gap-2"><i data-lucide="truck" class="w-4 h-4 text-sari-blue"></i>${esc(i18n.t('g50DetailedSuppliers','Fournisseurs en détail'))}</h4>
        <div class="overflow-x-auto mt-2"><table class="w-full sari-table text-sm min-w-[900px]"><thead><tr class="text-left text-xs uppercase text-slate-400"><th class="p-2">Fournisseur</th><th>Coordonnées fiscales (NIF / RC)</th><th>Facture</th><th>Date</th><th class="text-right">Montant HT</th><th class="text-right">TVA déductible</th><th class="text-right">TTC</th><th>Fichiers attachés</th></tr></thead><tbody>
        ${data.supplierRows.map(row=>`<tr class="border-t"><td class="p-2 font-bold">${esc(row.name)}</td><td>${esc(row.taxId)}</td><td class="font-mono-tech">${esc(row.reference)}</td><td>${esc(i18n.formatDate(row.date)||row.date||'')}</td><td class="text-right">${money(row.ht)}</td><td class="text-right">${money(row.tva)}</td><td class="text-right font-bold">${money(row.ttc)}</td><td>${row.id?gedButton('purchaseDocument',row.id,row.reference):'—'}</td></tr>`).join('')||'<tr><td colspan="8" class="p-5 text-center text-slate-400">Aucune facture d’achat.</td></tr>'}
        <tr class="border-t-2 font-extrabold"><td class="p-2" colspan="4">TOTAL ACHATS & TVA DÉDUCTIBLE</td><td class="text-right">${money(data.supplierRows.reduce((s,r)=>s+r.ht,0))}</td><td class="text-right">${money(data.supplierRows.reduce((s,r)=>s+r.tva,0))}</td><td class="text-right">${money(data.supplierRows.reduce((s,r)=>s+r.ttc,0))}</td><td></td></tr>
        </tbody></table></div>
      </section>
      <section class="mt-6">
        <h4 class="font-extrabold flex items-center gap-2"><i data-lucide="landmark" class="w-4 h-4 text-sari-blue"></i>${esc(i18n.t('g50PaymentsLinked','Paiements correspondants'))}</h4>
        <div class="overflow-x-auto mt-2"><table class="w-full sari-table text-sm min-w-[760px]"><thead><tr class="text-left text-xs uppercase text-slate-400"><th class="p-2">Date</th><th class="text-right">Montant</th><th>Mode</th><th>Référence bancaire</th><th>Preuve / fichier attaché</th></tr></thead><tbody>
        ${payments.map(payment=>`<tr class="border-t"><td class="p-2">${esc(i18n.formatDate(payment.paymentDate)||payment.paymentDate||'')}</td><td class="text-right font-bold">${money(payment.amount)}</td><td>${esc(payment.method||'—')}</td><td>${esc(payment.paymentReference||'—')}</td><td>${payment.proofDocumentId?`<div class="flex gap-1"><button class="doc-action" onclick="DocumentManager.preview('${payment.proofDocumentId}')"><i data-lucide="eye"></i>Voir preuve</button><button class="doc-action" onclick="DocumentManager.download('${payment.proofDocumentId}')"><i data-lucide="download"></i>Télécharger</button></div>`:'<span class="text-slate-400">Aucun fichier</span>'}</td></tr>`).join('')||'<tr><td colspan="5" class="p-5 text-center text-slate-400">Aucun paiement enregistré pour cette G50.</td></tr>'}
        <tr class="border-t-2 font-extrabold"><td class="p-2">TOTAL PAYÉ</td><td class="text-right">${money(payments.reduce((s,p)=>s+Number(p.amount||0),0))}</td><td colspan="3"></td></tr>
        </tbody></table></div>
      </section>
      <footer class="flex justify-end gap-2 mt-6 pt-4 border-t"><button onclick="app.closeModalRoot()" class="sari-btn sari-btn-secondary px-6 bg-slate-200 text-slate-800"><i data-lucide="x"></i>${i18n.t('close','Fermer')}</button></footer>
    </section></div>`;
    if(typeof lucide!=='undefined')lucide.createIcons();
  },

};
window.TaxesModule=TaxesModule;

export {};
