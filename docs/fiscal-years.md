# Exercices fiscaux — gestion des pièces commerciales par année

## Réponse courte

Avant cette implémentation, les pièces n'étaient **pas** rattachées à un exercice fiscal :
l'application connaissait une `documentDate` (date métier) distincte de `createdAt`, et des
masques de référence annuels, mais aucune entité « exercice », aucun verrouillage annuel,
aucun dossier de clôture et aucun bilan relié aux pièces.

La solution retenue est une **séparation logique** (pas une base par année) :

- une entité centrale **exercice fiscal** (`fiscalYears`) avec période et statut ;
- un `fiscalYearId` + `fiscalYearCode` sur chaque pièce commerciale et financière,
  attribué automatiquement depuis la **date métier** ;
- une **numérotation propre à chaque exercice** (séquence par type de document et par
  exercice, FAR indépendant) ;
- un **sélecteur global** : un exercice précis, ou **« Tous les exercices »** (vue consolidée,
  sans changer de base) ;
- une **fiche annuelle** (ventes, achats, stocks, trésorerie, paie, fiscalité) dont chaque
  total est **navigable jusqu'aux pièces justificatives** et aux documents GED ;
- le **bilan annuel** existant (Fiscalité → `taxRecords` type `BILAN`) **rattaché** à
  l'exercice et affiché dans sa fiche ;
- une **clôture en étapes** avec contrôles, verrouillage réel à l'enregistrement,
  réouverture motivée et journalisée, rapports annuels horodatés et ouverture de
  l'exercice suivant.

## 1. État actuel constaté dans le code (avant implémentation)

| Élément | Constat |
|---|---|
| Date métier | `documentDate` sur `orders` / `purchaseDocuments`, modifiable dans les éditeurs Ventes/Achats, distincte de `createdAt`. |
| Numérotation | `ReferenceCodeManager` : masques (`SARI-FAV{YY}-{SEQ}`…) avec `resetFrequency`, mais la référence finale est dérivée dans `SariDB.applyDerivedReference` depuis le champ global `order` (reséquençage global 1..N du store) : la séquence **ne redémarrait pas** par année/type de façon fiable. Le FAR avait déjà sa propre séquence (`farOrder`). |
| Exercice fiscal | Aucune entité. Seul `socialAccounts.fiscalYear` (comptes sociaux) mentionnait une année. |
| Bilan | Module Fiscalité (`taxRecords` G50 / IBS / BILAN) avec lignes Actif/Passif éditables manuellement, **sans rattachement** aux pièces ni à une année. |
| Synthèses | Statistiques Ventes/Achats et Rapports filtrables par dates brutes, sans notion d'exercice ni de vue consolidée multi-années. |
| Verrouillage | Par statut de document (`closed` + permission `finalize`), pas par année. |

## 2. Entité exercice fiscal

Store `fiscalYears` (IndexedDB v22, synchronisé comme les autres stores) :

```js
{
  id: 'fiscal-year-2026',            // fiscalYearIdForCode(code)
  code: '2026',
  name: 'Exercice fiscal 2026',
  startDate: '2026-01-01',           // configurable (1er exercice incomplet…)
  endDate: '2026-12-31',
  status: 'open',                    // preparation | open | closing | closed_provisional | closed | archived
  currency: 'DZD',
  previousFiscalYearId: 'fiscal-year-2025',
  openedAt, openedBy, closedAt, closedBy, reopenReason,
  history: [{ fromStatus, toStatus, at, by, reason }]
}
```

Transitions autorisées (`FISCAL_YEAR_TRANSITIONS` dans `src/core/fiscal.ts`) :
`preparation → open`, `open → closing → closed_provisional → closed → archived`,
avec réouverture (`→ open`) journalisée depuis les statuts clôturés/archivés.
Les chevauchements de périodes entre exercices sont refusés à la création/édition.

## 3. Rattachement des pièces (`fiscalYearId`)

Champs stampés : `fiscalYearId`, `fiscalYearCode` (+ `fiscalSequence` pour les documents
de vente/achat). Le marquage est **centralisé dans `SariDB.save()`** (`stampFiscalYear`),
donc valable pour tous les modules, imports et la synchronisation :

