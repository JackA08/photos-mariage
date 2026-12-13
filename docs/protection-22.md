# Protection de la galerie — décision avant développement

La file photo-queue génère crypto.randomUUID() à l'envoi (ou à la migration des entrées locales sans uploadId). Après confirmation durable elle remplace atomiquement le blob et son état par un reçu IndexedDB photoId/uploadId. Le suivi du worker conserve ce reçu. La remise à zéro de test le détruit. Le profil localStorage et mine restent des filtres déclaratifs. uploads.ownedPhoto compare déjà cet UUID à idempotency_key, unique et immuable en base. Aucun changement de format ni de transfert. Sans reçu existant, après effacement ou dans un autre profil privé, aucun recours par nom.

Réutiliser cette capacité par photo en en-tête HTTPS, avec contrôle d'origine et quota. Le serveur délivre au détenteur une génération aléatoire de retrait, renouvelée à la restauration. Le rejeu du retrait est sans effet. Une copie du reçu, une XSS ou un appareil partagé donnent les mêmes droits. Exclure corps, en-têtes et paramètres SQL des journaux. Ne jamais publier les reçus.

Le worker conserve ses transitions. hidden_at est indépendant. Sérialiser signature et retrait sur la ligne photo. Les URL déjà signées restent utilisables au plus 300 secondes après signature, les fichiers déjà téléchargés et aperçus locaux ne sont pas révocables. L'inventaire admin existant lit les originaux, il ne sauvegarde rien.

Exécuter hors API une copie sur un volume chiffré dédié, autre machine, hors web, sans montage côté API. Relire et comparer taille et SHA-256 aux métadonnées immuables de chaque original confirmé, y compris rejeté ou en traitement. Publier atomiquement les attestations SQL après manifeste durable. Exiger un passage réussi et la couverture des originaux antérieurs à l'ouverture effective, même anticipée. Après cette limite, exclure individuellement les nouveaux arrivants de toute lecture et de tout retrait jusqu'au passage suivant. Tout retard avant la limite peut décaler l'ouverture. Aucun contournement.

Ce choix évite de dépendre de la disponibilité régionale, du versionnement et des règles de rétention Object Lock Scaleway. Le volume protège contre l'application, pas contre root ou la panne du support. Prévoir snapshots en lecture seule ou média déconnecté. Aucune garantie WORM vérifiée. Avec disque existant, hors électricité, coût additionnel = GET + sortie hors forfait + éventuel support. Pour 10 Go et 2 000 objets, une passe incrémentale initiale représente 10 Go sortants et 2 000 GET. Vérifier tarifs TTC, forfait restant et dépenses engagées avant de valider le plafond global de 20 €.

## Mise en service après validation explicite

Aucune tâche n'est installée automatiquement. Prévoir un opérateur disponible le matin du 1er janvier. Répéter d'abord sur une base et des objets de recette isolés.

1. Valider le support, son chiffrement, son espace libre, sa durée de conservation et le budget. Préparer sur une autre machine Linux un volume local compatible liens physiques et fsync, répertoire privé 0700 réservé au compte de copie. Définir ARCHIVE_DIR avec son chemin absolu. Après vérification du montage, créer une fois le fichier vide .archive-22 à sa racine. Ne jamais le recréer automatiquement au démarrage. Aucun accès invité, partage web ou montage dans les conteneurs applicatifs.
2. Préparer Node 22 et lancer `npm ci` dans backend. Sauvegarder la base puis appliquer `npm run migrate` avec le rôle de migration. La migration 008 ne rétroattribue aucun droit. Garder la galerie verrouillée pendant le remplacement de toutes les anciennes instances API et la mise à jour des fichiers statiques et du service worker. Contrôler /readyz. Ne pas revenir à une API ignorant hidden_at, même en cas d'incident.
3. Séparer les rôles PostgreSQL. Le processus de copie a besoin de CONNECT, USAGE du schéma, SELECT des seules colonnes id, original_object_key, original_size_bytes, original_sha256 de photos, INSERT sur archive_runs et archived_photos, UPDATE(healthy) sur archive_health. L'API lit ces trois tables sans pouvoir les écrire. Lui permettre INSERT sur visibility_audit, SELECT et UPDATE de hidden_at et withdrawal_nonce en plus des droits existants sur photos. Aucun rôle applicatif propriétaire des tables. Pour la copie, injecter DATABASE_URL, DATABASE_SSL=true, DATABASE_CA_FILE si nécessaire, NODE_ENV=production, S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_PATH_STYLE, S3_ACCESS_KEY_ID et S3_SECRET_ACCESS_KEY via un gestionnaire de secrets. Restreindre au GET du préfixe originals/ et au réseau privé autorisé. Aucun droit de suppression des originaux. Vérifier séparément ADMIN_PASSWORD_HASH et CORS_ORIGINS de l'API.
4. Dès la veille, exécuter `node src/archive.js` depuis backend sur la machine de copie. Mesurer la durée. Prévoir au minimum volume en bits / débit utile pour le premier transfert, plus les GET et relectures disque. À 20 Mbit/s, 10 Go demandent déjà environ 67 min. Programmer des passages sans chevauchement avec verrou système et alerte sur code non nul ou absence de compte rendu. Chaque passe relit tout le disque et ne télécharge que les fichiers absents. Prévoir l'espace des manifestes successifs. Exemple à adapter à la durée mesurée, toutes les cinq minutes depuis un service avec environnement privé et répertoire de travail backend, `flock -n /run/lock/photos-archive.lock node src/archive.js`.
5. Avant **08 h Paris le 01/01/2027 (07 h UTC)**, achever une passe complète, comparer count, bytes et digest de la sortie au dernier archive_runs et à `sha256sum "$ARCHIVE_DIR/<id>.json"`. Contrôler un fichier par relecture et comparer au manifeste. Vérifier les réglages ci-dessous. L'ouverture automatique suppose forced_locked=false, opened_at NULL et opens_at à 07 h UTC. Une programmation via PATCH /v1/admin/gallery réinitialise le verrou manuel. Ne jamais utiliser « Ouvrir maintenant » pour lever un verrou avant l'heure prévue.
6. Maintenir les passages tant que les envois sont possibles. Un original confirmé entre le relevé et 08 h bloque toute ouverture jusqu'à sa copie. Un original confirmé après le seuil reste invisible et non retirable jusqu'à sa copie. Le worker continue de manière indépendante. Une ouverture manuelle fixe son propre seuil. Le contrôle porte sur les originaux confirmés en base, hors réservations temporaires. Vérifier les envois en attente dans l'inventaire admin.

