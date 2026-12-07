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

Point de départ à valider sur la recette : une instance API à un slot de
finalisation et un slot global de dérivés, 3 connexions PostgreSQL maximum par
instance. Prévoir initialement 500 mVCPU à 1 vCPU et 1 Gio, sous réserve de recette.
Le scénario JPEG 48 MP a dépassé 512 Mio de RSS localement, avec une préparation
du fichier dans le même processus. En capacité de secours, vérifier 2 Gio si un
HEIC haute résolution ou des confirmations se chevauchent avec le traitement. Contrôler le débit, la latence et le
nombre de connexions avant d’augmenter les réplicas. Maintenir une marge de
stockage. Ne jamais programmer la coupure de la collecte sur le budget.
