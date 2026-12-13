# Image de sauvegarde de la PR 23

[Ordre de mise en service et retour arrière](MISE-EN-SERVICE-23.md). Le [build historique du 13 décembre](https://github.com/JackA08/photos-mariage/actions/runs/49150701742) portait sur 79e32ea. Il ne valide pas cette révision.

1. Après fusion autorisée, ouvrir [Actions → Verify or publish backup image manually](https://github.com/JackA08/photos-mariage/actions/workflows/backup-manual.yml). GitHub doit connaître ce nouveau fichier sur la branche par défaut. Choisir main et contrôler le SHA. Ne jamais utiliser registry-manual.yml pour cette image.
2. Laisser publish décoché et la confirmation vide. Vérifier le succès de verify. Le script contrôle l'arbre Git backend, exécute les tests sans base, construit localement pour Linux amd64 et vérifie commande, utilisateur, modules et fichiers embarqués. Les tests PostgreSQL sont séparés. En local depuis la racine avec Node 22 et BuildKit, utiliser `bash scripts/verify-backup-image.sh` sur un commit relu.
3. Avant toute publication, faire autoriser main sur l'environnement protégé scaleway-backup-test, conserver la revue obligatoire et vérifier la disponibilité et la portée de SCW_BACKUP_TEST_REGISTRY_SECRET_KEY. Ne pas donner à cette identité le pouvoir de remplacer l'API. Si le registre ne permet pas cette restriction, faire arbitrer le risque avant publication. Aucun secret S3 dans Actions.
4. Sur accord distinct, même SHA, cocher publish, saisir `PUBLIER-RECETTE-3861368` puis approuver le job de publication après revue. Il reconstruit avant connexion et refuse un tag existant ou une absence incertaine. Relever le digest, la révision backend et le lien d'exécution. En cas d'échec après envoi, vérifier le registre avant toute reprise.

Image unique attendue pour cette révision

`rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-backup-test:pr23-3861368`

Révision backend `3861368602f2dbf5430b4e3e412bfcee4d3ec65c`. Si le backend change, revoir le script, l'arbre, l'étiquette, le tag et les confirmations. Conserver cette révision dans l'historique de préférence par fusion avec commit de merge. La publication ne crée ni Job ni déclencheur.
