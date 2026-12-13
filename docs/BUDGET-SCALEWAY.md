# Modèle de coût sur 34 heures

L’objectif est 20 € TTC, tests compris. Les tarifs actuels, remises, paliers,
taxes et éventuels minimums de facturation restent à confirmer par un
opérateur autorisé. Les calculs ci-dessous sont des volumes à tarifer.
L’offre de 750 Go jusqu’au 6 mars 2027, selon le relevé fourni, est partagée
dans l’organisation. Vérifier la capacité encore libre ainsi que ce qu’elle
couvre. Aucun seuil budgétaire n’interrompt les envois.

| Hypothèse | Originaux | Aperçus à 0,60 Mo | Miniatures à 0,07 Mo | Objets finaux | Go·mois à volume plein pendant 34 h, mois de 730 h |
| --- | ---: | ---: | ---: | ---: | ---: |
| 4 000 × 4 Mo | 16 Go | 2,40 Go | 0,28 Go | 18,68 Go | 0,87 |
| 20 000 × 4 Mo | 80 Go | 12,00 Go | 1,40 Go | 93,40 Go | 4,35 |
| 20 000 × 8 Mo | 160 Go | 12,00 Go | 1,40 Go | 173,40 Go | 8,08 |

Unités décimales dans ce modèle. Les tailles des dérivés sont des hypothèses.
Pour une copie temporaire de tous les originaux maintenue 34 h, ajouter
respectivement 0,75, 3,73 et 7,45 Go·mois. Estimer séparément le délai réel de
conservation après le mariage, les anciennes autorisations réémises, les
objets persistants entre deux tentatives et la croissance des logs.

| Poste | Modèle à renseigner avec le tarif réel |
| --- | --- |
| Object Storage | Go·mois hors offre × prix Standard Multi-AZ, plus opérations si facturées. Base de quatre PUT par photo (stage, original, deux dérivés), environ trois GET internes de vérification/traitement, une suppression temporaire et les GET de galerie/sauvegarde. Vérifier la facturation du trafic entre services de la même région. |
| Consultation par 200 invités | 40 miniatures et 30 aperçus par invité ≈ 4,16 Go sortants. Deux originaux par invité ajoutent 1,60 Go à 4 Mo ou 3,20 Go à 8 Mo. |
| Sauvegarde finale | Ajouter 16, 80 ou 160 Go sortants pour une récupération complète. Vérifier deux copies locales indépendantes à partir d’un seul téléchargement cloud, ou doubler le trafic des sauvegardes si les supports récupèrent chacun depuis S3. |
| PostgreSQL Serverless | Temps actif × palier vCPU et RAM, volume persisté et sauvegardes facturables. Inclure les deux phases de recette et les requêtes de préparation/contrôle de 20 000 lignes. |
| Serverless Containers | Somme des vCPU·s et Gio·s de l’API et du traitement, plus éventuels coûts d’inactivité, requêtes, redémarrages et réplicas. Relever les temps de traitement local et refaire une mesure sur le service autorisé. |
| Container Registry | Taille réellement publiée × nombre de digests conservés et durée. Compter l’image active, l’image de repli et les couches qui ne sont pas partagées. |
| Tests préalables | Réserver 100 × 4 Mo d’originaux de synthèse, dérivés estimés à 0,067 Go, ainsi que l’espace temporaire, les téléchargements de recette et le temps actif. |
| Total TTC | Additionner les lignes après application des franchises réelles, puis appliquer la TVA applicable aux lignes HT. Rapprocher le total du relevé de facturation. |

Pour la recette, isoler l’API du worker, utiliser un slot de finalisation
par instance API et un slot global de dérivés, avec trois connexions
PostgreSQL maximum par instance au départ. Mesurer la mémoire, le retard
de traitement et la pression sur PostgreSQL avant d’augmenter les réplicas.

## Worker automatique et scénarios CPU/RAM

La grille suivante représente une occupation continue pendant 34 h d’une
seule instance. Elle sert de plafond de calcul pour une instance avec CPU
disponible en permanence. Les prix et combinaisons réellement proposés
restent à vérifier pour les jobs et les conteneurs en région Paris.

| Dimensionnement envisagé | vCPU·h sur 34 h | Gio·h sur 34 h | Usage à recetter |
| --- | ---: | ---: | --- |
| 250 mVCPU / 1 Gio | 8,5 | 34 | API avec validation en flux et un slot par instance. Worker seulement après test de cadence. |
| 500 mVCPU / 1 Gio | 17 | 34 | Worker en essai avec un slot, marge mémoire à vérifier sur HEIC réels. |
| 500 mVCPU / 2 Gio | 17 | 68 | Premier candidat prudent pour le worker HEVC 48 Mpx. |
| 1 vCPU / 2 Gio | 34 | 68 | Repli si le temps de rendu dégrade la disponibilité, sous réserve de tarif et de capacité offerts. |

