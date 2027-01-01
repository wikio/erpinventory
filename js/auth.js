/**
 * SARI Système authentication and role-based access control.
 * Identity and role are issued by the server; the browser cannot select its own role.
 */
class AuthController {
  constructor() {
    this.currentUser = null;
    this.currentRole = null;
    this.captchaId = null;
    this.permissions = [];
    this.employee = null;
  }

  async loadLoginBranding(){window.app?.applyCachedBranding?.();try{await window.sariDB?.init();const settings=await window.sariDB?.getById('settings','app-settings');if(settings)window.app?.applyBranding?.(settings);}catch(error){console.warn('[Auth] Login branding unavailable',error);}}
  async loadPublicAuthSettings(){try{await this.fetchWithTimeout('/api/auth/public-settings',{cache:'no-store'},5000);document.getElementById('auth-demo-accounts')?.remove();}catch(_){document.getElementById('auth-demo-accounts')?.remove();}}
  async forgotPassword(){const values=await DialogManager.form(i18n.t('passwordResetRequestTitle','Demande de réinitialisation'),[{name:'identifier',label:i18n.t('loginUsernameOrEmail','Identifiant ou email'),required:true}],{message:i18n.t('passwordResetRequestMessage','La demande sera placée dans la file Administrateur. Aucun mot de passe ne sera modifié automatiquement.'),confirmText:i18n.t('sendResetRequest','Envoyer la demande')});if(!values)return;const response=await fetch('/api/auth/password-reset-requests',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)}),result=await response.json();this.setLoginError(response.ok?i18n.t('passwordResetSaved','Demande enregistrée. Un Administrateur doit maintenant la traiter.'):result.error||i18n.t('passwordResetFailed','Demande impossible.'));}
  async handleActionToken(){const params=new URLSearchParams(location.search),token=params.get('reset')||params.get('activation');if(!token)return;const validation=await fetch('/api/auth/token/validate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})}).then(response=>response.json()).catch(()=>({valid:false}));if(!validation.valid){this.showLogin(i18n.t('tokenLinkInvalid','Le lien d’activation/réinitialisation est invalide ou expiré.'));return;}const values=await DialogManager.form(i18n.t(validation.purpose==='activation'?'activateAccount':'resetPasswordTitle',validation.purpose==='activation'?'Activer le compte':'Réinitialiser le mot de passe'),[{name:'password',label:i18n.t('newPassword','Nouveau mot de passe'),type:'password',required:true},{name:'confirmation',label:i18n.t('confirmPassword','Confirmer le mot de passe'),type:'password',required:true}],{confirmText:i18n.t('saveWord','Enregistrer')});if(!values)return;if(values.password!==values.confirmation||values.password.length<10){this.showLogin(i18n.t('tokenPasswordsInvalid','Les mots de passe doivent être identiques et contenir au moins 10 caractères.'));return;}const response=await fetch('/api/auth/token/consume',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,password:values.password})}),result=await response.json();history.replaceState({},'',location.pathname);this.showLogin(response.ok?i18n.t('tokenPasswordSaved','Mot de passe enregistré. Vous pouvez vous connecter.'):result.error||i18n.t('tokenLinkInvalidShort','Lien invalide.'));}

  // The hint is only a display optimisation: it lets the shell hide the login
  // gate instantly on refresh/reopen while the real HttpOnly session is still
  // verified server-side via /api/auth/me. It never grants access by itself.
  hasSessionHint() {
    try {
      return sessionStorage.getItem('sari_authenticated_hint') === 'true' || localStorage.getItem('sari_authenticated_hint') === 'true';
    } catch (_) { return false; }
  }

  setSessionHint() {
    try { sessionStorage.setItem('sari_authenticated_hint', 'true'); } catch (_) {}
    try { localStorage.setItem('sari_authenticated_hint', 'true'); } catch (_) {}
  }

  clearSessionHint() {
    try { sessionStorage.removeItem('sari_authenticated_hint'); } catch (_) {}
    try { localStorage.removeItem('sari_authenticated_hint'); } catch (_) {}
  }

  async fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  // Verifies the HttpOnly session cookie. A restarting/busy server answers
  // with connection errors rather than an HTTP status, so only thrown
  // network errors are retried; any HTTP response is definitive.
  async fetchSessionUser() {
    const retryDelays = [0, 1000, 2000, 4000];
    let networkError = null;
    for (let attempt = 0; attempt < retryDelays.length; attempt += 1) {
      if (retryDelays[attempt]) await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt]));
      try {
        const response = await this.fetchWithTimeout('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' }, 8000);
        if (!response.ok) return { ok: false, status: response.status };
        const data = await response.json().catch(() => null);
        if (!data?.user) throw new Error('Réponse de session illisible');
        return { ok: true, user: data.user };
      } catch (error) {
        networkError = error;
        console.warn('[SARI Auth] Vérification de session impossible, nouvel essai…', { attempt: attempt + 1, message: error?.message || String(error) });
      }
    }
    return { ok: false, networkError };
  }

  async init() {
    const startedAt = performance.now();
    console.groupCollapsed('[SARI Auth] Initialisation');
    console.info('[SARI Auth] Démarrage', { online: navigator.onLine, visibility: document.visibilityState });
    this.setupProfileMenu();
    // Start CAPTCHA immediately. Branding/IndexedDB must never delay the first
    // challenge shown on a fresh login screen.
    const captchaPromise = this.refreshCaptcha('initial-load');
    // Decide what the shell shows BEFORE awaiting branding, public settings
    // or the network: a returning user must never see the login form while
    // his still-valid session is being verified after a refresh.
    const hasActionToken = /[?&](reset|activation)=/.test(location.search);
    const sessionHint = !hasActionToken && this.hasSessionHint();
    console.info('[SARI Auth] Indice de session', { present: sessionHint });
    if (sessionHint) { this.hideLogin(); window.app?.showBootLoader?.('session-verification'); }
    else if (!hasActionToken) this.showLogin();
    // Session verification runs concurrently with branding/public settings so
    // a slow IndexedDB open or a busy server cannot block the login decision.
    const sessionPromise = this.fetchSessionUser();
    try {
      await this.loadLoginBranding();
      await this.loadPublicAuthSettings();
      await this.handleActionToken();
      const sessionStarted = performance.now();
      const session = await sessionPromise;
      console.info('[SARI Auth] Vérification /api/auth/me', { ok: session.ok, status: session.status || 0, durationMs: Math.round(performance.now() - sessionStarted) });
      if (!session.ok) {
        if (session.networkError) {
          // Server unreachable (e.g. restarting): keep the hint so the next
          // reload goes straight to the boot loader, and say so explicitly.
          window.app?.hideBootLoader?.('session-unreachable');
          this.showLogin(i18n.t('loginServerUnreachable','Le serveur est injoignable ou en cours de redémarrage. Vérifiez qu’il est bien démarré, puis réessayez.'));
        } else {
          this.clearSessionHint();
          window.app?.hideBootLoader?.('anonymous-session');
          this.showLogin();
        }
        await captchaPromise;
        console.info('[SARI Auth] Formulaire anonyme prêt', { captchaReady: Boolean(this.captchaId), durationMs: Math.round(performance.now() - startedAt) });
        return false;
      }
      this.setAuthenticatedUser(session.user);
      this.setSessionHint();
      console.info('[SARI Auth] Session authentifiée', { role: session.user?.role, durationMs: Math.round(performance.now() - startedAt) });
      // The app controller hides the gate only after the offline database is ready.
      return true;
    } catch (error) {
      console.error('[SARI Auth] Session initialization failed:', error);
      this.clearSessionHint();
      window.app?.hideBootLoader?.('session-error');
      this.showLogin(`${i18n.t('loginInitFailed','Initialisation de la session impossible : ')}${error?.message || i18n.t('unknownErrorWord','erreur inconnue')}.`);
      await captchaPromise;
      return false;
    } finally {
      console.groupEnd();
    }
  }

  setAuthenticatedUser(user) {
    this.currentUser = user;
    this.currentRole = user.role;
    localStorage.removeItem('sari_role'); // Remove legacy client-controlled role value.
    this.applyRole();
  }

  getRole() {
    return SARI_CONFIG.USER_ROLES[this.currentRole] || SARI_CONFIG.USER_ROLES.readonly;
  }

  async refreshCaptcha(source='manual') {
    const refreshButton = document.getElementById('captcha-refresh'),startedAt=performance.now();
    if (refreshButton) refreshButton.disabled = true;
    console.info('[SARI Auth] CAPTCHA demandé', {source});
    try {
      const response = await this.fetchWithTimeout('/api/auth/captcha', { cache:'no-store', credentials:'same-origin' }, 8000);
      if (!response.ok) { const error=new Error(`CAPTCHA HTTP ${response.status}`);error.status=response.status;throw error; }
      const data = await response.json();
      if(!data.id||!data.prompt)throw new Error('Réponse CAPTCHA incomplète');
      this.captchaId = data.id;
      this.drawCaptcha(data.prompt);
      const answer = document.getElementById('captcha-answer');
      if (answer) answer.value = '';
      this.setLoginError();
      console.info('[SARI Auth] CAPTCHA affiché', {source,durationMs:Math.round(performance.now()-startedAt),canvasReady:Boolean(document.getElementById('captcha-canvas'))});
      return true;
    } catch (error) {
      this.captchaId=null;
      console.error('[SARI Auth] Échec CAPTCHA', {source,durationMs:Math.round(performance.now()-startedAt),status:error?.status||0,message:error?.message||String(error)});
      this.setLoginError(i18n.t('loginCaptchaLoadError','Impossible de charger le CAPTCHA. Réessayez.'));
      return false;
    } finally {
      if (refreshButton) refreshButton.disabled = false;
    }
  }

  drawCaptcha(prompt) {
    const canvas = document.getElementById('captcha-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, '#e6f7fb');
    gradient.addColorStop(1, '#f3f8d2');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 8; i += 1) {
      ctx.strokeStyle = `rgba(${Math.floor(Math.random() * 80)}, 130, 160, .25)`;
      ctx.beginPath();
      ctx.moveTo(Math.random() * width, Math.random() * height);
      ctx.lineTo(Math.random() * width, Math.random() * height);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate((Math.random() - 0.5) * 0.06);
    ctx.font = '700 24px IBM Plex Mono, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#075f78';
    ctx.fillText(prompt, 0, 1);
    ctx.restore();
    canvas.setAttribute('aria-label', `${i18n.t('captchaQuestionLabel','Question CAPTCHA :')} ${prompt}`);
  }

  showLogin(message = '') {
    const gate = document.getElementById('sari-auth-gate');
    if (gate) gate.classList.remove('hidden');
    document.body.classList.add('auth-locked');
    this.setLoginError(message);
    setTimeout(() => document.getElementById('login-username')?.focus(), 50);
  }

  hideLogin() {
    const gate = document.getElementById('sari-auth-gate');
    if (gate) gate.classList.add('hidden');
    document.body.classList.remove('auth-locked');
  }

  setLoginError(message = '') {
    const error = document.getElementById('login-error');
    if (!error) return;
    error.textContent = message;
    error.classList.toggle('hidden', !message);
  }

  togglePassword() {
    const input = document.getElementById('login-password');
    const icon = document.getElementById('password-toggle-icon');
    if (!input) return;
    input.type = input.type === 'password' ? 'text' : 'password';
    if (icon) icon.setAttribute('data-lucide', input.type === 'password' ? 'eye' : 'eye-off');
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  async login(event) {
    event.preventDefault();
    const button = document.getElementById('login-submit');
    const username = document.getElementById('login-username')?.value || '';
    const password = document.getElementById('login-password')?.value || '';
    const captchaAnswer = document.getElementById('captcha-answer')?.value || '';
    this.setLoginError();
    if (!username || !password || !captchaAnswer) {
      this.setLoginError(i18n.t('loginFillAllFields','Veuillez remplir tous les champs et résoudre le CAPTCHA.'));
      return;
    }

    if (button) {
      button.disabled = true;
      button.innerHTML = '<span class="auth-spinner"></span> ' + i18n.t('loginSubmitting','Connexion sécurisée…');
    }
    const loginStarted=performance.now();
    console.info('[SARI Auth] Connexion envoyée', {captchaReady:Boolean(this.captchaId)});
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, captchaId: this.captchaId, captchaAnswer })
      });
      const data = await response.json();
      console.info('[SARI Auth] Réponse de connexion', {status:response.status,durationMs:Math.round(performance.now()-loginStarted),code:data.code||''});
      if (!response.ok) {
        this.setLoginError(data.error || i18n.t('loginFailed','La connexion a échoué.'));
        await this.refreshCaptcha('login-rejected');
        return;
      }
      this.setAuthenticatedUser(data.user);
      this.setSessionHint();
      document.body.classList.add('auth-transitioning');
      this.hideLogin();
      const ready = await window.app?.continueAfterAuthentication();
      document.body.classList.remove('auth-transitioning');
      if (ready === false) return;
    } catch (error) {
      console.error('[Auth] Login finalization failed:', error);
      this.clearSessionHint();
      window.app?.hideBootLoader?.();
      this.showLogin(`${i18n.t('loginFinalizeFailed','La connexion n’a pas pu être finalisée : ')}${error?.message || i18n.t('unknownErrorWord','erreur inconnue')}.`);
      await this.refreshCaptcha();
    } finally {
      if (button) {
        button.disabled = false;
        button.innerHTML = '<i data-lucide="log-in" class="w-4 h-4"></i> ' + i18n.t('loginSubmit','Se connecter');
        if (typeof lucide !== 'undefined') lucide.createIcons();
      }
    }
  }

  setupProfileMenu(){if(this.profileMenuBound)return;this.profileMenuBound=true;document.addEventListener('click',event=>{const wrap=document.getElementById('sari-profile-menu-wrap'),menu=document.getElementById('sari-profile-menu');if(wrap&&!wrap.contains(event.target)&&!(menu&&menu.contains(event.target)))this.closeProfileMenu();});document.addEventListener('keydown',event=>{if(event.key==='Escape')this.closeProfileMenu();});}
  toggleProfileMenu(event){event?.preventDefault?.();event?.stopPropagation?.();const menu=document.getElementById('sari-profile-menu'),trigger=document.getElementById('sari-profile-menu-trigger');if(!menu||!trigger)return;const opening=menu.classList.contains('hidden');if(opening){window.app?.positionFixedMenu?window.app.positionFixedMenu(menu,trigger):menu.classList.remove('hidden');}else menu.classList.add('hidden');trigger.setAttribute('aria-expanded',String(opening));if(opening){window.addEventListener('resize',()=>this.closeProfileMenu(),{once:true});setTimeout(()=>menu.querySelector('button')?.focus(),0);}}
  closeProfileMenu(){document.getElementById('sari-profile-menu')?.classList.add('hidden');document.getElementById('sari-profile-menu-trigger')?.setAttribute('aria-expanded','false');}

  async logout() {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
      // Audit M6: drop cached authenticated API responses so nothing remains
      // readable in this browser profile after signing out (shared workstations).
      try {
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.filter((key) => key.startsWith('sari-api-')).map((key) => caches.delete(key)));
        }
      } catch (_) { /* cache purge is best-effort */ }
    } finally {
      this.currentUser = null;
      this.currentRole = null;
      this.clearSessionHint();
      window.location.hash = '';
      window.location.reload();
    }
  }

  async openProfileView(){
    if(!this.currentUser||!window.sariDB)return;
    const profile=this.userProfile||await sariDB.getById('userProfiles',this.currentUser.id)||{},employee=this.employee||{},root=document.getElementById('sari-modal-root'),photo=profile.photo||employee.photo||'',displayName=profile.displayName||this.currentUser.name||this.currentUser.username;
    root.innerHTML=`<div class="fixed inset-0 z-[110] sari-modal-backdrop grid place-items-center p-3"><article class="profile-consultation w-full max-w-4xl max-h-[94vh] overflow-y-auto"><header><div class="flex items-center gap-4"><div class="profile-consultation-avatar">${photo?`<img src="${SariUtils.escapeHtml(photo)}" alt="">`:'<i data-lucide="user-round"></i>'}</div><div><span class="sari-badge bg-white/15 text-white">${i18n.t('myProfile','Mon profil')}</span><h2>${SariUtils.escapeHtml(displayName)}</h2><p>@${SariUtils.escapeHtml(this.currentUser.username)} • ${SariUtils.escapeHtml(i18n.getRoleName(this.currentRole))}</p></div></div><button onclick="app.closeModalRoot()"><i data-lucide="x"></i></button></header><div class="profile-consultation-body"><section class="profile-info-grid"><div><small>${i18n.t('username','Identifiant')}</small><b>@${SariUtils.escapeHtml(this.currentUser.username)}</b></div><div><small>${i18n.t('role','Rôle')}</small><b>${SariUtils.escapeHtml(i18n.getRoleName(this.currentRole))}</b></div><div><small>${i18n.t('email','Email')}</small><b>${SariUtils.escapeHtml(profile.email||employee.email||this.currentUser.email||'—')}</b></div><div><small>${i18n.t('phone','Téléphone')}</small><b>${SariUtils.escapeHtml(profile.phone||employee.phone||'—')}</b></div><div><small>${i18n.t('address','Adresse')}</small><b>${SariUtils.escapeHtml(profile.address||employee.postalAddress||'—')}</b></div><div><small>${i18n.t('employeeReference','Référence employé')}</small><b>${SariUtils.escapeHtml(employee.referenceCode||employee.id||i18n.t('noLinkedEmployee','Aucun dossier employé lié'))}</b></div>${employee.position?`<div><small>${i18n.t('position','Poste')}</small><b>${SariUtils.escapeHtml(employee.position)}</b></div>`:''}${employee.department?`<div><small>${i18n.t('department','Département')}</small><b>${SariUtils.escapeHtml(employee.department)}</b></div>`:''}</section><footer class="flex flex-wrap justify-end gap-2 mt-5 pt-4 border-t"><button onclick="app.closeModalRoot();app.navigate('portal')" class="sari-btn px-4 bg-slate-800 text-white"><i data-lucide="contact-round"></i>${i18n.t('openPersonalSpace','Ouvrir l’espace personnel')}</button><button onclick="app.closeModalRoot();auth.openProfileEditor()" class="sari-btn px-4 bg-sari-lime text-slate-900"><i data-lucide="pencil"></i>${i18n.t('editMyProfile','Modifier mon profil')}</button><button onclick="app.closeModalRoot();auth.openPasswordUpdate()" class="sari-btn px-4 bg-sari-blue text-white"><i data-lucide="lock-keyhole"></i>${i18n.t('updatePassword','Mettre à jour le mot de passe')}</button></footer></div></article></div>`;
    window.SariIcons?.hydrate();
  }

  async openProfileEditor(){
    if(!this.currentUser||!window.sariDB)return;
    const profile=this.userProfile||await sariDB.getById('userProfiles',this.currentUser.id)||{},employee=this.employee||{};
    const values=await DialogManager.form(i18n.t('editMyProfile','Modifier mon profil'),[
      {name:'photo',label:i18n.t('profilePhoto','Photo de profil'),type:'image',value:profile.photo||employee.photo||''},
      {name:'displayName',label:i18n.t('displayName','Nom affiché'),value:profile.displayName||this.currentUser.name,required:true},
      {name:'email',label:i18n.t('email','Email'),type:'email',value:profile.email||employee.email||this.currentUser.email||''},
      {name:'phone',label:i18n.t('phone','Téléphone'),type:'tel',value:profile.phone||employee.phone||''},
      {name:'address',label:i18n.t('address','Adresse'),value:profile.address||employee.postalAddress||''}
    ]);
    if(!values)return;
    this.userProfile={id:this.currentUser.id,userId:this.currentUser.id,...values,updatedAt:new Date().toISOString()};
    await sariDB.save('userProfiles',this.userProfile);
    if(this.employee){Object.assign(this.employee,{email:values.email,phone:values.phone,postalAddress:values.address,photo:values.photo});await sariDB.save('employees',this.employee);}
    this.currentUser.name=values.displayName;this.applyRole();app.showToast(i18n.t('profileUpdated','Profil mis à jour.'),'success');
  }

  passwordError(result={}){const keys={CURRENT_PASSWORD_INCORRECT:'currentPasswordIncorrect',PASSWORD_TOO_SHORT:'passwordTooShort',PASSWORD_UNCHANGED:'newPasswordMustDiffer',PASSWORD_MISMATCH:'passwordMismatch',AUTH_REQUIRED:'authenticationRequired'};return i18n.t(keys[result.code]||'passwordChangeFailed',result.error||'La mise à jour du mot de passe a échoué.');}
  async openPasswordUpdate(){
    if(!this.currentUser)return;
    const values=await DialogManager.form(i18n.t('updatePassword','Mettre à jour le mot de passe'),[
      {name:'currentPassword',label:i18n.t('currentPassword','Mot de passe actuel'),type:'password',required:true},
      {name:'newPassword',label:i18n.t('newPassword','Nouveau mot de passe'),type:'password',required:true},
      {name:'confirmation',label:i18n.t('confirmNewPassword','Confirmer le nouveau mot de passe'),type:'password',required:true}
    ],{message:i18n.t('passwordRequirements','Le nouveau mot de passe doit contenir au moins 10 caractères.'),confirmText:i18n.t('updatePassword','Mettre à jour le mot de passe')});
    if(!values)return;
    if(values.newPassword!==values.confirmation)return app.showToast(i18n.t('passwordMismatch','Les mots de passe ne correspondent pas.'),'warning');
    if(values.newPassword.length<10)return app.showToast(i18n.t('passwordTooShort','Le nouveau mot de passe doit contenir au moins 10 caractères.'),'warning');
    if(values.newPassword===values.currentPassword)return app.showToast(i18n.t('newPasswordMustDiffer','Le nouveau mot de passe doit être différent du mot de passe actuel.'),'warning');
    const response=await fetch('/api/auth/change-password',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)}),result=await response.json();
    if(!response.ok)return app.showToast(this.passwordError(result),'error');
    app.showToast(i18n.t('passwordChanged','Mot de passe mis à jour avec succès.'),'success');
  }

  async loadPermissions() {
    if (!window.sariDB || !this.currentUser) return;
    const role = await window.sariDB.getById('roles', this.currentRole);
    const employees = await window.sariDB.getAll('employees');
    this.employee = employees.find(item => item.userId === this.currentUser.id) || null;
    this.userProfile = await window.sariDB.getById('userProfiles', this.currentUser.id) || null;
    if(this.userProfile?.displayName)this.currentUser.name=this.userProfile.displayName;else if(this.employee)this.currentUser.name=`${this.employee.firstName} ${this.employee.lastName}`.trim();
    this.permissions = this.currentUser?.permissionOverrides?.length ? this.currentUser.permissionOverrides : this.employee?.permissionOverrides?.length ? this.employee.permissionOverrides : (role?.permissions || []);
    this.applyRole();
  }

  can(moduleName, action = 'view') {
    if (!this.currentUser) return false;
    if (this.currentRole === 'admin' || this.permissions.includes('*')) return true;
    const key = `${moduleName}.${action}`;
    return this.permissions.includes(key) || this.permissions.includes(`${moduleName}.*`);
  }

  canWrite(moduleName) {
    const aliases = { products: 'inventory', warehouses: 'inventory', shipments: 'importExport', orders: 'sales' };
    return this.can(aliases[moduleName] || moduleName, 'edit') || this.can(aliases[moduleName] || moduleName, 'create');
  }

  applyRole() {
    const roleObj = this.getRole();
    const roleBadge = document.getElementById('sari-active-role-badge');
    const userName = document.getElementById('sari-active-user-name');
    if (roleBadge) {
      roleBadge.textContent = window.i18n ? window.i18n.getRoleName(this.currentRole) : roleObj.fr;
      roleBadge.style.borderColor = roleObj.badgeColor;
      roleBadge.style.color = roleObj.badgeColor;
    }
    if (userName) userName.textContent = this.currentUser?.name || '';
    const avatar=document.getElementById('sari-active-user-avatar'),fallback=document.getElementById('sari-active-user-avatar-fallback'),photo=this.userProfile?.photo||this.employee?.photo||'';if(avatar){avatar.src=photo;avatar.classList.toggle('hidden',!photo);}if(fallback)fallback.classList.toggle('hidden',!!photo);
    this.updateUIForPermissions();
  }

  updateUIForPermissions(activeModule = '') {
    const restricted = this.currentRole === 'readonly' || (activeModule && !this.canWrite(activeModule) && this.currentRole !== 'admin');
    const warning = document.getElementById('sari-readonly-banner');
    if (warning) warning.classList.toggle('hidden', !restricted);
  }
}

const auth = new AuthController();
if (typeof window !== 'undefined') window.auth = auth;

export { AuthController, auth };
