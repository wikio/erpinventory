import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyModule = any;

const stripExport = (path: string) =>
  readFileSync(join(process.cwd(), path), 'utf8').replace(/export\s*\{[^}]*\};?/g, '');

function loadEnvironment() {
  const context = vm.createContext({
    console,
    CSS: { escape: (value: unknown) => String(value) },
    localStorage: { getItem: () => null, setItem: () => {} }
  }) as AnyModule;
  context.window = context;
  vm.runInContext(stripExport('js/config.js'), context);
  vm.runInContext(
    `
    var SariUtils = { deepClone: v => JSON.parse(JSON.stringify(v)), escapeHtml: v => String(v ?? '') };
    var i18n = { currentLang: 'fr', t: (k, f) => TRANSLATIONS[i18n.currentLang]?.[k] || f || k, formatDate: v => String(v || '') };
    var auth = { currentUser: { id: 'u1' }, can: () => true };
    window.auth = auth;
    var sariDB = {
      rows: {},
      async getById(store, id) { return this.rows[store + ':' + id] || null; },
      async getAll(store) { return Object.values(this.rows).filter(r => r && r.__store === store); },
      async save(store, row) { this.rows[store + ':' + row.id] = { ...row, __store: store }; return row; }
    };
    window.sariDB = sariDB;
    var document = { querySelectorAll: () => [], getElementById: id => globalThis.__els?.[id] || null };
    var app = { toasts: [], showToast(m, t) { this.toasts.push([m, t]); }, async navigate() {} };
    var RichTextEditor = { value: () => '<p>Desc formulaire</p>' };
    var SalesModule = { async openPrintModal() { globalThis.__preview = 'sales'; } };
    var PurchasesModule = { async openPrint() { globalThis.__preview = 'purchase'; } };
    `,
    context
  );
  vm.runInContext(stripExport('js/translation-overlay.js'), context);
  vm.runInContext(stripExport('js/document-translation.js'), context);
  vm.runInContext(stripExport('js/modules/inventory.js'), context);
  vm.runInContext('globalThis.__test = { DynamicI18n, DocumentTranslationManager, InventoryModule, sariDB, app, i18n, TRANSLATIONS };', context);
  return { context, env: context.__test as AnyModule };
}

function seedPurchase(env: AnyModule) {
  env.sariDB.rows['purchaseDocuments:doc1'] = {
    id: 'doc1',
    items: [
      { productId: 'prod1', name: 'Nom source', description: 'Desc source' },
      { productId: 'prod2', name: 'Autre source', description: 'Autre desc' },
      { name: 'Ligne libre', description: 'Libre desc' }
    ],
    __store: 'purchaseDocuments'
  };
  env.DynamicI18n.cache.set('products:prod1:name:ar', 'اسم المنتج');
  env.DynamicI18n.cache.set('products:prod1:extendedDescription:ar', '<p>وصف المنتج</p>');
}

