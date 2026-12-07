# Avancement des lots 2 à 7

Branche locale `codex/lots-2-7`, base `ff586c2d9b8ca346e2815776e394f6856ca9da54` du dépôt `JackA08/photos-mariage`. Les autorisations de la mission priment sur les anciennes consignes de branche et de commit. L’adaptateur Apps Script reste la configuration distribuée.

## Audit initial du LOT 1

Copie initiale propre, HEAD détachée sur le commit demandé. Node.js 22.23.5 restauré dans l’outillage local, PostgreSQL 16 démarré dans un conteneur de test isolé, Chromium et Docker présents. `npm run check` réussit et `npm test` donne 26 réussites, aucun ignoré. Les contrôles de production, le build Docker courant et les validations mobiles seront suivis séparément.

La migration 001 impose déjà plusieurs invariants sur les originaux et les états. Le backend expose uniquement la santé et la disponibilité. La PWA historique compresse les images et supprime la file après un accusé global. La galerie historique charge la liste complète. Les maquettes diffèrent substantiellement du rendu initial. Les polices validées et des feuillages de production fidèles ne sont pas fournis. Le prompt confirme que les photos Drive de test ne seront pas migrées.

## Plan et points de passage

| Étape | Statut | Avancement | Travaux et vérifications | Commit / validation humaine |
| --- | --- | ---: | --- | --- |
| Audit LOT 1 | Testé localement | 100 % | Base, configuration et tests vérifiés | Base ci-dessus |
| 2A — Envoi serveur | Testé localement | 90 % | Réservation, SHA-256, lecture après écriture, immutabilité côté navigateur et purge temporaire. 28 tests passent avec PostgreSQL 16 et stockage simulé. | Commit `5750d6b`. Tester la taille signée et les formats sur Scaleway avant bascule. |
| 2B — File navigateur | Testé localement | 90 % | Migration IndexedDB, reçus atomiques, SHA-256, concurrence, reprise et indicateurs. GAS maintenu par défaut et filtre les fichiers Blob. | Commit `873a504`. Tests Chromium, quotas et appareils réels. |
| 2C — Résilience des envois | Testé localement | 85 % | PostgreSQL 16 et Chromium couvrent l’ancienne file, une preuve erronée, le rechargement hors connexion, la reprise et trois PUT simultanés. | Commit `04ddd9f`. Stockage fournisseur, quotas et mobiles physiques à vérifier. |
| 3A — Dérivés | Testé localement | 80 % | Bail global de 10 min, tentatives bornées, génération, CLI et route contrôlée. Dérivés orientés sans métadonnées et conservation sur erreur, testés sur PostgreSQL 16. | Commit `ffcf7ee`. Mesurer HEIC, haute résolution et dimensionner le déclenchement. |
| 3B — Galerie API | Testé localement | 90 % | Verrouillage des trois variantes, tri avec microsecondes, pagination et recherche globale. URLs privées de cinq minutes. | Commit `f1907fe`. Vérifier les GET et téléchargements sur Scaleway. |
| 3C — Galerie PWA | Développé | 75 % | Accueil, écrans d’envoi, galerie à deux colonnes, pagination et filtres distants, reprise des URLs expirées, aperçu et téléchargement. | Commit `3e91ab2`. Feuillages et polices de production à fournir, validation visuelle et mobile à effectuer. |
| 3D — Confidentialité | Testé localement | 95 % | Test du retrait EXIF et de l’orientation. Réponses métier non mises en cache, même après reverrouillage les anciennes URLs peuvent rester utilisables jusqu’à 5 min. | Commit `3e91ab2`. Valider l’information aux invités. |
| 4 — Administration | Testé localement | 90 % | Scrypt, sessions opaques de 2 h, révocation, limite persistante, calendrier Paris, ouverture et fermeture tracées. Tests API et protections CSP. | Commit `8e45697`. Validation mobile et génération du hash à partir du secret choisi. |
| 5 — Intégration | En attente de validation humaine | 85 % | Modèle d’environnement, readiness PostgreSQL/S3, TLS, job de publication manuel et budget volumétrique. Tests locaux sur PostgreSQL 16 et 18. | Commit `1238c89`. Tarifs, compatibilité fournisseur et déploiement restent à valider. |
| 6 — Qualité | Testé localement | 80 % | VersityGW, PostgreSQL 16/18, Chromium à trois tailles, simulation de 20 000 lignes, 200 clients et HEVC 48 MP. | Commit `d3d3247`. Recette fournisseur, mobile, graphisme et charge d’uploads réels à compléter. |
| 7 — Sauvegarde | Testé localement | 90 % | Inventaire, fichiers groupés, manifeste SHA-256, CSV, détection et reprise ciblée, seconde copie vérifiée par test. | Commit `29930d6`. Contrôler le parcours PowerShell et une vraie sauvegarde avant toute suppression manuelle. |

