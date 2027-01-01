# Audit de sécurité — SARI ERP

**Date :** 26 décembre 2026 · **Rôle :** analyste cybersécurité (revue indépendante)
**Périmètre :** code serveur (`server.js`, `auth-vault.js`, `smtp-service.js`,
`email-template-service.js`, `external-db.js`, `file-content.js`, `storage-paths.js`,
`load-env.js`), couche client (`js/auth.js`, `js/rich-editor.js`, modules), configuration
build/PWA (`vite.config.mts`, `package.json`), dépôt Git et documentation.
**Méthode :** revue de code statique + vérifications dynamiques ciblées (requêtes HTTP
réelles contre le serveur local, aide de `npm audit`). Pas de test d'intrusion réseau ni
d'analyse de l'infrastructure d'hébergement : les constats « déploiement » sont conditionnels.

> **Statut :** la faille critique C1 (contournement du blocage des fichiers sensibles)
> est **corrigée dans le même commit** que ce rapport. Tous les autres constats
> attendent vos arbitrages (voir le plan d'action §6).

---

## 1. Synthèse exécutive

L'application possède une **base de sécurité nettement au-dessus de la moyenne** pour un ERP
local-first : scrypt + comparaison à temps constant, cookies `HttpOnly`/`SameSite=Strict`,
jetons de réinitialisation hachés et à usage unique, CAPTCHA + verrouillage, en-têtes de
sécurité (CSP, COOP/CORP…), requêtes SQL préparées avec identifiants en liste blanche,
mots de passe SMTP/base **jamais persistés** sur disque, protections anti-traversée sur la
GED et les médias publics, service worker qui exclut l'authentification du cache.

Les risques majeurs sont ailleurs, et ils sont **d'ordre architectural et opérationnel** :

1. **Le dépôt GitHub est public et contient les empreintes des comptes d'amorçage**
   (`secure/auth-bootstrap.json`), dont le mot de passe — y compris celui de
   l'administrateur — est **publié dans le README** (`Sari@2026`, vérifié par calcul).
2. **Le contrôle d'accès fin (permissions par module) n'existe que côté client.**
   Le serveur ne distingue que quatre niveaux (public / authentifié / non-readonly / admin) :
   n'importe quel compte « writer » peut supprimer des enregistrements de n'importe quelle
   table et envoyer des courriels arbitraires avec le SMTP de l'entreprise.
3. **Aucun second facteur**, une politique de mot de passe minimale (10 caractères),
   et un transport HTTP par défaut (cookie `Secure` seulement si un proxy le déclare).

## 2. Constats critiques

### C1 — Contournement de la protection des fichiers statiques sensibles ✅ CORRIGÉ
`server.js` bloquait les chemins sensibles (`.runtime/`, `secure/`, `sql/`…) par une
**liste de blocage appliquée au chemin brut**, alors que la résolution de fichier
(`path.resolve`) normalise les segments. Conséquence, vérifiée en conditions réelles
(mode sans `dist/`, fichiers servis depuis la racine du dépôt) :

| Requête (non authentifiée) | Avant | Après correctif |
|---|---|---|
| `GET //.runtime/auth-vault.json` | **200 — empreintes de tous les comptes** | 404 |
| `GET /x/../.runtime/auth-vault.json` | **200** | 404 |
| `GET //secure/auth-bootstrap.json` | **200** | 404 |
| `GET //load-env.js` | 200 (source) | 404 |

En production (`npm start` après build), `dist/` est servi et le risque est latent —
mais il réapparaît dès qu'on lance le serveur sans build (`dev:server`) ou si `dist/` est absent.
Le même motif expose potentiellement `sessions.json` (jetons en clair, voir M5).

**Correctif appliqué :** normalisation du chemin (collapse `//`, `.`, `..`, antislashes)
avant routage et avant le contrôle de blocage ; liste élargie (`load-env.js`, `src/`,
`.runtime/` explicite). Recommandation durable : passer d'une liste de blocage à une
**liste d'autorisation** (ne servir que `dist/` ; échouer au démarrage si absent en production).

### C2 — Comptes d'amorçage publics, mot de passe publié, résurrection des comptes
- `git ls-files` confirme que `secure/auth-bootstrap.json` est **versionné** et le dépôt
  GitHub est **public** (`isPrivate: false`). Le fichier contient sel+empreinte scrypt de
  `admin`, `stock`, `import`, `tenders`, `sales`, `viewer`.
- Le README (ligne 146) publie le mot de passe commun : **`Sari@2026`**. Vérification par
  calcul local : **les 6 empreintes correspondent à ce mot de passe, y compris `admin`**.
- `AuthVault.mergeBootstrapUsers()` **réinsère automatiquement** tout compte d'amorçage
  manquant (id + username) à chaque chargement/rechargement du coffre : un compte démo
  supprimé **réapparaît**. Si le fichier vault est perdu/corrompu, l'admin revient avec
  le mot de passe publié.
- Atténuants actuels : les démos ne peuvent se connecter que si `demoAccountsEnabled`
  est activé (désactivé par défaut) ; un mot de passe admin **déjà renouvelé** dans le
  vault n'est pas écrasé. Mais la combinaison « dépôt public + mot de passe publié +
  résurrection » rend la rotation seule insuffisante à terme.

**Actions (urgent, §6-P0)** : (1) vérifier que le mot de passe admin de production n'est
plus celui-ci — sinon le changer immédiatement (`npm run auth:reset-admin` ou l'écran
comptes) ; (2) sortir `secure/auth-bootstrap.json` du suivi Git (`.gitignore` + retrait),
générer l'amorçage au premier lancement hors dépôt, et décider du sort de l'historique
(réécriture ou dépôt privé — l'historique public conserve les empreintes) ;
(3) retirer le mot de passe du README ; (4) « tombstones » : ne plus résusciter un compte
explicitement supprimé.

## 3. Constats élevés

### H1 — Autorisations serveur : le RBAC fin est uniquement cosmétique
Le serveur applique : `requireAdmin`, `requireDataWriter` (tout rôle ≠ `readonly`),
`getSession` (tout authentifié). Les `permissionOverrides`/permissions par module sont
évalués **dans le navigateur** — or l'ERP est local-first (IndexedDB complète accessible
hors session), donc cette frontière est franchissable par n'importe quel client HTTP.
Conséquences concrètes, toutes vérifiées dans `server.js` :

- **Tout compte « writer »** (y compris un démo `sales`) peut appeler
  `POST /api/db/delete-record` et `POST /api/db/migrate-batch` sur **n'importe quel store**
  (y compris RH, paie, fiscalité), sans contrôle par module.
- **Tout utilisateur authentifié** (y compris `viewer`/readonly) peut
  `GET /api/db/records/<store>` et obtenir le contenu complet d'une table sérialisée,
  `GET /api/ged/file/...` (voir M4), `GET /api/content/*`, `GET /api/db/status`.
- **Tout utilisateur authentifié** peut `POST /api/process/email` avec destinataires,
  objet et HTML arbitraires via le SMTP configuré : usurpation/phishing au nom de
  l'entreprise et spam (voir M5).

*Remédiation :* faute d'un modèle « offline complet », appliquer côté serveur une matrice
minimale par endpoint/store (ex. groupes de stores sensibles réservés admin/RH), ACL GED
par document, et restreindre l'envoi de mail aux modèles/processus autorisés. À défaut,
assumer explicitement le modèle « tout utilisateur de confiance » — et le documenter.

### H2 — Transport : HTTP par défaut, cookie `Secure` conditionnel, pas de HSTS
Le serveur écoute en **HTTP clair** sur `0.0.0.0`. Le drapeau `Secure` du cookie de
session n'est ajouté que si `x-forwarded-proto: https` ou TLS socket. Déployé sans
reverse-proxy TLS, mots de passe et sessions circulent en clair sur le LAN/WAN.
Aucun en-tête HSTS. *Remédiation :* TLS partout (proxy ou certificat intégré), `Secure`
forcé dès que l'URL publique est https, HSTS, et bannir l'accès direct au port en clair.

### H3 — Pas de MFA ; politique de mot de passe minimale
Aucun second facteur (TOTP/clés) alors que l'application traite paie, fiscalité et
coordonnées bancaires. Le mot de passe n'exige que **10 caractères** (chemins
changement/reset) sans complexité ni contrôle « mot de passe compromis » ; les créations
admin n'imposent même pas ce minimum côté coffre. Paramètres scrypt = défauts Node
(N=16384) : corrects mais sous les recommandations OWASP récentes (N=2¹⁷). *Remédiation :*
TOTP + codes de secours (au minimum pour admin/finance), politique via liste de fuites
(k-anonymity type HIBP), scrypt N=2¹⁷ ou argon2id.

