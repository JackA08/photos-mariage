# Rapport final · Photos Mariage O&G

## Synthèse

Les lots 2 à 7 sont implémentés sur la branche locale
`codex/lots-2-7` de `JackA08/photos-mariage`, issue du commit
`ff586c2d9b8ca346e2815776e394f6856ca9da54`. Les tests locaux couvrent
la chaîne de conservation et de sauvegarde avec des fichiers synthétiques.
L’adaptateur distribué reste Google Apps Script. La bascule requiert des
contrôles sur Scaleway, sur iPhone et Android réels, ainsi qu’une validation
graphique.

| Lot | État | Résultat et action restante |
| --- | --- | --- |
| 1 — Socle | 100 %, audit local | 26 tests initiaux sur Node.js 22 et PostgreSQL 16. Le point de départ était propre. |
| 2 — Envois | 90 %, testé localement | Originaux, reprise individuelle, migration IndexedDB et preuve durable. Vérifier la signature Scaleway et les quotas mobiles. |
| 3 — Traitement et galerie | 85 %, testé localement | JPEG/WebP, décodage HEVC de synthèse, bail persistant, galerie paginée et confidentialité. Valider la charge, les formats réels et les maquettes. |
| 4 — Administration | 90 %, testé localement | Connexion, session de 2 h, programmation Paris, ouverture, verrouillage et audit. Configurer le hash de production hors dépôt. |
| 5 — Intégration | 85 %, en attente de validation humaine | TLS, readiness, procédure de bascule/repli, workflow manuel et modèle de coût. Vérifier les prix et les paramètres fournisseur. |
| 6 — Qualité | 80 %, testé localement | Resilience, S3 local, tests de charge et trois dimensions Chromium. Recette réseau et appareils physiques à compléter. |
| 7 — Sauvegarde | 90 %, testé localement | Inventaire, reprise ciblée, SHA-256, CSV et copie indépendante vérifiés. Faire la recette PowerShell et contrôler les originaux réels avant arrêt. |

Les pourcentages sont des estimations par périmètre, pas des indicateurs de
déploiement. Le tableau détaillé et les décisions sont dans
[AVANCEMENT-LOTS-2-7.md](AVANCEMENT-LOTS-2-7.md).

## Architecture et décisions de conservation

Le navigateur garde le fichier d’origine en IndexedDB, identifie chaque
envoi avec une clé persistante et demande un PUT de courte durée sur un
objet temporaire privé. La signature lie la clé, la taille et le type.
Express lit les octets dans la limite de la taille annoncée, vérifie la
signature de format, les dimensions et le SHA-256, écrit la copie originale
avec ses propres droits puis la relit. La table PostgreSQL enregistre
l’emplacement et la preuve de façon durable. Une URL de navigateur peut
réécrire son objet temporaire pendant sa validité. Elle ne donne aucun droit
sur une clé d’original. Toutes les tentatives légitimes sur une même
clé finale doivent présenter la même empreinte. Si la base tombe après
l’écriture, une tentative ultérieure relit et réconcilie cette copie.
Le navigateur ne retire le Blob qu’après avoir reçu et vérifié la preuve
individuelle, dans la même transaction IndexedDB qui enregistre le reçu.

Les fichiers compressés avant la migration gardent leurs octets actuels et
une indication de provenance. Aucun code ne peut reconstituer le fichier
avant cette ancienne compression. IndexedDB dépend du stockage du téléphone,
des règles d’éviction du navigateur et d’une prochaine ouverture en ligne.
Une photo encore hors ligne et jamais réservée n’apparaît pas dans la base.

Le traitement utilise une tâche dans PostgreSQL, un bail de dix minutes,
trois essais maximum et un identifiant de tentative qui empêche une tâche
expirée de publier ses dérivés. Les aperçus JPEG et les miniatures WebP sont
indépendants de l’original. La galerie délivre des liens privés à durée
maximale de cinq minutes. Le verrouillage refuse les nouvelles lectures.
Les liens déjà délivrés peuvent fonctionner jusqu’à leur expiration.

Les bibliothèques S3 du SDK AWS fournissent le protocole et la signature
SigV4. Sharp vérifie les en-têtes et produit les dérivés. Le décodage HEVC
utilise en complément `heic-decode` et `libheif-js` dans un thread
indépendant afin que le décodage WebAssembly ne monopolise pas la boucle
HTTP. Aucun service supplémentaire n’est requis par l’application.
Le déclenchement reste explicite par appel authentifié ou par CLI opérateur.
Tester la cadence et l’arrêt propre sur le service autorisé.

