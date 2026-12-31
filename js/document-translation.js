/** Manual variable-content translation for financial documents and missions.
 * Priority for a line: document-specific translation, then the product
 * translation saved on the product itself, then the value stored on the
 * document line ("comme maintenant").
 */
const DocumentTranslationManager = {
  storeFor(type) {
    return type === 'order' ? 'orders' : type === 'purchaseDocument' ? 'purchaseDocuments' : type === 'mission' ? 'missions' : type;
  },
  entityFor(type) {
    return this.storeFor(type);
  },
  cacheValue(entityType, entityId, field, language) {
    try {
      const cache = DynamicI18n?.cache;
      return cache?.get(`${entityType}:${entityId}:${field}:${language}`) || '';
    } catch {
      return '';
    }
  },
  productName(item, language) {
    return item?.productId ? this.cacheValue('products', item.productId, 'name', language) : '';
  },
  productDescription(item, language) {
    return item?.productId ? this.cacheValue('products', item.productId, 'extendedDescription', language) : '';
  },
  lineNameInfo(entity, id, item, index, language) {
    const documentValue = this.cacheValue(entity, id, `items.${index}.name`, language);
    const productValue = this.productName(item, language);
    return {
      value: documentValue || productValue || item?.name || '',
      documentValue,
      productValue,
      source: documentValue ? 'document' : productValue ? 'product' : ''
    };
  },
  lineDescriptionInfo(entity, id, item, index, language) {
    const documentValue = this.cacheValue(entity, id, `items.${index}.description`, language);
    const productValue = this.productDescription(item, language);
    return {
      value: documentValue || productValue || item?.description || '',
      documentValue,
      productValue,
      source: documentValue ? 'document' : productValue ? 'product' : ''
    };
  },
  lineName(entity, id, item, index, language) {
    return this.lineNameInfo(entity, id, item, index, language).value;
  },
  lineDescription(entity, id, item, index, language) {
    return this.lineDescriptionInfo(entity, id, item, index, language).value;
  },
  async translateRecord(record, type, language) {
    const clone = SariUtils.deepClone(record);
    const entity = this.entityFor(type);
    const lang = language || i18n.currentLang;
    if (clone.items) {
      clone.items = clone.items.map((item, index) => {
        const nameInfo = this.lineNameInfo(entity, clone.id, item, index, lang);
        const descriptionInfo = this.lineDescriptionInfo(entity, clone.id, item, index, lang);
        return {
          ...item,
          name: nameInfo.value,
          description: descriptionInfo.value,
          _manualTranslated: Boolean(nameInfo.documentValue || nameInfo.productValue),
          _documentTranslated: Boolean(nameInfo.documentValue),
          _productTranslated: Boolean(nameInfo.productValue && !nameInfo.documentValue),
          _translationSource: nameInfo.source,
          _translationField: `items.${index}.name`
        };
      });
    }
    for (const field of ['documentNote', 'notes', 'purpose', 'description']) {
      if (clone[field]) clone[field] = this.cacheValue(entity, clone.id, field, lang) || clone[field];
    }
    clone.translationLanguage = lang;
    return clone;
  },
  async open(type, id) {
    const store = this.storeFor(type);
    const record = await sariDB.getById(store, id);
    if (!record) return;
    const choice = await DialogManager.form('Traduire le document', [{
      name: 'language',
      label: 'Langue cible',
      type: 'select',
      options: [{ value: 'fr', label: 'Français' }, { value: 'ar', label: 'العربية' }, { value: 'en', label: 'English' }],
      value: i18n.currentLang === 'fr' ? 'en' : 'fr'
    }], {
      message: i18n.t('documentProductTranslationHint', "La traduction du produit est chargée automatiquement lorsqu’elle existe ; sinon, le champ actuel du document est conservé. Vous pouvez modifier le texte pour créer une traduction propre à cette pièce.")
    });
    if (!choice) return;
    const lang = choice.language;
    const entity = this.entityFor(type);
    const initialLines = (record.items || []).map((item, index) => ({
      item,
      documentName: this.cacheValue(entity, id, `items.${index}.name`, lang),
      productName: this.productName(item, lang),
      documentDescription: this.cacheValue(entity, id, `items.${index}.description`, lang),
      productDescription: this.productDescription(item, lang),
      name: '',
      description: ''
    }));
    initialLines.forEach((line, index) => {
      line.name = line.documentName || line.productName || line.item.name || '';
      line.description = line.documentDescription || line.productDescription || line.item.description || '';
    });
    const fields = initialLines.flatMap((line, index) => [
      {
        name: `item_${index}`,
        label: `${index + 1}. ${line.item.name || ''}`,
        value: line.name,
        hint: line.productName && !line.documentName ? i18n.t('loadedFromProductTranslation', 'Chargé depuis la traduction du produit') : ''
      },
      {
        name: `desc_${index}`,
        label: `${index + 1}. Description`,
        value: line.description,
        type: 'textarea',
        hint: line.productDescription && !line.documentDescription ? i18n.t('loadedFromProductTranslation', 'Chargé depuis la traduction du produit') : ''
      }
    ]);
    for (const field of ['documentNote', 'notes', 'purpose', 'description']) {
      if (record[field]) fields.push({ name: `field_${field}`, label: field, value: this.cacheValue(entity, id, field, lang) || record[field], type: 'textarea' });
    }
    if (!fields.length) fields.push({ name: 'field_notes', label: 'Description / contenu', type: 'textarea', value: record.notes || record.purpose || '' });
    const values = await DialogManager.form(`Contenu variable • ${lang.toUpperCase()}`, fields, {
      confirmText: 'Enregistrer et prévisualiser',
      message: i18n.t('documentProductTranslationHint', "La traduction du produit est chargée automatiquement lorsqu’elle existe ; sinon, le champ actuel du document est conservé. Vous pouvez modifier le texte pour créer une traduction propre à cette pièce.")
    });
    if (!values) return;
    let savedLineCount = 0;
    let loadedProductCount = 0;
    for (let index = 0; index < (record.items || []).length; index++) {
      const initial = initialLines[index];
      const nameValue = String(values[`item_${index}`] ?? '').trim();
      // Ne pas figer en traduction propre au document une valeur simplement
      // chargée depuis le produit : elle reste dynamique tant qu'elle n'est
      // pas modifiée ici. Toute modification devient prioritaire au rendu.
      if (nameValue && nameValue !== initial.name) {
        await DynamicI18n.save(entity, id, `items.${index}.name`, lang, nameValue, record.items[index].name);
        savedLineCount++;
      }
      const descriptionValue = String(values[`desc_${index}`] ?? '').trim();
      if (descriptionValue && descriptionValue !== initial.description) {
        await DynamicI18n.save(entity, id, `items.${index}.description`, lang, descriptionValue, record.items[index].description || '');
        savedLineCount++;
      }
      if (initial.productName && !initial.documentName) loadedProductCount++;
    }
    for (const field of ['documentNote', 'notes', 'purpose', 'description']) {
      if (values[`field_${field}`] !== undefined) await DynamicI18n.save(entity, id, field, lang, values[`field_${field}`], record[field] || '');
    }
    if (savedLineCount) app.showToast('Version traduite enregistrée.', 'success');
    else if (loadedProductCount) app.showToast(i18n.t('loadedFromProductTranslation', 'Chargé depuis la traduction du produit'), 'success');
    else app.showToast('Version traduite enregistrée.', 'success');
    if (type === 'order') await this.previewWithLanguage(lang, () => SalesModule.openPrintModal(id, 'facture', lang));
    else if (type === 'purchaseDocument') await this.previewWithLanguage(lang, () => PurchasesModule.openPrint(id, lang));
    else if (type === 'mission') await app.navigate('hr');
  },
  async previewWithLanguage(language, callback) {
    const previous = i18n.currentLang;
    i18n.currentLang = language;
    try {
      await callback();
    } finally {
      i18n.currentLang = previous;
    }
  }
};
window.DocumentTranslationManager = DocumentTranslationManager;

export {};