## 4. Constats moyens

### M1 — Double source d'authentification (fichier + MySQL) incohérente à la suppression
`storeVerify` retombe sur le coffre si l'utilisateur n'existe pas en MySQL. Un compte
**supprimé de MySQL** mais présent dans le coffre peut donc toujours se connecter
(la désactivation MySQL, elle, est respectée). `storeDeleteUser` ne supprime que dans la
source trouvée en premier. *Remédiation :* source unique faisant foi quand MySQL est
actif, propagation des suppressions, ou journal de tombstones partagé.

### M2 — CAPTCHA arithmétique et verrouillage contournables
CAPTCHA `a ± b` à un chiffre (soluble par tout bot), verrouillage fixe 5 essais → 60 s
par couple IP+compte, sans progression ni blocage par compte. Derrière un reverse-proxy,
`remoteAddress` = IP du proxy : **tous les utilisateurs partagent le même compteur**
(attaque de déni de service par blocage global, ou contournement selon la topologie).
Le `verify()` court-circuite sans scrypt si l'utilisateur est absent : énumération par
timing malgré le CAPTCHA. *Remédiation :* `X-Forwarded-For` de confiance (proxy unique
configuré), délais exponentiels + compteur par compte, scrypt « factice » pour les
inconnus, CAPTCHA moderne (image/jeton type Turnstile) ou preuve de travail.

