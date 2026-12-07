# Corrections post-audit V2.1

## Résumé

Les corrections partent de `f980a78` sur la branche locale
`codex/lots-2-7`. Les P0 sont implémentés et testés localement. Le backend
et le worker peuvent utiliser le même digest, avec deux rôles et deux
budgets de ressources. L’intégration en préproduction exige de vérifier
les conditions PUT chez Scaleway, de configurer une planification et de
faire un essai sous les ressources réellement proposées.

L’adaptateur distribué reste Google Apps Script. Le graphisme, les maquettes
et les assets n’ont pas changé. Aucun push, merge, PR, déploiement, accès
aux secrets ou accès à des ressources réelles Scaleway ou Apps Script.
Le LOT 8 reste en attente.

| Priorité | Constat initial | Correction |
| --- | --- | --- |
| P0 | Une commande ou un appel manuel pouvait être le seul réveil du worker. | Job récurrent borné et mode continu pour un runtime actif. Le bail et l’état PostgreSQL survivent au redémarrage. |
| P0 | La clé de dépôt pouvait être réécrite tant que l’URL restait valide. L’écriture finale reposait sur la clé déterministe et la vérification d’empreinte. | Création conditionnelle des objets temporaires et finaux, vérification en flux, preuve après relecture durable et suivi des renouvellements. |
| P0 | Lecture et empreinte en mémoire, décodages répétés et peu de marge pour les gros HEIC. | Fichier temporaire borné, dérivés créés à partir d’une seule lecture des pixels, thread HEVC attendu jusqu’à sa sortie, allocateur Linux limité à deux arènes. |
| P1 | HeadBucket et purge applicative pouvaient nécessiter des droits trop larges. | HeadObject sur un seul témoin privé. Purge SQL indépendante et politique de cycle de vie limitée au dépôt. |
| P1 | Les deux versions PostgreSQL n’étaient pas rejouées sur la même révision. | Matrice GitHub Actions et 42 tests locaux réussis sur chacune. Image Node 22 épinglée, contrôle non-root et publication sous tag unique. |

## Mécanisme de traitement automatique

La confirmation durable fait passer la photo à `stored` dans PostgreSQL.
Une planification fait exécuter `node src/process-photos.js --job` avec le
même digest que l’API. Le job démarre au plus 100 traitements et cesse d’en
démarrer après 120 s. Ces limites sont configurables. Il sort si la file
est vide. La requête SQL requalifie jusqu’à 100 baux expirés à la fois et
réclame la plus ancienne tâche disponible. Un verrou transactionnel et le
nombre de baux actifs imposent un slot pour l’ensemble des workers au
démarrage, même si plusieurs invocations se chevauchent. Tout résultat
est rattaché à un numéro de tentative. Une invocation retardée n’écrase
pas le résultat de la tentative qui l’a remplacée.

Les délais réseau ou décodage temporaires déclenchent un délai de reprise
persisté, avec trois tentatives au maximum. Le décodage définitivement
invalide est marqué comme tel. Un arrêt brutal laisse un bail de dix
minutes, récupéré par une invocation ultérieure. L’original confirmé
reste disponible pour la sauvegarde, même sans dérivés. Le verrouillage
de la galerie ne suspend pas la création des dérivés.

**Option cible** en préproduction, un job planifié Scaleway Serverless Jobs
avec la même image, si le projet permet le nombre d’invocations, l’identité et
l’accès réseau nécessaires. La commande du job et les réglages sont prêts.
La cadence minimale, l’accès au registre et à PostgreSQL, le timeout, la
facturation et la disponibilité de cette option en région Paris exigent une
vérification autorisée. Une cadence initiale de deux minutes est proposée
pour la recette si elle est permise. Prévoir un timeout couvrant la fenêtre
de départ et un traitement lent après cette fenêtre. Surveiller la durée
écoulée depuis le dernier succès et le plus ancien original en attente.

Alternatives examinées :

- **Traitement après réponse de l’API** écarté car l’exécution après réponse
  et le CPU au repos ne sont pas garantis en environnement serverless.
