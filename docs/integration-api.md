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