### M3 — Surface XSS : CSP `unsafe-inline` + sanitiseurs maison
La CSP autorise `script-src 'unsafe-inline'` (nécessaire aux ~1 000 handlers `onclick`
de l'interface), ce qui neutralise la principale défense XSS. La sanitisation repose sur
deux implémentations maison : côté client (`RichTextEditor.sanitize`, DOM mais sans
DOMPurify : angles morts type `<noscript>`/mXSS, pas de liste blanche de balises) et
côté serveur (`email-template-service.sanitizeHtml`, regex — les regex de sanitisation
HTML sont notoirement contournables). Un XSS stocké (désignation produit, nom client,
aperçu de modèle de mail…) donne accès à la session **et** à toute la base IndexedDB.
*Remédiation :* DOMPurify (client + serveur), CSP sans `unsafe-inline` via nonces
(refactor des handlers), Trusted Types, tests XSS sur les champs libres.

### M4 — GED : lecture sans ACL par document, écriture sans quota ni scan
Tout authentifié peut lire tout fichier GED dont il connaît le chemin
(`/api/ged/file/<type>/<code>-<uuid>.<ext>` — l'UUID rend l'énumération difficile, mais
les chemins circulent dans les enregistrements synchronisés). L'upload accepte 20 Mo par
fichier, **sans limite de volume ni contrôle antivirus**, extension libre (servie avec une
CSP `sandbox` — bon point — mais un `.html`/`.svg` déposé reste stocké).
*Remédiation :* vérifier les droits sur le document lié, quotas par utilisateur,
validation d'extension/MIME réel, scan AV en production.

### M5 — Secrets au repos côté serveur
`GET` de démonstration non requise : `.runtime/sessions.json` contient les **jetons de
session en clair** (là où jetons API et reset sont hachés) ; `.runtime/api-tokens.json`
et les diagnostics sont en permissions par défaut. Protégés par C1 corrigé + `0600` sur
POSIX, mais un accès fichier local = hijack immédiat. *Remédiation :* hacher les jetons
de session au repos (comme les autres), `0600` systématique.

### M6 — Le service worker met en cache des réponses authentifiées
Workbox met en cache (StaleWhileRevalidate, 5 min) les `GET /api/*` **hors `auth/`** —
y compris `GET /api/admin/users`, `/api/admin/email-templates`, `/api/db/records/*`
(contenus métier). Le cache survit au logout dans le profil navigateur : sur un poste
partagé, les données restent lisibles (DevTools/lecture du cache) après déconnexion.
*Remédiation :* `NetworkOnly` pour `/api/admin/*` et `/api/db/records/*`, purge du cache
au logout, et exclure tout ce qui est marqué `no-store` de manière explicite.

### M7 — Données locales en clair ; le logout ne purge rien
IndexedDB contient l'intégralité de l'ERP en clair dans le profil navigateur ; le
logout ne supprime que le cookie. Sur un poste partagé, l'utilisateur suivant (ou quiconque
a accès au profil) peut relire les données sans passer l'écran de connexion (le garde
d'accès est côté UI). *Remédiation :* avertissement explicite sur postes partagés ;
option « verrouiller et chiffrer le coffre local » (WebCrypto, clé dérivée du mot de passe)
à terme ; purge des caches à la fermeture sur les postes concernés.