- **Rendu synchrone dans la confirmation** écarté car les invités doivent
  pouvoir recevoir la preuve de conservation indépendamment du décodage.
- **Worker continu dédié** disponible avec `--watch` si le runtime testé
  garantit du CPU même sans requête. Il peut augmenter le coût d’inactivité
  et maintenir PostgreSQL éveillé.
- **Scheduler appelant le worker HTTP** possible si les jobs directs sont
  indisponibles. L’endpoint requiert un jeton et traite une photo à la fois.
  Recetter la fréquence, le coût et le timeout avant de retenir cette option.
- **Broker externe** écarté car PostgreSQL possède déjà les états et les baux.

## Upload, sécurité et permissions

Un droit de PUT est limité à une clé temporaire, au type, à la longueur
déclarée, à `If-None-Match: *` et à quinze minutes. Les nouvelles
autorisations, y compris renouvelées, sont bornées par des seuils de
nombre et d’octets déclarés par fenêtre. Ces seuils ne mesurent ni les
octets réels reçus au réseau ni la dépense. Le SHA-256 et la longueur réelle
sont vérifiés lors de la confirmation, en flux, avec une limite de 50 Mio
à la réservation. Le serveur vérifie la signature de format, les
marqueurs d’intégrité structurelle et les dimensions avant de publier.
La limite est de 48,1 Mpx et 16 384 pixels par côté. Le rendu réalise
ensuite le décodage complet et peut encore rejeter un flux dont les
marqueurs et les dimensions étaient acceptables.

Le PUT final utilise la création conditionnelle avec la clé déterminée
par la photo et son empreinte. Seule la relecture des bons octets suivie
d’une confirmation SQL donne la preuve. Un 412 sur un PUT client ne vaut
jamais preuve. IndexedDB conserve le Blob jusqu’à la confirmation et
peut reprendre avec une nouvelle autorisation. L’API utilise le dépôt
présent avant de tenter de lire un original potentiellement absent.
Le comportement d’un GET absent sans droit de liste peut différer suivant
le fournisseur. La compatibilité des PUT conditionnels, les CORS et la
capacité du stockage à rejeter avant de consommer le corps restent des
conditions critiques de bascule.

L’API utilise GetObject et PutObject, ainsi que HeadObject sur
`health/ready`. La sonde contrôle également PostgreSQL et la dernière
migration. Aucun HeadBucket, ListObjects ou CopyObject n’est utilisé.
Le worker lit `originals/` et écrit `derivatives/`. Dissocier le rôle
PostgreSQL propriétaire des migrations du rôle de lecture et écriture
d’exécution. La purge en base nécessite uniquement DELETE sur
`upload_grants` dans la chaîne de traitement. La purge manuelle est
réservée à une identité pouvant supprimer sous `stage/` seulement, après
validation de son périmètre.

La politique S3 attendue expire les objets sous `stage/` après au moins
trois jours. Une autorisation expirée reste utilisable pour la reprise
serveur pendant 48 h. Le worker purge ensuite les lignes PostgreSQL.
La commande manuelle de secours supprime uniquement les objets
temporaires dont les autorisations sont sorties de cette fenêtre, et
requiert une option explicite. Les fichiers de travail locaux sont
supprimés dans un bloc `finally`. En cas de fermeture forcée d’un
processus sans renouvellement du conteneur, vérifier l’espace temporaire
avant un nouveau démarrage. Aucun mécanisme ne supprime un original
confirmé. La procédure minimale de test du fournisseur est dans
[RECETTE-S3-PREPROD.md](RECETTE-S3-PREPROD.md).

## Vérifications exécutées

