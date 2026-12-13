# O&G — Sauvegarde des originaux et ouverture du 1er janvier

[Plan de mise en service, retour arrière et résultats](MISE-EN-SERVICE-23.md)

[Décision fonctionnelle, section 10](../CAHIER_DES_CHARGES.md) · [Guide de configuration et recette](GUIDE-SAUVEGARDE-SCALEWAY.md) · [Budget](BUDGET-SCALEWAY.md)

La PR ne crée aucune ressource. L'application conserve son stockage principal. Un seul Job distinct, lancé depuis son image dédiée avec la commande `node src/archive.js`, utilise une identité privée pour copier les originaux confirmés vers un second bucket. Aucun disque personnel, appel du Job depuis l'API ou secret de sauvegarde côté invités.

## Publication en heure de Paris

| Moment | Résultat par défaut |
| --- | --- |
| 31 décembre 2026 | Copies progressives. Galerie fermée. |
| 1er janvier 2027 à 7 h (06 h UTC) | Le premier passage à partir de cette heure reprend les absences et contrôle les versions existantes. |
| 8 h (07 h UTC) | Ouverture même si le Job n'a jamais démarré. Une galerie vide est possible. Seules les photos prêtes, vérifiées et non retirées sont publiées. |
| 9 h (08 h UTC) | Toutes les photos prêtes et non retirées sont consultables, y compris les nouvelles, même sans copie. Le Job continue. |

L'heure PostgreSQL fait foi. La fonction stable gallery_time renvoie statement_timestamp(). Seul le schéma jetable des tests remplace la fonction. Il n'existe aucun réglage horaire dans la requête publique. La même condition SQL couvre pages, recherche, mine, miniatures, aperçu, original, preuve de propriété et retrait. Un original stocké sans dérivés reste privé. Une page déjà affichée doit être actualisée pour voir les nouveaux résultats. Les URL déjà signées expirent au plus cinq minutes après signature. Les fichiers téléchargés ne sont pas révocables.

L'ouverture manuelle authentifiée avance l'accès, sans avancer le 9 h du 1er janvier. Reprogrammer efface l'ouverture manuelle et le verrou forcé. Une date ultérieure à 9 h maintient la fermeture jusqu'à cette date, puis le statut prêt suffit. Un verrou administrateur explicite reste prioritaire à toute heure. Un incident sur une copie n'agit jamais sur gallery_settings. Si une copie précédemment validée est perdue lors d'un contrôle, la preuve est invalidée mais previously_public conserve l'éligibilité des photos déjà publiables, sans effacer hidden_at. Le compteur d'incidents demeure visible. Dès 9 h, la perte d'un original avant sa sauvegarde peut être définitive.

## Fonctionnement du Job

- La migration 009 conserve les tables locales de 008 pour compatibilité. Aucune ancienne attestation ne vaut preuve S3. s3_backups est le manifeste courant par photo avec clé, bucket, version, taille, empreinte, mode, échéance éventuelle, dates, tentatives et dernier incident. backup_runs trace les passages. Ces données restent dans PostgreSQL, à sauvegarder séparément. Le stockage S3 ne contient que les originaux.
- Le Job sélectionne tous les originaux confirmés, même retirés, rejetés ou en traitement. Il ignore les réservations, objets temporaires et variantes. Six traitements concurrents au plus, arrêt des nouvelles prises après 210 secondes puis fin des opérations en cours. Les premières tentatives puis les tentatives les plus anciennes passent en priorité. La sélection est recalculée à chaque passage.
- Un UPDATE conditionnel sur une ligne de backup_lease réserve le Job pendant 15 minutes. Libération par son seul titulaire. Un Job concurrent retourne busy. Une interruption brutale laisse expirer le bail. Configurer une durée maximale du Job inférieure au bail. Pas de transaction SQL maintenue pendant la copie. Si PostgreSQL tombe entre copie et validation, la reprise retrouve le fichier par sa clé déterministe.
- HEAD sur la destination. Seule une absence 404 permet CopyObject. Une réponse ambiguë ou un refus n'entraîne pas d'écriture aveugle. GET de la version précise, comparaison du VersionId, de la taille et du SHA-256 recalculé en flux. L'ETag ne remplace jamais l'empreinte. Une version absente ou « null » est refusée. Le mode COMPLIANCE exige aussi GetObjectRetention, mode exact, date future et durée au moins égale au minimum configuré depuis LastModified. Aucune commande ne configure de rétention, de politique ou de suppression.
- Dès 7 h, chaque preuve antérieure est revue une fois par HEAD sur la version précise avec contrôle de taille et de rétention si demandé. Le SHA déjà calculé est réutilisé uniquement pour la même version et les mêmes métadonnées immuables. Ce contrôle n'est pas une nouvelle lecture intégrale des anciens octets. Les erreurs sont reprises à chaque passage. Après deux erreurs identiques de taille ou SHA, une seule clé de secours .repair permet de récupérer sans écraser la copie suspecte. Une seconde copie incorrecte ou une mauvaise politique de rétention exige une intervention. Une indisponibilité transitoire conserve une validation antérieure et affiche l'incident.
- Le processus ne fait pas de surveillance permanente du disque distant après le contrôle. Préserver la politique IAM et le versionnement pendant toute l'exploitation. Ne pas basculer de bucket ou de mode pendant l'événement. En cas de changement, refaire une recette et une validation complète des preuves avant ouverture.