### M8 — « Signature » de vérification forgeable
`GET /api/verification` valide un hash **non cryptographique** (type FNV) calculable par
n'importe qui : quiconque peut fabriquer un QR « valide » pour un code arbitraire.
L'endpoint se présente pourtant comme une preuve d'authenticité. *Remédiation :* HMAC-SHA256
avec clé serveur (ou signature asymétrique), clé hors dépôt, rotation prévue.

## 5. Constats faibles / observations

- **L1 — Dépendances :** `npm audit` = 5 vulnérabilités (1 low, 4 moderate) confinées à la
  **chaîne de build** (`vite-plugin-pwa`/`workbox-build`, `tar`). Aucune dans les
  dépendances runtime au moment de l'audit. → `npm audit fix`, Dependabot, revue à chaque release.
- **L2 — Fuites d'information dans les erreurs :** `error.message` est renvoyé tel quel
  par la plupart des endpoints (détails DB/host possibles) ; `/api/db/status` expose
  `credentialError` à tout authentifié ; `GET /api/integration/endpoints` est public.
- **L3 — Journalisation de sécurité indigente :** les refus de login sont loggés **sans
  IP ni compte** ; pas de journal persistant des actions admin (comptes, SMTP, config DB,
  suppressions) — le seul journal durable concerne la synchro. Impossible de reconstituer
  un incident. → journal d'audit serveur append-only (qui/quand/quoi/IP), alertes sur
  seuils (échecs, exports, suppressions de masse).
- **L4 — Liens reset/activation construits depuis `Host`/`x-forwarded-proto`** de la
  requête admin : injection d'en-tête Host possible si le serveur est exposé directement.
  → URL publique configurée (`SARI_PUBLIC_URL`) plutôt que les en-têtes.
- **L5 — Divers :** pas de `security.txt` ; politique mot de passe absente à la création
  admin ; compteurs `loginAttempts` non purgés sous le seuil (mémoire) ; `readJson`
  compte les caractères plutôt que les octets ; tokens reset jamais purgés du vault.

### Points forts à conserver
Scrypt + `timingSafeEqual` ; rejet des sessions des autres appareils après changement
de mot de passe ; tokens reset/API hachés, à usage unique, datés ; cookies
`HttpOnly`+`SameSite=Strict` ; protection CSRF par origine/`Sec-Fetch-Site` sur les
mutations ; en-têtes CSP/COOP/CORP/nosniff ; SQL préparé + tables en liste blanche ;
mots de passe SMTP/DB en mémoire uniquement ; GED/médias publics : anti-traversée par
segments + `realpath` + CSP `sandbox` à la lecture ; `sourcemap: false` ;
`.env` jamais versionné ; CAPTCHA/rate-limit/verrouillage présents ; démos masquées
sur l'écran de connexion.

## 6. Plan d'action priorisé

### P0 — immédiat (cette semaine)
| # | Action | Effort |
|---|---|---|
| 1 | Vérifier/roter le mot de passe admin de production (hors `Sari@2026`) ; révoquer toutes les sessions | S |
| 2 | Retirer `secure/auth-bootstrap.json` du Git (`.gitignore`, `git rm --cached`), retirer le mot de passe du README ; décider dépôt privé ou réécriture d'historique | S/M |
| 3 | Désactiver les comptes démo (`demoAccountsEnabled=false`) et vérifier qu'aucun compte démo n'est actif ; anti-résurrection (tombstones) | S |
| 4 | Servir uniquement `dist/` en production (échouer si absent) après le correctif C1 livré | S |
| | **C1 (normalisation statique) — livré avec ce rapport** | ✔ |