| Vérification | Résultat |
| --- | --- |
| Node.js 22 et PostgreSQL 16 | 42 tests réussis, aucun échec ni test ignoré. |
| Node.js 22 et PostgreSQL 18 | Les mêmes 42 tests réussis, aucun échec ni test ignoré. Au jalon précédent, la suite sous PostgreSQL 18 avait été exécutée avant l’ajout d’un test de service worker sans dépendance SQL. Cela expliquait 37 contre 36. |
| VersityGW local | Deux tests réussis, avec processus `--job` distinct, refus de tailles différentes, d’un PUT non signé, d’un PUT sans condition, d’un transfert chunked, d’une URL expirée et d’une réécriture. La sonde a été vérifiée sans puis avec témoin. Le JPEG de 50 Mio a été confirmé octet pour octet et 50 Mio + 1 a été refusé à la réservation. |
| PostgreSQL et reprise | Les suites couvrent la double confirmation, deux instances API, une finalisation interrompue et reprise, le bail expiré, les tâches récupérées quand le worker attend, et la purge sans droit S3. |
| Chromium | Migration IndexedDB, hors ligne, réouverture, PUT interrompu, perte de réponse après dépôt, 412, reprise, preuve incorrecte et compatibilité Apps Script simulée. La galerie et l’administration ont été vérifiées aux tailles déjà définies dans la recette. |
| Confidentialité | La fixture JPEG contient effectivement une entrée GPS dans l’EXIF. Les dérivés JPEG et WebP ne contiennent ni EXIF, ni XMP, ni IPTC. Les octets de l’original sont vérifiés dans la suite S3. |
| Non-régression | La suite couvre aussi la galerie fermée, les sessions, la recherche et la pagination, les fichiers de sauvegarde corrompus et leur récupération. Les workflows se chargent localement en YAML. |

Les tests non exécutés concernent Scaleway réel, les identités IAM de
production, la planification réelle, la politique S3 après un délai
calendaire et le dépôt au registre. Ces actions requièrent une autorisation
ultérieure. Les tests de consommation effective à 250/500 mVCPU ou
1/2 Gio sont bloqués par le runtime Docker local. Les téléphones et les
profils HDR réels ne font pas partie de cette recette Chromium.

### Mesures CPU et mémoire

Chaque cellule affiche le **pic RSS en Mio**, suivi de la durée murale
et du temps CPU maximaux en secondes. Trois répétitions par combinaison,
45 rendus au total, avec synthèse des fichiers séparée du rendu.
Les HEIF sont des fichiers HEVC présentés sous marque `mif1`. Les profils
HEIC réels et HDR n’ont pas été généralisés à partir de ces données.

| Format | 12 Mpx | 24 Mpx | 48 Mpx |
| --- | ---: | ---: | ---: |
| JPEG | 140 / 0,87 / 0,87 | 99 / 0,66 / 0,68 | 145 / 0,88 / 0,94 |
| PNG | 162 / 0,76 / 0,81 | 207 / 0,93 / 0,99 | 199 / 1,49 / 1,57 |
| WebP | 165 / 0,61 / 0,66 | 144 / 0,82 / 0,97 | 166 / 0,93 / 1,13 |
| HEIC | 342 / 1,28 / 1,59 | 532 / 1,64 / 1,97 | 714 / 3,60 / 4,00 |
| HEIF | 349 / 1,10 / 1,38 | 538 / 2,07 / 2,66 | 716 / 3,32 / 3,78 |

Aucune erreur. Une seconde séquence de **12 HEIC de 48 Mpx** avec
`MALLOC_ARENA_MAX=2` et attente de sortie du thread a donné 645 à
663 Mio RSS, 2,89 à 5,03 s de durée et 3,29 à 5,68 s CPU. Dans un même
processus local, la confirmation d’un JPEG valide de **50 Mio** pendant
un traitement HEIC 48 Mpx a donné **691 à 808 Mio RSS** et une confirmation entre 1,42 et 1,75 s. La mesure incluait le client de test et la passerelle
répondait en boucle locale. Ces valeurs ne représentent ni deux
instances distinctes ni la latence Scaleway.

