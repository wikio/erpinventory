/**
 * SARI Système - Internationalization & Localization Controller (ar / fr / en)
 * Supports RTL / LTR layouts, currency formatting, and dynamic string translation.
 */

class I18nController {
  constructor() {
    this.currentLang = localStorage.getItem('sari_language') || 'fr'; // default French
  }

  async init() {
    try {
      if (typeof window !== 'undefined' && window.sariDB) {
        const settings = await window.sariDB.getById('settings', 'app-settings');
        const bundled = { fr: { ...(TRANSLATIONS.fr || {}) }, ar: { ...(TRANSLATIONS.ar || {}) }, en: { ...(TRANSLATIONS.en || {}) } };
        const bundledPhrases = window.UICopy ? Object.fromEntries(Object.entries(window.UICopy.phrases || {}).map(([source, values]) => [source, { ...values }])) : {};
        if (settings && settings.language) this.currentLang = settings.language;
        for(const row of await window.sariDB.getAll('translationTexts')){if(row.scope==='ui'){TRANSLATIONS[row.language]??={};if(row.value)TRANSLATIONS[row.language][row.translationKey]=row.value;}else if(row.scope==='copy'&&window.UICopy){UICopy.phrases[row.sourceText]??={};if(row.language!=='fr')UICopy.phrases[row.sourceText][row.language]=row.value;}}
        if (settings?.customTranslations) for (const [key,values] of Object.entries(settings.customTranslations)) for(const [lang,value] of Object.entries(values)){TRANSLATIONS[lang]??={};TRANSLATIONS[lang][key]=value;}
        if (settings?.uiCopyOverrides && window.UICopy) for (const [source,values] of Object.entries(settings.uiCopyOverrides)) UICopy.phrases[source]={...(UICopy.phrases[source]||{}),...values};
        // Purge stale untranslated DB overrides: rows seeded long ago sometimes carry
        // the French wording in ar/en and forever shadow the bundled packs (e.g.
        // permissionModule_ged ar = 'GED'). When a bundled translation exists and
        // differs from French, restore it and drop the stale DB row/entry.
        try {
          const staleUi = [];
          for (const lang of ['ar', 'en']) for (const key of Object.keys(bundled.fr)) {
            const bundledValue = bundled[lang]?.[key];
            if (bundledValue && bundledValue !== bundled.fr[key] && TRANSLATIONS[lang]?.[key] === bundled.fr[key]) {
              TRANSLATIONS[lang][key] = bundledValue;
              staleUi.push({ key, lang });
            }
          }
          const staleCopy = [];
          if (window.UICopy) for (const [source, bundledValues] of Object.entries(bundledPhrases)) for (const lang of ['ar', 'en']) {
            const bundledValue = bundledValues?.[lang];
            if (bundledValue && bundledValue !== source && UICopy.phrases[source]?.[lang] === source) {
              UICopy.phrases[source][lang] = bundledValue;
              staleCopy.push({ source, lang });
            }
          }
          if (staleUi.length || staleCopy.length) {
            for (const { key, lang } of staleUi) {
              await window.sariDB.delete('translationTexts', `ui:${key}:${lang}`);
              if (settings?.customTranslations?.[lang]?.[key] === bundled.fr[key]) delete settings.customTranslations[lang][key];
            }
            const copyHash = value => { let h = 5381; for (const ch of value) h = ((h << 5) + h) ^ ch.charCodeAt(0); return (h >>> 0).toString(36); };
            for (const { source, lang } of staleCopy) {
              await window.sariDB.delete('translationTexts', `copy:${copyHash(source)}:${lang}`);
              if (settings?.uiCopyOverrides?.[source]?.[lang] === source) delete settings.uiCopyOverrides[source][lang];
            }
            if (settings) await window.sariDB.save('settings', settings);
            console.info('[i18n] Purge des traductions DB non traduites (valeurs FR restaurées depuis les packs)', { ui: staleUi.length, copy: staleCopy.length });
          }
        } catch (error) { console.warn('[i18n] Purge des traductions DB obsolètes échouée', error); }
        // Migration: the G50 buttons were renamed 'G50 (PDF)' / 'G50 (Excel)'.
        // Stored overrides (translationTexts / customTranslations) may still carry
        // the old 'officielle' wording and would shadow the fixed packs — purge them.
        const renamedLabels={g50OfficialPdf:'G50 (PDF)',g50OfficialExcel:'G50 (Excel)',g50OfficialTitle:''};
        const renamedTitles={fr:'Générer la G50',en:'Generate the G50',ar:'إنشاء G50'};
        const hasOldWording=value=>/officielle|official G50|الرسمية/i.test(String(value||''));
        let labelsFixed=false;
        for(const key of Object.keys(renamedLabels))for(const lang of ['fr','en','ar']){if(hasOldWording(TRANSLATIONS[lang]?.[key])){TRANSLATIONS[lang][key]=key==='g50OfficialTitle'?(renamedTitles[lang]||renamedTitles.fr):renamedLabels[key];labelsFixed=true;}}
        if(labelsFixed){
          try{
            for(const row of await window.sariDB.getAll('translationTexts')){if(row.scope==='ui'&&renamedLabels[row.translationKey]!==undefined&&hasOldWording(row.value))await window.sariDB.delete('translationTexts',row.id);}
            if(settings?.customTranslations){let changed=false;for(const key of Object.keys(renamedLabels)){const values=settings.customTranslations[key];if(values)for(const lang of Object.keys(values)){if(hasOldWording(values[lang])){delete values[lang];changed=true;}}}if(changed)await window.sariDB.save('settings',settings);}
          }catch(error){console.warn('[i18n] G50 label migration cleanup failed',error);}
        }
      }
    } catch (err) {
      console.warn('[i18n] Could not load language from settings, using localStorage default:', this.currentLang);
    }
    this.applyLanguage(this.currentLang);
  }

