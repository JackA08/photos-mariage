# O&G — Préparer et contrôler la sauvegarde Scaleway

**Guide à suivre uniquement après autorisation.** D'abord une répétition avec des photos artificielles et des ressources de test. Aucune action sur le compte n'a été effectuée pendant le développement. Le feu vert pour une recette ne vaut ni autorisation de production, ni autorisation de verrouiller des fichiers.

## 1. Décider avant de commencer

- Noter la fin des envois et prévoir une marge pour terminer les copies après les derniers envois. Choisir la fin des passages fréquents après cette marge. Ne pas arrêter si des téléphones doivent encore se reconnecter.
- Dans Facturation, relever la consommation actuelle, le solde de l'offre 750 Go et son échéance, les coûts du registre, des secrets, des lectures S3 et de PostgreSQL. Vérifier la marge sur les [20 € TTC](BUDGET-SCALEWAY.md#surcoût-de-la-sauvegarde-de-la-pr-23).
- Choisir le mode de recette. VERSIONED impose de conserver les versions sans garantir leur immuabilité. COMPLIANCE impose une durée de protection et sa vérification. **30 jours sont approuvés pour la phase définitive uniquement. Laisser Object Lock désactivé pendant les tests.** L'activation d'Object Lock est irréversible sur le bucket, le versionnement ne pourra plus être suspendu et même le propriétaire ne pourra pas raccourcir la protection Compliance d'une version. Les frais peuvent courir jusqu'à la fin de la rétention. Son expiration ne supprime pas les fichiers.
- Désigner la personne chargée de consulter les alertes et de récupérer les photos. Faire assister la personne non technique par l'administrateur du projet pour les permissions, la migration SQL et la preuve de rétention.

## 2. Préparer les ressources de répétition

