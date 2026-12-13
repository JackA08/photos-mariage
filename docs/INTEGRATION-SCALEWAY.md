# Préparer l’intégration Scaleway

Procédure réservée à une session ultérieure explicitement autorisée. Pendant
cette mission, aucun compte, service, workflow distant ou secret n’est utilisé.

## Infrastructure cible

| Composant | Valeur connue |
| --- | --- |
| Projet, région | `Mariage-311226`, Paris `fr-par` |
| Conteneurs | Espace `og-mariage-api` |
| Registre | `rg.fr-par.scw.cloud/og-mariage-registry`, privé |
| PostgreSQL | `og-mariage-db`, version 18, 0 à 1 vCPU selon la configuration constatée |
| Objets | `og-mariage-photos`, privé, Standard Multi-AZ, `https://s3.fr-par.scw.cloud` |
| IAM | `og-mariage-backend` et `og-mariage-github`, deux rôles séparés |

## Variables du backend

| Variable | Où la renseigner |
| --- | --- |
| `NODE_ENV=production`, `PORT=3000` | Configuration d’exécution, port conforme au conteneur |
| `DATABASE_URL` | Secret d’exécution avec rôle applicatif dédié et base cible. Aucun paramètre TLS dans l’URL. |
| `DATABASE_SSL=true` | Configuration, validation du certificat et du nom d’hôte |
| `DATABASE_CA_FILE` | Fichier PEM émis par le fournisseur lorsque la chaîne publique Node ne suffit pas |
| `PG_POOL_MAX=3` | Point de départ. Multiplier par le nombre d’instances et compter les connexions de migration. |
| `CORS_ORIGINS=https://jacka08.github.io` | Origine exacte du frontend, sans chemin ni joker |
| `S3_ENDPOINT=https://s3.fr-par.scw.cloud`, `S3_REGION=fr-par`, `S3_BUCKET=og-mariage-photos` | Configuration |
| `S3_PATH_STYLE=true` | Valider ce mode et l’hôte final utilisé par les URLs signées |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Secrets d’exécution de l’application IAM backend |
| `ADMIN_PASSWORD_HASH` | Secret d’exécution scrypt. Générer localement avec `node backend/src/hash-password.js`, mot de passe transmis sur stdin sans écho. |
| `WORKER_TOKEN_SHA256` | Facultatif. Hash du jeton utilisé uniquement pour le dépannage via l’endpoint HTTP authentifié. Le job planifié utilise PostgreSQL et S3 directement. |
| `MAX_UPLOAD_BYTES=52428800` | 50 Mio. Choisir la même valeur côté interface si cette limite est modifiée. |
| `FINALIZE_CONCURRENCY=1`, `PROCESSING_CONCURRENCY=1` | Une validation par instance API et un traitement global. Conserver la même valeur de concurrence worker sur tous les processus susceptibles de traiter. |
| `UPLOAD_GRANT_BYTES_PER_MINUTE=4294967296` | Plafond des nouveaux droits d’envoi, en octets déclarés par fenêtre glissante. Ce plafond protège la capacité S3 et ne remplace ni une disponibilité mesurée ni le contrôle du transfert. |
| `PROCESSING_JOB_LIMIT=100`, `PROCESSING_JOB_WINDOW_MS=120000` | Nombre d’originaux que le job peut traiter et fenêtre maximale de démarrage de nouvelles tâches. Le dernier traitement peut finir après cette fenêtre. |
| `PROCESSING_POLL_MS=2000` | Intervalle d’attente en mode `--watch`, réservé à un worker qui dispose réellement de CPU au repos. |

### Permissions minimales à vérifier

| Acteur | Opérations | Portée |
| --- | --- | --- |
| API runtime | `PutObject` avec `If-None-Match: *`, `GetObject` | PUT signé sur `stage/`, PUT conditionnel sur `originals/`, lecture des objets de ces préfixes et signature des GET. |
| API runtime, readiness | `HeadObject` sur `health/ready` | Provisionner le petit objet privé une fois avec un compte habilité. La permission de lecture de cet objet suffit pour la sonde si le fournisseur applique les droits attendus. |
| Worker planifié | `GetObject` sur `originals/`, `PutObject` sur `derivatives/` | Utiliser une identité séparée si la politique de l’organisation permet le cloisonnement par préfixe. Le worker n’a pas à lire les objets temporaires. |
| Règle de cycle de vie | Expiration et abandon des multipart sur `stage/` seulement, à trois jours ou plus | Configurer avec une identité opérateur habilitée aux règles de cycle de vie. Aucun droit DeleteObject n’est utilisé par le chemin normal. |
| Maintenance S3 exceptionnelle | `DeleteObject` sur `stage/` seulement | Identité séparée pour `npm run clean:uploads -- --delete-stage`. N’utiliser que si les droits sont réellement limités au préfixe. |
| Registry | Login, push d’un tag de recette, pull par l’identité GitHub | Restreindre `og-mariage-github` à `og-mariage-registry`. Prévoir une identité lecture seule du conteneur si le fournisseur en demande une. |