## Propriété et restauration

La file conserve atomiquement un reçu IndexedDB photoId/uploadId lors de la confirmation durable. Le serveur compare le reçu transmis par Idempotency-Key à la clé immuable de la photo. Le nom local et le filtre mine ne donnent aucun droit. Sans reçu, notamment en navigation privée ou après effacement, le droit est perdu. Un reçu volé ou un navigateur partagé donne ce droit. Protéger HTTPS, CSP et journaux, sans corps, jetons, paramètres SQL ou URL signées.

POST ownership puis withdraw, confirmation dans l'aperçu, contrôle d'origine et quota de 120 appels par minute par IP vue par Express et par instance. Retrait idempotent et logique. Les lectures avec verrou partagé finissent de signer avant le retrait. La restauration change la génération, empêchant le rejeu de l'ancien retrait. Les actions sont consignées dans visibility_audit.

Pour restaurer, un opérateur habilité utilise une session admin HTTPS et le jeton Bearer en en-tête. Identifier photoId et hiddenAt via GET /v1/admin/backup paginé, confirmer le consentement, appeler POST /v1/admin/photos/{photoId}/restore, attendre 204. L'API vérifie la publication, la présence, la taille et le SHA de l'original, puis vérifie à nouveau la session et la génération avant de lever hidden_at. La restauration ne force jamais l'ouverture. Une récupération technique depuis S3 se fait séparément, sans écrire dans photos.

## Limites de PostgreSQL Serverless

[Différences documentées](https://www.scaleway.com/en/docs/serverless-sql-databases/reference-content/known-differences/) et [droits IAM](https://www.scaleway.com/en/docs/serverless-sql-databases/how-to/manage-permissions/). Les GRANT et REVOKE par table ne constituent pas une garantie disponible. Le Job n'utilise aucun verrou consultatif. Le lanceur de migrations historique utilise pg_advisory_lock, dont la fiabilité n'est pas garantie par le fournisseur. Exécuter un seul migrateur. Les parcours existants d'envoi et du worker utilisent pg_advisory_xact_lock et restent inchangés. Recetter leur concurrence sur la cible.

Le serveur fait confiance aux lignes du manifeste SQL. Une identité SQL large compromise pourrait falsifier des données de publication, même sans pouvoir toucher au bucket protégé. Le manifeste ne comporte pas de signature cryptographique indépendante. Valider ce risque et les droits effectifs en recette. Si l'isolation SQL obtenue est insuffisante, suspendre la mise en service et étudier une signature distincte avant tout élargissement de droits.

## Résultats locaux du 13 décembre 2026

Node 22.24.0, PostgreSQL 16 éphémère sur boucle locale et schéma par test. Depuis backend avec TEST_DATABASE_URL sur base locale suffixée _test et playwright-core accessible pour les scénarios navigateur.

| Commande | Résultat |
| --- | --- |
| npm run check | Syntaxe valide |
| npm test | 53 réussis, 0 échec, 0 ignoré |
| node test-support/chromium-gallery.cjs | 320×568, 390×844, 430×932, 1280×800 réussis, y compris alerte admin |
| node test-support/chromium-uploads.cjs | Reprise hors ligne, migration, cinq reçus, erreur de preuve et simulation Apps Script réussis |

PostgreSQL réel local pour concurrence, bail, migrations, retrait et restauration. Heure de publication simulée dans le schéma jetable. Réponses S3 simulées en mémoire et via SDK réel sur serveur HTTP local. Les refus 403 vérifient le scénario simulé, sans établir les droits du compte. Ni Scaleway, ni rétention effective, ni coût, ni cadence à pleine charge, ni appareil physique validés. Voir la recette obligatoire dans le guide.

Une restauration administrative est une nouvelle publication. Même si la photo était précédemment publique, sa restauration avant 9 h exige toujours une preuve valide.
