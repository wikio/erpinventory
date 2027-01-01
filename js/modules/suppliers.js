/**
 * SARI Système - Suppliers Management Module (Local & International)
 * Track Algerian suppliers and international manufacturers, Incoterms,
 * certifications, performance scorecards, and Local vs Import sourcing comparator.
 */

const SuppliersModule = {
  state: {
    suppliers: [],
    filterType: 'all',
    filterCompanyType: 'all',
    companyTypes: [],
    filterCountry: 'all',
    searchQuery: '',
    editingId: null
  },

  async render(containerId = 'sari-main-view') {
    const container = document.getElementById(containerId);
    if (!container) return;

    this.state.suppliers = await window.sariDB.getAll('suppliers');
    [this.state.purchaseDocuments,this.state.supplierTypes,this.state.companyTypes,this.state.countries] = await Promise.all(['purchaseDocuments','supplierTypes','companyTypes','countries'].map(s=>sariDB.getAll(s)));
    this.renderView(container);
  },

  renderView(container) {
    const canWrite = window.auth && window.auth.canWrite('importExport');
    TableSort.ensure('suppliers','order');const filtered = TableSort.apply('suppliers',this.getFilteredSuppliers(),'order');

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Header -->
        <div class="sari-tile p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h2 class="text-xl md:text-2xl font-extrabold text-slate-900 dark:text-white" data-i18n="suppliers">
              ${i18n.t('suppliers')}
            </h2>
            <p class="text-xs md:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
              ${i18n.t('suppliersSubtitle','Gestion des fabricants internationaux, distributeurs algériens, Incoterms (FOB/CIF/DDP) et conformité ISO/CE.')}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            ${canWrite ? `
              <button onclick="SuppliersModule.openModal()" class="sari-btn px-4 py-2 bg-sari-blue hover:bg-sari-blue/90 text-white shadow-sm text-sm">
                <i data-lucide="plus"></i>
                <span data-i18n="addSupplier">${i18n.t('addSupplier')}</span>
              </button>
            ` : ''}
            <button onclick="SuppliersModule.openComparatorModal()" class="sari-btn px-4 py-2 bg-sari-lime hover:bg-sari-lime/90 text-slate-900 text-sm font-bold">
              <i data-lucide="scale"></i>
              <span>${i18n.t('sourcingCalc')}</span>
            </button>
            <button onclick="SuppliersModule.exportCSV()" class="sari-btn px-3 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white text-sm">
              <i data-lucide="file-up"></i>
              <span>${i18n.t('exportCSV')}</span>
            </button>
          </div>
        </div>

        <!-- Filter Bar -->
        <div class="sari-tile p-4 grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Recherche Fournisseur</label>
            <input 
              type="text" 
              value="${this.state.searchQuery}"
              oninput="SuppliersModule.state.searchQuery=this.value" onkeydown="SariUtils.searchKeyHandler(event,()=>SuppliersModule.render())"
              placeholder="Ex: MediCare, BioMed, Saidal, Allemagne..."
              class="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-sm focus:outline-none focus:border-sari-blue"
            />
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Type de Fournisseur</label>
            <select 
              onchange="SuppliersModule.handleTypeFilter(this.value)"
              class="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-sm focus:outline-none focus:border-sari-blue"
            >
              <option value="all">Tous les Fournisseurs</option>
              ${(this.state.supplierTypes||[]).filter(x=>x.isActive).map(x=>`<option value="${x.id}" ${this.state.filterType===x.id?'selected':''}>${x.name?.[i18n.currentLang]||x.name?.fr}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('country','Pays')}</label>
            <select onchange="SuppliersModule.handleCountryFilter(this.value)" class="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-sm focus:outline-none focus:border-sari-blue"><option value="all">${i18n.t('allCountries','Tous les pays')}</option>${this.countryOptions()}</select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Type d’entreprise</label>
            <select onchange="SuppliersModule.handleCompanyTypeFilter(this.value)" class="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-sm focus:outline-none focus:border-sari-blue">
              <option value="all">Tous les types d’entreprise</option>
              ${(this.state.companyTypes||[]).filter(x=>x.isActive).map(x=>`<option value="${x.id}" ${this.state.filterCompanyType===x.id?'selected':''}>${x.name?.[i18n.currentLang]||x.name?.fr}</option>`).join('')}
            </select>
          </div>
        </div>

        <!-- Suppliers Table -->
        <div class="sari-tile overflow-x-auto">
          ${BatchSelect.toolbar('suppliers','SuppliersModule',[{id:'export',label:'Exporter CSV',icon:'download'},{id:'delete',label:'Supprimer',icon:'trash-2',danger:true}])}<table class="w-full text-left border-collapse sari-table text-sm">
            <thead>
              <tr class="border-b-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-xs font-bold uppercase text-slate-500 dark:text-slate-400">
                ${BatchSelect.header('suppliers',filtered.map(s=>s.id),'SuppliersModule.render()')}${TableSort.th('suppliers','order','Ordre','SuppliersModule.render()')}
                ${TableSort.th('suppliers','name','Fournisseur & Pays','SuppliersModule.render()')}
                ${TableSort.th('suppliers','type','Type & Devise','SuppliersModule.render()')}
                ${TableSort.th('suppliers','incoterms','Incoterm Habituel','SuppliersModule.render()')}
                ${TableSort.th('suppliers','certifications','Certifications (ISO / CE)','SuppliersModule.render()')}
                ${TableSort.th('suppliers','contactInfo','Contact','SuppliersModule.render()')}
                <th class="p-3">Performance & Fiabilité</th>
                <th class="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0 ? `
                <tr>
                  <td colspan="9" class="p-8 text-center text-slate-500">
                    <i data-lucide="factory" class="text-2xl mb-2 block"></i>
                    Aucun fournisseur ne correspond à vos filtres.
                  </td>
                </tr>
              ` : filtered.map(s => {
                const isLocal = s.country === 'Algérie' || s.type === 'local';
                const score = isLocal ? '98% (Très Rapide)' : '92% (Conforme CIF)';
                const badgeColor = isLocal ? 'bg-sari-lime/20 text-sari-lime-dark' : 'bg-sari-blue/10 text-sari-blue';

                return `
                  <tr class="border-b border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40">${BatchSelect.cell('suppliers',s.id,'SuppliersModule.render()')}
                    <td class="p-3 font-mono-tech font-bold text-sari-blue">${s.order||'—'}</td>
                    <td class="p-3">
                      <div class="font-bold text-slate-900 dark:text-white">${s.name}</div><div class="font-mono-tech text-[10px] text-sari-blue">${s.referenceCode||s.id}</div>
                      <div class="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                        <i data-lucide="map-pin" class="text-sari-blue"></i> ${s.country}
                      </div>
                    </td>
                    <td class="p-3">
                      <span class="sari-badge ${badgeColor}">
                        ${(()=>{const r=(this.state.supplierTypes||[]).find(x=>x.id===s.type);return r?(r.name?.[i18n.currentLang]||r.name?.fr||s.type):(s.type||'—');})()}
                      </span>
                      ${s.companyType?`<div class="mt-1"><span class="sari-badge bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">${SariUtils.escapeHtml((()=>{const r=(this.state.companyTypes||[]).find(x=>x.id===s.companyType);return r?(r.name?.[i18n.currentLang]||r.name?.fr||s.companyType):s.companyType;})())}</span></div>`:''}
                      <div class="text-xs font-mono-tech font-bold mt-1 text-slate-600 dark:text-slate-300">
                        Devise: <strong class="text-sari-blue">${s.currency}</strong>
                      </div>
                    </td>
                    <td class="p-3 font-mono-tech font-bold text-slate-800 dark:text-slate-200">
                      ${s.incoterms || 'FOB'}
                    </td>
                    <td class="p-3 text-xs">
                      <span class="px-2 py-1 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded font-mono-tech">
                        ${s.certifications || 'CE 0123 / ISO 13485'}
                      </span>
                    </td>
                    <td class="p-3 text-xs text-slate-600 dark:text-slate-300">
                      ${s.contactPerson?`<div class="font-bold text-slate-900 dark:text-white">${SariUtils.escapeHtml(s.contactPerson)}</div>`:''}
                      ${s.phone?`<div>${SariUtils.escapeHtml(s.phone)}</div>`:''}
                      ${s.email?`<div>${SariUtils.escapeHtml(s.email)}</div>`:''}
                      ${s.website?`<div class="text-sari-blue">${SariUtils.escapeHtml(s.website)}</div>`:''}
                      ${!s.contactPerson&&!s.phone&&!s.email&&!s.website?`<div>${SariUtils.escapeHtml(s.contactInfo || '-')}</div>`:''}
                      ${s.nif||s.tradeRegisterNumber?`<div class="mt-1 font-mono-tech text-[10px] text-slate-500">${s.nif?`NIF: ${SariUtils.escapeHtml(s.nif)}`:''}${s.nif&&s.tradeRegisterNumber?' • ':''}${s.tradeRegisterNumber?`RC: ${SariUtils.escapeHtml(s.tradeRegisterNumber)}`:''}</div>`:''}
                    </td>
                    <td class="p-3">
                      <div class="flex items-center gap-2">
                        <span class="text-xs font-bold text-sari-lime-dark">${score}</span>
                      </div>
                      <div class="w-24 bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden mt-1">
                        <div class="bg-sari-lime h-full" style="width: 94%"></div>
                      </div>
                    </td>
                    <td class="p-3 text-right">
                      <div class="flex justify-end gap-1">
                        <button onclick="SuppliersModule.openDetail('${s.id}')" title="Consulter la fiche" class="p-1.5 rounded text-sari-blue"><i data-lucide="eye" class="w-4 h-4"></i></button>
                        <button onclick="SuppliersModule.open360('${s.id}')" title="Transactions & statistiques" class="p-1.5 rounded text-sari-lime-dark"><i data-lucide="chart-no-axes-combined" class="w-4 h-4"></i></button>
                        <button onclick="DocumentManager.open('supplier','${s.id}','${SariUtils.escapeHtml(s.name)}')" title="Documents GED" class="p-1.5 rounded text-sari-blue"><i data-lucide="paperclip" class="w-4 h-4"></i></button>
                        ${canWrite ? `
                          <button onclick="SuppliersModule.openModal('${s.id}')" title="Modifier" class="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-sari-blue">
                            <i data-lucide="pencil"></i>
                          </button>
                          <button onclick="SuppliersModule.deleteSupplier('${s.id}')" title="Supprimer" class="p-1.5 rounded hover:bg-red-100 dark:hover:bg-red-900/30 text-red-500">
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

      <!-- Modal Container for Add/Edit Supplier -->
      <div id="sup-modal-container"></div>
      <!-- Modal Container for Comparator -->
      <div id="sup-comparator-modal"></div>
    `;
  },

  supplierCountryCode(supplier){if(supplier.countryCode)return supplier.countryCode;const country=(this.state.countries||[]).find(item=>[item.name?.fr,item.name?.ar,item.name?.en,item.iso2,item.iso3].some(value=>String(value||'').toLowerCase()===String(supplier.country||'').toLowerCase()));return country?.iso3||(/alg[eé]rie/i.test(supplier.country||'')?'DZA':'');},
  countryOptions(){const used=new Set(this.state.suppliers.map(supplier=>this.supplierCountryCode(supplier)).filter(Boolean));return(this.state.countries||[]).filter(country=>country.isActive&&used.has(country.iso3)).sort((a,b)=>(a.name?.[i18n.currentLang]||a.name?.fr||'').localeCompare(b.name?.[i18n.currentLang]||b.name?.fr||'')).map(country=>`<option value="${country.iso3}" ${this.state.filterCountry===country.iso3?'selected':''}>${SariUtils.escapeHtml(country.name?.[i18n.currentLang]||country.name?.fr||country.iso3)}</option>`).join('');},
  getFilteredSuppliers() {
    return this.state.suppliers.filter(s => {
      if (this.state.filterType !== 'all' && s.type !== this.state.filterType) return false;
      if (this.state.filterCompanyType !== 'all' && s.companyType !== this.state.filterCompanyType) return false;
      if(this.state.filterCountry!=='all'&&this.supplierCountryCode(s)!==this.state.filterCountry)return false;
      if (!SariUtils.matchesAdvancedSearch(s,this.state.searchQuery,['referenceCode','name','country','certifications','nif','tradeRegisterNumber','taxArticle','address','contactPerson','email','phone','website','contactInfo','richDetails'])) return false;
      return true;
    });
  },

  handleSearch(val) {
    this.state.searchQuery = val;
    this.render();
  },

  handleTypeFilter(val) {
    this.state.filterType = val;
    this.render();
  },

  handleCompanyTypeFilter(val) {
    this.state.filterCompanyType = val;
    this.render();
  },
  handleCountryFilter(val){this.state.filterCountry=val;this.render();},

  async openModal(supplierId = null) {
    this.state.editingId = supplierId;
    const sup = supplierId ? await window.sariDB.getById('suppliers', supplierId) : {
      name: '',
      country: 'Algérie',
      type: 'local',
      nif: '',
      tradeRegisterNumber: '',
      taxArticle: '',
      address: '',
      contactPerson: '',
      email: '',
      phone: '',
      website: '',
      contactInfo: '',
      currency: 'DZD',
      incoterms: 'EXW',
      certifications: 'CE 0123, ISO 13485',
      notes: ''
    };

    const modalEl = document.getElementById('sup-modal-container');
    if (!modalEl) return;

    modalEl.innerHTML = `
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4 sari-modal-backdrop">
        <div class="sari-tile w-full max-w-5xl max-h-[94vh] overflow-y-auto bg-white dark:bg-slate-900 p-6 shadow-2xl relative">
          <div class="flex justify-between items-center border-b pb-3 mb-4">
            <h3 class="font-bold text-lg text-slate-900 dark:text-white">
              ${supplierId ? 'Modifier le Fournisseur' : 'Nouveau Fournisseur Médical'}
            </h3>
            <button onclick="SuppliersModule.closeModal()" class="text-slate-400 hover:text-slate-600">
              <i data-lucide="x"></i>
            </button>
          </div>

          <form onsubmit="SuppliersModule.saveSupplier(event)" class="space-y-4 text-sm">
            <div class="grid md:grid-cols-2 gap-3"><label class="doc-label">ID technique (immuable)<input value="${sup.numericId||i18n.t('assignedToRecord','Attribué à l’enregistrement')}" readonly class="doc-input bg-slate-100"></label><label class="doc-label">Ordre / séquence métier<input id="sup-order" type="number" min="1" value="${sup.order||this.state.suppliers.length+1}" class="doc-input"></label></div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Nom du Fournisseur / Société *</label>
                <input type="text" id="sup-name" required value="${sup.name}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Pays d'Origine *</label>
                ${ManagedAutocomplete.html({id:'sup-country',items:(this.state.countries||[]).filter(c=>c.isActive),selected:sup.countryCode||'',valueFor:c=>c.iso3,labelFor:c=>(c.name?.[i18n.currentLang]||c.name?.fr)+' • '+c.currency,className:'w-full px-3 py-2 border rounded bg-white dark:bg-slate-800'})}
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Type de Fournisseur</label>
                ${ManagedAutocomplete.html({id:'sup-type',items:(this.state.supplierTypes||[]).filter(x=>x.isActive),selected:sup.type||'',valueFor:x=>x.id,labelFor:x=>x.name?.[i18n.currentLang]||x.name?.fr,className:'w-full px-3 py-2 border rounded bg-white dark:bg-slate-800'})}
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Type d’entreprise</label>
                ${ManagedAutocomplete.html({id:'sup-company-type',items:(this.state.companyTypes||[]).filter(x=>x.isActive),selected:sup.companyType||'',valueFor:x=>x.id,labelFor:x=>x.name?.[i18n.currentLang]||x.name?.fr,className:'w-full px-3 py-2 border rounded bg-white dark:bg-slate-800'})}
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Devise Utilisée</label>
                <select id="sup-currency" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800">
                  <option value="DZD" ${sup.currency === 'DZD' ? 'selected' : ''}>Dinar Algérien (DZD)</option>
                  <option value="EUR" ${sup.currency === 'EUR' ? 'selected' : ''}>Euro (€)</option>
                  <option value="USD" ${sup.currency === 'USD' ? 'selected' : ''}>Dollar Américain ($)</option>
                  <option value="CNY" ${sup.currency === 'CNY' ? 'selected' : ''}>Yuan Chinois (¥)</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Incoterms Habituel</label>
                <select id="sup-incoterm" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800">
                  ${SARI_CONFIG.INCOTERMS.map(i => `
                    <option value="${i.code}" ${sup.incoterms === i.code ? 'selected' : ''}>${i.code} - ${i.name}</option>
                  `).join('')}
                </select>
              </div>
            </div>

            <div>
              <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Certifications Médicales (ISO / CE / Homologation)</label>
              <input type="text" id="sup-cert" value="${sup.certifications || ''}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" />
            </div>

            <div class="p-3 border border-dashed border-sari-blue/40 bg-sari-blue/5 rounded-xl space-y-3">
              <h4 class="font-extrabold text-xs uppercase tracking-wide text-sari-blue flex items-center gap-1"><i data-lucide="landmark" class="w-4 h-4"></i>Fiscalité (NIF / RC / Article Imposition)</h4>
              <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">NIF</label>
                  <input type="text" id="sup-nif" value="${SariUtils.escapeHtml(sup.nif||'')}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" placeholder="000000000000000" />
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">N° RC (registre de commerce)</label>
                  <input type="text" id="sup-rc" value="${SariUtils.escapeHtml(sup.tradeRegisterNumber||sup.rcNumber||'')}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" placeholder="16/00-0000000B00" />
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Article d'imposition</label>
                  <input type="text" id="sup-tax-article" value="${SariUtils.escapeHtml(sup.taxArticle||'')}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" />
                </div>
              </div>
            </div>

            <div class="p-3 border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50/60 dark:bg-slate-800/40 rounded-xl space-y-3">
              <h4 class="font-extrabold text-xs uppercase tracking-wide text-slate-600 dark:text-slate-300 flex items-center gap-1"><i data-lucide="map-pin" class="w-4 h-4"></i>Coordonnées</h4>
              <div>
                <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Adresse</label>
                <input type="text" id="sup-address" value="${SariUtils.escapeHtml(sup.address||'')}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" placeholder="Adresse complète (rue, ville, wilaya…)" />
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Personne de contact</label>
                  <input type="text" id="sup-contact-person" value="${SariUtils.escapeHtml(sup.contactPerson||'')}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" />
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Téléphone</label>
                  <input type="tel" id="sup-phone" value="${SariUtils.escapeHtml(sup.phone||'')}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" placeholder="05 / 06 / 07 …" />
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Email</label>
                  <input type="email" id="sup-email" value="${SariUtils.escapeHtml(sup.email||'')}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" placeholder="contact@fournisseur.dz" />
                </div>
                <div>
                  <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Site web</label>
                  <input type="text" id="sup-website" value="${SariUtils.escapeHtml(sup.website||'')}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" placeholder="https://www.fournisseur.dz" />
                </div>
              </div>
            </div>

            <div>
              <label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Autres coordonnées (texte libre)</label>
              <input type="text" id="sup-contact" value="${sup.contactInfo || ''}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800" />
            </div>

            <div><label class="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">${i18n.t('notes','Notes')}</label><textarea id="sup-notes" class="doc-input min-h-24" placeholder="Notes libres sur le fournisseur…">${SariUtils.escapeHtml(sup.notes||'')}</textarea></div>
            <div class="grid md:grid-cols-[180px_1fr] gap-4">${ImageDropzone.html('sup-logo',sup.logo||'','Logo fournisseur')}${RichTextEditor.html('sup-rich-details',sup.richDetails||'','Informations détaillées / certifications / conditions')}</div>
            <div class="flex justify-end gap-2 pt-4 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onclick="SuppliersModule.closeModal()" class="sari-btn px-4 py-2 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white">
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

  closeModal() {
    const modalEl = document.getElementById('sup-modal-container');
    if (modalEl) modalEl.innerHTML = '';
    this.state.editingId = null;
  },

  async saveSupplier(e) {
    if (!auth.can('suppliers', this.state.editingId ? 'edit' : 'create')) return window.app.showToast('Action non autorisée', 'error');
    e.preventDefault();
    const id = this.state.editingId || `sup-${Date.now()}`;
    const original = this.state.editingId ? await sariDB.getById('suppliers', id) : {};
    const typeInput=document.getElementById('sup-type').value.trim();const typeRecord=this.state.supplierTypes.find(x=>x.id===typeInput||[x.name?.fr,x.name?.ar,x.name?.en].includes(typeInput));if(!typeRecord)return app.showToast('Sélectionnez un type fournisseur configuré.','error');const supplierType=typeRecord.id;const subType=typeRecord.code;
    const countryInput=document.getElementById('sup-country').value.trim().toUpperCase();const countryRecord=this.state.countries.find(c=>c.iso3===countryInput||c.iso2===countryInput||[c.name?.fr,c.name?.ar,c.name?.en].includes(document.getElementById('sup-country').value.trim()));if(!countryRecord)return app.showToast('Sélectionnez un pays configuré.','error');
    const payload = {
      ...original,
      id,
      referenceCode: original.referenceCode || await ReferenceCodeManager.generate('FOU', { subType }),
      order: Number(document.getElementById('sup-order').value),
      name: document.getElementById('sup-name').value.trim(),
      countryCode: countryRecord.iso3,
      country: countryRecord.name?.fr || countryRecord.iso3,
      type: supplierType,
      companyType: (()=>{const v=document.getElementById('sup-company-type')?.value.trim()||'';const rec=(this.state.companyTypes||[]).find(x=>x.id===v||[x.name?.fr,x.name?.ar,x.name?.en].includes(v));return rec?rec.id:'';})(),
      currency: document.getElementById('sup-currency').value,
      incoterms: document.getElementById('sup-incoterm').value,
      certifications: document.getElementById('sup-cert').value.trim(),
      nif: document.getElementById('sup-nif')?.value.trim()||'',
      tradeRegisterNumber: document.getElementById('sup-rc')?.value.trim()||'',
      taxArticle: document.getElementById('sup-tax-article')?.value.trim()||'',
      address: document.getElementById('sup-address')?.value.trim()||'',
      contactPerson: document.getElementById('sup-contact-person')?.value.trim()||'',
      email: document.getElementById('sup-email')?.value.trim()||'',
      phone: document.getElementById('sup-phone')?.value.trim()||'',
      website: document.getElementById('sup-website')?.value.trim()||'',
      contactInfo: document.getElementById('sup-contact').value.trim(),
      notes: document.getElementById('sup-notes').value.trim(),
      logo: ImageDropzone.value('sup-logo',original.logo||''),
      richDetails: RichTextEditor.value('sup-rich-details')
    };

    await window.syncController.enqueueMutation('suppliers', 'save', payload);
    this.closeModal();
    window.app.showToast(i18n.t('savedSuccessfully'), 'success');
    await this.render();
  },

  async openDetail(id){return Partner360.open('supplier',id);},async open360(id){return Partner360.open('supplier',id);},

  async batchAction(action) {
     const ids = BatchSelect.ids('suppliers');
     if (!ids.length) return;
     if (action === 'export') return BatchSelect.exportCsv('sari-fournisseurs-selection.csv', this.state.suppliers.filter(r => ids.includes(r.id)));
     if (action === 'delete') {
       if (!auth.can('suppliers','delete')) return window.app.showToast('Action non autorisée', 'error');
       if (!await BatchSelect.confirmDelete(ids.length)) return;
       let done = 0;
       for (const id of ids) { await window.syncController.enqueueMutation('suppliers', 'delete', { id }); done++; }
       BatchSelect.clear('suppliers');
       window.app.showToast(`${done} fournisseur(s) supprimé(s).`, 'info');
       await this.render();
     }
   },
   async deleteSupplier(id) {
    if (!auth.can('suppliers','delete')) return window.app.showToast('Action non autorisée', 'error');
    if (!await DialogManager.confirm('Supprimer ce fournisseur médical ?')) return;
    await window.syncController.enqueueMutation('suppliers', 'delete', { id });
    window.app.showToast(i18n.t('deletedSuccessfully'), 'info');
    await this.render();
  },

  exportCSV() {
    SariUtils.exportToCSV(this.state.suppliers, 'sari-systeme-fournisseurs.csv');
  },

  /**
   * Sourcing Comparison Calculator: Local vs. Import
   */
  openComparatorModal() {
    const modalEl = document.getElementById('sup-comparator-modal');
    if (!modalEl) return;

    modalEl.innerHTML = `
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4 sari-modal-backdrop">
        <div class="sari-tile w-full max-w-4xl bg-white dark:bg-slate-900 p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
          <div class="flex justify-between items-center border-b pb-3 mb-4">
            <div>
              <span class="text-xs font-bold text-sari-blue uppercase">Outil d'Aide à la Décision SARI</span>
              <h3 class="font-extrabold text-lg text-slate-900 dark:text-white">
                ${i18n.t('supplierCostComparatorTitle','Comparateur de Coût d’Achat : Sourcing Local (Algérie) vs. Importation (International)')}
              </h3>
            </div>
            <button onclick="SuppliersModule.closeComparatorModal()" class="text-slate-400 hover:text-slate-600">
              <i data-lucide="x"></i>
            </button>
          </div>

          <p class="text-xs text-slate-600 dark:text-slate-300 mb-4">
            Comparez en temps réel l'achat d'un dispositif médical auprès d'un grossiste algérien (DZD) par rapport à une importation (FOB/CIF) avec devises, fret, assurance et droits de douane.
          </p>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
            <!-- Left: Local Algerian Sourcing (DZD) -->
            <div class="sari-tile p-4 border-2 border-sari-lime">
              <div class="flex items-center gap-2 mb-3">
                <span class="w-6 h-6 rounded bg-sari-lime/20 text-sari-lime-dark flex items-center justify-center font-bold text-xs">1</span>
                <h4 class="font-bold text-sm text-slate-900 dark:text-white">Option A: Sourcing Local Algérie (DZD)</h4>
              </div>
              <div class="space-y-3 text-xs">
                <div>
                  <label class="block font-bold text-slate-600 dark:text-slate-300 mb-1">Prix Achat Unitaire en Dinars (DA)</label>
                  <input type="number" id="cmp-local-price" value="135000" oninput="SuppliersModule.updateComparator()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech font-bold" />
                </div>
                <div>
                  <label class="block font-bold text-slate-600 dark:text-slate-300 mb-1">Délai Livraison Estimé (Jours)</label>
                  <input type="number" id="cmp-local-days" value="5" oninput="SuppliersModule.updateComparator()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
                </div>
                <div>
                  <label class="block font-bold text-slate-600 dark:text-slate-300 mb-1">Frais de Transport Local (DA)</label>
                  <input type="number" id="cmp-local-freight" value="8000" oninput="SuppliersModule.updateComparator()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
                </div>
              </div>
            </div>

            <!-- Right: International Import Sourcing -->
            <div class="sari-tile p-4 border-2 border-sari-blue">
              <div class="flex items-center gap-2 mb-3">
                <span class="w-6 h-6 rounded bg-sari-blue/10 text-sari-blue flex items-center justify-center font-bold text-xs">2</span>
                <h4 class="font-bold text-sm text-slate-900 dark:text-white">Option B: Importation International (EUR/USD)</h4>
              </div>
              <div class="space-y-3 text-xs">
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="block font-bold text-slate-600 dark:text-slate-300 mb-1">Devise & Cours (DA)</label>
                    <select id="cmp-import-currency" onchange="SuppliersModule.updateComparator()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-bold">
                      <option value="145.50">EUR (€) - 145.50 DA</option>
                      <option value="134.20" selected>USD ($) - 134.20 DA</option>
                      <option value="18.60">CNY (¥) - 18.60 DA</option>
                    </select>
                  </div>
                  <div>
                    <label class="block font-bold text-slate-600 dark:text-slate-300 mb-1">Prix Devise (Unit)</label>
                    <input type="number" id="cmp-import-price" value="780" oninput="SuppliersModule.updateComparator()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech font-bold" />
                  </div>
                </div>
                <div class="grid grid-cols-3 gap-2">
                  <div>
                    <label class="block font-bold text-slate-600 dark:text-slate-300 mb-1">Fret Maritime/Aérien (DA)</label>
                    <input type="number" id="cmp-import-freight" value="12000" oninput="SuppliersModule.updateComparator()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
                  </div>
                  <div>
                    <label class="block font-bold text-slate-600 dark:text-slate-300 mb-1">Assurance (DA)</label>
                    <input type="number" id="cmp-import-ins" value="3000" oninput="SuppliersModule.updateComparator()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
                  </div>
                  <div>
                    <label class="block font-bold text-slate-600 dark:text-slate-300 mb-1">Douanes & Port (DA)</label>
                    <input type="number" id="cmp-import-customs" value="15000" oninput="SuppliersModule.updateComparator()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
                  </div>
                </div>
                <div>
                  <label class="block font-bold text-slate-600 dark:text-slate-300 mb-1">Délai Livraison Estimé (Jours)</label>
                  <input type="number" id="cmp-import-days" value="35" oninput="SuppliersModule.updateComparator()" class="w-full px-3 py-2 border rounded bg-white dark:bg-slate-800 font-mono-tech" />
                </div>
              </div>
            </div>
          </div>

          <!-- Comparison Results Panel -->
          <div id="comparator-results-box" class="mt-6 p-5 bg-slate-50 dark:bg-slate-800 rounded border border-slate-300 dark:border-slate-700"></div>

          <div class="mt-4 flex justify-end">
            <button onclick="SuppliersModule.closeComparatorModal()" class="sari-btn px-4 py-2 bg-sari-blue text-white font-bold">
              Fermer
            </button>
          </div>
        </div>
      </div>
    `;

    this.updateComparator();
  },

  closeComparatorModal() {
    const modalEl = document.getElementById('sup-comparator-modal');
    if (modalEl) modalEl.innerHTML = '';
  },

  updateComparator() {
    const box = document.getElementById('comparator-results-box');
    if (!box) return;

    // Option A: Local
    const localPrice = Number(document.getElementById('cmp-local-price').value) || 0;
    const localDays = Number(document.getElementById('cmp-local-days').value) || 0;
    const localFreight = Number(document.getElementById('cmp-local-freight').value) || 0;
    const totalLocalDZD = localPrice + localFreight;

    // Option B: Import
    const rate = Number(document.getElementById('cmp-import-currency').value) || 134.20;
    const impPrice = Number(document.getElementById('cmp-import-price').value) || 0;
    const impDays = Number(document.getElementById('cmp-import-days').value) || 0;
    const impFreight = Number(document.getElementById('cmp-import-freight').value) || 0;
    const impIns = Number(document.getElementById('cmp-import-ins').value) || 0;
    const impCustoms = Number(document.getElementById('cmp-import-customs').value) || 0;

    const purchaseInDZD = Math.round(impPrice * rate);
    const totalImportDZD = purchaseInDZD + impFreight + impIns + impCustoms;

    const diffDZD = Math.abs(totalLocalDZD - totalImportDZD);
    const winner = totalImportDZD < totalLocalDZD ? 'import' : 'local';

    box.innerHTML = `
      <div class="grid grid-cols-1 md:grid-cols-3 gap-4 text-center">
        <div class="p-3 bg-white dark:bg-slate-900 rounded border">
          <p class="text-xs text-slate-500 font-bold uppercase">Coût Revient Local</p>
          <h4 class="text-xl font-extrabold font-mono-tech text-slate-900 dark:text-white mt-1">${i18n.formatCurrency(totalLocalDZD)}</h4>
          <p class="text-[11px] text-slate-500 mt-1">Délai: ${localDays} jours • Disponible immédiatement</p>
        </div>

        <div class="p-3 bg-white dark:bg-slate-900 rounded border">
          <p class="text-xs text-slate-500 font-bold uppercase">Coût Revient Importation</p>
          <h4 class="text-xl font-extrabold font-mono-tech text-sari-blue mt-1">${i18n.formatCurrency(totalImportDZD)}</h4>
          <p class="text-[11px] text-slate-500 mt-1">Achat (${i18n.formatCurrency(purchaseInDZD)}) + Douane/Fret • Délai: ${impDays} jours</p>
        </div>

        <div class="p-3 ${winner === 'import' ? 'bg-sari-blue/10 border-sari-blue text-sari-blue' : 'bg-sari-lime/20 border-sari-lime-dark text-slate-900 dark:text-white'} rounded border-2 flex flex-col items-center justify-center">
          <p class="text-xs font-bold uppercase tracking-wider">RECOMMANDATION SARI</p>
          <h4 class="text-lg font-extrabold mt-1">
            ${winner === 'import' ? 'IMPORTATION AVANTAGEUSE' : 'SOURCING LOCAL AVANTAGEUX'}
          </h4>
          <p class="text-xs font-semibold mt-1">
            Économie de ${i18n.formatCurrency(diffDZD)} par unité !
          </p>
        </div>
      </div>
    `;
  }
};

if (typeof window !== 'undefined') {
  window.SuppliersModule = SuppliersModule;
}

export {};