## Décisions LOT 2A

Le PUT signe `Content-Length` et `Content-Type` vers une clé `stage/` attribuée à chaque autorisation de 15 minutes. Le navigateur envoie le Blob directement. Le serveur lit les octets temporaires dans une limite fixe, vérifie taille, signature du format, dimensions et SHA-256, écrit dans `originals/` avec des credentials serveur et relit avant d’enregistrer la preuve dans PostgreSQL. Une rédaction concurrente sous la même clé finale est possible uniquement après vérification de la même empreinte. Une panne PostgreSQL après écriture laisse un objet confirmé par lecture mais une réservation non acquittée, récupérables par le même identifiant.

Le traitement des pixels est reporté au LOT 3. Un en-tête compatible ne prouve pas qu’un flux d’image peut être décodé intégralement. L’original peut être conservé alors que ses dérivés échouent. Sharp assure la validation d’en-tête et le futur traitement. Le SDK AWS maintient la signature SigV4 et le protocole S3. Les quotas de réservations sont par fenêtre temporelle, globaux et par nom normalisé, sans limite cumulée sur les photos ni quota collectif par IP. `npm run clean:uploads` efface exclusivement les objets temporaires dont l’autorisation a expiré depuis au moins un jour.

Le simulateur local valide les transitions et la concurrence. La présence de la longueur dans la signature est testée. L’acceptation d’un PUT normal et le refus effectif d’une taille modifiée, d’un transfert sans longueur ou en mode chunked nécessitent un test réel sur Scaleway. Le contrôle ultérieur par le serveur ne remplace pas ce test.

## Clôture de la mission

Le [rapport final](RAPPORT-LOTS-2-7.md) regroupe les résultats, le relevé des
anomalies et les conditions de bascule. La protection de la taille signée chez
Scaleway, la prise en charge des photos mobiles réelles, les ressources
graphiques, la cadence du traitement et le budget restent les points de
validation avant la production.


## Corrections post-audit

| Priorité | Sujet | État | Condition de validation humaine |
| --- | --- | --- | --- |
| P0 | Worker et reprise | Testé localement sur PostgreSQL 16 et 18. Le job et la boucle récupèrent les tâches persistantes. | Autoriser, configurer et chronométrer une planification avec les identités cibles. |
| P0 | Upload et original immuable | Testé localement sur VersityGW. La signature lie la taille, le type et la création conditionnelle. SHA-256 vérifiée en flux. | Vérifier le refus du fournisseur, le comportement avant réception du corps et les navigateurs mobiles. |
| P0 | Ressources | JPEG, PNG, WebP et HEVC de 12, 24 et 48 Mpx testés. 663 Mio au maximum sur douze HEIC 48 Mpx de suite, 808 Mio dans le scénario mixte. | Valider 1 Gio pour l’API et 2 Gio pour le worker dans les configurations réellement proposées. |
| P1 | IAM et nettoyage | Témoin HeadObject et purge de la base testés. La suppression des objets est réservée à une règle de cycle de vie ou un rôle de secours dédié. | Configurer les droits ciblés, le témoin privé et la règle `stage/`. |
| P1 | GitHub, budget, confidentialité | Matrice 16/18 préparée. Publication manuelle délimitée. Budget exprimé en unités à facturer. Fixture GPS contrôlée. | Vérifier tarifs, branche par défaut, approbation, règles de conservation et appareils réels. |

Voir le [rapport post-audit](RAPPORT-CORRECTIONS-POST-AUDIT.md) pour les
mesures et l’ordre des actions restantes.