  t(key, fallback = '') {
    const dict = TRANSLATIONS[this.currentLang] || TRANSLATIONS.fr;
    return dict[key] || TRANSLATIONS.fr[key] || TRANSLATIONS.en[key] || fallback || key;
  }

  async setLanguage(lang) {
    if (!['ar', 'fr', 'en'].includes(lang)) return;
    this.currentLang = lang;
    localStorage.setItem('sari_language', lang);

    try {
      if (typeof window !== 'undefined' && window.sariDB) {
        const settings = await window.sariDB.getById('settings', 'app-settings') || { id: 'app-settings' };
        settings.language = lang;
        await window.sariDB.save('settings', settings);
      }
    } catch (e) {
      console.warn('[i18n] Failed to save language in IndexedDB:', e);
    }

    this.applyLanguage(lang);
    window.dispatchEvent(new CustomEvent('sari-language-changed', { detail: { lang } }));
  }

  applyLanguage(lang) {
    document.documentElement.setAttribute('lang', lang);
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.setAttribute('dir', dir);

    // Update active language toggle buttons in UI if present
    document.querySelectorAll('[data-lang-btn]').forEach((btn) => {
      const btnLang = btn.getAttribute('data-lang-btn');
      if (btnLang === lang) {
        btn.classList.add('bg-sari-blue', 'text-white', 'font-bold');
        btn.classList.remove('text-slate-600', 'dark:text-slate-300');
      } else {
        btn.classList.remove('bg-sari-blue', 'text-white', 'font-bold');
        btn.classList.add('text-slate-600', 'dark:text-slate-300');
      }
    });

    // Translate keyed and legacy/dynamic UI copy, then keep auditing future nodes.
    this.translateDOM();
    window.UICopy?.init();
    window.UICopy?.apply(document, lang);
  }