Pour l’administration, un jeton aléatoire de 256 bits reste en mémoire
dans la page et seul son hash est conservé côté serveur. Les sessions
ont deux heures et peuvent être révoquées. L’authentification est protégée
par scrypt et des limites persistantes, et les événements d’administration
sont tracés sans secret. La limitation de connexion concerne l’administration.
Les invités ne partagent pas de quota par IP. Le choix du filtre « Mes Photos »
est basé sur le nom déclaré, en cohérence avec le parcours sans compte.

## Tests et performance

La suite finale passe sur PostgreSQL 16 avec 37 tests réussis, aucun ignoré.
PostgreSQL 18 passe 36 tests, aucun ignoré, avant l’ajout d’un contrôle
du service worker sans dépendance à la base. Les migrations s’exécutent
dans des schémas de test séparés. Le contrôle syntaxique, les références
OpenAPI et la syntaxe des workflows sont vérifiés. `npm audit --omit=dev`
remonte zéro vulnérabilité connue au moment du test. VersityGW local rejette une
longueur modifiée et un PUT non signé. S3Mock accepte une longueur modifiée,
ce qui borne la portée de son test de compatibilité. Chromium vérifie la
migration de la file, la persistance malgré une preuve erronée, le
rechargement hors connexion, la reprise après une coupure de transfert et
trois PUT simultanés. Il a aussi exécuté les actions de galerie,
téléchargement et administration à 320 × 568, 390 × 844 et 430 × 932.
Le script de sauvegarde a détecté un fichier corrompu et un objet distant
manquant, retéléchargé seulement le fichier altéré et vérifié une seconde
copie.

Le build Docker direct rencontre un certificat du proxy non reconnu dans
le conteneur (`SELF_SIGNED_CERT_IN_CHAIN`). La variante locale de build à
cache npm a produit l’image testée sans désactiver la validation TLS.
Le test de démarrage a révélé que le checkout Cloud avait des fichiers
lisibles par leur propriétaire seul. Le Dockerfile rend les fichiers
applicatifs lisibles par l’utilisateur non privilégié `node`, en gardant
leur écriture sous contrôle de root. Les six migrations se sont exécutées
dans l’image corrigée et les deux sondes ont répondu `ok` et `ready`
avec PostgreSQL 16 et VersityGW, entièrement en local.

La simulation a parcouru 4 000 et 20 000 entrées, sans doublon. Les pics
locaux de 10, 50, 100 et 200 clients n’ont produit aucune erreur dans
la mesure finale. Les réservations 200 concurrentes ont fini en 1,99 s.
Les JPEG de synthèse de 12, 24 et 48 MP ont donné les dimensions attendues.
Les RSS mesurées à 48 MP ont culminé à 573 Mio sur JPEG et 648 Mio sur HEVC.
Ces valeurs motivent une recette avec 1 Gio avant d’envisager 512 Mio.
Les deux conteneurs HEVC de test ont été acceptés avec les déclarations
HEIC et HEIF. Il reste à tester les appareils, les profils d’images
réels, les quotas, le débit réel des gros fichiers et les reprises sous
charge. Les tableaux et les commandes de reproduction sont dans
[RESULTATS-RECETTE-LOCALE.md](RESULTATS-RECETTE-LOCALE.md).

## Graphisme et captures

L’interface reprend les compositions verticales, la palette, les icônes
existantes, les libellés validés et les deux colonnes de la galerie. Les
écrans complémentaires restent sans feuillage inférieur. L’ornement
végétal et les ombres des planches n’ont pas d’asset fidèle et réutilisable
fourni. Les polices de production ne sont pas incluses. Le monogramme de
substitution et plusieurs proportions diffèrent des maquettes. La galerie
des captures affiche des vignettes synthétiques et l’administration ajoute
les actions de programmation, de reverrouillage et de déconnexion.

Les huit captures figurent dans `docs/captures/`.

| Écran | Capture Chromium |
| --- | --- |
| Accueil | [Accueil](captures/01-accueil.png) |
| Identification | [Identification](captures/02-identification.png) |
| Ajout des photos | [Ajout](captures/03-ajout.png) |
| Suivi des envois | [Suivi](captures/04-suivi.png) |
| Galerie verrouillée | [Verrouillage](captures/05-galerie-verrouillee.png) |
| Toutes les photos | [Galerie](captures/06-galerie.png) |
| Mes Photos | [Mes Photos](captures/07-mes-photos.png) |
| Administration | [Administration](captures/08-administration.png) |