1. Dans la console Scaleway, sélectionner Paris, puis un projet de recette isolé. Vérifier son nom sur chaque écran. Préparer une base PostgreSQL Serverless de test et un bucket principal de test. Ne pas utiliser les photos des invités.
2. Dans **Object Storage → Buckets → Créer**, créer un second bucket privé Standard Multi-AZ avec un nom unique en minuscules, chiffres et tirets. Choisir le versionnement. Refuser toute lecture publique et ne publier aucun site web. Ne pas ajouter de règle de suppression.
3. Pour une première répétition utiliser VERSIONED. Si une phase distincte de validation Compliance est ensuite expressément autorisée, utiliser un bucket d'essai distinct et une durée approuvée. Faire configurer la rétention par défaut **avant toute copie** avec un outil compatible S3 selon le [guide Object Lock](https://www.scaleway.com/en/docs/object-storage/data-protection/object-lock/). Faire montrer le mode et la date d'expiration d'une version test. Sans ce contrôle, ne pas valider Compliance. Le Job ne configure jamais ces protections.
4. Dans **IAM → Applications**, créer une identité dédiée au Job. Garder les accès de secours séparés. Les droits IAM concernent le projet entier. Dans **Object Storage → Bucket → Permissions**, faire appliquer et relire des [politiques de bucket](https://www.scaleway.com/en/docs/object-storage/access-control/bucket-policy-examples/) qui limitent les identités et les opérations. Conserver les accès indispensables au dépôt des invités sur la source. Une politique restrictive peut exclure par erreur les autres utilisateurs du bucket.
5. Contrôler cette matrice avec l'administrateur. Une réponse « accès refusé » est attendue pour chaque opération interdite.

| Qui | Bucket principal | Bucket de sauvegarde |
| --- | --- | --- |
| API et worker | Droits actuels propres à chaque service | Aucun, y compris liste, lecture de version, écriture, suppression et gestion des règles |
| Job | Lecture GetObject du seul préfixe originals/ | PutObject par CopyObject, Head/GetObject, GetObjectVersion et GetObjectRetention pour Compliance. ListBucket limité si nécessaire pour distinguer une absence 404 d'un refus 403. Aucune suppression, modification de politique ou rétention |
| Secours | Récupération contrôlée | Lecture de version, inventaire et rétention. Pas de clé de secours dans l'application |

6. Dans **Serverless SQL**, contrôler l'accès chiffré depuis le Job avec une identité dédiée. La [FAQ Jobs](https://www.scaleway.com/en/docs/serverless-jobs/faq/) indique l'absence de VPC et d'IP de sortie prévisible. Si le réseau bloque, arrêter et revoir le choix avec l'administrateur. Ne pas ouvrir la base sans restriction. Vérifier le périmètre IAM effectif, notamment ServerlessSQLDatabaseDataReadWrite qui peut être plus large que nécessaire. Le Job lit les métadonnées des originaux et l'état de la galerie, puis écrit seulement dans ses trois tables. L'API lit ces tables. Voir les [limites SQL](protection-22.md#limites-de-postgresql-serverless).
7. Faire préparer une image privée correspondant exactement à la révision à tester. Depuis le répertoire backend de l'environnement de recette, faire exécuter une seule fois `npm run migrate` sur la base de test après sauvegarde. Vérifier la présence de 009_s3_backup.sql, puis /readyz. Les preuves locales de 008 sont ignorées. Conserver l'ancienne image pour diagnostic privé uniquement.

## 3. Créer le Job sans le programmer tout de suite

Dans **Serverless Jobs → Créer une définition**, choisir Paris et l'image privée du backend. Indiquer **node** comme commande et **src/archive.js** comme argument depuis /app. Ne pas lancer le serveur HTTP ou le worker de dérivés. Commencer avec 500 mVCPU, 1 Go de mémoire, une instance par passage et un délai maximal de 10 minutes. Confirmer le dimensionnement en recette.

Utiliser **Secret Manager** en région Paris et le sélecteur de secrets du Job pour les trois valeurs sensibles. Ne jamais copier les secrets dans GitHub, les arguments du Job, une capture ou un journal. Les noms ci-dessous sont les noms de variables à saisir dans le Job.

| Variable | Valeur |
| --- | --- |
| DATABASE_URL | Secret de connexion propre au Job, sans option TLS dans l'URL |
| BACKUP_ACCESS_KEY_ID et BACKUP_SECRET_ACCESS_KEY | Deux secrets de l'identité IAM du Job. Ne pas utiliser les clés de l'API |
| NODE_ENV, DATABASE_SSL | production et true, même avec les ressources de répétition |
| DATABASE_CA_FILE | Seulement si l'administrateur fournit le chemin d'un certificat requis dans l'image |
| S3_ENDPOINT, S3_REGION, S3_PATH_STYLE | https://s3.fr-par.scw.cloud puis fr-par puis true |
| S3_BUCKET | Nom du bucket source. En recette, exclusivement la source de test |
| BACKUP_BUCKET | Nom différent du second bucket privé |
| BACKUP_MODE | VERSIONED ou COMPLIANCE selon la décision explicite |
| BACKUP_RETENTION_DAYS | Entier positif obligatoire en COMPLIANCE. Durée minimale convenue, identique à la politique par défaut. Ne pas remplir en VERSIONED |
| BACKUP_START_AT | Laisser vide pour le mariage. En recette anticipée, indiquer une date antérieure au test, par exemple 2026-12-13T00:00:00+01:00 |
| BACKUP_END_AT | Obligatoire avec fuseau, après le 1er janvier à 9 h. Exemple de format uniquement, 2027-01-02T12:00:00+01:00. Remplacer par la fin convenue incluant le rattrapage |

## 4. Recette obligatoire avant fusion et mise en service

Cliquer sur **Exécuter** dans le Job de test puis ouvrir son historique et les journaux. Dans l'interface d'administration de recette, se connecter via la page habituelle avec ?admin=1. Actualiser en se reconnectant pour relire l'état. Les compteurs sont un instantané. Le texte « Sauvegarde à contrôler » indique un incident, un passage absent ou ancien. Aucune notification externe n'est envoyée par le code.

Cocher chaque ligne et conserver des résultats expurgés des secrets.

- [ ] Confirmer que le Job peut lire la base de test en TLS, sans toucher à la production. Vérifier l'accès SQL minimal et les limitations du service. Tester aussi les réservations simultanées et le worker existant.
- [ ] Faire vérifier les refus réels de la matrice, notamment écriture, lecture et suppression du côté API et worker, et suppression de version côté Job. Tester uniquement des objets synthétiques dédiés à la recette. Vérifier qu'un objet absent renvoie 404 au Job et qu'un 403 ne crée pas de copie.
- [ ] Envoyer plusieurs photos synthétiques. Contrôler que seuls les originaux sont copiés. Comparer les tailles, SHA-256, versions et le nombre de fichiers. Relancer sans changement et vérifier l'absence de version supplémentaire.
- [ ] Hors tests VERSIONED, après nettoyage complet et autorisation distincte uniquement, vérifier Compliance par GetObjectRetention sur la version précise, refus de réduction et de suppression d'une version test. Contrôler la conservation d'une version antérieure. Télécharger cette version avec l'identité de secours et en vérifier le SHA-256.
- [ ] Interrompre la répétition après une copie et avant son enregistrement SQL. Relancer après expiration du bail. Lancer deux exécutions concurrentes. Vérifier busy pour la seconde et l'absence de doublon après reprise.
- [ ] En recette isolée, simuler les heures dans le banc de tests, sans changer l'horloge de production. Vérifier le contrôle de 7 h, l'ouverture de 8 h même sans Job, les filtres et les trois liens à 8 h 30 puis à 9 h. Vérifier les photos tardives, le traitement retardé et le verrou manuel. Le paramètre de début du Job ne modifie pas l'heure de la galerie.
- [ ] Provoquer un refus sur une copie de test. Vérifier l'alerte et le retour à zéro après rétablissement. Tester le retrait depuis deux navigateurs homonymes, le refus sans reçu et la restauration réservée à l'administrateur. Une récupération de fichier seule doit laisser la photo retirée.
- [ ] Mesurer la cadence et la facture de répétition, les réveils de la base, la consommation de secrets et les volumes. Confirmer que le rattrapage tient dans la fenêtre prévue. Valider le budget, la durée de conservation et l'heure de fin.

## 5. Calendrier après accord de mise en service

1. Après validation séparée, reproduire la configuration vérifiée avec les ressources prévues pour le mariage et les identités correspondantes. Conserver le bucket principal et la base existants. Ne jamais réutiliser les preuves de recette. Vérifier dans l'administration la date du 01/01/2027 à 08 h Paris, sans ouverture anticipée ni verrou forcé.
2. Dans **Job → Déclencheurs**, ajouter une [programmation](https://www.scaleway.com/en/docs/serverless-jobs/how-to/manage-job-triggers/) en Europe/Paris. Pour les deux jours, utiliser deux règles `*/5 * 31 12 *` et `*/5 * 1 1 *`. Si la fin comprend le 2 janvier, ajouter les heures de rattrapage nécessaires pour cette journée. Vérifier les prochaines exécutions affichées. Ces règles se répètent chaque année. Retirer les déclencheurs après le dernier contrôle. Si une seule règle est proposée, activer `*/5 * * * *` au début de la période puis la désactiver impérativement à la fin.
3. À partir du 31 décembre, vérifier le premier résultat. À 7 h Paris le 1er janvier, le premier passage disponible contrôle les versions. Un passage occupé reprend au cycle suivant. La galerie décide seule à 8 h puis à 9 h. Aucun clic n'est requis.
4. Contrôler les journaux. success signifie que le passage est complet, partial indique un reste à reprendre, busy une exécution en cours et inactive une date hors fenêtre. Les champs pending, outstanding et failures désignent respectivement les photos sans preuve, les contrôles ou incidents en suspens et les échecs du passage. Ne pas additionner ces compteurs. Un échec par photo produit un code de sortie non nul. Configurer des alertes de suivi pour les erreurs et une absence de passage terminé pendant 15 minutes en période active.
5. À la fin, attendre zéro échec et zéro attente après les derniers envois. Si nécessaire prolonger la date de fin et la programmation avec accord. BACKUP_END_AT arrête la prise en charge de nouvelles exécutions, mais le planificateur peut encore démarrer un processus et lire les secrets. Désactiver les déclencheurs et vérifier l'absence de nouvelle exécution. Exporter le manifeste SQL et récupérer les originaux sur deux supports personnels indépendants.

## 6. En cas d'incident

Ne pas modifier manuellement les preuves SQL, raccourcir une rétention ou donner des droits étendus à l'API. En cas de coût anormal ou d'écriture inattendue, suspendre uniquement le déclencheur du Job et faire examiner sa configuration. La galerie continue d'appliquer les règles de 8 h et 9 h. Les envois restent indépendants. Une panne de la base ou du stockage principal reste susceptible de rendre l'application indisponible.

Pour récupérer une photo, demander à l'opérateur de lire bucket, object_key et version_id dans s3_backups, de télécharger la version exacte dans une zone privée, puis de vérifier taille et SHA-256 avant remise en place de l'original. Ne pas changer hidden_at. La [restauration de visibilité](protection-22.md#propriété-et-restauration) exige séparément le consentement et une session administrateur.