| Store | Date métier utilisée |
|---|---|
| `orders`, `purchaseDocuments` | `documentDate` (repli `createdAt`) |
| `taxRecords` | `period` (`YYYY-MM` → `YYYY-MM-01`, `YYYY` → `YYYY-01-01`), repli `filingDate` |
| `payslips` | `period` d'abord (la paie de décembre payée en janvier reste sur l'exercice de la période) |
| `paymentTransactions` | `transactionDate` |
| `stockMovements` | `movementDate` / `date` / `createdAt` |
| `inventoryCounts` | `countDate` |
| `g50Payments` | `paymentDate` |
| `cnasDeclarations`, `casnosDeclarations` | `filingDate` / `period` |

Règles :

- l'exercice est résolu par la date métier dans les plages configurées
  (`resolveFiscalYear`) ; les anciennes pièces sans `fiscalYearId` sont résolues de la
  même façon à la lecture (rétro-compatibilité) ;
- si la date métier est modifiée alors que l'exercice est ouvert, le rattachement est
  recalculé ; s'il est verrouillé, l'enregistrement est **refusé** (voir §6) ;
- si aucune période configurée ne couvre la date, l'exercice calendaire de la date est
  **créé automatiquement** (passage à l'année suivante sans action manuelle) ;
- la GED n'est pas stampée par date propre : ses justificatifs se retrouvent via les
  liens (`documents.links`) des pièces de l'exercice.

## 4. Numérotation par exercice

Nouveau champ `fiscalSequence` : rang de la pièce dans la partition
**(store × type de document × exercice fiscal)**.

- Ventes : partitions `invoice` (FAV), `quote` (DVV), `purchase_order` (BCV),
  `delivery_note` (LIV), `route_invoice` (FAR, indépendant comme avant via `farOrder`) ;
- Achats : `purchase_invoice` (FAC), `purchase_quote` (DVA), `purchase_order` (BCA),
  `goods_receipt` (REC) ;
- au 1er janvier d'un nouvel exercice, chaque séquence repart à `00001` :
  `SARI-FAV26-00001`, `SARI-FAR26-00001`, puis `SARI-FAV27-00001`…
- la référence affichée utilise `fiscalSequence` quand il existe
  (`SariDB.applyDerivedReference`) ; le champ historique `order` (position globale
  utilisée par le tri/redimensionnement existant) est conservé tel quel ;
- jetons de masque `{FY}` / `{FISCAL_YEAR}` ajoutés à `ReferenceCodeManager` pour les
  masques explicites par exercice (ex. `SARI-FAV{FY}-{SEQ}`) ;
- une référence déjà émise n'est **jamais modifiée par une clôture** : le verrouillage
  interdit toute modification de la pièce, et la séquence est figée avec elle.

> **Migration v22 — attention :** au premier démarrage sur une base existante,
> `assignFiscalYearFields()` attribue `fiscalYearId`/`fiscalSequence` à toutes les
> pièces, puis le backfill recalcule les références avec la séquence **par année/type**.
> Un numéro ancien global peut donc changer (ex. `…-00007` → `…-00003`) : les QR codes /
> URL de vérification imprimés avant la migration doivent être réémis si l'entreprise
> s'en sert comme preuve externe.

## 5. Sélecteur global et vue « tous les exercices »

- Sélecteur « Exercice actif » dans la barre latérale (persisté en `localStorage`),
  options : chaque exercice (`2026 — Ouvert`, …) + **« Tous les exercices (vue consolidée) »**.
  Par défaut : exercice ouvert contenant la date du jour déconnecté, sinon le 1er ouvert.
- Le changer re-rend le module courant. Il filtre : Ventes (historique + statistiques),
  Achats (liste + statistiques), Rapports, Fiscalité (déclarations).
- Dans Ventes, un badge affiche l'exercice actif et renvoie au module Exercices.
- Dans l'éditeur Achats, l'exercice déduit de la date du document s'affiche en direct
  sous le champ date.

## 6. Clôture et verrouillage

Niveaux de verrou (`canModifyFiscalYear`) :

| Statut | Modification ordinaire | Manager financier privilégié |
|---|---|---|
| `preparation`, `open` | autorisée | autorisée |
| `closing`, `closed_provisional` | bloquée | autorisée (corrections contrôlées) |
| `closed`, `archived` | bloquée | **bloquée** (réouverture requise) |

Application :

- `SariDB.save()` refuse création/modification/rattachement dans un exercice verrouillé
  (création rétro-datée dans un exercice clôturé incluse) et lève une erreur explicite ;
  les éditeurs Ventes/Achats vérifient en amont et affichent le même message ;
- `SariDB.delete()` refuse la suppression d'une pièce d'un exercice verrouillé ;
- privilégié = permission `fiscalYears.close` ou `fiscalYears.reopen` (l'administrateur
  les détient via `*`) ;
- une réouverture exige un **motif obligatoire**, journalisé dans `history` de
  l'exercice **et** dans `auditLogs` ; l'association pièce → exercice d'origine reste
  traçable via l'historique du document (`DocumentLifecycle`) ;
- après clôture définitive, les corrections passent par des avoirs, factures
  rectificatives ou régularisations sur l'exercice suivant (aucune modification directe).

### Contrôles préalables (`runClosingControls`)

Pièces hors de tout exercice configuré · références internes dupliquées (erreur) ·
pièces sans `documentDate` · factures de vente encore en brouillon · FAR exclus des
résultats (info) · produits en sorties > entrées · transactions non terminées/non
rapprochées · déclaration annuelle (Bilan/IBS) absente · fiches de paie en brouillon ·
inventaire physique absent. Chaque contrôle est cliquable jusqu'à ses pièces.

### Ouverture de l'exercice suivant

Bouton « Ouvrir l'exercice suivant » : crée `N+1` en `open` avec
`previousFiscalYearId = N`. Les reports (créances/dettes indicatives, quantités de stock,
TVA nette) sont consignés dans le rapport de clôture (`carryForward`) ; les paramètres et
modèles documentaires sont déjà globaux à l'application.

## 7. Dossier annuel et bilan associé

Onglet **Fiche annuelle** du module « Exercices & clôtures » (`fiscalYears`) :

- **Ventes** : CA HT / TVA / TTC des factures commerciales reconnues (devis, commandes et
  bons de livraison exclus du CA ; FAR compté à part, **exclu des résultats officiels**) ;
- **Achats** : factures fournisseurs HT/TVA/TTC (devis d'achat exclus) ;
- **Stocks** : entrées/sorties en quantités, nombre de mouvements et d'inventaires ;
- **Trésorerie** : encaissements/décaissements (`paymentTransactions`), créances clients
  et dettes fournisseurs **indicatives** (pièces commerciales − règlements) ;
- **Paie** : bruts, nets, CNAS salarié/employeur depuis les fiches de paie de la période ;
- **Fiscalité** : TVA collectée/déductible/nette et montants dus depuis les déclarations ;
- **Bilan annuel associé** : le `taxRecord` type `BILAN` rattaché (`fiscalYearId` ou
  période de l'exercice) est affiché (total actif, total passif, écart) avec lien vers
  sa consultation complète dans le module Fiscalité.

Chaque section a un bouton **Justificatifs** : liste des pièces sources (référence, date
métier, partenaire, montant, nombre de fichiers GED liés) avec accès direct à la
consultation de la pièce (cycle de vie, détail fiscal, inventaire…) et à sa GED.
C'est l'équivalent navigable du schéma
`{ fiscalYearId, reportSection, sourceType, sourceId, amount }` : la synthèse est
calculée à la volée depuis les pièces stampées, donc toujours cohérente avec elles.

Rapports annuels : chaque génération (manuelle ou automatique à la clôture) fige une
**version horodatée** dans `fiscalYearReports` (synthèse + contrôles + bilan associé +
reports + empreinte d'intégrité FNV-1a), téléchargeable en JSON et exportable en CSV.
L'onglet **Comparaison N / N-1** donne les variations (CA, achats, marge, créances,
dettes, stocks, paie, TVA nette) entre deux exercices, et la vue d'ensemble consolide
**tous les exercices** sans quitter l'écran.

## 8. Permissions

| Permission | Usage |
|---|---|
| `fiscalYears.view` | Voir le module (accordée automatiquement aux rôles ayant `taxes.view`/`reports.view` ; admin via `*`) |
| `fiscalYears.create` / `fiscalYears.edit` | Créer / modifier un exercice |
| `fiscalYears.close` | Lancer la clôture, corriger un exercice en clôture provisoire, ouvrir l'exercice suivant |
| `fiscalYears.reopen` | Réouvrir (motivée) + clé du privilège de correction |
| `fiscalYears.generate` | Générer un rapport annuel |

## 9. Rétro-compatibilité / migration

- Base IndexedDB portée en **v22** : stores `fiscalYears`, `fiscalYearReports`, index
  `fiscalYearId` sur `orders`/`purchaseDocuments` ; aucune donnée supprimée.
- `ensureFiscalYears()` crée la chaîne d'exercices couvrant les années déjà présentes
  dans les pièces (min → année courante), tous en `open` : rien n'est verrouillé
  d'office, la clôture reste une décision explicite.
- `assignFiscalYearFields()` stampe l'existant ; la synchronisation externe
  (payload JSON générique) et le dump SQL (`sql/migrations/014_fiscal_years.sql` pour
  le schéma normalisé) suivent automatiquement.

## 10. Bilan au modèle SCF algérien (PDF/Word), signature et saisie manuelle

Le bouton « Bilan financier complet (modèle algérien) » génère les états selon les
modèles officiels du **Plan comptable normalisé SCF** (loi 07-11, classe 1 capitaux,
classe 2 immobilisations, classe 3 stocks, classe 4 tiers, classe 5 financiers) :

- **Bilan Actif** : colonnes *Brut au 31/12/N*, *Amortissements & pertes de valeur*,
  *Net au 31/12/N*, *Net au 31/12/N−1* ; sous-totaux `TOTAL ACTIF NON COURANT (I)`,
  `TOTAL ACTIF COURANT (II)`, `TOTAL GENERAL ACTIF (I + II)`.
- **Bilan Passif** : colonnes *Net N / Net N−1* ; `SITUATION NETTE (TOTAL I)`,
  `TOTAL PASSIFS NON-COURANTS (TOTAL II)`, `TOTAL PASSIFS COURANTS (TOTAL III)`,
  `TOTAL GENERAL PASSIF (I + II + III)`.
- **Compte de résultat par nature** : I Production, II Consommation,
  III Valeur ajoutée, IV EBE, V Résultat opérationnel, VI Résultat financier,
  VII Résultat ordinaire avant impôts, VIII/X Résultat net.

Origine des valeurs :

- **Automatiques** : informations entreprise (Paramètres : dénomination, NIF, RC,
  adresse), colonnes N−1 (bilan lié de l'exercice précédent), compte de résultat
  (calculé depuis les pièces de l'exercice).
- **Manuelles** : les lignes du bilan. Le bouton « Compléter / corriger » de l'aperçu
  permet de saisir/corriger montants nets et amortissements ; l'enregistrement met à
  jour (ou crée) le bilan `taxRecords` type BILAN lié à l'exercice. Les mêmes lignes
  restent éditables dans le module Fiscalité.
- **Signature** : canvas de dessin (souris/tactile) dans l'aperçu ; elle est
  enregistrée dans les paramètres (`companySignature`) et sur le bilan lié
  (`signatureDataUrl`), puis intégrée aux exports PDF et Word.

Non générés (pas d'écritures comptables dans l'app) : tableau des flux de trésorerie
et état de variation des capitaux propres.

## 10 bis. Limites connues (phases suivantes)

- **Pas de comptabilité en partie double** (plan comptable, journaux, écritures
  automatiques, balance/grand livre) : la « marge brute » et les soldes clients/
  fournisseurs sont des indicateurs dérivés des pièces commerciales, pas un bilan
  comptable. Le bilan officiel reste celui du module Fiscalité, désormais rattaché.
- **Pas encore de type « avoir » créable** dans l'UI Ventes/Achats : la synthèse sait
  déjà traiter `credit_note` (montants déduits du CA/achats) si de telles pièces sont
  importées ; leur création est la prochaine étape naturelle.
- Immobilisations/amortissements : pas de module existant à rattacher (le dossier
  annuel les accueillera quand le module existera).
- Le rapprochement bancaire reste au niveau du statut des transactions.

## 11. Fichiers de référence

- Logique pure : `src/core/fiscal.ts` (résolution, séquences, synthèse, contrôles, transitions)
- Contexte global : `js/fiscal-years.js` (`FiscalYearManager` : sélection, filtres, verrouillage)
- Données : `js/db.js` (`ensureFiscalYears`, `assignFiscalYearFields`, `stampFiscalYear`, verrouillage `save`/`delete`)
- UI : `js/modules/fiscal-years.js` (vue d'ensemble, fiche, clôture, rapports, comparaison)
- Intégration : `js/modules/sales.js`, `js/modules/purchases.js`, `js/modules/reports.js`,
  `js/modules/taxes.js` (filtre par exercice actif), `js/app.js` + `index.html` (sélecteur),
  `src/module-loader.ts`, `src/main.ts`
- Tests : `tests/fiscal-years.test.ts`
