# Passerelle d'intégration `/api/v1/*` — sécurité et configuration

## Qui peut appeler quoi ?

| Appel | Authentification exigée | Détail |
|---|---|---|
| `GET/POST/PUT/DELETE /api/v1/{endpoint}` | **Token API Bearer valide** (`Authorization: Bearer sari_…`) | Sans token ou token révoqué → `401`. Aucun cookie de session n'est accepté ici. |
| `GET /api/integration/endpoints` (listing) | Session connectée **ou** token Bearer valide | Sinon `401 AUTH_REQUIRED` (ne divulgue plus la configuration aux anonymes). |
| `POST /api/integration/endpoints` (Configurer) | **Administrateur connecté** | Sinon `403`. Action auditée. |
| `GET/POST/DELETE /api/integration/tokens` | **Administrateur connecté** | Création, liste (hashes jamais exposés) et révocation auditée. |
| `POST/GET /api/verification/check` | Token Bearer valide (toute portée) | Voir `docs/api-verification.md`. |

Une session utilisateur classique (même admin) ne peut **pas** utiliser la
passerelle : seuls les tokens API le peuvent. Inversement, un token API ne
donne accès à **aucune** autre route (ni `/api/db/*`, ni l'admin).

## Portées des tokens (scopes)

Créées dans *API & Intégrations → Générer un token*, affichées une seule
fois, stockées **hachées SHA-256** (fichier `api-tokens.json`, 0600),
révocables à tout moment par un administrateur :

| Portée | GET | POST | PUT | DELETE |
|---|:---:|:---:|:---:|:---:|
| `read` (lecture seule) | ✅ | ❌ 403 | ❌ 403 | ❌ 403 |
| `write` (lecture + écriture) | ✅ | ✅ | ✅ | ❌ 403 |
| `full` (complet, défaut des anciens tokens) | ✅ | ✅ | ✅ | ✅ |

Erreurs de portée : `403 { code: "API_TOKEN_READ_ONLY" }`.
Limite de débit de la passerelle : **900 appels / 15 min / IP** (`429`).
Chaque écriture (`integration.gateway_write`) et chaque action admin token/
configuration est journalisée dans le journal d'audit de sécurité.

## Endpoints configurables

Par défaut : `products`, `customers`, `suppliers`, `sales`, `purchases`
(`GET • POST • PUT • DELETE` sur `{basePath}/{chemin}` et
`{basePath}/{chemin}/{id}`).

Dans *API & Intégrations → Configurer* (fenêtre dédiée, administrateur) :
chemin de base (`/api/…` obligatoire) et lignes **Nom / Chemin / Store**,
avec bouton « Ajouter un endpoint » et suppression par ligne. Un store
inédit crée sa collection dans la passerelle (ex. `tenders`, ou un alias
`docs → ged-docs`). La configuration est **persistée côté serveur**
(`integration-endpoints.json`, 0600, surchargeable via
`SARI_INTEGRATION_CONFIG_FILE`) et survit aux redémarrages.

> **Nature de la passerelle** : les collections sont **en mémoire serveur**
> (redémarrage = collections vidées). Ce n'est pas la base ERP : un `POST`
> sur `/api/v1/products` n'écrit pas dans MySQL/IndexedDB. Pour lire les
> vraies données synchronisées depuis l'extérieur, l'application externe
> utilise la vérification de documents (clé API, lecture seule par nature)
> ou une intégration MySQL directe en lecture sur la base synchronisée.


## Domaines autorisés (CORS)

Dans *API & Intégrations → Configurer*, le champ **« Domaines autorisés
(CORS) »** liste les origines (schéma + hôte [+ port], une par ligne,
ex. `https://mon-application.com`) acceptées pour les appels navigateur
vers la passerelle (`{basePath}/*`), le listing
`/api/integration/endpoints` et `/api/verification/check` :

- **Liste vide** (défaut) : tous les domaines acceptés
  (`Access-Control-Allow-Origin: *`) — comportement historique.
- **Liste configurée** : l'en-tête `Access-Control-Allow-Origin` reflète
  uniquement l'origine autorisée appelante, et un appel navigateur depuis
  un autre domaine reçoit **`403 ORIGIN_NOT_ALLOWED`**.
- Les applications **serveur** (curl, backend) n'envoient généralement pas
  d'en-tête `Origin` : elles ne sont jamais filtrées par domaine — seuls
  des tokens API valides (avec la bonne portée) y donnent accès. La liste
  de domaines protège donc les appels depuis les navigateurs ; ce n'est
  pas un substitut aux tokens.

La liste est normalisée (origine seule, dédupliquée), persistée dans
`integration-endpoints.json` avec le reste de la configuration, et
modifiable uniquement par un administrateur connecté (action auditée).
Elle s'applique immédiatement après l'enregistrement.

## Révoquer vs supprimer un token

| | **Révoquer** | **Supprimer** |
|---|---|---|
| Effet immédiat | Le token cesse de fonctionner partout | Idem |
| Dans la liste des tokens | Reste visible, marqué « Révoqué » avec sa date | Disparaît complètement de la liste |
| Historique | Conservé (création, révocation) — traçabilité | Seul le journal d'audit conserve la trace de la création et de la suppression |
| Réutilisation de l'identifiant | L'identifiant reste réservé | L'enregistrement est effacé (irréversible) |
| Usage recommandé | Fin de vie normale d'un token exposé ou remplacé | Nettoyage des tokens de test / anciens environnements |

Dans les deux cas, tout appel avec ce token reçoit immédiatement `401`.
Ces deux actions (ainsi que la création) exigent un administrateur
connecté et sont auditées
(`admin.integration_token.create/.revoke/.delete`).