## Audit et anomalies

| Axe | Points | Justification |
| --- | ---: | --- |
| Conservation et intégrité | 18/20 | Octets préservés, SHA-256 relu et reprise prouvée. Contrat de taille à confirmer chez Scaleway. |
| Sécurité applicative | 13/16 | Sessions, révocation, accès privés et requêtes paramétrées. Restrictions du fournisseur, sûreté du décodeur sur le corpus réel et exploitation des logs à vérifier. |
| Résilience | 12/15 | Reprise après interruption HTTP, PostgreSQL, navigateur et expiration de bail. Scénarios de saturation et suspension mobile incomplets. |
| Performances | 8/12 | 20 000 références et charge de métadonnées mesurées. Débit effectif des uploads et cadence du traitement hébergé non mesurés. |
| Interface et mobile | 6/12 | Écrans fonctionnels sur Chromium. Fidélité graphique partielle et appareils physiques non testés. |
| Intégration et coût | 8/12 | TLS, migrations, tests, Docker local et publication manuelle documentés. Quotas, facturation et stratégie opérateur à valider. |
| Sauvegarde | 8/8 | Les tests locaux vérifient inventaire, empreintes, manque, corruption, reprise ciblée et deuxième copie. Windows et données réelles restent dans la recette. |
| Code et tests | 4/5 | Contrat maintenu, contraintes SQL et suites reproductibles. Durée de traitement et chemins d’erreur supplémentaires à éprouver. |
| **Total** | **77/100** | **Évaluation indicative du travail local, sans qualification production.** |

| Niveau | Constat et suite |
| --- | --- |
| **Critique pour la bascule** | Prouver sur Scaleway que le PUT signé refuse longueur modifiée, longueur omise et transfert chunked. La validation serveur seule intervient après consommation du stockage. Vérifier également l’accès privé, la relecture et la sauvegarde complète. |
| **Majeure** | Aucun essai physique iPhone ou Android. Ouvrir la recette mobile associée, y compris HEIC haute résolution, quota, suspension et partage natif. |
| **Majeure** | Autoriser et éprouver un opérateur ou un déclenchement supervisé des dérivés. Valider mémoire et temps de traitement. Un original sauvegardé peut rester invisible si le traitement n’est jamais déclenché. |
| **Majeure** | La maquette officielle n’est pas reproduite fidèlement sans les assets végétaux et typographiques. |
| **Majeure** | Le total du budget et les quotas fournisseur ne sont pas confirmés. Valider le coût avant déploiement. |
| **Mineure** | Même nom déclaré, mêmes résultats « Mes Photos ». Les originaux peuvent contenir des données GPS. Informer les invités avant utilisation. |
| **Mineure** | Un lien PUT en cours de validité peut être rejoué sur l’objet temporaire. Surveiller les opérations et les pics sans couper la collecte. Une limite globale de connexion admin peut être saturée par des tentatives répétées. |
| **Amélioration** | Étendre les recettes aux appareils anciens sans Web Locks, à davantage de profils HEVC, aux cas de quotas bas, aux dérivés denses et aux interruptions de sauvegarde de longue durée. |

Les anomalies corrigées incluent la compression systématique dans le
parcours cible, l’acquittement global des originaux, la pagination en
mémoire, l’absence de contrôle serveur de la galerie, l’absence de
reprise persistante du traitement et l’absence de preuve de sauvegarde.

## Budget et mise en service

À 4 000 × 4 Mo, 20 000 × 4 Mo et 20 000 × 8 Mo, les objets finaux
représentent respectivement environ 18,68 Go, 93,40 Go et 173,40 Go.
Le trafic du premier rapatriement ajoute 16, 80 ou 160 Go avant prise
en compte de la consultation et des tests. La durée d’exploitation de
34 h, le stockage temporaire, la base, le registre, le traitement et les
coûts éventuels interservices sont détaillés dans le
[modèle de coût](BUDGET-SCALEWAY.md). Les prix unitaires n’ont pas été
vérifiés pendant cette mission. Le seuil de 20 € TTC n’est pas garanti.
L’offre partagée de 750 Go doit être reconfirmée avec sa disponibilité
effective. Aucun seuil ne programme une coupure.

Prévoir quatre étapes pour la prochaine session de 1 à 2 heures.

