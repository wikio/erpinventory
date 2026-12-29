/** ERP-wide configurable reference and sequence generator. */
const ReferenceCodeManager = {
  pad(value, digits = 5) { return String(value).padStart(Number(digits) || 5, '0'); },
  periodFor(def, date) { const y=date.getFullYear(); const m=String(date.getMonth()+1).padStart(2,'0'); return def.resetFrequency==='monthly'?`${y}-${m}`:def.resetFrequency==='yearly'?String(y):'all'; },
  async getDefinition(code) { return sariDB.getById('documentCodes', code); },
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
    return String(def.mask || '{PREFIX}{YY}-{SEQ}')
      .replaceAll('{PREFIX}',def.code).replaceAll('{YY}',yy).replaceAll('{YYYY}',yyyy).replaceAll('{FY}',fiscalYear).replaceAll('{FISCAL_YEAR}',fiscalYear).replaceAll('{MM}',mm).replaceAll('{DD}',dd)
      .replaceAll('{SEQ}',this.pad(sequence,def.sequenceMinDigits)).replaceAll('{SUBTYPE}',subtype)
      .replaceAll('{COUNTRY3}',country).replaceAll('{TEMPLATE3}',template).replaceAll('{REGISTRY}',registry)
      .replaceAll('{PAYTYPE}',paytype).replaceAll('{EMPSEQ}',empseq)
      .replaceAll('{PRODREF}',prodRef).replaceAll('{PRODUCTREF}',productRef).replaceAll('{PRODUCT}',productCode).replaceAll('{PRODID}',prodIdToken);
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