Docker a accepté `--cpus=.25 --memory=1g`, mais les valeurs effectives
dans le conteneur étaient 2 CPU et 8 Gio. Le runtime rootless n’applique
pas les limites enfants. Aucune mesure sous quotas effectifs de
250/500 mVCPU ou de 1/2 Gio n’est revendiquée. Le pic mesuré exclut
512 Mio dans les scénarios HEVC. Recetter une **API isolée à 250 mVCPU
et 1 Gio**, ainsi qu’un **worker à 500 mVCPU et 2 Gio**, sous réserve
que ces combinaisons soient proposées. Comparer à 500 mVCPU / 1 Gio
avec des photos réalistes si une réduction de coût est nécessaire.
Conserver un slot de traitement pour démarrer. Sharp utilise une seule
unité de concurrence native par processus et son cache est désactivé.
Le raster sRGB partagé par les deux dérivés est limité à 2 000 pixels
par côté. Un HEVC de 48 Mpx demande encore environ 183 Mio pour son
raster RGBA, auxquels s’ajoutent le décodeur WebAssembly et libvips.
Le réglage de l’allocateur et l’attente de sortie du thread réduisent
la rétention observée, sans imposer de limite de mémoire au runtime.
Prévoir un espace temporaire de plus de 50 Mio par slot plus marge.

## Publication, budget et préproduction

Le Dockerfile épingle l’image officielle Node 22 et utilise `npm ci`.
Le **build standard** a échoué à l’étape npm dans ce Cloud. La sonde npm
dans l’image de base a reproduit `SELF_SIGNED_CERT_IN_CHAIN`. Le **build
avec cache npm local** a réussi avec un contexte temporaire et un
`npm ci --offline`. TLS n’a pas été désactivé. L’image obtenue démarre
sous Node 22.23.5 et UID 1000, charge Sharp et le décodeur HEIC, applique
les sept migrations et répond 200 sur les deux sondes avec PostgreSQL 16
et VersityGW. La vérification a confirmé l’absence de `/app/.env` et de
variables de secrets applicatifs injectées dans l’image. `npm audit`
n’a signalé aucune vulnérabilité connue au moment de la mesure.
Le workflow vérifie les deux versions de PostgreSQL, l’utilisateur
non-root et le chargement de Sharp et du décodeur HEIC. Une publication
ultérieure exige le workflow présent sur la branche par défaut selon le
processus protégé, un déclenchement manuel, la confirmation
`PUBLISH-SCALEWAY` et l’environnement approuvé. Le tag contient le SHA
et l’identifiant d’exécution. L’image est repullée et comparée avant
d’utiliser son digest. En alternative, une personne habilitée peut
construire et publier une image issue d’un checkout exact en suivant la
procédure du dépôt, après validation. Aucun changement de branche
distante n’est requis uniquement pour la recette locale.

Le [budget actualisé](BUDGET-SCALEWAY.md) détaille les environnements CPU/RAM,
les invocations vides, les coûts du registre, de PostgreSQL, du stockage,
des transferts et du test. La cible de 20 € TTC ne peut être confirmée
sans prix unitaires, cadence, délais facturés, TVA et conditions effectives
de l’offre de 750 Go. La vérification humaine de ces données ne doit
entraîner aucun arrêt automatique de collecte.

Procéder dans cet ordre pour la préproduction :

1. Valider le digest candidat, vérifier les obligations de redistribution
   de libheif-js et autoriser la voie de publication. Conserver un digest
   de repli.
2. Préparer les rôles minimaux, le réseau TLS, la base de recette et les
   paramètres PostgreSQL. Appliquer les sept migrations avec le rôle dédié.
3. Configurer le bucket privé, le témoin `health/ready`, CORS et le cycle
   de vie `stage/`. Préparer les variables d’identité avec des valeurs
   injectées hors dépôt. La liste complète est dans
   [INTEGRATION-SCALEWAY.md](INTEGRATION-SCALEWAY.md).
4. Déployer l’API de recette et configurer le trigger du worker.
   Confirmer qu’une photo apparaît sans appel opérateur après un
   redémarrage et sous la cadence visée.
5. Exécuter le protocole S3 en commençant par les petits fichiers.
   Mesurer le refus au niveau du stockage avant le test unique à 50 Mio.
6. Mesurer l’API et le worker sous leurs quotas réels. Vérifier la file
   à la cadence de pointe, le coût, la reprise et la purge différée.