### P1 — court terme (1–2 mois)
- TLS partout + `Secure` forcé + HSTS ; URL publique configurée pour les liens mail.
- Matrice d'autorisation serveur par store/endpoint (au minimum : stores sensibles admin/RH,
  ACL GED, restriction de `/api/process/email` aux modèles autorisés).
- Source d'auth unique (fin du fallback vault quand MySQL actif) + suppression propagée.
- DOMPurify client+serveur ; SW `NetworkOnly` sur `admin/*` et `db/records/*` ; purge au logout.
- Jetons de session hachés au repos ; `0600` sur tous les fichiers `.runtime`.
- Journal d'audit serveur (auth + actions admin) avec IP/compte ; alertes seuils.
- `npm audit fix` + Dependabot ; scrypt N=2¹⁷ (ré-enregistrement des mots de passe à la volée).

### P2 — moyen terme (trimestre)
- MFA TOTP (admins/finance d'abord) + codes de secours ; politique de mot de passe
  (fuites connues, longueur ≥ 14 pour les rôles sensibles).
- CAPTCHA moderne ou preuve de travail ; verrouillage progressif par compte ;
  `X-Forwarded-For` de confiance documentée.
- CSP sans `unsafe-inline` (nonces) et suppression progressive des handlers inline ;
  Trusted Types.
- Signature cryptographique des QR de vérification (HMAC-clé serveur).
- Chiffrement du coffre local (WebCrypto) pour postes partagés ; quotas GED + scan AV ;
  sauvegardes chiffrées testées (restauration) ; `security.txt` ; procédure de rotation
  des secrets documentée.

## 7. Annexe — modèle d'autorisation actuel des endpoints

| Endpoint | Public | Authentifié | Writer (≠ readonly) | Admin |
|---|---|---|---|---|
| `/api/auth/*` (login, captcha, reset) | ✔ | | | |
| `/api/verification` | ✔ | | | |
| `/api/content/*` GET | | ✔ | | |
| `/api/content/*` PUT, `/api/content/reload` | | | | ✔ |
| `/api/db/records/<store>` GET | | ✔ | | |
| `/api/db/migrate-batch`, `/delete-record` | | | ✔ | |
| `/api/db/config`, `/test`, diagnostics, préflight | | | | ✔ |
| `/api/db/status` | | ✔ | | |
| `/api/ged/files` POST/PATCH/DELETE | | | ✔ | |
| `/api/ged/file/...` GET | | ✔ (tout fichier) | | |
| `/api/process/email` | | ✔ (contenu libre) | | |
| `/api/admin/users*`, `smtp`, `email-templates`, `storage`, `auth-settings` | | | | ✔ |
| `/api/media/public/*` | ✔ (allowlist ext.) | | | |
| `/api/v1/*` (intégration) | jeton Bearer | | | |

*Fin du rapport. Les éléments factuels (C1, C2, niveaux d'accès) ont été vérifiés par
lecture du code et exécution ; les appréciations de risque tiennent compte du contexte
ERP local-first mono-entreprise. Aucune donnée de production n'a été consultée.*


---

## 8. Correctifs appliqués le 26 décembre 2026 (2e vague)

| Constat | Statut | Détail |
|---|---|---|
| C1 fichiers statiques | ✅ corrigé (1re vague) | normalisation + blocage élargi |
| C2 bootstrap public + mot de passe publié | ✅ corrigé (code) | fichier sorti du Git (`.gitignore` + `git rm --cached`) ; génération au 1er lancement : admin unique, mot de passe aléatoire écrit une fois dans `.runtime/initial-admin-password.txt` ; le serveur ne ressuscite plus les comptes supprimés (restauration uniquement via `scripts/repair-auth-vault.js`, action admin explicite) ; mot de passe retiré du README ; fixtures de test générées en code / e2e isolée. **Reste à votre charge :** changer le mot de passe admin de l'instance déployée si ce n'était pas déjà fait, et décider du sort de l'historique Git (dépôt privé ou réécriture) |
| H1 autorisation serveur | ◐ partiel | `/api/process/email` réservé aux writers + limite 60/h + journalisé ; suppression propagée aux deux sources (M1). La matrice fine par module côté serveur reste à implémenter (P1) |
| H2 transport | ◐ partiel | `SARI_TRUST_PROXY=1` (en-têtes `X-Forwarded-*` honorés seulement alors), `SARI_COOKIE_SECURE=1`, `SARI_PUBLIC_URL` pour les liens mail, HSTS dès que la requête est sécurisée. Le TLS effectif reste à activer devant le serveur |
| H3 mots de passe | ◐ partiel | scrypt N=65536 pour les nouveaux hachages + montée de version transparente des anciens (vérification double coût puis ré-enregistrement) ; garde temporelle anti-énumération. MFA et contrôle de fuites : P2 |
| M1 double source auth | ✅ corrigé | la suppression purge MySQL **et** le coffre fichier |
| M2 CAPTCHA / verrouillage | ◐ partiel | compteur par compte (15 échecs/15 min → blocage 5 min) en plus du compteur IP ; IP réelle via proxy de confiance | 
| M3 XSS | ◐ partiel | DOMPurify côté client (aperçus/éditeur) avec repli DOM ; sanitiseur serveur durci (svg/math/formulaires, schémas dangereux, `url()` CSS). CSP sans `unsafe-inline` : refactor long terme |
| M5 secrets au repos | ✅ corrigé | jetons de session hachés (SHA-256) dans `sessions.json` (migration douce des sessions existantes) ; `0600` sur `api-tokens.json` et le journal d'audit |
| M6 cache SW | ✅ corrigé | `/api/admin/*` et `/api/db/records/*` exclus du cache runtime ; purge du cache API au logout |
| L1 dépendances | ◐ partiel | `tar` porté à 8.2.4 (override), `npm audit fix` appliqué ; restent 4 modérées `glob` limitées à la **chaîne de build** (workbox/rimraf épinglés par overrides existants — correctif via mise à jour majeure de vite-plugin-pwa, à planifier) |
| L3 journalisation | ✅ corrigé | journal append-only `.runtime/security-audit.log` (mode 0600) : logins réussis/échoués (IP + compte), logout, changement de mot de passe, consommation de jeton, actions admin (comptes, SMTP, config DB, stockage, jetons d'intégration, modèles de mail, resets) |
| Garde-fou déploiement | ✅ ajouté | `NODE_ENV=production` sans `dist/` : le serveur refuse de démarrer plutôt que servir la racine du dépôt |

**MFA TOTP levée (correctif ultérieur, même vague) :** authentification à deux
facteurs optionnelle par compte — TOTP RFC 6238 (secret base32 de 20 octets,
fenêtre ±1 pas, SHA-1) + 10 codes de secours à usage unique (hachés SHA-256 au
repos). Après un mot de passe correct, le serveur émet un jeton de challenge
aléatoire (5 min, haché en mémoire, 5 essais max) au lieu de la session ; le
cookie n'est créé qu'après `POST /api/auth/login/verify-2fa`. Activation depuis
le profil (mot de passe actuel exigé, QR `otpauth://` + clé manuelle, code de
confirmation, affichage unique des codes de secours), désactivation et
régénération des codes également protégées par le mot de passe. Stockage :
champs `totp_*`/`backup_code_hashes` du coffre et de la table MySQL `users`
(migration 033 + auto-migration `ensureUsersTable`) ; les secrets ne sont
jamais exposés par `public()` ni persistés dans le store de sessions. Chaque
transition est journalisée (`login.two_factor_*`, `two_factor.*`). L'activation
reste par compte et volontaire : aucun compte existant n'est contraint.

**Différé en P2 (inchangé) :** signature HMAC des QR de vérification (M8),
matrice d'autorisation serveur complète et ACL GED (H1/M4), CSP par nonces (M3),
chiffrement du coffre local (M7), quotas GED. Aucun de ces points n'est bloquant dès
lors que P0 est appliqué sur l'instance réelle et que le transport TLS est activé.
