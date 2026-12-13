# Construire l’image de sauvegarde sans installer Docker

La construction seule est autorisée. **La publication, le lancement d’un Job, les migrations et le nettoyage du bucket attendent des autorisations séparées.** L’image contient le code serveur de 79e32ea. Le workflow vérifie l’empreinte Git de tout le dossier backend. Une modification de ce dossier bloquera le build jusqu’à revue du tag et de la révision.

## Vérifier l’image depuis GitHub

1. Ouvrir [Actions → Prepare or publish registry image manually](https://github.com/JackA08/photos-mariage/actions/workflows/registry-manual.yml) en étant connecté avec accès en écriture.
2. Cliquer sur **Run workflow**. Dans **Use workflow from**, choisir exactement **feature/22-protection-galerie**. Si cette branche n’apparaît pas, arrêter. La sélection par défaut main utilise un autre programme qui lance des tests de migration.
3. Laisser **publish décoché** et **confirmation vide**. Cliquer sur le bouton vert **Run workflow**. Le formulaire peut encore afficher le texte anglais de main. Ne pas utiliser la confirmation de production.
4. Ouvrir la ligne « Backup PR23 · feature/22-protection-galerie · vérification locale ». Attendre la coche verte de **verify** et le statut ignoré de **publish-backup**. Dans le détail de verify, chercher « modules OK » puis linux/amd64 et la commande node src/archive.js.

Cette image de vérification disparaît avec la machine temporaire GitHub. Aucun fichier Docker à récupérer, aucune image déposée dans le registre. Le dépôt est public et le workflow ne publie pas d’archive téléchargeable du conteneur.

## Lecture de l’audit

GitHub exige que le chemin du [workflow manuel existe sur la branche par défaut](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow). Le chemin et les deux champs de registry-manual.yml sont donc conservés. **Sur la seule branche de la PR**, sa version est dédiée au candidat de sauvegarde. Aucun déclencheur push, pull_request, merge ou horaire. Le test et la publication exigent le dépôt et la branche précis. backend-ci.yml cible les push et PR vers develop-v2.1 ou un lancement manuel et utilise PostgreSQL 16/18. Ne pas le lancer pour cette opération. Pages publie le site de main. Aucun de ces fichiers ne déploie le backend après un push Docker.

Sur main, le workflow historique cible og-mariage-api et utilise SCW_REGISTRY_SECRET_KEY dans scaleway-registry-publish. L’environnement observé est limité à develop-v2.1. Aucune règle d’approbateur obligatoire n’était visible. Ne pas élargir cette autorisation. **Avant toute fusion future**, rétablir le chemin de publication API historique et déplacer le workflow de recette vers son propre fichier si sa conservation est souhaitée. Fusionner tel quel remplacerait le workflow manuel de main par une version limitée à la branche de recette.

L’audit ne permet pas de lire les noms des secrets ni les webhooks du dépôt (403). Vérifier avec l’administrateur les éventuels automatismes externes, dont les abonnements au registre, avant publication. Contrôler que les services actifs référencent bien leur propre image. Les chemins fixes empêchent de sélectionner le nom ou le tag de production dans le formulaire. Ils ne remplacent pas une restriction IAM sur un identifiant de registre trop puissant.

## Préparer une publication ultérieure, uniquement après accord

Image cible unique :

`rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-backup-test:pr23-79e32ea`

- Dans **Settings → Environments**, faire préparer **scaleway-backup-test**, distinct de l’environnement historique. Autoriser seulement la branche exacte de recette et imposer un approbateur humain indépendant. Si la protection n’est pas disponible, suspendre la publication. Vérifier la révision du workflow et du script avant approbation.
- Dans cet environnement seulement, vérifier ou ajouter le secret **SCW_BACKUP_TEST_REGISTRY_SECRET_KEY**. L’environnement n’existait pas lors de l’audit. Éviter tout secret du même nom hérité du dépôt ou de l’organisation. Utiliser une identité de publication Container Registry approuvée, pouvant vérifier l’existence du tag et pousser dans le registre privé. Limiter sa portée au strict nécessaire, sans administration, déploiement, accès S3 ou SQL. Si la granularité disponible expose l’image API en écriture, examiner un registre de recette isolé et revoir le chemin avant accord. Ne pas recopier une clé de production ou les secrets S3. Un administrateur doit saisir la valeur directement dans l’interface sécurisée, jamais dans le dépôt, les paramètres du formulaire ou les journaux.
- Après accord explicite seulement, reprendre les étapes 1 et 2, cocher publish, saisir exactement **PUBLIER-RECETTE-79e32ea**, valider puis faire approuver l’environnement. Le second job reconstruit et contrôle l’image sur une machine neuve avant la connexion Docker avec l’utilisateur nologin et le secret sur entrée standard. Le digest peut différer de celui du premier build. Aucun tag latest. Un tag existant ou une absence non confirmée bloque la publication. Ce contrôle n’est pas un verrou contre un autre client externe écrivant simultanément. Conserver le digest de registre affiché après publication. Aucun déploiement automatique n’est prévu.
- Le stockage de l’image, les minutes et la facturation du registre restent à vérifier dans le budget de 20 € TTC tests compris.

## Étape suivante, après publication et autorisation de recette

Faire préparer un Serverless Job distinct à Paris, sans déclencheur, avec le digest publié, commande **node**, argument **src/archive.js**, 500 mVCPU et 1 Go pour commencer. Conserver les conteneurs et le worker existants intacts. Le Job aura besoin d’une base de recette isolée disposant du schéma 009 après autorisation de migration et de données synthétiques. Ne pas le brancher à la base principale pour un essai.

Dans Secret Manager à Paris, les références og-mariage-backup-access-key-id et og-mariage-backup-secret-access-key sont réservées au Job via BACKUP_ACCESS_KEY_ID et BACKUP_SECRET_ACCESS_KEY. Ne pas les mettre dans GitHub. Vérifier la portée de l’identité og-mariage-backup, de og-mariage-backup-access et de og-mariage-backup-policy avant tout essai. Utiliser des ressources de recette distinctes si l’isolation avec og-mariage-photos et og-mariage-backup-2026 n’est pas garantie. Compléter les paramètres du [guide du Job](GUIDE-SAUVEGARDE-SCALEWAY.md). Ne pas lancer le Job à cette étape.

Pendant les tests, BACKUP_MODE=VERSIONED et Object Lock désactivé. Les 30 jours de Compliance sont approuvés pour la phase définitive uniquement. Avant activation, obtenir l’autorisation distincte de nettoyage, assurer l’absence de vraies photos, contrôler et vider le bucket définitif de tous les objets d’essai, de toutes leurs versions et des marqueurs de suppression. Vérifier également les transferts multiparties inachevés. Contrôler l’inventaire complet des versions à zéro et isoler les anciennes preuves SQL de test. L’activation irréversible nécessite un feu vert séparé.

## Preuve de construction du 13 décembre 2026

[Exécution GitHub Actions 49150701742](https://github.com/JackA08/photos-mariage/actions/runs/49150701742), commit cb024c3, backend 79e32ea. verify réussi, publish-backup ignoré. Node 22.23.5 dans l’image, UID 1000, Linux amd64. Comparaison exacte des deux modules JS et du fichier SQL 009. 35 tests réussis, aucun échec, 18 ignorés pour éviter les migrations. ID de l’image locale du runner, sans digest de registre :

`sha256:69fb82ee1807ea164bae0c082c7fa6956da5825a2963ffb679b69336d477e869`

Vérifications locales complémentaires réussies avec actionlint 1.7.7, Chromium galerie sur quatre formats et uploads simulés hors ligne. Aucune connexion au registre ni validation des droits de publication. Les tests ne valident pas la configuration du futur Job.
