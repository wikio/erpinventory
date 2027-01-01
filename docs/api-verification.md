# API de vérification des documents (code + hash)

Endpoint destiné aux **applications externes** qui veulent contrôler
l'authenticité et l'état d'une pièce commerciale ou documentaire SARI
(facture, devis, bon de livraison/réception, fiche de paie, contrat…) à
partir du couple **code** (référence du document) et **hash** (clé de
vérification imprimée sur le document / encodée dans le QR code).

**Aucune donnée n'est sauvegardée par la vérification** : le contrôle est
purement calculé à la volée. La clé API sert uniquement à authentifier la
connexion de l'application cliente externe.

## Vérifier un document — `POST /api/verification/check`

Authentification : **clé API Bearer obligatoire**
(`Authorization: Bearer sari_…`, créée dans *API & Intégrations → Générer un
token* ; les jetons sont hachés au repos et révocables).

Arguments (JSON, ou query string en `GET`) :

```json
{ "code": "FAC-2026-001", "hash": "9F2C41AA77BD03E1" }
```

Réponse (`200`) :

```json
{
  "code": 1,
  "status": "valid",
  "behavior": "Validé",
  "label": "Document valide",
  "message": "Facture valide : document authentique, actif et non expiré.",
  "documentCode": "FAC-2026-001",
  "documentType": "Facture",
  "verifiedAt": "2026-12-26T10:15:00.000Z",
  "source": "database",
  "documentFound": true,
  "documentStatus": "confirmed",
  "expiresAt": null,
  "revokedAt": null
}
```

### Codes de résultat

| `code` | `status`    | `behavior` | `label`              | Signification |
|-------:|-------------|-----------|----------------------|---------------|
| 0 | `falsified` | Falsifié  | Document falsifié    | Hash incohérent, **ou document inexistant / inactif** côté serveur |

> **Codes `SARI-…`** : les références configurées (`SARI-FAV26-00001`,
> `SARI-DVV…`, `SARI-PAY…`…) sont détectées après retrait du préfixe
> `SARI-` — `FAV`/`FAC`/`FAR` → Facture, `DVV`/`DVA` → Devis,
> `BCV`/`BCA` → Bon de commande, `LIV` → Bon de livraison, `REC` → Bon de
> réception, `PAY` → Fiche de paie, `CTT`/`CTR` → Contrat de travail,
> `AO`/`CON` → Appel d'offres. Le hash reste calculé sur le code complet
> (avec `SARI-`). La recherche serveur compare aussi les codes
> secondaires de vente (`referenceCodes` : facture/devis/BL émis depuis
> une même commande).
| 1 | `valid`     | Validé    | Document valide      | Document existant, actif et non expiré |
| 2 | `expired`   | Expiré    | Document expiré      | Date du document expirée **selon le type** (voir ci-dessous) |
| 3 | `revoked`   | Révoqué   | Document révoqué     | Document **archivé ou supprimé** (statuts archivés/annulés inclus) |

Erreurs : `401` sans jeton valide (`API_TOKEN_REQUIRED`), `400` si
`code`/`hash` manquants. Limite de débit : 900 appels / 15 min / IP.
Les contrôles falsifiés sont journalisés (`verification.check_falsified`).

### Évaluation côté serveur (sans sauvegarde)

1. **Cohérence du couple** : le `hash` doit être celui dérivé du `code`
   (`verificationHash`). Sinon → **Falsifié (0)**.
2. **Recherche du document** dans les magasins synchronisés côté serveur
   (`orders`, `purchaseDocuments`, `payslips`, `employmentContracts`,
   `tenders`), par `referenceCode` :
   - introuvable → **Falsifié (0)** (inexistant) ;
   - archivé / supprimé / annulé (`status` archived/cancelled/void ou
     marqueurs d'archivage) → **Révoqué (3)** ;
   - inactif (`isActive` faux, statuts inactive/disabled) → **Falsifié (0)** ;
   - sinon, expiration selon le type :
     facture (client/fournisseur) non soldée dont l'échéance est dépassée
     (`dueDate`/`paymentDueDate`/`deadline`, sinon date du document +
     délai de paiement, 30 j par défaut) ; devis (`validUntil`/`validTo`/
     `expiryDate`, sinon date + 30 j) ; contrat de travail (`endDate`) ;
     appel d'offres (`submissionDeadline`) → **Expiré (2)** ;
   - sinon → **Validé (1)**.

> **Repli « hash seul »** : si aucune base externe n'est active sur le
> serveur (`source: "hash-only"`, `documentFound: null`), l'existence du
> document ne peut pas être constatée côté serveur ; seuls les états
> **Validé (1)** / **Falsifié (0)** du couple code+hash sont alors
> possibles. Activez la synchronisation MySQL/PostgreSQL/Mongo pour les
> états **Expiré** et **Révoqué**.
>
> Note : un document supprimé physiquement de la base synchronisée est
> indistinguishable d'un document jamais émis → **Falsifié (0)**.
> L'état **Révoqué (3)** couvre les documents archivés/annulés encore
> présents en base.

## URLs de vérification sur ce serveur

Il n'y a **pas** d'endpoint public en query string
(`GET /api/verification?code=…&hash=…`) sur ce serveur ERP. Les deux URLs
de vérification utilisent la même évaluation côté serveur et diffèrent
par le public visé :

| URL | Qui l'appelle | Authentification | Format |
|---|---|---|---|
| `POST /api/verification/check` | **Application externe** (machine à machine) | **Clé API Bearer obligatoire** | Corps JSON `{ code, hash }` (GET `?code=&hash=` aussi accepté) |
| `GET /verification/{code}/{hash}` | **Le QR code imprimé** sur les documents ; le scanner intégré de l'app SARI appelle cette même URL après lecture du QR | Aucune | Code et hash dans le chemin, réponse JSON publique |

- L'application externe qui vérifie la validité des codes utilise
  **`/check` avec sa clé API** : c'est l'endpoint prévu pour elle
  (POST JSON, codes 0–3, limite de débit, domaines autorisés
  éventuels). Une autre application publique peut ainsi vérifier les
  codes en appelant `/check` sur ce serveur, sans qu'aucun endpoint
  public sans token ne soit exposé en query string.
- Le QR imprimé contient `{base}/verification/{code}/{hash}` (base par
  défaut `https://sari-systeme.com/verification`, configurable dans
  Paramètres). Ouvert dans un navigateur vers **ce** serveur, il
  retourne directement le JSON de vérification (`valid`, `resultCode`,
  `status`, `behavior`, `label`, `message`, `documentType`,
  `expiresAt`, `revokedAt`, `source`) — sans aucune donnée
  confidentielle, avec limite de débit (900 / 15 min / IP).
