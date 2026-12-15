# Recette locale des lots 2 à 7

## Environnement et exécution

Node.js 22.23.5, Chromium headless, PostgreSQL isolé 16 puis 18, données de
synthèse et passerelles S3 locales. Aucun test ne touche le bucket, la base,
le registre ou l’application Google réels.

- Depuis `backend/`, lancer `npm run check` et `npm test` avec
  `TEST_DATABASE_URL` vers une base locale dont le nom finit par `_test`.
- Pour la charge et les images synthétiques, lancer `node --test
  backend/test-support/benchmark.cjs` depuis la racine.
- Pour S3, démarrer une passerelle VersityGW locale sur le port 55439 avec
  région `fr-par`, accès `local-test`, secret synthétique
  `synthetic-local-password`, puis lancer `node --test
  backend/test-support/s3-roundtrip.cjs`. Le test crée un bucket synthétique
  unique dans l’instance locale. Dans S3Mock, le même essai montre que le
  simulateur accepte une longueur modifiée et ne valide pas cette propriété.
  VersityGW l’a refusée avec HTTP 403, ainsi qu’un PUT sans signature.
- Pour Chromium, installer `playwright-core` dans un dossier de travail
  ou l’exposer via `NODE_PATH`. Lancer `node
  backend/test-support/chromium-uploads.cjs` puis `node
  backend/test-support/chromium-gallery.cjs chemin-captures`. Chromium
  réel reste une simulation du navigateur mobile et de ses dimensions.
- Pour reproduire le HEIC, utiliser Python avec Pillow et pillow-heif
  uniquement pour fabriquer les fichiers de test. Lancer `python
  backend/test-support/build-heic-fixtures.py chemin --large`, puis `node
  backend/test-support/heic-check.cjs chemin/synthetic-640.heic
  chemin/synthetic-8000.heic`.

## Fonctionnel, intégrité et résilience

Les tests confirment l’idempotence, la relance d’un envoi, le refus d’une
preuve incorrecte, la pérennité de l’original après une tentative d’écriture
sur l’ancienne clé temporaire, la reprise après une erreur PostgreSQL et
après l’instanciation d’une nouvelle API, la migration IndexedDB et la
conservation des anciennes données. Le navigateur reprend la file hors ligne
au rechargement et limite les transferts à trois dans le test. Chromium
a aussi interrompu une connexion PUT et confirmé la reprise, puis
vérifié le format JPEG et les lots historiques avec un faux Apps Script.
La santé
fonctionne pendant une panne de la base et la readiness récupère.

Les dérivés conservent l’orientation EXIF testée, sans EXIF, XMP ni IPTC.
Le traitement rejoué après bail expiré ne laisse pas l’ancien traitement
publier son résultat. Un échec de décodage conserve la preuve d’origine.
Le verrouillage couvre les trois variantes. Les recherches sont exécutées
sur la base, et un test franchit plusieurs pages dont les dates ne diffèrent
que de quelques microsecondes. Les tests administratifs couvrent refus sans
session, origine incorrecte, limite de connexion, expiration, révocation,
horaires avec décalages et journalisation.

## Charge locale

Le banc de charge de l’issue #21 mesure en complément le parcours d’envoi complet pour 10, 25 et 50 invités. [Rapport comparatif](RAPPORT-CHARGE-ENVOIS.md)

Chaque ligne simule un lot de clients adressant des requêtes à l’API sans
temps de lecture humain. Le stockage des liens retournés est simulé en
mémoire, le pool PostgreSQL local a 8 connexions. Les mesures dépendent de la
charge de la machine partagée et ne dimensionnent pas directement Scaleway.

| Références | Invités concurrents simulés | Latence p95 galerie | Requêtes/s | RSS du processus | Erreurs |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 4 000 | 10 | 157 ms | 63 | 83 Mio | 0 |
| 4 000 | 50 | 495 ms | 94 | 90 Mio | 0 |
| 4 000 | 100 | 622 ms | 152 | 109 Mio | 0 |
| 4 000 | 200 | 1 302 ms | 145 | 123 Mio | 0 |
| 20 000 | 10 | 131 ms | 74 | 157 Mio | 0 |
| 20 000 | 50 | 443 ms | 105 | 160 Mio | 0 |
| 20 000 | 100 | 1 241 ms | 78 | 152 Mio | 0 |
| 20 000 | 200 | 634 ms | 285 | 158 Mio | 0 |

Le parcours exhaustif sans doublon a pris 2,68 s pour 4 000 références et 6,78 s pour 20 000.
Les lots de 10, 50, 100 et 200 réservations ont pris 133, 434, 1 344 et
1 985 ms sans erreur. Au pic de 200 clients, Node a consommé environ
788 ms CPU sur 4 000 lignes et 569 ms CPU sur 20 000. Le test de charge
réserve des fichiers déclarés de 4 Mo sans transférer ces fichiers. Le test
S3 mesure un aller-retour fonctionnel sur un JPEG synthétique. Le débit réel
de 200 transferts, sur réseau mobile ou avec une sauvegarde simultanée, reste
à mesurer.

| Entrée de synthèse | Dérivés | Durée locale | RSS maximale mesurée |
| --- | --- | ---: | ---: |
| JPEG 12 MP | 2 000 / 480 px | 365 ms | 216 Mio |
| JPEG 24 MP | 2 000 / 480 px | 357 ms | 316 Mio |
| JPEG 48 MP | 2 000 / 480 px | 618 ms | 573 Mio |
| HEVC 640 × 480 déclaré HEIC puis HEIF | JPEG et WebP | 290 ms | 104 Mio |
| HEVC 48 MP déclaré HEIC puis HEIF | JPEG et WebP | 3 179 ms | 648 Mio |

Les RSS JPEG incluent la préparation du fichier synthétique dans le
processus. Les HEVC sont pré-générés, le décodage utilise un thread de travail
isolé et le moteur WebAssembly de libheif. Le build Sharp standard refusait
ce codec. La recette couvre deux images fixes HEVC. Les profils iPhone
réels, séquences, HDR et l’orientation propre à certains modèles restent à
valider. Examiner les obligations LGPL-3.0 de libheif-js avant distribution
d’une image intégrant cette dépendance.

## Graphisme et contrôles restants

Captures à 390 × 844 dans `docs/captures/`. Navigation testée à 320 × 568,
390 × 844 et 430 × 932. Les vignettes dans les captures sont des objets
de test, servis par la fausse galerie. L’application reprend la composition
verticale, l’ivoire, le bordeaux, le doré, les libellés, les pictogrammes
existants et la grille à deux colonnes. Les références comprennent des
feuillages détaillés, des ombres végétales et un monogramme manuscrit.
Les fichiers graphiques sans éléments d’interface et les polices réutilisables
ne sont pas fournis. Le fond, le monogramme de substitution, l’équilibre
vertical et les proportions de certains contrôles sont encore visiblement
différents. Les écrans complémentaires restent sans feuillage inférieur.

Reste à mesurer la vitesse d’un vrai PUT près de 50 Mio, les quotas IndexedDB
sur OS mobiles, la perte de débit après saturation, le partage natif iOS,
la reprise d’onglets suspendus et les cas de bascule entre deux générations
mises en cache. Voir [Recette mobile](RECETTE-MOBILE.md) et
[Intégration Scaleway](INTEGRATION-SCALEWAY.md).
