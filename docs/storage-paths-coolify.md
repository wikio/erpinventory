# Stockage configurable et déploiement Coolify

## Configuration minimale recommandée

Dans Coolify, créer un volume persistant monté dans le conteneur sur `/data/sari`, puis définir une variable **Runtime** :

```env
SARI_DATA_ROOT=/data/sari
```

SARI déduit automatiquement :

```text
/data/sari/
  public/images
  public/files
  private/ged
  private/images/profiles
  private/images/editor
  private/signatures
  generated/exports
  content
  runtime
  temp
  backups
  logs
```

Le volume est indispensable : une variable d’environnement ne rend pas les fichiers persistants à elle seule.

## Surcharges disponibles

```env
SARI_RUNTIME_DIR=/data/sari/runtime
SARI_PUBLIC_IMAGES_DIR=/data/sari/public/images
SARI_PUBLIC_FILES_DIR=/data/sari/public/files
SARI_GED_DIR=/data/sari/private/ged
SARI_PROFILE_IMAGES_DIR=/data/sari/private/images/profiles
SARI_EDITOR_IMAGES_DIR=/data/sari/private/images/editor
SARI_SIGNATURES_DIR=/data/sari/private/signatures
SARI_EXPORTS_DIR=/data/sari/generated/exports
SARI_CONTENT_DIR=/data/sari/content
SARI_TEMP_DIR=/data/sari/temp
SARI_BACKUPS_DIR=/data/sari/backups
SARI_LOGS_DIR=/data/sari/logs
```

Ces variables ne doivent jamais porter le préfixe `VITE_` : elles sont réservées au serveur et ne doivent pas apparaître dans le JavaScript du navigateur.

## Interface d’administration

Les chemins non verrouillés par l’environnement peuvent être modifiés dans :

```text
Paramètres → Stockage & chemins
```

La configuration est enregistrée dans `runtime/storage-paths.json`. Les variables Coolify restent prioritaires. Lors d’un changement, l’administrateur peut copier les fichiers existants avant la bascule. Les sources ne sont pas supprimées automatiquement.

## URLs publiques

Seuls deux espaces sont publics :

```text
/media/public/images/<dossier>/<image>
/media/public/files/<dossier>/<fichier>
```

Les images autorisées sont PNG, JPEG, WebP, GIF et ICO. Les fichiers publics sont servis en téléchargement. HTML, JavaScript et SVG téléversés ne sont pas servis par ces routes.

La GED, les profils, signatures, sauvegardes, journaux et données runtime restent privés. La GED continue de passer par `/api/ged/file/...` avec authentification.

## Initialisation et compatibilité

Au premier démarrage avec `SARI_DATA_ROOT` :

- les dossiers manquants sont créés ;
- les fichiers portables fournis dans `content/` sont copiés sans écraser les personnalisations ;
- l’ancien contenu `.runtime/` est copié vers le runtime persistant sans écrasement ;
- l’ancienne GED locale est copiée vers la GED persistante sans écrasement ;
- les chemins historiques restent utilisés lorsqu’aucune variable n’est définie.

Pour une migration GED existante pilotée depuis l’interface, modifier le chemin GED et laisser l’option de copie activée.