L’application n’utilise ni HeadBucket, ni ListObjects, ni CopyObject. Avec
certains stockages S3, l’objet absent retourne 403 si le rôle ne peut pas
lister le bucket. Le chemin nominal lit le dépôt présent avant la création
conditionnelle de l’original. Si un 403 laisse la présence indéterminée,
l’API conserve la photo côté client et signale une erreur temporaire.
Recetter ce cas avec les identités cibles. Si les rôles Scaleway existants
sont trop larges ou ne couvrent pas HeadObject, ajuster la politique de
ce bucket ou du préfixe concerné. N’accorder aucun rôle administrateur global.

Créer un rôle PostgreSQL de migrations, distinct du rôle d’exécution.
Le rôle d’exécution a besoin de lire et modifier les tables métier, de
supprimer les autorisations échues dans `upload_grants`, et d’utiliser les
séquences d’audit. Les sondes lisent la galerie et `schema_migrations`.
Transférer la propriété des objets SQL à un rôle de migration dédié et
vérifier les privilèges sur les futurs objets. L’identité de sauvegarde
reste l’administration authentifiée de l’application.

## Publication et déploiement

Pour la sauvegarde après fusion autorisée de la PR #23, utiliser exclusivement le [guide de construction de recette](IMAGE-RECETTE-PR23.md). La procédure historique ci-dessous concerne l’image API.

1. Vérifier les tests, signer la validation de la branche et autoriser son intégration
   selon le processus du dépôt. Enregistrer le SHA de l’application et celui du
   dernier backend fonctionnel. Construire l’image Node.js 22 avec le Dockerfile.
2. Préparer l’environnement GitHub `scaleway-registry-publish` avec approbateur
   obligatoire et limites de branches. Le workflow `registry-manual.yml` est manuel.
   Le premier déclenchement laisse `publish` décoché. La publication requiert de
   cocher `publish`, de saisir `PUBLISH-SCALEWAY` et d’approuver le job. Le job utilise
   `SCW_REGISTRY_SECRET_KEY` sans l’afficher. Chaque publication utilise un tag
   qui combine SHA, identifiant d’exécution et tentative. Le workflow retélécharge
   l’image et vérifie son ID et son étiquette de révision. Conserver le digest.
3. Un workflow `workflow_dispatch` peut être absent de l’interface s’il n’est pas
   reconnu sur la branche par défaut. Pour cette mission, utiliser uniquement les
   tests locaux ou le build local. Lors d’une future décision humaine, faire vérifier
   et intégrer le workflow sur la branche par défaut selon le processus normal,
   puis choisir le ref autorisé, ou faire publier manuellement l’image par
   l’opérateur depuis un checkout exact et un terminal approuvé. Ne pas modifier
   la branche par défaut pour effectuer une simple recette.
4. Sauvegarder la base et exécuter `npm run migrate` une seule fois depuis un
   environnement opérateur agréé doté des identifiants de migration et de la CA.
   Vérifier les versions dans `schema_migrations`. Le serveur ne migre pas au démarrage.
5. Déployer manuellement le digest dans le namespace, configurer les secrets,
   puis sonder `/healthz` et `/readyz`. Créer l’objet privé `health/ready`
   avant la recette. La readiness vérifie la ligne de galerie, la migration
   la plus récente et la présence du témoin, mise en cache 30 s après réussite.
   Synchroniser l’horloge.
   Vérifier les journaux côté plateforme. Exclure les corps, en-têtes
   d’autorisation, chaînes de requête des URLs signées et données des invités.
