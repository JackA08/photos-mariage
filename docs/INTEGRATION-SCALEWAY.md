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
| `WORKER_TOKEN_SHA256` | Empreinte du jeton aléatoire du traitement, jeton brut réservé à l’opérateur qui appelle la route interne |
| `MAX_UPLOAD_BYTES=52428800` | 50 Mio. Choisir la même valeur côté interface si cette limite est modifiée. |
| `FINALIZE_CONCURRENCY=1`, `PROCESSING_CONCURRENCY=1` | Une validation par instance et un traitement global au départ |

Créer un rôle de migration distinct si les règles du service le permettent.
Le rôle applicatif doit pouvoir lire et modifier les tables métier, sans
droits administrateur PostgreSQL. Restreindre l'IAM aux opérations du bucket
nécessaires. La readiness utilise HeadBucket. Les objets temporaires sont
écrits et lus sous `stage/`, le rôle d'entretien supprime ces seuls objets.
Les lectures et écritures applicatives concernent `originals/` et
`derivatives/`. Aucun outil prévu ici ne supprime les originaux. Vérifier la
granularité IAM effectivement disponible et séparer le rôle de purge si nécessaire.

## Publication et déploiement

1. Vérifier les tests, signer la validation de la branche et autoriser son intégration
   selon le processus du dépôt. Enregistrer le SHA de l’application et celui du
   dernier backend fonctionnel. Construire l’image Node.js 22 avec le Dockerfile.
2. Préparer l’environnement GitHub `scaleway-registry-publish` avec approbateur
   obligatoire et limites de branches. Le workflow `registry-manual.yml` est manuel.
   Le premier déclenchement laisse `publish` décoché. La publication requiert de
   cocher `publish`, de saisir `PUBLISH-SCALEWAY` et d’approuver le job. Le job utilise
   `SCW_REGISTRY_SECRET_KEY` sans l’afficher, republie uniquement le tag au SHA choisi,
   puis récupère l’image et vérifie l’ID et l’étiquette de révision. Conserver le digest.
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
   puis sonder `/healthz` et `/readyz`. La readiness vérifie la ligne de galerie, la migration métier la plus récente
   et l’accès au bucket, mis en cache 30 s après réussite. Synchroniser l’horloge.
   Vérifier les journaux côté plateforme. Exclure les corps, en-têtes
   d’autorisation, chaînes de requête des URLs signées et données des invités.
6. Sur un frontend de recette, changer les deux métas `og-api-adapter` et
   `og-api-base-url` de `index.html` vers `scaleway` et l’origine HTTPS de
   l’API. L’entrée admin est `?admin=1`. Mettre également à jour le nom de cache
   du service worker pour une modification de configuration. Garder l’URL
   historique dans les notes opérateur pour un retour arrière.
7. Amorcer les dérivés avec des appels authentifiés et contrôlés à
   `POST /v1/internal/jobs/process`. Chaque appel traite au plus un original
   avant de répondre. Tester d’abord l’appel à la main. Utiliser ensuite un
   appelant supervisé ou une planification explicitement autorisée. Si aucun
   appelant n’est autorisé, prévoir des lots opérateur avec `npm run
   process:photos -- 50` et une personne responsable pendant la fenêtre. La PWA
   n’appelle pas cette route et le conteneur ne lance pas un traitement de fond
   implicite. Adapter le délai d’appel et le délai HTTP du conteneur aux
   mesures. Sur arrêt ou dépassement, le bail de 10 min permet la reprise.
8. Programmer le nettoyage des autorisations abandonnées sur un poste opérateur
   autorisé (`npm run clean:uploads`). Une règle S3 éventuellement approuvée ne
   doit couvrir que `stage/`, avec un délai supérieur au bail effectif
   d’autorisation et à la grâce d’au moins un jour. L’interruption du nettoyage
   ne bloque pas les nouveaux envois.

## Recette réelle requise avant la bascule

- Certificat PostgreSQL, résolution de l’hôte, refus d’un CA incorrect, limites
  et latence du démarrage après descente à zéro.
- Le CORS du bucket est déjà annoncé pour `https://jacka08.github.io`, GET,
  PUT, HEAD, tous les headers et ETag exposé, cache 3 600 secondes. Vérifier un
  preflight des navigateurs iOS, Android et Chromium. Le bucket doit rester privé.
- Autorisation PUT SigV4 limitée à la clé temporaire, au type, à la longueur
  exacte et à 15 minutes. Vérifier la taille déclarée pour un Blob réel, y
  compris 50 Mio. Vérifier les refus d’une taille modifiée, d’une longueur omise,
  du mode chunked et d’une URL expirée directement contre un objet de test.
  Si la taille signée n’est pas appliquée par le fournisseur, suspendre la
  bascule. Évaluer une politique POST à plage de longueur avec compatibilité
  fournisseur et CORS POST, ou une passerelle HTTPS à lecture strictement
  bornée. Cette décision nécessite validation, notamment pour le débit.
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