Pour un job lancé toutes les deux minutes, prévoir jusqu’à 1 020
déclenchements sur 34 h, y compris les invocations à vide. Une cadence
d’une minute double ce nombre et une cadence de cinq minutes le ramène à
408. Estimer séparément le coût par lancement, durée minimale facturée,
temps d’amorçage, invocations vides, traitement utile et reprises.
Multiplier CPU et RAM par le temps facturé et ajouter les éventuels frais
fixes du scheduler. Le mode continu `--watch` peut maintenir PostgreSQL
éveillé, donc mesurer aussi son impact sur la base et préférer le job
intermittent quand la cadence suffit. Les pointes attendues dépassent
les moyennes de 2 et 10 photos par minute. Fixer un objectif de retard
acceptable avant de retenir cadence, nombre d’entrées par job et CPU.

Les frais d’API, stockage, registre, PostgreSQL, transferts et recette
listés ci-dessus complètent le coût du worker. Si la TVA applicable est
de 20 %, 20 € TTC correspondent à 16,67 € HT. Confirmer le taux, les
prix unitaires, le calcul du runtime facturé, le démarrage facturable,
l’éligibilité au quota partagé de 750 Go et les transferts interservices.
Mettre en place des alertes de dépassement sans arrêt automatique,
contrôler le débit de réservations, le stockage temporaire et le retard
de traitement, puis prévoir une revue des écarts. La disponibilité prime
sur le plafond indicatif.

## Surcoût de la sauvegarde de la PR 23

Simulation du 13 décembre 2026. La sauvegarde en ligne remplace le disque connecté pendant l'événement. Prévoir toujours un rapatriement final. Une seule version par original, hors éventuelles réparations, autres projets et objets temporaires.

| Scénario | Copie supplémentaire | Principal et copie | Première relecture SHA | Stockage supplémentaire sur 30 jours, mois de 730 h |
| --- | ---: | ---: | ---: | ---: |
| 4 000 × 4 Mo | 16 Go | 34,68 Go | 16 Go | 15,78 Go·mois |
| 20 000 × 4 Mo | 80 Go | 173,40 Go | 80 Go | 78,90 Go·mois |
| 20 000 × 8 Mo | 160 Go | 333,40 Go | 160 Go | 157,81 Go·mois |

La [FAQ Object Storage](https://www.scaleway.com/en/docs/object-storage/faq/) décrit 750 Go sur 90 jours. Seul le solde effectif et l'éligibilité des deux buckets permettront de compter 0 € de stockage additionnel. La rétention approuvée de 30 jours est réservée à la phase définitive. Son expiration ne supprime pas les données. Compter la durée réelle et toutes les versions.

À 500 mVCPU et 1 Go, les exemples de la [FAQ Jobs](https://www.scaleway.com/en/docs/serverless-jobs/faq/) donnent 0,000010 € par vCPU·s et 0,000002 € par Go·s. Avec TVA supposée de 20 %, hors franchise, cela représente 0,03024 € TTC par heure cumulée, soit 0,15 € pour 5 h ou 1,03 € pour 34 h. Deux jours entiers à 5 minutes donnent 576 démarrages, 1 728 accès à trois secrets et environ 0,15 € de calcul à 30 secondes facturées par passage, ou 1,45 € à 5 minutes. Ajouter le rattrapage et les essais. Comparer aux franchises mensuelles réellement disponibles, y compris lors du changement de mois.

Pour N originaux compter environ N HEAD initiaux, N CopyObject, N GET des versions et jusqu'à N HEAD supplémentaires à 7 h. Compliance ajoute jusqu'à 2 N GetObjectRetention sur les deux passages. Ajouter erreurs, contrôles et reprises. Mesurer copiedBytes, readBytes et durationMs dans les journaux, puis rapprocher de la facturation. Une réponse perdue ou une vérification échouée peut générer un transfert que ces compteurs de succès ne voient pas. Relever les prix des requêtes, du trafic S3 interne et vers le Job, de Secret Manager, du registre, des logs, des réveils SQL et du téléchargement final. À titre de sensibilité, chaque 0,01 € HT/Go facturé sur une relecture de 160 Go ajoute 1,92 € TTC. Ce taux est hypothétique.

Les 3 à 5 € TTC envisagés pour la sauvegarde laisseraient 15 à 17 € pour le reste, tests compris. Cette réserve ne garantit pas le plafond global de 20 € TTC. Confirmer les [tarifs du stockage](https://www.scaleway.com/en/pricing/storage/#object-storage), la TVA, les remises et le relevé de recette avant accord.
