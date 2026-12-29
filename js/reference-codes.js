/** ERP-wide configurable reference and sequence generator. */
const ReferenceCodeManager = {
  pad(value, digits = 5) { return String(value).padStart(Number(digits) || 5, '0'); },
  periodFor(def, date) { const y=date.getFullYear(); const m=String(date.getMonth()+1).padStart(2,'0'); return def.resetFrequency==='monthly'?`${y}-${m}`:def.resetFrequency==='yearly'?String(y):'all'; },
  async getDefinition(code) { return sariDB.getById('documentCodes', code); },
  tokenBase(key) { return String(key || '').replace(/([a-z0-9])([A-Z])/g, '$1$2').replace(/[^a-z0-9]/gi, '').toUpperCase(); },
  sanitizeToken(value) { return String(value ?? '').replace(/[^a-z0-9\-]/gi, '').toUpperCase(); },
  render(def, sequence, context = {}) {
    const date = new Date(context.date || Date.now()); const yy=String(date.getFullYear()).slice(-2); const yyyy=String(date.getFullYear()); const mm=String(date.getMonth()+1).padStart(2,'0'); const dd=String(date.getDate()).padStart(2,'0');
    const subtype=String(context.subType || def.subTypeOptions?.[0]?.code || '01').padStart(2,'0').slice(-2);
    const country=String(context.country || 'DZA').replace(/[^a-z]/gi,'').toUpperCase().padEnd(3,'X').slice(0,3);
    const template=String(context.templateType || 'FAC').replace(/[^a-z]/gi,'').toUpperCase().padEnd(3,'X').slice(0,3);
    const registry=this.pad(context.registry || sequence, 2);
    // Section 306 — payslip-specific tokens: 2-letter payment type and the
    // employee's own reference-code sequence (EMP type, 5 digits).
    const paytype=String(context.paymentType || 'MO').replace(/[^a-z]/gi,'').toUpperCase().padEnd(2,'X').slice(0,2);
    const empseq=this.pad(context.employeeSequence ?? sequence, 5);
    // Product-linked tokens (lot codes): {PRODUCT} = product SKU/code, {PRODUCTREF} = full product reference.
    const productCode=String(context.productCode||context.product||'').replace(/[^a-z0-9\-]/gi,'').toUpperCase()||'NA';
    const productRef=String(context.productRef||'').replace(/[^a-z0-9\-]/gi,'').toUpperCase()||productCode;
    // {PRODREF}: product reference without the SARI- brand prefix (e.g. PRO01-00042) for lot codes like SARI-LOT-PRO01-00042-00007.
    const prodRef=productRef.startsWith('SARI-')?productRef.slice(5):productRef;
    // {PRODID}: immutable internal product id (numericId), padded like SEQ — immune to product reordering.
    const prodIdRaw=String(context.productNumericId??'').replace(/[^0-9]/g,'');
    const prodIdToken=prodIdRaw?this.pad(prodIdRaw,5):'NA';
    // Fiscal-year tokens (docs/fiscal-years.md): {FY} = fiscal year code, {SEQ} restarts per fiscal year.
    const fiscalYear=String(context.fiscalYearCode||context.fiscalYear||yyyy).trim();
    let mask = String(def.mask || '{PREFIX}{YY}-{SEQ}');
    // Generic automatic fields — any context argument feeds a predictable token:
    //   customerNumericId -> {CUSTOMERID}, supplierRef -> {SUPPLIERREF},
    //   warehouseCode -> {WAREHOUSECODE}, categoryNumericId -> {CATEGORYID}…
    // This makes every related-record Id / reference available in every mask
    // as soon as the persistence layer puts it in the context.
    for (const [key, value] of Object.entries(context || {})) {
      if (value === undefined || value === null || value === '') continue;
      const numericMatch = String(key).match(/^(.+?)NumericId$/);
      const refMatch = String(key).match(/^(.+?)(?:ReferenceCode|Ref)$/);
      const codeMatch = String(key).match(/^(.+?)Code$/);
      if (numericMatch) {
        const raw = String(value).replace(/[^0-9]/g, '');
        if (raw) mask = mask.replaceAll(`{${this.tokenBase(numericMatch[1])}ID}`, this.pad(raw, 5));
      } else if (refMatch) {
        const tokenValue = this.sanitizeToken(value);
        if (tokenValue) mask = mask.replaceAll(`{${this.tokenBase(refMatch[1])}REF}`, tokenValue);
      } else if (codeMatch) {
        const tokenValue = this.sanitizeToken(value);
        if (tokenValue) mask = mask.replaceAll(`{${this.tokenBase(codeMatch[1])}CODE}`, tokenValue);
      }
    }
    mask = mask
      .replaceAll('{PREFIX}',def.code).replaceAll('{YY}',yy).replaceAll('{YYYY}',yyyy).replaceAll('{FY}',fiscalYear).replaceAll('{FISCAL_YEAR}',fiscalYear).replaceAll('{MM}',mm).replaceAll('{DD}',dd)
      .replaceAll('{SEQ}',this.pad(sequence,def.sequenceMinDigits)).replaceAll('{SUBTYPE}',subtype)
      .replaceAll('{COUNTRY3}',country).replaceAll('{TEMPLATE3}',template).replaceAll('{REGISTRY}',registry)
      .replaceAll('{PAYTYPE}',paytype).replaceAll('{EMPSEQ}',empseq)
      .replaceAll('{PRODREF}',prodRef).replaceAll('{PRODUCTREF}',productRef).replaceAll('{PRODUCT}',productCode).replaceAll('{PRODID}',prodIdToken);
    // Friendly aliases (applied last so they always win over generic names).
    const employeeIdToken = this.pad(String(context.employeeNumericId ?? '').replace(/[^0-9]/g, '') || String(context.employeeSequence ?? '').replace(/[^0-9]/g, '') || sequence, 5);
    return mask
      .replaceAll('{PRODUCTID}',prodIdToken)
      .replaceAll('{CATEGORYCODE}',subtype)
      .replaceAll('{EMPLOYEEID}',employeeIdToken).replaceAll('{EMPID}',employeeIdToken)
      .replaceAll('{LOTID}',this.pad(sequence,5))
      .replaceAll('{ID}',String(sequence));
  },
  /** Context used to render a LOT reference from its product + lot records. */
  lotContext(product = {}, lot = {}, subType = '') {
    return {
      recordId: lot.numericId || '',
      date: lot.manufacturingDate || lot.createdAt || '',
      subType: subType || '01',
      productCode: product.sku || product.referenceCode || '',
      productRef: product.referenceCode || '',
      productNumericId: product.numericId ?? '',
      categoryNumericId: product.categoryNumericId ?? '',
      categoryCode: subType || '',
      warehouseNumericId: lot.warehouseNumericId ?? '',
      warehouseCode: lot.warehouseCode || ''
    };
  },
  /** Rebuilds the LOT reference of an existing lot from the current LOT mask (maintenance script). */
  async generateLotReferenceCode(product = {}, lot = {}) {
    const def = await this.getDefinition('LOT');
    if (!def) return lot?.referenceCode || lot?.lotNumber || '';
    let subType = '';
    if (product?.category && typeof sariDB !== 'undefined') {
      try { const category = await sariDB.getById('productCategories', product.category); subType = category?.code || ''; } catch (_) {}
    }
    const context = this.lotContext(product || {}, lot || {}, subType || '01');
    if ((context.warehouseNumericId === '' || context.warehouseNumericId == null) && lot?.warehouseId && typeof sariDB !== 'undefined') {
      try {
        const warehouse = await sariDB.getById('warehouses', lot.warehouseId);
        if (warehouse) { context.warehouseNumericId = warehouse.numericId ?? ''; context.warehouseCode = warehouse.code || warehouse.id || ''; }
      } catch (_) {}
    }
    const sequence = Number(lot?.numericId || 0);
    if (!sequence) return lot?.referenceCode || lot?.lotNumber || '';
    return this.render(def, sequence, context);
  },
  /** Help catalog of automatic mask fields, grouped by domain (rendered in Paramètres → Types de documents). */
  tokenCatalog() {
    return [
      { group: 'Base — tous les documents', fields: [
        { token: '{PREFIX}', fr: 'Code court du masque (ex. LOT, FAC, CLI)', example: 'LOT' },
        { token: '{SEQ}', fr: 'Séquence / n° interne de l’enregistrement, complété à la largeur du masque', example: '00007' },
        { token: '{ID}', fr: 'N° interne de l’enregistrement, sans complétion', example: '7' },
        { token: '{YY}', fr: 'Année sur 2 chiffres (date de la pièce)', example: '26' },
        { token: '{YYYY}', fr: 'Année complète', example: '2026' },
        { token: '{MM}', fr: 'Mois sur 2 chiffres', example: '02' },
        { token: '{DD}', fr: 'Jour sur 2 chiffres', example: '14' },
        { token: '{FY} / {FISCAL_YEAR}', fr: 'Code de l’exercice fiscal de la pièce', example: '2026' },
        { token: '{SUBTYPE}', fr: 'Code du sous-type : catégorie produit, type client/fournisseur, type de banque…', example: '01' },
        { token: '{REGISTRY}', fr: 'N° de séquence sur 2 chiffres (registres)', example: '03' },
        { token: '{COUNTRY3}', fr: 'Code pays ISO sur 3 lettres (import/export)', example: 'DZA' },
        { token: '{TEMPLATE3}', fr: 'Type de modèle de document sur 3 lettres', example: 'FAC' }
      ]},
      { group: 'Produits & lots', fields: [
        { token: '{PRODUCT}', fr: 'SKU / code du produit', example: 'PPE-MSK-050' },
        { token: '{PRODUCTREF}', fr: 'Référence complète du produit', example: 'SARI-PRO01-00042' },
        { token: '{PRODREF}', fr: 'Référence produit sans le préfixe SARI-', example: 'PRO01-00042' },
        { token: '{PRODID} / {PRODUCTID}', fr: 'ID interne immuable du produit (ne change jamais, même après réordonnancement)', example: '00042' },
        { token: '{CATEGORYCODE}', fr: 'Code de la catégorie du produit (= sous-type)', example: '01' },
        { token: '{CATEGORYID}', fr: 'ID interne de la catégorie du produit', example: '00003' },
        { token: '{LOTID}', fr: 'ID interne du lot (pour les masques LOT : identique à {SEQ})', example: '00007' },
        { token: '{WAREHOUSEID}', fr: 'ID interne du dépôt du lot / de la pièce', example: '00002' },
        { token: '{WAREHOUSECODE}', fr: 'Code ou identifiant du dépôt', example: 'WH-ALGER' }
      ]},
      { group: 'Partenaires — clients & fournisseurs', fields: [
        { token: '{CUSTOMERID}', fr: 'ID interne du client (documents de vente : devis, commandes, BL, factures)', example: '00011' },
        { token: '{CUSTOMERREF} / {CUSTOMERCODE}', fr: 'Référence du client lié à la pièce', example: 'SARI-CLI01-00011' },
        { token: '{SUPPLIERID}', fr: 'ID interne du fournisseur (documents d’achat)', example: '00009' },
        { token: '{SUPPLIERREF} / {SUPPLIERCODE}', fr: 'Référence du fournisseur lié à la pièce', example: 'SARI-FOU04-00009' }
      ]},
      { group: 'Ressources humaines & paie', fields: [
        { token: '{EMPSEQ}', fr: 'Séquence de référence de l’employé (bulletins de paie)', example: '00042' },
        { token: '{EMPLOYEEID} / {EMPID}', fr: 'ID interne de l’employé', example: '00042' },
        { token: '{PAYTYPE}', fr: 'Type de paiement sur 2 lettres (paies)', example: 'MO' }
      ]}
    ];
  },
  async preview(code, context = {}) {
    const def=await this.getDefinition(code); if(!def)return `${code}-${Date.now()}`;
    const key=`${code}:${this.periodFor(def,new Date(context.date||Date.now()))}:${context.subType||''}:${context.country||''}:${context.templateType||''}`;
    const counter=await sariDB.getById('sequenceCounters',key); return this.render(def,(counter?.value||0)+1,context);
  },
  async forRecord(code, order, context = {}) { const def=await this.getDefinition(code);return def?this.render(def,Number(order),{...context,order:Number(order)}):`${code}-${order}`; },
  async generate(code, context = {}) {
    const def=await this.getDefinition(code); if(!def)return `${code}-${Date.now()}`;
    if(context.order)return this.render(def,Number(context.order),context);
    if(context.recordId)return this.render(def,Number(context.recordId),context);
    // Draft-only preview. The persistence layer always rebuilds the final reference from numericId.
    const key=`${code}:preview:${context.subType||''}:${context.country||''}:${context.templateType||''}`,counter=await sariDB.getById('sequenceCounters',key)||{id:key,code,value:0};counter.value++;await sariDB.save('sequenceCounters',counter);return this.render(def,counter.value,context);
  }
};
window.ReferenceCodeManager=ReferenceCodeManager;

export {};