```sql
SELECT opens_at, opened_at, forced_locked, healthy FROM gallery_settings CROSS JOIN archive_health;
SELECT * FROM archive_runs ORDER BY verified_at DESC LIMIT 1;
SELECT count(*) AS manquants, coalesce(sum(original_size_bytes),0) AS octets
FROM photos p WHERE original_object_key IS NOT NULL
AND NOT EXISTS (SELECT FROM archived_photos a WHERE a.photo_id = p.id);
```

En cas d'erreur, conserver ou remettre le verrou administrateur. Un échec enregistré invalide la santé de l'archive jusqu'au prochain succès. Un arrêt brutal, une coupure SQL ou une défaillance du disque entre deux vérifications peuvent laisser le dernier succès en base. Surveiller la fraîcheur des contrôles. En cas de divergence, isoler le support, conserver les fichiers litigieux, préparer un volume sain et refaire la copie complète. Les fichiers existants ne sont jamais remplacés. Vérifier de nouveau les totaux puis reprogrammer l'ouverture ou demander une ouverture manuelle après l'heure prévue. Ne jamais écrire d'attestation à la main.

## Exploitation

- Retrait depuis l'aperçu avec confirmation. Les deux POST ownership et withdraw utilisent Idempotency-Key sans cookie. Le second exige aussi le nonce obtenu par le premier. Quota partagé de 120 appels par minute par IP vue par Express et par instance. Valider le comportement derrière le proxy et sur Wi-Fi partagé. Configurer si nécessaire une limite au frontal, sans faire confiance à des en-têtes IP arbitraires.
- Restauration via API uniquement. Ouvrir une session administrateur existante (POST /v1/admin/sessions), transmettre son jeton Bearer exclusivement en en-tête HTTPS. Identifier photoId et hiddenAt dans GET /v1/admin/backup paginé, vérifier le consentement avant republication, puis POST /v1/admin/photos/{photoId}/restore sans corps. Attendre 204 et contrôler la galerie. Une photo absente ou déjà visible renvoie 404. La restauration change la génération, conserve le droit du navigateur d'origine et ne déplace aucun fichier. Les actions sont horodatées dans visibility_audit.
- Récupération physique après sinistre hors application, par l'opérateur autorisé. Contrôler le SHA-256 du manifeste contre archive_runs puis la taille et l'empreinte du fichier nommé par UUID avant de le copier vers une zone privée de récupération. Une récupération de fichier ne lève pas un retrait.

## Rapport local du 13 décembre 2026

Node 22.24.0, PostgreSQL 16 éphémère sur boucle locale avec schéma isolé par test, Chromium sans profil partagé. Depuis backend avec TEST_DATABASE_URL pointant sur une base locale suffixée _test et playwright-core accessible pour les scénarios navigateur.

| Commande | Résultat |
| --- | --- |
| npm run check | Syntaxe valide |
| npm test | 46 réussis, 0 échec, 0 ignoré |
| node test-support/chromium-gallery.cjs | 320×568, 390×844, 430×932, 1280×800 réussis |
| node test-support/chromium-uploads.cjs | Reprise hors ligne, migration, cinq reçus, erreur de preuve et simulation Apps Script réussis |

La suite vérifie notamment les homonymes, l'origine, la perte du reçu, le quota, les sessions admin, le rejeu, la contention réelle PostgreSQL entre signature et retrait, les trois variantes, l'arrivée tardive, l'ouverture anticipée, le worker et les migrations. Copie testée sur fichiers locaux avec entrée mémoire et commande complète via SDK S3 sur serveur HTTP local. Absence, empreinte erronée, corruption ultérieure et lien symbolique refusés. Les scénarios Chromium utilisent des réponses HTTP simulées. Les tests navigateur ont été réalignés sur le cache, la restauration d'écran et les transferts séquentiels de main. Aucune mesure de charge, aucune vérification IAM, Object Lock, coûts réels, support final, Safari ou téléphone physique.