describe('Traduction produit et pièces d’achat/vente', () => {
  it('translateRecord : document > produit > valeur actuelle de la ligne', async () => {
    const { env } = loadEnvironment();
    seedPurchase(env);
    env.DynamicI18n.cache.set('purchaseDocuments:doc1:items.0.name:ar', 'اسم خاص بالوثيقة');

    const clone = await env.DocumentTranslationManager.translateRecord(env.sariDB.rows['purchaseDocuments:doc1'], 'purchaseDocument', 'ar');

    expect(clone.items[0].name).toBe('اسم خاص بالوثيقة');
    expect(clone.items[0].description).toBe('<p>وصف المنتج</p>');
    expect(clone.items[0]._translationSource).toBe('document');
    // Aucune traduction produit : le champ actuel de la ligne est conservé.
    expect(clone.items[1].name).toBe('Autre source');
    expect(clone.items[1].description).toBe('Autre desc');
    expect(clone.items[1]._translationSource).toBe('');
    expect(clone.items[2].name).toBe('Ligne libre');
  });

  it('open() précharge la traduction du produit et ne fige pas une valeur inchangée', async () => {
    const { context, env } = loadEnvironment();
    seedPurchase(env);
    const seenFields: AnyModule[] = [];
    let call = 0;
    context.DialogManager = {
      async form(_title: string, fields: AnyModule[]) {
        call++;
        seenFields.push(fields);
        if (call === 1) return { language: 'ar' };
        const values: Record<string, string> = {};
        for (const field of fields) values[field.name] = field.value;
        return values;
      }
    };

    await env.DocumentTranslationManager.open('purchaseDocument', 'doc1');

    const lineFields = seenFields[1];
    expect(lineFields[0].value).toBe('اسم المنتج');
    expect(lineFields[0].hint).toContain('produit');
    expect(lineFields[1].value).toBe('<p>وصف المنتج</p>');
    // Valeurs inchangées : aucune copie propre au document n’est enregistrée,
    // la traduction produit reste donc dynamique.
    expect(Object.keys(env.sariDB.rows).filter(key => key.includes('entityTranslations'))).toEqual([]);

    call = 0;
    context.DialogManager = {
      async form(_title: string, fields: AnyModule[]) {
        call++;
        if (call === 1) return { language: 'ar' };
        const values: Record<string, string> = {};
        for (const field of fields) values[field.name] = field.value;
        values.item_0 = 'اسم خاص معدّل';
        return values;
      }
    };
    await env.DocumentTranslationManager.open('purchaseDocument', 'doc1');

    expect(env.DynamicI18n.cache.get('purchaseDocuments:doc1:items.0.name:ar')).toBe('اسم خاص معدّل');
    const clone = await env.DocumentTranslationManager.translateRecord(env.sariDB.rows['purchaseDocuments:doc1'], 'purchaseDocument', 'ar');
    expect(clone.items[0].name).toBe('اسم خاص معدّل');
    expect(clone.items[0].description).toBe('<p>وصف المنتج</p>');
  });

  it('le bouton produit enregistre désignation, description et autres informations dans la langue choisie', async () => {
    const { context, env } = loadEnvironment();
    env.sariDB.rows['products:prod1'] = {
      id: 'prod1',
      name: 'Ancien nom',
      extendedDescription: '<p>Ancienne desc</p>',
      manufacturer: 'Maker',
      countryOfOrigin: 'Allemagne',
      countryCode: 'DEU',
      storageConditions: 'À sec',
      variantSize: 'M',
      __store: 'products'
    };
    env.InventoryModule.state.countries = [{ iso3: 'DEU', name: { fr: 'Allemagne', ar: 'ألمانيا', en: 'Germany' } }];
    let rendered = false;
    env.InventoryModule.render = async () => { rendered = true; };
    const seenFields: AnyModule[] = [];
    let call = 0;
    context.DialogManager = {
      async form(_title: string, fields: AnyModule[]) {
        call++;
        seenFields.push(fields);
        if (call === 1) return { language: 'ar' };
        return {
          name: 'اسم جديد',
          extendedDescription: '<p>وصف جديد</p>',
          manufacturer: '',
          countryOfOrigin: 'ألمانيا',
          storageConditions: '',
          variantSize: '',
          variantVolume: '',
          variantPackaging: ''
        };
      }
    };

    await env.InventoryModule.openProductTranslation('prod1');

    expect(seenFields[1].map((field: AnyModule) => field.name)).toContain('name');
    expect(seenFields[1].map((field: AnyModule) => field.name)).toContain('extendedDescription');
    expect(env.DynamicI18n.cache.get('products:prod1:name:ar')).toBe('اسم جديد');
    expect(env.DynamicI18n.cache.get('products:prod1:extendedDescription:ar')).toBe('<p>وصف جديد</p>');
    expect(env.DynamicI18n.cache.get('products:prod1:countryOfOrigin:ar')).toBe('ألمانيا');
    // Champ laissé vide : le texte source reste utilisé, rien n’est écrasé.
    expect(env.DynamicI18n.cache.has('products:prod1:manufacturer:ar')).toBe(false);
    expect(rendered).toBe(true);
  });

  it('depuis le formulaire, les traductions sont préparées puis appliquées à l’enregistrement du produit', async () => {
    const { context, env } = loadEnvironment();
    context.__els = {
      'form-name': { value: 'Produit neuf' },
      'form-manufacturer': { value: 'Marque X' },
      'form-country': { value: 'DEU' },
      'form-storage': { value: 'Froid' },
      'form-variant-size': { value: 'L' },
      'form-variant-volume': { value: '' },
      'form-variant-packaging': { value: '' }
    };
    env.InventoryModule.state.countries = [{ iso3: 'DEU', name: { fr: 'Allemagne', ar: 'ألمانيا', en: 'Germany' } }];
    env.InventoryModule.state.editingId = null;
    let call = 0;
    context.DialogManager = {
      async form() {
        call++;
        if (call === 1) return { language: 'en' };
        return { name: 'New Product', extendedDescription: '<p>New desc</p>' };
      }
    };

    await env.InventoryModule.openProductTranslation(null, { fromForm: true });
    expect(env.InventoryModule.state.pendingProductTranslations?.en?.name).toBe('New Product');
    expect(env.DynamicI18n.cache.has('products:prod-new:name:en')).toBe(false);

    await env.InventoryModule.flushPendingProductTranslations('prod-new', { name: 'Produit neuf', extendedDescription: '<p>Desc formulaire</p>' });

    expect(env.DynamicI18n.cache.get('products:prod-new:name:en')).toBe('New Product');
    expect(env.InventoryModule.state.pendingProductTranslations).toBeNull();
  });

  it('le pays d’origine suit la langue via la référence pays, sans traduction manuelle', () => {
    const { env } = loadEnvironment();
    env.InventoryModule.state.countries = [{ iso3: 'DEU', name: { fr: 'Allemagne', ar: 'ألمانيا', en: 'Germany' } }];
    expect(env.InventoryModule.localizedCountryName({ id: 'p1', countryCode: 'DEU', countryOfOrigin: 'Allemagne' }, 'ar')).toBe('ألمانيا');
    expect(env.InventoryModule.localizedCountryName({ id: 'p1', countryCode: 'DEU', countryOfOrigin: 'Allemagne' }, 'en')).toBe('Germany');
    expect(env.InventoryModule.localizedCountryName({ id: 'p1', countryOfOrigin: 'France' }, 'ar')).toBe('France');
    expect(env.DynamicI18n.getIn('products', 'p1', 'name', 'ar', 'Repli')).toBe('Repli');
    expect(env.TRANSLATIONS.ar.translateProduct).toBe('ترجمة المنتج');
    expect(env.TRANSLATIONS.en.translateProduct).toBe('Translate product');
  });
});