  translateDOM(root = document) {
    root.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key) {
        const translated = this.t(key);
        if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
          if (el.getAttribute('placeholder')) {
            el.setAttribute('placeholder', translated);
          }
        } else {
          el.textContent = translated;
        }
      }
    });

    // Translate placeholder attributes
    root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (key) {
        el.setAttribute('placeholder', this.t(key));
      }
    });

    // Translate title attributes
    root.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const key = el.getAttribute('data-i18n-title');
      if (key) {
        el.setAttribute('title', this.t(key));
      }
    });

    // Translate aria-label attributes (icon-only buttons, e.g. login page)
    root.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
      const key = el.getAttribute('data-i18n-aria-label');
      if (key) {
        el.setAttribute('aria-label', this.t(key));
      }
    });
  }

  currencySymbol(currencyCode = 'DZD') {
    const code = String(currencyCode || 'DZD').toUpperCase();
    if (code === 'DZD') return this.currentLang === 'ar' ? 'د.ج.' : this.currentLang === 'en' ? 'DZD' : 'DA';
    return SARI_CONFIG.CURRENCIES?.[code]?.symbol || code;
  }

  currencyName(currencyCode = 'DZD') {
    const code = String(currencyCode || 'DZD').toUpperCase();
    const curr = SARI_CONFIG.CURRENCIES?.[code];
    return curr?.name?.[this.currentLang] || curr?.name?.fr || code;
  }

  currencyLabel(currencyCode = 'DZD') {
    const code = String(currencyCode || 'DZD').toUpperCase();
    const symbol = this.currencySymbol(code);
    const name = this.currencyName(code);
    return symbol === code ? `${name} (${code})` : `${symbol} — ${name} (${code})`;
  }

  formatCurrency(amount, currencyCode = 'DZD') {
    const num = Number(amount) || 0;
    const code = String(currencyCode || 'DZD').toUpperCase();

    // Format numbers with space or comma separators, then append the
    // currency symbol in the interface language (DZD -> د.ج. / DA / DZD).
    const formattedNum = new Intl.NumberFormat(
      this.currentLang === 'ar' ? 'ar-DZ' : (this.currentLang === 'fr' ? 'fr-FR' : 'en-US'),
      { minimumFractionDigits: code === 'DZD' ? 0 : 2, maximumFractionDigits: 2 }
    ).format(num);

    return `${formattedNum} ${this.currencySymbol(code)}`;
  }

  formatDate(dateString) {
    if (!dateString) return '-';
    try {
      const date = new Date(dateString);
      if (isNaN(date.getTime())) return dateString;
      const locale = this.currentLang === 'ar' ? 'ar-DZ' : (this.currentLang === 'fr' ? 'fr-FR' : 'en-GB');
      return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: '2-digit' }).format(date);
    } catch (e) {
      return dateString;
    }
  }

  getWilayaName(code) {
    const w = SARI_CONFIG.ALGERIAN_WILAYAS.find(x => x.code === code);
    if (!w) return code;
    return w[this.currentLang] || w.fr || code;
  }

  getCategoryName(catId) {
    const managed = window.InventoryModule?.state?.productCategories?.find(x=>x.id===catId);
    if (managed) return managed.name?.[this.currentLang] || managed.name?.fr || catId;
    const c = SARI_CONFIG.PRODUCT_CATEGORIES.find(x => x.id === catId);
    if (!c) return catId;
    return c[this.currentLang] || c.fr || catId;
  }

  getUnitName(unitId) {
    const u = SARI_CONFIG.UNITS.find(x => x.id === unitId);
    if (!u) return unitId;
    return u[this.currentLang] || u.fr || unitId;
  }

  getRoleName(roleId) {
    const r = SARI_CONFIG.USER_ROLES[roleId];
    if (!r) return roleId;
    return r[this.currentLang] || r.fr || roleId;
  }
}

const i18n = new I18nController();
if (typeof window !== 'undefined') {
  window.i18n = i18n;
}

export { I18nController, i18n };
