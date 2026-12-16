# O&G — remise à zéro avant une recette de 30 photos

> Procédure destructrice destinée **uniquement aux données de test**, à ne jamais exécuter le jour du mariage.
> Aucune opération ci-dessous ne doit supprimer l'instance PostgreSQL, son schéma, le bucket S3, ses réglages CORS, ses clés ou la configuration de la galerie.

## 1. Réinitialiser les photos sur Scaleway (action manuelle nécessaire)

Aucun accès administrateur direct à Scaleway n'est fourni à l'assistant dans cette conversation : aucune suppression distante n'a été exécutée.

1. Faire cesser les envois des appareils de test pour éviter la création de nouvelles réservations pendant le nettoyage.
2. Sur Scaleway, projet `Mariage-311226`, région `fr-par`, accéder au bucket privé **`og-mariage-photos`**. Supprimer les **objets de photos de test** sous les préfixes :
   - `stage/` (uploads en cours ou abandonnés),
   - `originals/` (originaux sécurisés),
   - `derivatives/` (aperçus/miniatures générés).
   **Ne pas supprimer le bucket entier**, ses règles CORS ou la clé technique `health/ready`.
3. Sur l'instance PostgreSQL **`og-mariage-db`**, se connecter **à la base applicative correcte** avec un client PostgreSQL et vérifier les volumes avant de supprimer :
   ```sql
   SELECT COUNT(*) AS photos FROM photos;
   SELECT COUNT(*) AS upload_grants FROM upload_grants;
   ```
4. Après vérification que cette base ne contient que les photos de test à supprimer, supprimer seulement les lignes métiers de photos, avec leurs autorisations :
   ```sql
   BEGIN;
   DELETE FROM upload_grants;
   DELETE FROM photos;
   COMMIT;
   ```
5. Refaire les deux `SELECT COUNT(*)` : attendre zéro. Ne pas supprimer `gallery_settings`, `admin_sessions`, `schema_migrations`, ni les autres paramètres.

**Important :** si la gestion des versions du bucket est active, supprimer les objets visibles peut laisser des versions antérieures facturables. Vérifier la configuration de versioning et supprimer les versions de test pertinentes.

Documentation officielle :
- https://www.scaleway.com/en/docs/object-storage/how-to/delete-an-object/
- https://www.scaleway.com/en/docs/managed-databases-for-postgresql-and-mysql/how-to/connect-database-instance/
- https://www.scaleway.com/en/docs/object-storage/how-to/use-bucket-versioning/

## 2. Fin de recette du 19 décembre sur iPhone et Android

Cette procédure locale est indépendante de la section 1. Les participants ne réalisent **aucune opération serveur**.

1. Dans le navigateur ou l’application utilisée pendant les tests, attendre la fin des envois. Vérifier aussi les autres onglets. Fermer les anciennes versions d’O&G.
2. Ouvrir `https://jacka08.github.io/photos-mariage/?test=1` dans ce même contexte. Hors connexion, la nouvelle version doit avoir été chargée et mise en cache auparavant.
3. Vérifier le titre « Fin des tests du 19 décembre ». Si l’ancien écran apparaît, ne pas utiliser l’ancien bouton. Revenir en ligne et actualiser.
4. Choisir « Je confirme la réinitialisation » uniquement si tous les reçus sont de test. Ils ne sont pas distinguables de reçus réels. Leur suppression fait perdre le droit de retrait local. Annuler conserve les données.
5. Contrôler le retour à l’accueil sans paramètre, actualiser et vérifier que l’ajout demande à nouveau prénom et nom. Les compteurs doivent rester à zéro.

En cas de blocage, revenir à l’accueil et consulter le suivi. Laisser O&G ouvert en ligne pour terminer les envois. En cas d’échec permanent, conserver les fichiers et prévenir l’organisateur. Ne jamais vider les données du domaine. Un navigateur sans Web Locks bloque la remise à zéro.

### Avant mise en service

La garde locale expire le 31 décembre 2026 à 00 h 00 à Paris. Elle dépend de l’horloge du téléphone. Après les dernières remises à zéro, **retirer définitivement** la section `recette`, le routage et les gestionnaires de recette dans `app-ui.js`, le bloc et les exports `testsEnabled` et `resetTests` dans `photo-queue.js`. Conserver la protection des reçus. Renouveler la version du cache, vérifier après mise à jour en ligne puis hors connexion que `?test=1` ne propose plus aucune suppression. Faire valider séparément cette livraison avant le mariage.

## 3. Correctif IndexedDB v3

- Les Blobs restent uniquement dans `photos` après sélection.
- La table `queueStates` contient seulement les métadonnées d'envoi et le prochain essai.
- Lors d'une migration d'IndexedDB v2 à v3, les clés idempotentes, les tentatives et l'état du PUT sont reprises sans dupliquer les Blobs.
- Les états intermédiaires sont sauvegardés dans `queueStates` ; le reçu final et la suppression du Blob sont atomiques.
- Un seul transfert à la fois, ancien barème de reprise conservé, pas de changement backend.

## 4. Recette de 30 photos

Depuis Safari, sans effacer les données du site :
1. Ajouter **30 photos distinctes** en une seule sélection.
2. Aller dans **Suivi des envois** pour maintenir l'écran allumé (5 minutes maximum par geste).
3. Relever les compteurs à 0, 30, 60, 120 et 300 secondes (en attente, échecs, envoyées).
4. Attendre la sécurisation des 30 fichiers ; une barre de transfert complète ne suffit pas, seule la confirmation compte.
5. Constater une **progression automatique** sans rafraîchissement, et vérifier ensuite sur Scaleway le nombre de nouveaux originaux.
6. Si un message local apparaît, noter précisément son texte, la première étape où il survient et le compteur concerné.

Aucune recette réelle sur iPhone/Scaleway n'est revendiquée tant que ces étapes ne sont pas effectuées.
