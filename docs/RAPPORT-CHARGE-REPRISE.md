# O&G — Reprise de la PR #24 et préparation du 19 décembre 2026

Le banc et les trois rapports historiques restent sur la branche de la [PR #24](https://github.com/JackA08/photos-mariage/pull/24). La branche intègre `main` à `9f0abcd`, qui inclut la sauvegarde et la protection de galerie de la PR #23, la restauration administrative de la PR #25 et la correction graphique de la PR #26. Les conflits concernaient deux tests. Le test Chromium conserve les contrôles de reçus et la restauration de l’écran de `main`. Le test du service worker vérifie le cache installé et garde l’ancien cache de la PR #25 parmi les caches périmés. Le diff vers `main` porte sur le banc, les tests et la documentation. [Résultats historiques](RAPPORT-CHARGE-ENVOIS.md) · [Journal](https://github.com/JackA08/photos-mariage/blob/docs/og-reprise-20261213/docs/ETAT_PROJET.md)

## Chaîne et preuves

- Un transfert actif par invité, dix photos par invité et quatre tailles d’images. Le banc produit trois JPEG (1,80, 3,78 et 7,72 Mo environ) et utilise un HEIC HEVC 12 Mpx de 5,72 Mo produit par le générateur. Chaque envoi reste synthétique et marqué `OGLOAD`. Les empreintes et les clés d’idempotence distinguent le lot et la photo. [Générateur HEIC](../backend/test-support/build-heic-fixtures.py)
- En local, l’API, les migrations actuelles, PostgreSQL, le worker Sharp/HEIC et l’implémentation du Job de sauvegarde sont ceux du dépôt. Le stockage S3 est un simulateur HTTP en boucle locale avec deux espaces fichiers et des versions synthétiques. Le banc mesure la réservation, le PUT, la confirmation, un échantillon de dérivés, la copie de **tous** les originaux, la lecture indépendante de la version secondaire et la consultation concurrente séparée. Il vérifie SHA-256, tailles, inventaire et doublons. L’écriture conditionnelle est exercée avec une réponse perdue après PUT. Un 503 est injecté à la réservation. Le second passage de sauvegarde doit être vide.
- L’horloge de galerie est modifiée uniquement dans le schéma jetable local. Avant 08 h la galerie reste verrouillée, puis à 08 h 30 les dérivés sans sauvegarde restent cachés. Après vérification des copies, les lecteurs simulent la liste filtrée et téléchargent des miniatures. Le simulateur n’exerce ni la durabilité du fournisseur après perte de machine, ni la cryptographie SigV4, ni l’IAM/Compliance réels.
- En mode Scaleway, le script prépare le parcours API et une consultation distincte. Un permis opérateur est requis pour chaque lancement, avec dates verrouillées au 19–22 décembre, hôte et bucket imposés, plafonds, arrêt et audit du palier précédent. Le rapprochement des preuves SQL, des Jobs et des objets requiert l’opérateur. Les scénarios réels et l’ouverture de galerie sont des opérations distinctes soumises à accord. [Procédure et seuils](RECETTE-CHARGE-SCALEWAY.md)

## Mesures locales réexécutées sur la version actuelle

**900 originaux sécurisés, 900 originaux relus et 900 versions secondaires relues avec contrôle SHA-256. Aucun doublon.** Les quatre paliers ont été lancés successivement après validation du précédent, sous Node 22 et PostgreSQL 16 local. Pour chaque lot, le worker traite huit originaux afin de mesurer les dérivés sans excéder la durée maximale. La copie secondaire et la relecture portent sur l’intégralité. Un passage additionnel à cinq invités a traité six JPEG et deux HEIC parmi les huit dérivations, puis relu les 50 versions. [Contrôle des formats](charge-envois/local-5-formats.json) [JSON 5](charge-envois/local-5.json) · [JSON 10](charge-envois/local-10.json) · [JSON 25](charge-envois/local-25.json) · [JSON 50](charge-envois/local-50.json)

| Invités | Sécurisées / relues | Dérivées | Sauvegardées / versions relues | Durée d’envoi | Photos/min | Mo/s utiles | Durée totale |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 5 | 50 / 50 | 8 | 50 / 50 | 18 s | 162,3 | 12,65 | 39 s |
| 10 | 100 / 100 | 8 | 100 / 100 | 46 s | 129,8 | 10,25 | 1 min 09 s |
| 25 | 250 / 250 | 8 | 250 / 250 | 1 min 49 s | 137,7 | 10,88 | 2 min 29 s |
| 50 | 500 / 500 | 8 | 500 / 500 | 2 min 52 s | 174,3 | 13,80 | 3 min 58 s |

La durée d’envoi s’arrête après la dernière preuve et le nettoyage du stage local. La durée totale inclut l’échantillon de dérivés, le Job de copie, la galerie et les audits. Les colonnes de temps ci-dessous donnent **moyenne / P50 / P95 / P99**. Les trois premières couvrent les tentatives acceptées et la dernière inclut les reprises. Les distributions des tentatives refusées figurent dans les JSON.

| Invités | Réservation (ms) | PUT (ms) | Confirmation (ms) | Parcours par photo (s) |
| ---: | ---: | ---: | ---: | ---: |
| 5 | 23,5 / 12,5 / 129,6 / 158,8 | 27,3 / 15,4 / 142,0 / 196,9 | 94,6 / 86,4 / 164,0 / 168,2 | 0,95 / 0,13 / 4,56 / 17,25 |
| 10 | 22,0 / 11,1 / 104,2 / 193,8 | 24,6 / 16,4 / 92,8 / 153,3 | 80,7 / 74,4 / 140,8 / 220,7 | 1,86 / 0,11 / 10,93 / 23,72 |
| 25 | 35,8 / 11,1 / 265,2 / 464,6 | 33,1 / 17,2 / 160,6 / 245,0 | 90,0 / 80,8 / 167,4 / 199,0 | 3,60 / 0,12 / 23,11 / 65,23 |
| 50 | 44,9 / 11,7 / 362,6 / 635,9 | 36,7 / 20,2 / 142,3 / 253,0 | 103,6 / 94,8 / 180,7 / 231,8 | 6,79 / 0,14 / 45,12 / 127,12 |

| Invités | 429 confirmation / tentatives | 503 injecté | Coupure injectée | PUT 412 | Reprises | Échecs définitifs |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 5 | 6 / 56 (10,7 %) | 1 | 1 | 1 | 8 | 0 |
| 10 | 25 / 125 (20,0 %) | 1 | 1 | 1 | 27 | 0 |
| 25 | 97 / 347 (28,0 %) | 1 | 1 | 1 | 99 | 0 |
| 50 | 302 / 802 (37,7 %) | 1 | 1 | 1 | 304 | 0 |

Aucun autre 429, 5xx, incident de transport ou échec définitif dans ces quatre séries. Le 412 confirme que le PUT conditionnel rejoué n’a pas écrasé l’objet temporaire. À 50, 302 confirmations sur 802 ont été refusées temporairement dans la reprise. La variation par rapport aux 337 refus historiques ne démontre aucun gain de code. Les inputs et le calendrier des reprises diffèrent.

| Invités | Lot worker (s) | Worker par photo (s) | P95 attente dérivé (s) | Job plein (s) / vide (ms) | Copie + preuve (ms) | P95 attente copie (s) | Lecteurs / P95 liste (ms) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 5 | 16,18 | 2,02 / 1,40 / 3,53 / 3,53 | 33,84 | 1,20 / 6,1 | 131,0 / 134,1 / 223,4 / 298,7 | 34,87 | 5 / 48,7 |
| 10 | 15,92 | 1,99 / 1,33 / 3,49 / 3,49 | 56,11 | 2,78 / 6,7 | 156,1 / 136,8 / 353,6 / 584,2 | 63,23 | 10 / 110,5 |
| 25 | 16,07 | 2,01 / 1,37 / 3,63 / 3,63 | 113,76 | 8,39 / 12,1 | 187,4 / 185,5 / 314,2 / 346,5 | 126,92 | 20 / 267,7 |
| 50 | 16,81 | 2,10 / 1,45 / 3,55 / 3,55 | 181,51 | 17,60 / 12,2 | 196,4 / 190,3 / 352,1 / 412,2 | 193,28 | 20 / 201,2 |

Le retard observé inclut l’ordre choisi pour les phases locales, worker après upload puis copie. Le passage Job à vide est un appel à la fonction locale, sans démarrage Serverless ni facturation PostgreSQL. Le retard réel avec les deux Jobs concurrents et les déclencheurs à cinq minutes reste à mesurer.

| Invités | Node envoi CPU s / RSS Mio | Node worker CPU s / RSS Mio | Node sauvegarde CPU s / RSS Mio | Pic pool PostgreSQL envoi ouvertes / occupées / attente |
| ---: | ---: | ---: | ---: | ---: |
| 5 | 10,5 / 162,9 | 17,1 / 511,7 | 1,9 / 347,1 | 3 / 3 / 1 |
| 10 | 15,2 / 179,1 | 16,9 / 504,2 | 3,8 / 370,9 | 3 / 3 / 3 |
| 25 | 45,6 / 196,4 | 17,2 / 525,4 | 16,0 / 365,0 | 3 / 3 / 18 |
| 50 | 109,1 / 223,7 | 17,9 / 540,0 | 33,5 / 396,5 | 3 / 3 / 41 |

Une seule instance d’API locale. Les métriques Node agrègent le client, le serveur, le stockage simulé et, selon la phase, le worker ou la sauvegarde. Le banc mesure les connexions du pool, sans fournir de CPU/RAM exclusif pour PostgreSQL. Les métriques fournisseur, l’autoscaling et le coût n’ont pas été mesurés ici.

**100 et 200 invités** — le contrôle disque a arrêté les deux essais avant l’ouverture de l’API du banc. Le stockage jetable disponible (4,9 Gio) était en dessous des seuils de 9,64 et 19,15 Go, plus 128 Mio de réserve, nécessaires aux deux copies et au stage. Zéro envoi dans ces deux essais. Le plan et la simulation prolongée existent pour chacun. [Contrôle 100](charge-envois/preflight-100.json) · [Contrôle 200](charge-envois/preflight-200.json)

## Vérifications complémentaires

- La suite backend a réussi **71 tests** sur PostgreSQL 16, avec les migrations 001 à 009. La requête de rapprochement a aussi été exécutée dans un schéma jetable PostgreSQL 16. Les tests incluent les reprises, les protections galerie, la restauration administrative, la sauvegarde et les garde-fous du banc. Le contrôle syntaxique a réussi.
- Le test Chromium d’envoi a réussi avec restauration d’écran, un transfert actif, reprises hors ligne et conservation des reçus. La galerie et l’administration ont aussi réussi sous Chromium à 320 × 568, 390 × 844, 430 × 932 et 1280 × 800. Les parcours simulés restent distincts de la recette sur iPhone et Android.
- La procédure Windows sans Docker est fournie. L’environnement d’exécution était Linux. Aucun test de charge, télémétrie en direct ou dépense n’a été réalisé sur Scaleway dans cette reprise. [Procédure locale](REPRODUIRE-CHARGE-ENVOIS.md)

## Pourquoi les 337 réponses 429 de l’ancien palier

Le refus est produit par `POST /v1/photos/:photoId/confirm` quand le compteur `finalizing` de l’instance atteint `FINALIZE_CONCURRENCY`. Le palier historique avait **une instance et un seul créneau**. Les 337 refus sont sur **837 tentatives de confirmation**, soit 40,3 %. Les réservations n’ont reçu aucun 429. Le code confirme qu’une preuve déjà durable peut être renvoyée avant ce contrôle. Un fichier temporaire n’a pas à être retransféré pour un 429 de confirmation. Le client revient avec la même clé et un délai de reprise. Après reprise, 500 originaux étaient lisibles et distincts. [Conclusions historiques](RAPPORT-CHARGE-ENVOIS.md) · [Implémentation](../backend/src/uploads.js) · [Réponse Retry-After](../backend/src/app.js)

Une confirmation acceptée coûtait 271 ms au P95 sur l’ancien palier. Le P95 du parcours complet atteignait **46,75 s** et le P99 **127,97 s**. La différence vient de l’attente et des reprises. Le slot tient pendant la lecture du stage, l’inspection de l’image, l’écriture et la relecture hashée de l’original, puis la mise à jour SQL. Le verrou transactionnel global des réservations et le pool à trois connexions peuvent aussi retarder l’accès à l’étape. Ils n’expliquent pas directement le **429 de confirmation**. Historiquement le pool a atteint 45 requêtes en attente sur ce palier.

Pistes à comparer en recette, **aucune appliquée**.

| Piste | Bénéfice attendu | Risque ou garde utile |
| --- | --- | --- |
| Conserver un transfert par téléphone et mesurer l’attente réelle avec les réglages actuels | Protéger la mémoire, les fichiers temporaires et la cohérence déjà testée | Distinguer un 429 récupéré du backlog qui ne baisse plus. |
| Comparer deux instances ou deux slots par instance, une seule variable à la fois et sur accord ultérieur | Plus de confirmations utilisables en parallèle | Multiplie les flux S3 et l’attente SQL. À trois instances et trois connexions par instance, prévoir jusqu’à neuf connexions API, puis jobs et marge opérateur. Mesurer CPU/RAM, stockage temporaire et erreurs avant toute bascule. |
| Étudier la coordination des reprises et le respect de Retry-After côté mobile dans une proposition séparée | Réduire les confirmations rapprochées et les longues queues | Changement PWA risqué près du mariage. Préserver la preuve, les reçus, la reprise iOS/Android et les délais de récupération. |
| Étudier le temps disque et les quatre opérations par confirmation avant une optimisation plus profonde | Réduire la durée du créneau | Ne retirer ni la relecture ni la preuve SHA-256 sans protocole d’intégrité équivalent et validé. |

## Volume prolongé et dimensionnement

Le modèle hors ligne distribue la moitié du volume dans une pointe de 90 minutes et le reste sur une fenêtre d’envoi de 34 heures. Il déclenche deux files indépendantes toutes les cinq minutes. Hypothèses de travail, **50 dérivations et 600 copies par passage**. Le worker actuel démarre de nouvelles tâches dans une fenêtre de deux minutes, avec une limite de 100 et un slot. Un JPEG/HEIC mixte proche de 2 s par photo ramène le débit utile vers 50–60 par passage. Le chiffre de 600 pour les copies illustre une vitesse utile proche de celle mesurée sur 62 photos par le propriétaire, appliquée à la fenêtre du Job, avant ralentissements et erreurs. À calibrer le 19. [Simulation JSON](charge-envois/simulation-prolongee.json) · [Déclenchement du worker](../backend/src/processing.js) · [Job de copie](../backend/src/archive.js)

| Cumul | Pic d’arrivées par 5 min | Pic file dérivés avant passage | Attente modélisée max des dérivés | Résorption de la pointe avec envois résiduels | Copies dans le modèle | Espace final / avec stage |
| ---: | ---: | ---: | ---: | ---: | --- | ---: |
| 4 000 | 112 | 1 150 | 1 h 55 | 2 h 05 | un passage au plus | 34,68 / 50,68 Go |
| 10 000 | 278 | 4 150 | 6 h 55 | 9 h 15 | un passage au plus | 86,70 / 126,70 Go |
| 20 000 | 556 | 9 150 | 15 h 15 | 31 h 40 | un passage au plus | 173,40 / 253,40 Go |

Il s’agit d’une simulation de files à cadence fixe, sans transfert ni mesure de Scaleway. Le modèle a zéro attente à 34 h pour ces hypothèses. Une pointe plus tardive, un job manqué, une limite de mémoire HEIC ou l’audit de sauvegarde à 07 h pourraient repousser la visibilité des photos. Les dates de fin et la plage de rétention doivent rester compatibles avec le rattrapage. Après 09 h, la règle de visibilité dispense la copie vérifiée pour les photos déjà `ready`. Elle ne dispense jamais la dérivation.

**Dimensionnement conseillé pour la répétition** — partir des limites observées, un transfert par téléphone et trois connexions par instance, relever les vrais réplicas API puis calibrer les Jobs. Garder leur cadence cible à cinq minutes pour la projection. Faire une mesure à vide et une mesure sous charge, avant de discuter d’une hausse de slots ou de ressources. Prioriser la preuve de copie, les délais de rattrapage, les mobiles et le coût PostgreSQL. Vérifier en répétition les relances automatiques et le contrôle de 07 h, puisque le propriétaire sera indisponible les 31 décembre et 1er janvier. Prévoir une personne de secours si elle est disponible. La réussite doit rester possible sans relance manuelle du propriétaire. [Budget par scénario et mesures SQL](BUDGET-CHARGE-O-G.md)

**Verdict** — un mariage de 200 invités implique des vagues d’envoi et un volume cumulé, avec 4 000 comme cible et 20 000 comme scénario haut. La preuve locale porte sur les paliers réexécutés et sur les deux copies. Les paliers de 100 et 200, la pression réelle du pool et des instances, la coactivité Jobs/API, les téléphones en 4G/5G et la facture devront être validés sur l’infrastructure existante après accord. Le scénario haut exige en particulier une décision sur le délai d’apparition en galerie et une confirmation du budget.