7. Utiliser uniquement le frontend de recette avec Scaleway. Faire la
   [recette sur iPhone et Android](RECETTE-MOBILE.md), puis la restauration
   et le téléchargement d’une sauvegarde vérifiée. Valider la bascule
   et le retour arrière avant d’agir sur la production.

### Variables à préparer

- API et worker, `NODE_ENV`, `DATABASE_URL`, `DATABASE_SSL`,
  `DATABASE_CA_FILE`, `PG_POOL_MAX`, `S3_ENDPOINT`, `S3_BUCKET`,
  `S3_REGION`, `S3_PATH_STYLE`, `S3_ACCESS_KEY_ID` et `S3_SECRET_ACCESS_KEY`.
- API, `PORT`, `CORS_ORIGINS`, `ADMIN_PASSWORD_HASH`,
  `MAX_UPLOAD_BYTES`, `FINALIZE_CONCURRENCY`,
  `UPLOAD_GRANT_BYTES_PER_MINUTE`. `WORKER_TOKEN_SHA256` n’est utile
  que si la route de secours doit être ouverte.
- Worker, `PROCESSING_CONCURRENCY`, `PROCESSING_JOB_LIMIT`,
  `PROCESSING_JOB_WINDOW_MS` et `PROCESSING_POLL_MS` en mode continu.
- Workflow de publication, `SCW_REGISTRY_SECRET_KEY` dans
  l’environnement protégé approuvé. Ne pas l’injecter dans Docker.

## Risques, fichiers et estimation

| Niveau | Condition restante |
| --- | --- |
| Critique pour la mise en service | Le fournisseur doit confirmer la taille signée, la création conditionnelle et la protection du transfert. Une preuve après envoi ne démontre pas un rejet précoce. |
| Critique pour la mise en service | Un trigger autorisé doit continuer à fonctionner sans intervention pendant l’événement. Confirmer cadence, réseau, compte, ressources et visibilité des échecs. |
| Majeur | Mesurer quotas CPU/RAM, photos HDR et codecs réels, coûts et espace disque temporaire. |
| Majeur | Aucun appareil physique testé. Valider Safari iOS et PWA, Android, quotas IndexedDB, partage et téléchargements. |
| Mineur | Un PUT refusé tardivement peut consommer du réseau. Les autorisations invalidées côté API peuvent rester valides jusqu’à expiration. Les données GPS peuvent rester dans l’original téléchargeable, comme annoncé dans la proposition de confidentialité. |

Le rapport considère la photographie du mariage comme une charge
intermittente avec des pointes. Les chiffres de laboratoires locaux ne
garantissent aucun débit ni aucun délai en production. La fidélité des
maquettes relève du chantier indépendant annoncé.

**Note technique indicative de 82/100.** Conservation et upload 19/22,
worker 17/21, performance 13/16, intégration et coût 14/16, tests 12/14,
appareils et confidentialité 7/11. L’écart reflète les validations
fournisseur, les quotas, les mobiles et le coût restant à observer.

Compter **2 à 4 heures** pour préparer la préproduction une fois la
publication, les rôles et le service de planification autorisés. Prévoir
**6 à 12 heures** supplémentaires pour la recette S3, la mesure sous quotas,
les téléphones, le coût et la décision de bascule, avec un délai de
calendrier supplémentaire pour observer le cycle de vie. Si la signature
ou la planification ne sont pas disponibles, prévoir un chantier séparé
avant la production.

Les fichiers modifiés sont recensés dans
[FICHIERS-CORRECTIONS-POST-AUDIT.txt](FICHIERS-CORRECTIONS-POST-AUDIT.txt).
Les principaux changements concernent `backend/src/`, la migration 007,
la logique de reprise `photo-queue.js`, les tests et les deux workflows.
Les commits de cette mission se listent avec `git log --oneline f980a78..HEAD`.
Le nouveau bundle peut être importé dans tout clone possédant le commit de
référence des lots 2 à 7 `ff586c2`.