6. Sur un frontend de recette, changer les deux métas `og-api-adapter` et
   `og-api-base-url` de `index.html` vers `scaleway` et l’origine HTTPS de
   l’API. L’entrée admin est `?admin=1`. Mettre également à jour le nom de cache
   du service worker pour une modification de configuration. Garder l’URL
   historique dans les notes opérateur pour un retour arrière.
7. Configurer un déclenchement récurrent en préproduction. L’option cible
   utilise un job planifié Scaleway Serverless Jobs, si le projet, la région,
   la cadence et l’accès réseau le permettent. Utiliser le même digest que
   l’API et la commande `node src/process-photos.js --job`. Lui injecter les
   paramètres PostgreSQL et S3 de son rôle. Commencer par une occurrence
   toutes les deux minutes **si autorisée** et mesurer le débit. Vérifier
   la périodicité minimale chez le fournisseur, le dépassement d’une fenêtre,
   les codes de sortie, les journaux, les redémarrages et les attentes.
   Laisser une durée maximale permettant de finir le dernier traitement
   après la fenêtre de départ. Le bootstrap du job est à valider avant
   l’événement. Les photos confirmées constituent directement la file PostgreSQL.
8. Si la planification de jobs est indisponible, recetter le mode
   `node src/process-photos.js --watch` sur une instance worker dédiée avec
   CPU et au moins un replica réellement disponibles au repos, ou utiliser
   un scheduler autorisé qui appelle l’endpoint HTTP authentifié en boucle
   bornée. Aucun de ces modes ne doit supposer que l’API continue à tourner
   après une réponse. Une commande opérateur seule ne suffit pas pour l’événement.
9. Configurer la règle de cycle de vie limitée au préfixe `stage/` avant
   d’activer l’envoi. Le job purge jusqu’à 2 000 lignes PostgreSQL après
   48 h d’expiration par passage de maintenance. `--watch` fait cette
   maintenance au démarrage puis toutes les heures. S3 conserve les dépôts
   au moins trois jours. Vérifier les interactions avec le versionnage et
   examiner les dépôts S3 uniquement si la politique est cloisonnée.
   Aucun préfixe final ni objet témoin ne correspond à la règle.

## Recette réelle requise avant la bascule

- Certificat PostgreSQL, résolution de l’hôte, refus d’un CA incorrect, limites
  et latence du démarrage après descente à zéro.
- Le CORS du bucket est déjà annoncé pour `https://jacka08.github.io`, GET,
  PUT, HEAD, tous les headers et ETag exposé, cache 3 600 secondes. Vérifier un
  preflight des navigateurs iOS, Android et Chromium. Le bucket doit rester privé.
- Recetter dans [le protocole S3](RECETTE-S3-PREPROD.md) les conditions
  signées, les protections contre la réécriture, les pièces manquantes et
  la frontière exacte de 50 Mio. En cas d’écart, suspendre la bascule de l’adaptateur.
- Tester la lecture après écriture, les téléchargements avec
  `Content-Disposition` et les URLs signées à cinq minutes. Une ancienne URL
  de PUT ne doit toucher que `stage/`. Une URL GET émise avant le
  reverrouillage reste valide jusqu’à son expiration.
- Simuler un arrêt en cours d’envoi puis de traitement, la reconnexion, les
  délais réseau mobiles et la pression d’uploads simultanés. Vérifier un
  exemplaire représentatif de chaque format et les fichiers iPhone HEIC réels.
- Valider les fichiers HEIC/HEIF, la mémoire et le débit, l’inventaire et une
  sauvegarde de recette vérifiée avant tout envoi invité.

## Retour arrière

1. Revenir manuellement au digest précédent côté serveur si l’événement le
   requiert. Conserver les lignes des nouvelles migrations et leurs objets.
   Communiquer les retards de traitement. Ne pas lancer de migration inverse
   pendant que les clients envoient.
2. Pour rendre l’interface historique accessible, déployer la version actuelle
   avec la méta `gas` et l’URL Apps Script historique, puis renouveler le cache
   PWA. Les entrées Blob du parcours Scaleway restent dans IndexedDB jusqu’au
   retour de l’API Scaleway. Elles ne sont pas envoyées en JPEG ni supprimées
   par GAS. Éviter de déployer le code PWA du LOT 1 sur une file déjà migrée.
3. Remettre en route le dernier digest fonctionnel, rouvrir le parcours
   Scaleway et laisser les téléphones synchroniser leur file. La reprise
   exige le même bucket, la même base et les mêmes chemins d’objets.
