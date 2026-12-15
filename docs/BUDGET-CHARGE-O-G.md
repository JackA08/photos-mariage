# O&G — Budget de charge et des deux Jobs

**Plafond 20 € TTC, tests et mariage compris.** Le relevé du propriétaire du 14 décembre indique **1,19 € HT**, soit **1,43 € TTC** avec TVA de 20 %. La marge calculée est de **18,57 € TTC**. PostgreSQL représentait 1,09 € HT dans ce relevé, dont 1,03 € de CPU. Le filtre de dates et la facture définitive restent à confirmer. Aucun coût Scaleway n’a été engagé pour les essais locaux de la PR #24. [Journal, §185](https://github.com/JackA08/photos-mariage/blob/docs/og-reprise-20261213/docs/ETAT_PROJET.md#185-relevé-budgétaire-scaleway-du-14-décembre-2026)

## Sources et hypothèses

| Poste | Entrée utilisée et niveau de preuve |
| --- | --- |
| PostgreSQL Serverless | 0,13572 € HT par vCPU·h et 0,000272 € HT par Go·h, relevés publics consignés dans le journal le 14/12. La FAQ officielle confirme la facturation de la capacité calcul réellement provisionnée, le stockage facturé même au repos et l’absence de frais calcul quand la base avec minimum zéro est effectivement inactive. Le forfait de stockage comprend sept jours de sauvegarde SQL. La fenêtre minimale de cinq minutes est un point à revérifier avec le plan du compte avant la répétition. [FAQ officielle](https://github.com/scaleway/docs-content/blob/4496a1f9c03f95aa2e194ba52d872784541c5405/pages/serverless-sql-databases/faq.mdx) · [Grille PostgreSQL](https://www.scaleway.com/fr/tarifs/managed-databases/) |
| Serverless Jobs | Exemples officiels à 0,000010 € HT par vCPU·s et 0,000002 € HT par Go·s. Franchise mensuelle publiée de 200 000 vCPU·s et 400 000 Go·s. Les deux Jobs partagent les quantités facturables de leur produit. Ne déduire aucun reliquat sans le vérifier sur le compte, séparément par mois. [FAQ officielle Jobs](https://github.com/scaleway/docs-content/blob/4496a1f9c03f95aa2e194ba52d872784541c5405/pages/serverless-jobs/faq.mdx) |
| Serverless Containers | Même ordre de grandeur dans l’exemple officiel, avec les franchises indiquées pour ce produit. Le contrat porte sur l’intégrale des réplicas et du temps facturé. Le relevé API historique indique 500 mVCPU, 1 Go et 0–3 instances. Confirmer les valeurs actuelles dans la console. [FAQ officielle Containers](https://github.com/scaleway/docs-content/blob/4496a1f9c03f95aa2e194ba52d872784541c5405/pages/serverless-containers/faq.mdx) |
| Object Storage | La FAQ confirme l’essai de 750 Go pendant 90 jours, partagé entre classes/régions éligibles dans l’organisation. Le journal indique l’échéance du 6 mars 2027. Solde, éligibilité des deux buckets, versionnements, frais de requêtes et prix du trafic interne/externe restent à confirmer. Les tableaux prennent **zéro franchise** et deux prix **hypothétiques de sensibilité**, 0,02 €/Go·mois et 0,02 €/Go sortant HT. [FAQ officielle S3](https://github.com/scaleway/docs-content/blob/4496a1f9c03f95aa2e194ba52d872784541c5405/pages/object-storage/faq.mdx) · [Grille S3](https://www.scaleway.com/fr/tarifs/storage/) |

Les pages de tarifs étaient bloquées depuis l’environnement de travail. Les FAQ officielles liées ci-dessus ont été consultées depuis leur dépôt public. Les chiffres SQL viennent du relevé daté du journal et les tarifs Object Storage du tableau sont des paramètres, avec franchises zéro. Le modèle permet de remplacer ces entrées avant décision. Il ne chiffre pas un prix contractuel. [Calcul du modèle](../backend/test-support/upload-load-budget.cjs) · [Résultats JSON](charge-envois/budget.json)

## Mesurer le risque SQL avant le mariage

Les deux Jobs sont prévus toutes les cinq minutes. Sur **108 h**, cela représente **1 296 déclenchements par Job**. Si chaque réveil consomme une fenêtre minimale proche de cinq minutes, même des passages à vide peuvent maintenir la base active. Les aligner sur une horloge ou un intervalle donné n’est pas présumé réduire la facture. Mesurer l’activité réelle avant de proposer un changement. Aucun changement de CRON ou de dimensionnement n’est appliqué.

1. Relever les compteurs avant/après une référence d’inactivité de 30 à 60 min, avec la configuration existante. Fermer DBeaver et la PWA de suivi pendant la mesure. La consultation de la base, la readiness et les sauvegardes SQL automatiques peuvent réveiller la base. Consigner ce qui s’est produit.
2. Avec accord ponctuel, mesurer un passage **à vide** du worker, puis un passage à vide de sauvegarde, avec preuve que les files sont déjà vides. Noter durée exacte du run, ressources en vCPU·s/Gio·s et fenêtre SQL active. La sauvegarde standard du journal a duré une seconde à vide sur un essai. La durée facturée réelle et celle du worker à vide restent à mesurer.
3. Avec accord distinct, observer une période comparable avec les deux Jobs à cinq minutes. Si leur CRON provisoire n’est pas réglé ainsi, simuler uniquement par lancements ponctuels explicitement approuvés sur la même durée. Vérifier si PostgreSQL passe réellement en idle entre les passages. Tester d’abord à vide, puis lors de lots dont les tailles et les files initiales sont connues.
4. Sortir les quatre deltas SQL CPU et stockage, Jobs dérivés à vide/utile, Jobs sauvegarde à vide/utile et API. Mesurer sauvegarde à vide, nouvelles copies et éventuelle relecture d’audit comme des postes distincts. Relever `copiedBytes`, `readBytes`, versions, durée et facturation différée. Un transfert avorté peut coûter sans apparaître dans les octets réussis. Comparer les compteurs après leur délai d’actualisation, séparément sur décembre et janvier.

**CPU PostgreSQL seul** sur 108 h, à 0,25 / 0,50 / 1 vCPU moyen facturé, environ **3,66 / 7,33 / 14,66 € HT**, soit **4,40 / 8,79 / 17,59 € TTC**. Il s’agit de moyennes de consommation, pas de cibles de configuration. Si la moyenne facturée est proche de 1 vCPU sur toute la fenêtre, la marge est insuffisante pour absorber sereinement les autres postes.

## Coût marginal de chaque palier de répétition

Hypothèses sans franchise, base à 0,50 vCPU moyen facturé, respectivement 1/1/1/2/2/3 heures actives par palier, deux lancements de chaque Job, 1 Go de trafic sortant par palier, 4,75 Mo par original, conservation en test durant la fenêtre et 0,03 € HT de frais annexes. Une heure répétée dans deux lignes correspond à deux hypothèses séparées, pas à une mesure du temps facturé d’une même session. Les vérifications supplémentaires et le stockage des essais jusqu’à la purge peuvent prolonger la fenêtre. Faire valider l’estimation avant de lancer chaque lot.

| Invités | Photos | Stockage haut avec stage | Estimation HT | Estimation TTC |
| ---: | ---: | ---: | ---: | ---: |
| 5 | 50 | 0,75 Go | 0,13 € | 0,16 € |
| 10 | 100 | 1,49 Go | 0,14 € | 0,16 € |
| 25 | 250 | 3,73 Go | 0,14 € | 0,17 € |
| 50 | 500 | 7,46 Go | 0,22 € | 0,26 € |
| 100 | 1 000 | 14,92 Go | 0,24 € | 0,29 € |
| 200 | 2 000 | 29,84 Go | 0,36 € | 0,43 € |

Réserver au maximum **2 € TTC** à la recette dans la marge actuelle. Seuil de réexamen proposé à **1,50 € TTC** de coût marginal cumulé. Si le relevé ne peut être actualisé, si le devis dépasse l’enveloppe ou si le trafic attendu n’est pas maîtrisé, suspendre la montée. Les alertes fournisseur ne coupent pas la facturation. La répétition du 19 se tient avec les paliers qui ont pu être autorisés.

## Projection mariage par volume cumulé

Hypothèses de calcul communes. 108 h pour SQL et le stockage actif, 4 Mo par original, 0,67 Mo de dérivés, copie secondaire conservée trente jours, une copie temporaire entière présente pendant la fenêtre en majoration. Les trente jours de la copie secondaire courent par version. Les dernières versions protégées peuvent donc rester facturables jusqu’au début février, y compris si l’API et les Jobs sont arrêtés plus tôt. 1 296 passages par Job, 2 s à vide par passage, traitements supplémentaires de 1,7 s par original côté worker et 0,40 s côté sauvegarde. Dimensions observées au journal, 1,12 vCPU/2 Go et 0,56 vCPU/1 Go. API à 0,5 vCPU/1 Go avec une demi-heure de base et 2 s d’instance cumulées par photo. Pour estimer une sortie réseau, 8 Go de galerie et un rapatriement complet des originaux. Une enveloppe indicative de 0,60 € HT couvre les frais annexes inconnus dans le modèle. Vérifier ces hypothèses, notamment la conservation réelle du bucket principal au-delà de 108 h et une éventuelle multiplication des versions secondaires. La rétention de la copie secondaire correspond à la décision humaine, indépendamment de cette projection.

| Photos sur l’événement | Copies finales | Pic avec stage | Mariage HT / TTC, 0,50 vCPU SQL moyen | Total avec 1,43 € relevés et 2 € réservés | Total TTC si SQL à 0,25 / 1 vCPU |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 4 000 | 34,68 Go | 50,68 Go | 9,09 / 10,91 € | 14,34 € | 9,95 / 23,14 € |
| 10 000 | 86,70 Go | 126,70 Go | 10,47 / 12,57 € | 16,00 € | 11,60 / 24,79 € |
| 20 000 | 173,40 Go | 253,40 Go | 12,77 / 15,33 € | 18,76 € | 14,36 / 27,55 € |

À 20 000 photos, l’hypothèse centrale ne laisse que **1,24 € TTC** de marge. Ce chiffre est sensible au sommeil SQL, au débit retour, à la durée du stockage et au prix des opérations S3. Avec 1 vCPU moyen facturé, les trois volumes dépassent le budget de 20 € après prise en compte du relevé et de la recette réservée. Proposer le dimensionnement définitif après la répétition et son relevé, avec cadence demandée de cinq minutes et aucun changement automatique. [Modèle de coûts existant](BUDGET-SCALEWAY.md)
