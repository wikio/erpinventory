# API de vérification des documents (code + hash)

Endpoint destiné aux **applications externes** qui veulent contrôler
l'authenticité d'une pièce commerciale ou documentaire SARI (facture, devis,
bon de livraison/réception, fiche de paie, contrat…) à partir du couple
**code** (référence du document) et **hash** (clé de vérification imprimée sur
le document / encodée dans le QR code).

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
  "documentCode": "FAC-2026-001",
  "documentType": "Facture",
  "verifiedAt": "2026-12-26T10:15:00.000Z",
  "expiresAt": null,
  "revokedAt": null
}
```

### Codes de résultat

| `code` | `status`    | `behavior` | `label`              | Signification |
|-------:|-------------|-----------|----------------------|---------------|
| 0 | `falsified` | Falsifié  | Document falsifié    | Hash invalide pour ce code (document altéré, QR/contrefaçon inconnue) |
| 1 | `valid`     | Validé    | Document valide      | Code + clé de vérification cohérents, document en cours de validité |
| 2 | `expired`   | Expiré    | Document expiré      | Authentique, mais la date d'expiration enregistrée est dépassée |
| 3 | `revoked`   | Révoqué   | Document révoqué     | Authentique, mais révoqué par un administrateur ou via l'API |

Erreurs : `401` sans jeton valide (`API_TOKEN_REQUIRED`), `400` si
`code`/`hash` manquants. Limite de débit : 900 appels / 15 min / IP.
Les contrôles falsifiés sont journalisés (`verification.check_falsified`).

## Enregistrer / révoquer

L'ERP enregistre automatiquement chaque document signé dans le registre de
vérification du serveur (au moment de la génération du QR). Les applications
externes peuvent aussi alimenter ou faire évoluer le registre :

- `POST /api/verification/register` (Bearer **ou** session connectée) —
  `{ code, hash?, documentType?, reference?, expiresAt? }`. Le hash est
  recalculé côté serveur ; un hash fourni incohérent est rejeté
  (`HASH_MISMATCH`). Réponse `201` avec l'entrée du registre.
- `POST /api/verification/revoke` (Bearer **ou** session administrateur) —
  `{ code, reason? }`. Crée l'entrée si besoin, marque `revokedAt` et
  retourne l'évaluation complète (code `3`).
- `GET /api/verification/registry` (Bearer **ou** session administrateur) —
  liste des entrées enregistrées.

Le registre est persisté dans `.runtime/verification-registry.json`
(mode `0600`, surchargeable via `SARI_VERIFICATION_REGISTRY_FILE`).
Sans entrée au registre, seuls les états **Validé (1)** et **Falsifié (0)**
sont possibles : l'expiration et la révocation ne s'appliquent qu'aux codes
enregistrés.

## Endpoint public historique

`GET /api/verification?code=…&hash=…` (utilisé par les QR codes grand
public) reste ouvert sans clé API. Il retourne les champs historiques
(`valid`, `code`, `hash`, `documentType`, `reason`) **plus** les nouveaux
`resultCode`, `status`, `behavior`, `label`, `expiresAt`, `revokedAt`, et
tient compte du registre (un document révoqué/expiré n'est plus présenté
comme valide).