1. **0–20 min** — récupérer et examiner la branche, vérifier le rapport,
   l’inventaire et les captures, faire valider les assets à utiliser.
2. **20–60 min** — après accord explicite, préparer une recette Scaleway
   isolée, tester TLS, les tailles signées, les liens privés et les délais
   de traitement, puis relever les tarifs et les quotas.
3. **60–110 min** — faire le parcours sur un iPhone et un Android, ouvrir et
   reverrouiller la galerie, télécharger et vérifier une sauvegarde test.
4. **110–120 min** — consigner résultats, anomalies, budget et conditions
   de bascule. Conserver un plan de repli.

Compter **6 à 12 heures** de vérifications et d’ajustements une fois
les accès et les assets disponibles. Un écart fournisseur
sur la taille signée, un profil HEIC non pris en charge ou une reprise
graphique peuvent ajouter de un à deux jours. Recommander un nouveau passage
d’audit avant toute décision de production. Le LOT 8 n’a pas été commencé.
Engager ce lot uniquement après levée des points de bascule et autorisation
explicite du propriétaire.

## Commits et fichiers

| Commit local | Contenu |
| --- | --- |
| `88af7df` | Audit du LOT 1 et plan |
| `5750d6b` | LOT 2A, réservation et preuve durable |
| `873a504` | LOT 2B, file IndexedDB |
| `04ddd9f` | LOT 2C, contrôles Chromium |
| `ffcf7ee` | LOT 3A, traitement persistant |
| `f1907fe` | LOT 3B, galerie API |
| `3e91ab2` | LOTS 3C et 3D, interface et confidentialité |
| `8e45697` | LOT 4, administration |
| `1238c89` | LOT 5, intégration et coût |
| `d3d3247` | LOT 6, charge locale, HEIC et captures |
| `29930d6` | LOT 7, sauvegarde et vérification |

Le commit de rapport apparaît en tête de la branche. Relever son SHA
avec `git rev-parse HEAD`. La liste exacte des fichiers créés ou modifiés
figure dans [FICHIERS-LOTS-2-7.txt](FICHIERS-LOTS-2-7.txt). Elle peut être
régénérée dans Git avec la commande suivante.

```bash
git diff --name-status ff586c2d9b8ca346e2815776e394f6856ca9da54..HEAD
```

## Récupération et intégration humaine

Ouvrir la copie de travail attachée à la tâche Codex, chemin
`/workspace/photos-mariage`. Le dossier `docs/` contient le rapport, les
procédures et les captures. La branche locale contient tous les commits.
Ces commandes s’exécutent dans le terminal de la copie Cloud.

```bash
cd /workspace/photos-mariage
git status --short --branch
git log --oneline ff586c2d9b8ca346e2815776e394f6856ca9da54..codex/lots-2-7
git bundle create /workspace/work/photos-mariage-lots-2-7.bundle codex/lots-2-7 ^ff586c2d9b8ca346e2815776e394f6856ca9da54
git bundle verify /workspace/work/photos-mariage-lots-2-7.bundle
```

Un bundle vérifié est conservé dans `/workspace/work/` dans la session
Cloud. Le récupérer depuis l’environnement de la tâche avant sa fermeture
ou le recréer avec la commande ci-dessus. Il contient les commits de
mission et s’importe dans un clone qui possède déjà le commit de référence.

```bash
git bundle verify chemin/photos-mariage-lots-2-7.bundle
git fetch chemin/photos-mariage-lots-2-7.bundle refs/heads/codex/lots-2-7:refs/heads/codex/lots-2-7
git diff --stat develop-v2.1...codex/lots-2-7
```

Après validation humaine, l’intégration se fait dans le clone de travail
selon la protection en vigueur de `develop-v2.1`. Confirmer la base commune,
rejouer les tests avant tout merge, réexaminer les écarts si la branche a
avancé et relancer la recette sur la révision retenue. Ne pas configurer le
frontend de production sur Scaleway avant la validation de cette recette.

## Périmètre respecté

Toutes les modifications restent dans le Cloud isolé, sur la branche locale.
Aucun push, merge, PR, workflow distant, déploiement ou publication au
registre. Aucun accès aux secrets GitHub ou de production, à Scaleway ou
à Apps Script. Seuls des services locaux et des fichiers de synthèse ont
été utilisés. Aucun changement de `main`, de `develop-v2.1`, de protections
GitHub ou de `MESSAGE_COPILOT.txt`. Aucune dépense et aucune suppression de
données utilisateur ou de ressource Cloud.
