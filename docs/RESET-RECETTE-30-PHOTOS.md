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

## 2. Réinitialiser O&G sur l'iPhone

1. Depuis Safari sur le même iPhone qui contient la file locale, ouvrir `https://jacka08.github.io/photos-mariage/?test=1`.
2. Aller dans **Suivi des envois**.
3. Toucher **Réinitialiser les photos de test sur cet appareil**, lire l'avertissement et confirmer.
4. Safari recharge O&G. Vérifier les compteurs : photos envoyées = 0, en attente = 0, échecs = 0.

Cette commande efface les données des trois tables locales `photos`, `queueStates`, `receipts` dans une seule transaction. Elle **ne supprime rien sur Scaleway** et ne vide pas tout le stockage Safari. Les informations d'identification de l'invité ne sont pas supprimées.

Le bouton n'est pas visible sur l'URL standard du mariage, uniquement avec le paramètre explicite `?test=1`.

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
