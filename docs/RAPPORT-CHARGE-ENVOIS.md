# O&G — Charge d’envoi de 10, 25 et 50 invités

> Mesures historiques conservées. Depuis la reprise du 14 décembre 2026, la proposition de préproduction séparée de ce document est remplacée par une recette soumise à accord sur l’infrastructure existante. [Mesures actualisées](RAPPORT-CHARGE-REPRISE.md) · [Protocole du 19 décembre](RECETTE-CHARGE-SCALEWAY.md)

Essais isolés du 13 décembre 2026 à partir de `main` au commit `082b350`. Les paragraphes sur la préproduction proposent une recette ultérieure. Les essais locaux n’ont utilisé ni le site public ni une ressource Scaleway. Le coût Scaleway de ces essais est de **0 €**. [Issue #21](https://github.com/JackA08/photos-mariage/issues/21)

## Ce que les essais mesurent

| Source | Couverture et limites |
| --- | --- |
| Benchmark historique | Galerie peuplée jusqu’à 20 000 lignes, réservations jusqu’à 200 requêtes simultanées et mesures ponctuelles de dérivation. Une réservation réussie renseigne sur l’API et PostgreSQL. Le benchmark historique ne transfère aucun original. [Benchmark](../backend/test-support/benchmark.cjs) |
| Chromium | Reprise après coupure et perte d’accusé de réception, ancien stockage IndexedDB, preuve invalide et sélection multiple sur petits fichiers. Le test actualisé suit le dernier écran restauré et contrôle un seul transfert actif à la fois sur la PWA de `main`. Le serveur fournit des réponses simulées. [Parcours Chromium](../backend/test-support/chromium-uploads.cjs) |
| Recette S3 historique | Un aller-retour S3 de bout en bout et des vérifications de signature avec VersityGW. Les mesures JPEG et HEIC ponctuelles de l’ancienne recette restent utiles pour caractériser des formats plus lourds. [Recette locale historique](RESULTATS-RECETTE-LOCALE.md) |
| Banc de cette issue | 10 JPEG par invité, un transfert actif par invité, CPU et RSS échantillonnés, API Express réelle, PostgreSQL 16 et adaptateur S3 réel contre un simulateur HTTP en boucle locale. Le worker existant traite 30 originaux par palier, puis l’audit relit tous les originaux. [Script](../backend/test-support/upload-load.cjs) · [Procédure](REPRODUIRE-CHARGE-ENVOIS.md) |
| Essais rapportés sur téléphones le 13 décembre | 30/30 photos sur un iPhone en 157 s avec reprise après coupure. Deux téléphones 4G/5G ont envoyé 10 photos chacun en 54 et 82 s, puis 20 chacun en 54 et 109 s. Les téléphones ont indiqué 90/90 envois sécurisés. Le comptage indépendant et l’absence de doublons en base restent à confirmer pour ces essais. L’écart entre téléphones n’a pas de cause établie. [Référence mobile](https://github.com/JackA08/photos-mariage/issues/21) |

Le banc utilise des JPEG haute fréquence de 2 000 × 1 500, 3 000 × 2 000 et 4 000 × 3 000 pixels. Chaque fichier porte une marque JPEG distincte et possède sa propre empreinte SHA-256. La distribution par invité mélange les trois tailles. Les transferts locaux passent par HTTP réel et le simulateur impose les tailles, les écritures conditionnelles et la persistance dans des fichiers sur un disque temporaire en RAM. L’audit établit que l’original est relisible après suppression de la copie temporaire. La persistance après la perte de la machine et la vérification cryptographique SigV4 relèvent d’un vrai service S3. Le client de charge réutilise la clé d’idempotence et le transfert réussi lors des reprises. Le recul croît jusqu’à vingt secondes, avec gigue et respect de `Retry-After`. Le parcours mobile peut attendre plus longtemps et son ordonnanceur IndexedDB reste distinct. [Client de charge](../backend/test-support/upload-load-client.cjs) · [Stockage simulé](../backend/test-support/upload-load-storage.cjs)

## Résultats des mesures

Commande de mesure pour le premier palier. Le même lanceur a ensuite exécuté `--guests 25` et `--guests 50` avec leurs rapports propres.

```bash
LOAD_TEST_WORK_DIR=/dev/shm node backend/test-support/upload-load.cjs --guests 10 --output charge-10.json
```

Les trois paliers ont été lancés successivement. Le palier suivant a démarré après vérification de toutes les preuves d’envoi, des 30 traitements, de l’inventaire et de l’absence de doublons. Les tailles réelles étaient d’environ 1,80, 3,78 et 7,72 Mo selon le JPEG. Chaque palier a démarré avec une base de test vide. Node 22.23.5 et PostgreSQL 16 ont tourné dans un environnement Linux partagé disposant d’un quota de deux vCPU et de 8 Gio. Les données de stockage étaient dans un espace temporaire en RAM. Mo désigne ici 1 000 000 octets. [JSON 10](charge-envois/charge-10.json) · [JSON 25](charge-envois/charge-25.json) · [JSON 50](charge-envois/charge-50.json)

| Invités | Sécurisées / prévues | Originaux (Mo) | Durée d’envoi | Photos/min | Mo/s | Durée totale |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 100 / 100 | 440,62 | 1 min 09 s | 87,2 | 6,41 | 2 min 27 s |
| 25 | 250 / 250 | 1 105,49 | 2 min 11 s | 114,2 | 8,41 | 3 min 28 s |
| 50 | 500 / 500 | 2 212,96 | 2 min 56 s | 170,8 | 12,60 | 4 min 33 s |

La durée d’envoi va du lancement des invités à leur dernière confirmation et au nettoyage des objets temporaires. La durée totale comprend la génération des fichiers, le worker, la relecture et le nettoyage du banc.

| Invités | Réservation (ms) | PUT (ms) | Confirmation (ms) | De la réservation à la preuve (s) |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 54,3 / 18,1 / 364,4 / 754,4 | 60,1 / 25,9 / 241,2 / 585,6 | 138,5 / 102,2 / 304,8 / 372,6 | 3,07 / 0,17 / 17,43 / 65,06 |
| 25 | 72,5 / 19,7 / 445,6 / 1 009,8 | 49,1 / 26,4 / 171,1 / 312,5 | 143,1 / 128,8 / 281,6 / 350,2 | 4,48 / 0,19 / 24,06 / 87,21 |
| 50 | 80,8 / 18,1 / 512,7 / 1 253,0 | 43,0 / 22,6 / 140,5 / 329,4 | 125,5 / 101,7 / 270,6 / 403,0 | 7,58 / 0,17 / 46,75 / 127,97 |

Les quatre valeurs de chaque cellule sont **moyenne / p50 / p95 / p99**. Les trois premières colonnes de mesures couvrent les tentatives acceptées, dont le PUT conditionnel 412 repris avec succès. La dernière colonne inclut l’attente et les reprises de chaque photo. Les JSON donnent en plus les distributions de toutes les tentatives, y compris les refus rapides.

| Invités | 429 réservation | 429 confirmation / tentatives | HTTP 5xx | Transport | HTTP 412 | Autres HTTP 4xx | Reprises | Échecs définitifs |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 0 | 27 / 127 (21,3 %) | 1 | 1 | 1 | 0 | 29 | 0 |
| 25 | 0 | 118 / 368 (32,1 %) | 1 | 1 | 1 | 0 | 120 | 0 |
| 50 | 0 | 337 / 837 (40,3 %) | 1 | 1 | 1 | 0 | 339 | 0 |

| Invités | Stockées avant worker | Prêtes | Stockées restant à traiter | Lot de 30 | Rendu seul (s) | Traitement complet (s) | Originaux relus |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 100 | 30 | 70 | 1 min 09 s | 2,20 / 2,14 / 2,81 / 3,07 | 2,30 / 2,24 / 2,88 / 3,18 | 100 |
| 25 | 250 | 30 | 220 | 1 min 04 s | 2,04 / 1,83 / 3,00 / 3,10 | 2,14 / 1,93 / 3,05 / 3,14 | 250 |
| 50 | 500 | 30 | 470 | 1 min 04 s | 2,03 / 1,80 / 3,01 / 3,64 | 2,13 / 1,91 / 3,05 / 3,74 | 500 |

Les quatre valeurs de rendu et de traitement suivent le même ordre de percentiles. Le rendu seul mesure Sharp. Le traitement complet inclut sélection en base, lecture et contrôle de l’original, rendu, écriture des deux dérivés et mise à jour PostgreSQL. Chaque lot a produit 30 aperçus et 30 miniatures, avec une tentative par photo.

| Invités | Node envoi (s CPU / RSS Mio) | Node worker (s CPU / RSS Mio) | Pool API au pic (ouvertes / occupées / en attente) |
| ---: | ---: | ---: | ---: |
| 10 | 20,8 / 179,8 | 71,2 / 348,0 | 3 / 3 / 5 |
| 25 | 67,0 / 186,7 | 66,8 / 328,7 | 3 / 3 / 18 |
| 50 | 106,8 / 223,2 | 66,9 / 383,3 | 3 / 3 / 45 |

Les pics du processus Node incluent le générateur, l’API et le stockage simulé en cours d’envoi. Le RSS et le pool sont relevés toutes les 50 ms pendant chaque phase. Les mesures Docker de CPU et de mémoire n’ont pas été retenues pour PostgreSQL. Dans cet environnement, les compteurs du cgroup ne pouvaient pas être attribués de façon fiable au seul PostgreSQL. Les connexions du pool ont été mesurées directement dans Node.

Chaque palier injecte une réponse HTTP 503 à la réservation et coupe la socket du premier PUT après écriture. La tentative de PUT suivante reçoit 412, ce qui signale que l’objet a déjà été écrit. La confirmation vérifie ensuite l’empreinte avant de remettre une preuve. Les répétitions de la réservation et de la confirmation après preuve rendent le même identifiant et la même empreinte. PostgreSQL est contrôlé après l’envoi puis après l’échantillon worker. L’audit relit intégralement chaque original après suppression de sa copie temporaire. Il compare le nombre et la liste des objets aux clés de la base, contrôle les tailles et les empreintes, et ouvre six dérivés pour vérifier leurs formats et dimensions.

Le premier essai, à 10 invités, a sécurisé 100 originaux. La phase de calibration du worker a été interrompue après 44 dérivations terminées pour réduire la durée des paliers. Le protocole comparatif ci-dessus mesure 30 dérivations par palier et conserve l’audit exhaustif des originaux. Le débit du worker est celui d’un lot JPEG haute fréquence, traités séquentiellement après l’envoi. La contention entre worker et envois, le déclencheur du job, la vidange d’un stock complet de 500 photos et les HEIC sur réseau mobile restent à mesurer.

## Vérifications complémentaires

- `npm run check` réussi. `npm test` a validé 45 tests sur 45 sur PostgreSQL 16 local, y compris les garde-fous du banc. Le test du cache PWA utilise désormais le cache installé au lieu d’un nom issu d’une ancienne version.
- Le test Chromium d’envoi, de reprise et de migration IndexedDB a réussi sur des serveurs simulés. Le parcours Apps Script de compatibilité a aussi réussi sur son serveur local.
- Le test `s3-roundtrip.cjs` a validé le PUT signé, la lecture de l’original et les dérivés avec VersityGW local. Il a refusé la longueur modifiée par HTTP 403. Le cas optionnel 50 Mio et HEIC 48 Mpx n’a pas été exécuté, faute de fixture HEIC fournie à cette commande.
- La procédure Windows est fournie pour Node.js et PostgreSQL natifs. L’environnement d’exécution était Linux. La procédure Windows n’a pas été exécutée.

## Limites de l’architecture

- **La confirmation monopolise un créneau par instance.** L’API lit l’objet temporaire, écrit l’original, relit cet original et valide la ligne en base. Le stockage S3 et l’attente avant une reprise 429 peuvent dominer le délai alors que le PUT direct s’est terminé. Ajouter des créneaux augmente le trafic interne, la mémoire et le besoin en stockage de travail. [Réservation et confirmation](../backend/src/uploads.js) · [Transferts et vérification](../backend/src/object-transfer.js)
- **Les réservations passent par un verrou transactionnel global.** Les instances API partagent ce verrou PostgreSQL, les quotas et l’unicité des clés. Les clients en attente peuvent occuper les trois connexions du pool et retarder les requêtes de confirmation. Les délais de connexion et de requête sont respectivement de cinq et six secondes. [Pool PostgreSQL](../backend/src/db/pool.js)
- **La clé d’idempotence protège une reprise du même envoi.** Un même cliché sélectionné à nouveau sous une autre clé peut créer un autre original. L’audit du banc porte sur les reprises effectuées par les invités simulés. [Réservation et confirmation](../backend/src/uploads.js)
- **L’affichage en galerie dépend d’une seconde file.** Une photo est sécurisée en `stored`. La galerie attend le statut `ready`. La limite du worker s’applique globalement. Ses fenêtres de démarrage, baux, reprises et éventuels démarrages à froid déterminent le retard visible pour les invités. [Worker](../backend/src/processing.js) · [Configuration](INTEGRATION-SCALEWAY.md)
- **Un essai local ne donne pas une capacité Scaleway.** Le banc partage le CPU entre son client, l’API, le stockage et le worker, et utilise un disque temporaire en RAM. Il omet TLS distant, mobilité, arrière-plan et concurrence avec la galerie, l’administration ou les sauvegardes. Il couvre JPEG et la reprise d’une réponse perdue. HEIC lourd, découplage du job et coupure mobile pendant un vrai PUT restent des mesures séparées.

## Proposition de validation Scaleway, sous accord préalable

1. **Isoler la recette en région Paris.** API, rôle IAM, bucket privé, base et PWA de préproduction dédiés. Deux téléphones servent de référence réelle avant toute charge. Lancer ensuite 10, 25 et 50 invités, dix JPEG par invité, un transfert actif par téléphone, dix minutes au maximum par palier. Vérifier la concurrence de la galerie et du worker séparément avant une recette mixte.
2. **Partir des limites actuelles.** Garder un transfert par téléphone, `FINALIZE_CONCURRENCY=1`, `PG_POOL_MAX=3` et un créneau global de traitement. Recetter l’API et le worker séparément, avec une API à un seul réplica pour le premier palier. Tester deux réplicas seulement si le p95, les 429 et le pool le justifient. Comptabiliser jusqu’à six connexions API à deux réplicas, puis ajouter les connexions du worker et une marge pour l’administration et les migrations. Tester le worker 500 mVCPU / 2 Gio avec un HEIC de 48 Mpx avant de figer taille et cadence. [Intégration Scaleway](INTEGRATION-SCALEWAY.md)
3. **Mesurer la file à la sortie.** Vérifier les garanties S3 sur un PUT interrompu puis rejoué. Comparer les preuves vues sur téléphone, les lignes PostgreSQL et un inventaire S3 des objets. Vérifier un vrai redémarrage du job, le retard avant `ready`, la reprise après mise en arrière-plan sur iPhone/Android et l’effet d’une consultation de galerie en parallèle. Appliquer le cycle de vie au préfixe temporaire en respectant la fenêtre de reprise de 48 h. [Intégration Scaleway](INTEGRATION-SCALEWAY.md)
4. **Fixer les critères d’arrêt en préproduction.** Toute preuve non vérifiable ou tout doublon arrête le palier. Arrêter aussi si les erreurs 5xx/transport inattendues dépassent 2 % sur au moins 50 requêtes, si aucune photo n’est sécurisée pendant une minute, ou si les 429 dépassent 20 % des confirmations sur deux minutes avec une baisse du débit d’originaux. Geler toute montée si le coût estimé de recette dépasse 1,50 € TTC. Ranger les ressources temporaires après la session.

### Enveloppe proposée

Réserver **2 € TTC maximum pour la recette**, compris dans les 20 € TTC du projet, et **18 € TTC pour le mariage**, sous réserve des consommations déjà engagées. Enveloppes indicatives de recette, à confronter à la tarification du compte avant autorisation.

| Poste de recette | Volume à chiffrer avant accord | Plafond alloué TTC |
| --- | --- | ---: |
| API et worker | Au plus 30 min de test cumulé, jusqu’à deux réplicas API et un worker. Comptabiliser reconstructions, démarrages et temps facturés séparément. | 0,90 € |
| PostgreSQL dédié | Une heure active au plus pour la session, y compris les migrations et les vérifications. Vérifier le minimum de facturation et la rétention. | 0,60 € |
| Stockage et trafic | Environ 3,75 Go d’originaux sur les trois paliers. Plafonner le stockage temporaire et dérivés à 12 Go, les lectures internes à 20 Go et les téléchargements hors région à 1 Go. | 0,30 € |
| Marge | Écart de facture, retraits d’objets et opérations annexes. | 0,20 € |

Les enveloppes sont des seuils de décision, sans hypothèse de crédit ni de gratuité. Confirmer les prix unitaires, la TVA, les limites régionales, les charges déjà engagées et le délai des compteurs. Si les devis dépassent l’enveloppe ou si le suivi de coûts est indisponible, reporter l’essai. [Modèle de coût du mariage](BUDGET-SCALEWAY.md) · [Tarifs Scaleway](https://www.scaleway.com/fr/tarifs/)

## Verdict pour 200 invités

**Encourageant pour des envois répartis. Capacité de 200 envois simultanés non validée.** L’ensemble des 850 originaux est relisible et aucun doublon n’a été observé. À 50 invités, 337 confirmations sur 837 ont été temporairement refusées puis retentées. Pour 95 % des photos, la preuve est arrivée en moins de 47 s après le début de leur propre envoi. Le p99 atteint 128 s. Jusqu’à 45 demandes de connexion se sont accumulées devant le pool de trois connexions. Ces signaux justifient une mesure de la pression réelle avant de fixer un seuil d’invités simultanés.

Pour 200 invités envoyant dix photos chacun, prévoir environ 2 000 originaux, soit 8,9 Go au poids moyen du banc, avant dérivés et copies temporaires. La validation doit couvrir les pointes réelles de connexion, les téléphones en 4G/5G, la reprise iPhone et Android, l’audit des originaux et le temps d’apparition en galerie pendant que les invités continuent d’envoyer. Le feu vert dépendra de ces mesures et du coût réel de la recette isolée. Toute étape sur Scaleway requiert l’accord préalable du propriétaire.
