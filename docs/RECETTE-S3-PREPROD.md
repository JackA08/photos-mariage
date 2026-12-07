# Recette S3 avant la bascule

Exécuter cette recette après autorisation, sur un bucket de recette privé
ou un espace pleinement isolé. Utiliser des objets synthétiques, sans
réutiliser les liens sur une autre cible. Utiliser les identités IAM de
préproduction et commencer avec des fichiers de quelques kilo-octets.
Conserver uniquement les codes HTTP, nombres d’octets, durées et empreintes
attendues. Les URLs signées et en-têtes d’authentification restent privés.

| Étape | Résultat requis |
| --- | --- |
| 1. Créer le témoin privé `health/ready`, appliquer les migrations puis démarrer l’API. | `/healthz` et `/readyz` renvoient 200 avec l’identité minimale. Une instance froide sans témoin a une readiness à 503. Aucun HeadBucket ni ListObjects n’est nécessaire au parcours nominal. |
| 2. Réserver un petit PNG. Inspecter uniquement la liste `X-Amz-SignedHeaders` et le TTL, puis reproduire le preflight CORS du navigateur. | Clé unique dans `stage/`, durée maximale 15 minutes, type, longueur et `If-None-Match: *` liés à la signature. Le navigateur peut envoyer l’en-tête conditionnel avec l’origine autorisée. Une origine de test non approuvée ne reçoit pas les permissions CORS. |
| 3. Avant d’envoyer des octets, modifier la longueur déclarée ou le type, retirer `If-None-Match` et essayer un transfert sans Content-Length ou chunked. Employer des petits objets et, pour mesurer le refus précoce, séparer les en-têtes du corps grâce à Expect: 100-continue. | Rejet des conditions modifiées. Mesurer si le fournisseur ou son proxy accepte des octets avant le rejet. Un statut obtenu après le transfert ne prouve aucune protection de bande passante. Vérifier qu’aucun objet inexact n’a été stocké. |
| 4. Envoyer le PNG voulu. Réutiliser la même URL, avec la même longueur mais un contenu différent. Essayer aussi une URL vieille de 15 minutes. | Premier PUT valide. Écriture suivante refusée, et refus de l’URL expirée. L’objet temporaire reste strictement le premier. Un 412 peut mener à une confirmation, jamais à la suppression du Blob par lui-même. |
| 5. Confirmer deux fois en parallèle puis interrompre la connexion avant la réponse et recommencer. Comparer les octets du GET de l’original. | Une seule clé finale. Le PUT serveur conditionnel empêche son écrasement. SHA-256, longueur et octets correspondent. Tester en plus la reprise de finalisation quand l’original conditionnel existe déjà et que la mise à jour PostgreSQL n’a pas abouti. |
| 6. Réserver 50 Mio exactement puis 50 Mio + 1. Effectuer un transfert à la limite au plus une fois, après réussite des petits tests. | Réservation exacte recevable. 50 Mio + 1 refusé par l’API avant délivrance d’URL. Un objet ayant un en-tête d’image valide mais une taille, une empreinte ou une structure incorrectes ne reçoit aucune preuve. |
| 7. Simuler l’absence d’un dépôt et la reprise avec une nouvelle autorisation. | Un refus 403 indéterminé reste une erreur temporaire. Une autorisation renouvelée reçoit une clé distincte. Un dépôt récent déjà valide peut être récupéré après expiration de son URL, dans la fenêtre prévue. |
| 8. Confirmer puis attendre la prochaine exécution du job, avec galerie fermée. Arrêter un job pendant un rendu sur un original de synthèse. | Aperçu et miniature apparaissent automatiquement. Le prochain job reprend le bail échoué après expiration et seule la tentative courante publie ses clés. |
| 9. Vérifier la règle de cycle de vie et le stockage après le délai minimal. | Filtre explicite `stage/`, seuil ≥ 3 jours, aucune expiration sur `originals/`, `derivatives/` ou `health/`. Vérifier les versions non courantes si le versionnage est activé. |

Un écart au refus avant stockage d’un objet mal dimensionné ou à l’écriture
conditionnelle bloque la mise en service. Étudier une politique POST à
plage de longueur si elle est réellement prise en charge, ou une passerelle
à lecture bornée qui coupe l’entrée. Tester ce changement séparément avant
toute recette de production. Les alarmes d’usage ne coupent pas la collecte.
