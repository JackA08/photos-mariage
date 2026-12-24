## CE N'EST PAS LE JOUR J — RÈGLE PRIORITAIRE JUSQU'AU 31/12/2026

> **IMPORTANT : lorsqu'on me dit « ce n'est pas le jour J », relire cette section AVANT de recommander un déploiement, un rollback ou une sauvegarde.**
>
> **Nous sommes encore en phase de TESTS, pas en exploitation réelle du mariage.**

- **Jusqu'au 30 décembre 2026 inclus :** seuls **deux testeurs** utilisent l'application pour la faire évoluer. **Toutes les photos actuelles sont jetables** : leur perte est acceptable, il n'est pas nécessaire de les sauvegarder définitivement. Des déploiements et essais sur l'infrastructure Scaleway actuelle sont envisageables avec accord explicite. La priorité est de **conserver et pouvoir redéployer rapidement la dernière version de code qui fonctionne**, et les réglages nécessaires. **Ne pas créer une infrastructure de recette parallèle uniquement pour protéger ces photos de test.**
- **Avant le mariage :** ramener à **zéro photo de test** le bucket principal, le bucket de sauvegarde (y compris les versions S3 et les marqueurs de suppression), ainsi que les lignes de données de test PostgreSQL ; confirmer réellement les comptes. Une opération de purge nécessite toujours une autorisation explicite, même si les photos sont jetables.
- **À partir du 31 décembre 2026, premiers envois réels :** l'application est **finalisée et figée** ; **aucune perte de photo réelle n'est acceptable**. Ne pas déployer ni modifier le système pendant l'événement, hors urgence expressément validée. Activer au préalable les protections de sauvegarde définitives, notamment **Object Lock Compliance 30 jours** (durée approuvée), uniquement **après** purge complète des essais.
- **La galerie ouvre le 1er janvier 2027 à 08:00 Europe/Paris** ; à 09:00 toutes les photos `ready` non retirées sont publiables même si leur sauvegarde secondaire n'est pas encore confirmée. **Fin des nouveaux envois : 3 janvier 2027 à 20:00**, puis rattrapage des traitements et copies déjà en attente.
- **Ne pas confondre deux risques :** avant le jour J, la perte de données de test est tolérée, **mais la panne durable de l'application n'est pas souhaitée**. Préparer un rollback de l'application ; la restauration parfaite des photos de test n'est pas nécessaire.
- **Cette consigne ne vaut pas autorisation générale d'exécuter des actions** : demander l'accord avant merge, déploiement, migration SQL, suppression, modification Scaleway ou activation irréversible d'Object Lock.

**Phrase de rappel utilisateur : « Ce n'est pas le jour J » = appliquer immédiatement ces arbitrages, sans lui demander de les répéter.**

---

# O&G — État du projet et plan de reprise

**Dernière consolidation : 13 décembre 2026 (heure de Paris)**  
**Dépôt :** [JackA08/photos-mariage](https://github.com/JackA08/photos-mariage)  
**Statut :** état documenté à partir du dépôt GitHub et des essais rapportés par l'utilisateur. Ce document **n'est pas** une preuve de l'état temps réel de Scaleway. Vérifier la console avant tout changement.

> **Règle de sécurité :** aucune fusion, aucun déploiement, aucune suppression de fichiers ou données, aucun changement de permissions, de ressources Scaleway ou de rétention Object Lock sans autorisation explicite. Distinguer strictement code sur branche, tests locaux et fonctions réellement disponibles en production.

## 1. Objectif et échéances

- Application mobile PWA **O&G** de collecte et de galerie photo pour le mariage du **31 décembre 2026**.
- Environ **200 invités**, cible **4 000 photos**, scénario haut **20 000**.
- Ouverture de galerie prévue **le 1er janvier 2027 à 08:00 Europe/Paris**.
- Budget global visé : **20 € TTC, tests compris**. Ne jamais présenter ce coût comme garanti sans relevé de facturation et vérification des tarifs.
- Application : https://jacka08.github.io/photos-mariage/
- Interface mobile sans installation obligatoire ; upload photo, galerie, recherche et administration.

## 2. Architecture opérationnelle connue

| Élément | Rôle | Situation |
| --- | --- | --- |
| GitHub Pages | PWA | Application accessible et utilisée lors des essais |
| Scaleway Serverless Containers | API Node.js | Envoi fonctionnel constaté dans les essais |
| Scaleway Serverless SQL PostgreSQL | Métadonnées, statuts | Base consultée avec DBeaver |
| Scaleway Object Storage | Originaux, stage, dérivés | Stockage principal fonctionnel |
| Scaleway Serverless Job `og-mariage-photo-worker` | Dérivés et passage `stored` → `ready` | Exécution manuelle et automatique vérifiées |
| **Second bucket de sauvegarde** `og-mariage-backup-2026` | Copie indépendante des originaux | **Créé le 13/12/2026, bucket vide sur la capture initiale ; absence de copie automatique et de preuve de protection** |
| **Second Job de sauvegarde** | Copies et vérifications | **Non créé / non déployé à la dernière confirmation** |

Région Scaleway : **fr-par**. Projet connu : **Mariage-311226**. Ne jamais publier les clés IAM, mots de passe, URL de connexion SQL ni secrets du runtime.

## 3. Tests réalisés et niveau de preuve

### Essais réels sur téléphones

- **30 photos depuis un iPhone : 30/30**, durée relevée **157 s**.
- **Deux téléphones avec 10 photos chacun** : envoi A **54 s**, B **82 s**, aucun échec déclaré.
- **Deux téléphones avec 20 photos chacun** : envoi A **54 s**, B **109 s**, aucun échec déclaré.
- Total des séries rapportées : **90/90 envois réussis** en réseau mobile. Ce total ne démontre ni 200 invités simultanés ni un débit maximal garanti.
- **60 photos supplémentaires** ont été envoyées et consultées dans PostgreSQL : **60 `stored`** avant traitement manuel, puis **60 `ready`** après lancement du worker, avec aucun `stored` dans cette série.
- L'exécution manuelle du worker ayant traité ces 60 photos a duré **1 min 18 s**.
- **13 décembre 2026** : un trigger automatique à cinq minutes a été créé et testé ; les photos sont ensuite apparues en `ready` sans lancement manuel, avec aucun `stored` restant selon DBeaver. Ce point valide le **déclenchement automatique de ce worker**, pas celui d'un futur job de sauvegarde.

### Tests de charge de la PR #24 (non déployés)

[PR #24 — Tests de charge](https://github.com/JackA08/photos-mariage/pull/24) : ouverte, non fusionnée au relevé du 13 décembre.

- Environnement **local isolé**, avec **10, 25, 50 invités simulés**, 10 photos chacun.
- **100/100 en 1 min 09 s**, **250/250 en 2 min 11 s**, **500/500 en 2 min 56 s**.
- Les **850 originaux** ont été relus et leurs empreintes vérifiées, sans doublons au retry.
- **337 réponses 429** lors des confirmations dans le scénario de 50 invités ; elles ont été réessayées. Ce chiffre demande une analyse avant d'en extrapoler la performance.
- **Worker de dérivés peu sollicité** dans ces simulations : environ 30 photos traitées par scénario, donc retard de traitement à grande échelle **non validé**.
- Aucun test de 200 invités simultanés sur l'infrastructure Scaleway réelle. Voir `docs/RAPPORT-CHARGE-ENVOIS.md` et `docs/REPRODUIRE-CHARGE-ENVOIS.md` sur la branche de PR #24.

### Protection de galerie / PR #23 (non déployée)

[PR #23 — Protection galerie](https://github.com/JackA08/photos-mariage/pull/23), branche `feature/22-protection-galerie` : ouverte et non fusionnée au relevé.

- Code de retrait par **reçu d'envoi dans le navigateur** ; un homonyme ou un autre navigateur sans reçu ne peut pas retirer une photo.
- Retrait logique et restauration administrateur prévus.
- **46 tests automatisés locaux réussis** dans la première implémentation ; **aucune validation réelle du second bucket / Object Lock**.
- La première version de la PR proposait une sauvegarde physique sur machine Linux externe. **Cette architecture doit être remplacée** par l'étude de sauvegarde 100 % Scaleway.
- Codex a rédigé une étude favorable à un **second bucket privé**, **Job dédié**, IAM restreint, `CopyObject`, vérification SHA-256, versionnement et Object Lock Compliance **sous réserve de validation réelle et des coûts**.
- **Ne pas fusionner la PR #23 dans son état initial.** Une nouvelle adaptation du code a été demandée à Codex, mais sa réalisation et les tests futurs ne sont **pas attestés** ici.

## 4. Décisions fonctionnelles validées le 13 décembre 2026

**Référence la plus récente :** [`CAHIER_DES_CHARGES.md` §10 — branche PR #23](https://github.com/JackA08/photos-mariage/blob/feature/22-protection-galerie/CAHIER_DES_CHARGES.md). À la date de ce document, **cette section n'est pas sur `main`**.

1. **31 décembre 2026** : sauvegarde progressive des originaux sur un **second bucket privé**, avec reprise automatique des échecs.
2. **1er janvier à 07:00** : contrôle général de complétude, relance des copies manquantes.
3. **À 08:00** : la galerie **ouvre quoi qu'il arrive** côté sauvegarde. Seules les photos **`ready` et avec sauvegarde secondaire vérifiée** sont visibles jusqu'à 09:00.
4. **À 09:00** : toutes les photos **`ready` deviennent visibles**, même si leur sauvegarde secondaire est encore en échec. La sauvegarde continue ; les photos non `ready` restent invisibles.
5. Les photos envoyées après 08:00 suivent la même logique horaire.
6. Un incident sur le Job de sauvegarde ne doit pas refermer toute la galerie après son ouverture.
7. Le **retrait logique est réservé au navigateur détenteur du reçu d'envoi** de la photo. L'administrateur peut restaurer la visibilité. Le retrait n'efface ni original ni sauvegarde.
8. La disponibilité à 09:00 implique un **risque accepté** : certaines photos peuvent temporairement n'exister qu'en un seul exemplaire physique.
9. **Rétention Object Lock Compliance de 30 jours approuvée par l'utilisateur le 13/12/2026** ; activation technique sur Scaleway non exécutée, à préparer avec précautions.
10. L'offre promotionnelle mentionnée de **750 Go** et les frais de transferts, requêtes, Jobs, secrets et PostgreSQL restent **à vérifier sur le compte réel**.

## 5. Worker : CRON et rappel déjà programmés

- Job : `og-mariage-photo-worker` — c'est le **worker de traitement des images**, **pas** le futur Job de sauvegarde.
- Une fois le test automatique du 13 décembre réussi, l'utilisateur a remplacé le CRON par **`0 3 1 * *`** (le 1er de chaque mois à 03:00, Europe/Paris), plutôt que supprimer le trigger.
- **Le 30 décembre 2026 à 18:00**, remettre le CRON à **`*/5 * * * *`** (toutes les cinq minutes, Europe/Paris), puis vérifier le lancement automatique et le passage `stored` → `ready`.
- **Un rappel ChatGPT pour le 30/12/2026 à 18:00 Europe/Paris a été créé et confirmé.**
- Attention : sans réactivation, le CRON mensuel lancerait aussi le job le **1er janvier 2027 à 03:00**, mais cela ne remplace pas un fonctionnement toutes les cinq minutes pendant le mariage.
- Le **futur Job de sauvegarde** aura sa propre planification, distincte du worker ci-dessus.

## 6. PR et références GitHub

| Ressource | Lien | Précaution |
| --- | --- | --- |
| CDC principal de `main` | [Cahier des charges](https://github.com/JackA08/photos-mariage/blob/main/CAHIER_DES_CHARGES.md) | Ne contient pas encore la section 10 décidée dans la PR #23 |
| CDC actualisé de PR #23 | [Section 10](https://github.com/JackA08/photos-mariage/blob/feature/22-protection-galerie/CAHIER_DES_CHARGES.md) | Référence fonctionnelle des décisions de décembre |
| PR #23 | [Sauvegarde / retrait / restauration](https://github.com/JackA08/photos-mariage/pull/23) | Refonte backup Scaleway encore à recetter |
| PR #24 | [Charge upload](https://github.com/JackA08/photos-mariage/pull/24) | Tests locaux seulement, non fusionnée |
| Expérience de partage groupé | [`codex/og-share-five`](https://github.com/JackA08/photos-mariage/tree/codex/og-share-five) | Web Share API prototype ; aucun comportement universel confirmé sur iPhone/Android |
| Rapport budget existant | [Budget Scaleway](https://github.com/JackA08/photos-mariage/blob/main/docs/BUDGET-SCALEWAY.md) | Hypothèses à tarifer ; chiffres promotionnels à contrôler |

**À vérifier à chaque reprise :** état exact des branches, commits récents de Codex, résultat des tests, nombre de photos en base, triggers et facturation Scaleway. Ne pas déduire qu'une PR ouverte est déployée.

## 7. Travail restant, ordre proposé

1. **PR #23** : récupérer les modifications de Codex, confirmer qu'elles respectent la section 10, vérifier scénarios de 07:00 / 08:00 / 09:00, retrait/restauration, reprise d'erreur, absence de régression de l'upload. Vérifier que la logique d'ouverture et les API de galerie appliquent les mêmes restrictions.
2. **Sécurité et coûts sauvegarde** : confirmer connectivité Serverless Job → PostgreSQL Serverless, permissions IAM, second bucket, Object Lock sur recette isolée, disponibilité réelle des 750 Go et coût complet. Décider de la durée Compliance **avant** activation.
3. **Recette réelle** : tester des copies d'originaux, la vérification d'intégrité et une restauration physique, puis scénarios de charge réalistes avec limites budgétaires. Aucun changement de production sans accord.
4. **PR #24** : examiner les 429/retries, limites de finalisation et retard de worker. Ne pas extrapoler les essais locaux à 200 invités réels.
5. **Galerie** : recette fonctionnelle réelle sur iPhone/Android et tests de l'ouverture, retrait, recherche, téléchargements.
6. **Exploitation du mariage** : surveillances, déclencheurs, règles de fin d'exécution, procédure de secours, QR code, information aux invités, répétition générale.
7. **Après l'événement** : télécharger les originaux, vérifier quantités et empreintes sur **deux supports personnels indépendants** avant toute purge des ressources.

## 8. Points qui ne doivent jamais être confondus

- `stored` / `ready` = **traitement** des photos ; **ce n'est pas une preuve de sauvegarde secondaire**.
- Bucket principal = conservation normale des photos ; **second bucket** = sauvegarde indépendante prévue, pas encore validée en production.
- `docs/protection-22.md` de la PR initiale décrit une copie Linux : **ce document peut être obsolète** après le travail de Codex.
- Le tableau d'avancement `docs/AVANCEMENT-LOTS-2-7.md` décrit surtout des **tests locaux anciens** ; ne pas en conclure que toutes les étapes sont en production.
- Les changements du CDC §10 existent **sur la branche PR #23**, pas nécessairement sur `main`.
- Les données de tests sont susceptibles de changer ; vérifier les chiffres via DBeaver plutôt que reprendre les comptes ci-dessus comme état courant.

## 9. Mode d'emploi pour actualiser ce document

Après **chaque jalon important** : mettre à jour date, décisions validées, étapes réalisées, preuves de test, PR/commits, état Scaleway confirmé, risques et prochaines actions. Ne jamais publier de secrets. Si une situation n'est pas vérifiée, la marquer **« à vérifier »** et ne pas la présenter comme certaine.

Voir aussi [`REPRISE_CHATGPT.md`](REPRISE_CHATGPT.md) pour la procédure de reprise d'une nouvelle conversation.

## 10. Politique de mise à jour automatique autorisée par le propriétaire — 13 décembre 2026

**Autorisation explicite :** après **chaque étape importante du projet O&G**, l'assistant ChatGPT peut **mettre à jour directement ce seul document de suivi** (`docs/ETAT_PROJET.md`) sans demander à nouveau l'accord, à condition d'avoir accès à GitHub. Cette autorisation s'applique également à la consolidation des preuves et des décisions dans ce document. Elle **n'autorise pas** à modifier le code applicatif, les autres fichiers sans accord, les PR, les données, le déploiement ou l'infrastructure Scaleway.

**Une étape importante signifie notamment :**
- Arbitrage fonctionnel validé ou modifié par l'utilisateur, avec date et raisons.
- Conclusion de Codex, audit ou test donnant lieu à une décision, avec lien vers la branche, PR ou rapport.
- Code développé, PR créée, mise à jour, fusionnée ou abandonnée ; distinguer état sur branche et état déployé.
- Changement de configuration réelle de l'API, SQL, buckets, IAM, worker, trigger, administration ou galerie.
- Test représentatif sur vrai iPhone/Android ou sur Scaleway réel, avec quantité, durée, environnement, erreurs et limites.
- Incident, risque nouveau, régression, mesure du coût ou changement de planning.
- Préparation de la cérémonie, recette finale et récupération des originaux après mariage.

**Contenu attendu à chaque mise à jour :**
1. **Horodatage Europe/Paris** et date du constat (ne pas inventer d'heure non vérifiée).
2. **Résumé des faits nouveaux** et sources contrôlables : commits, numéros de PR, extraits de logs non sensibles, résultats d'outils ou tests déclarés par l'utilisateur.
3. **Décision et responsable** : validé par utilisateur, proposé par Codex, recommandé par assistant, ou à arbitrer.
4. **État de réalisation précis** : non commencé, étudié, codé localement, sur branche, PR ouverte, testé localement, testé fournisseur, fusionné, déployé, testé en production.
5. **Avant/après** lorsqu'une valeur change : CRON, RAM, CPU, seuil d'ouverture, statut, tarifs, ressources et versions.
6. **Risques / contraintes / retour arrière** en cas d'incident, sans révéler des secrets ou des données personnelles.
7. **Travail restant**, priorité, dépendances, personne devant agir et prochain jalon.
8. **Impact sur le budget TTC**, avec source des montants ; inconnu signifie inconnu.
9. **Conséquences pour les autres PR**, en distinguant les conflits de branche et les dépendances.
10. **Lien vers la preuve et sa date**, et mention « à vérifier » pour tout ce qui n'a pas été constaté.

**Règles de fiabilité et de conservation :**
- **Ne pas réécrire ou supprimer silencieusement l'historique** des décisions et des tests ; conserver les résultats antérieurs même s'ils sont dépassés, en les marquant obsolètes et en ajoutant une rectification datée.
- Garder des **chiffres exacts**, unités, tailles et périmètres, ne pas transformer une simulation en validation fournisseur.
- **Ne pas écraser les modifications d'un autre intervenant** : relire le fichier et son SHA avant d'écrire, puis recommencer après un conflit de version.
- Éviter les secrets, mots de passe, clés, adresses personnelles et données individuelles des invités.
- Pour chaque action à risque, appliquer les autorisations spécifiques du projet ; **la permission de tenir ce journal n'est pas une permission de déployer**.
- Une nouvelle conversation peut mettre ce document à jour **sans nouvelle autorisation** du propriétaire pour la seule documentation.
- Les mises à jour **pendant une conversation** peuvent être effectuées immédiatement après les jalons. Les changements effectués **hors conversation** exigent une automatisation programmée ; ils ne sont pas surveillés en continu.

### Journal des modifications de ce suivi

| Date | Modification | Source / preuve |
| --- | --- | --- |
| 13/12/2026 | Première consolidation : architecture, PR #23/#24, tests réels et locaux, règles de publication 08:00/09:00, CRON du worker, jalons. | Conversation O&G, GitHub |
| 13/12/2026 | L'utilisateur autorise explicitement la mise à jour autonome de `ETAT_PROJET.md` après chaque jalon, avec conservation du maximum d'informations vérifiables. | Instruction explicite dans la conversation |

### Statut des informations actuellement manquantes ou à approfondir

- État actuel du code en cours de Codex sur la PR #23, résultats des derniers tests et évolutions apportées depuis sa consigne de refonte : **à vérifier**.
- Second bucket **créé** le 13/12/2026, mais **non mis en service comme sauvegarde** ; Job de sauvegarde : **non créé / non attesté**.
- Coût TTC de chaque ressource Scaleway, remises actives et impact de l'exécution à vide : **à vérifier sur la facturation**.
- Preuve physique que les originaux et leurs versions sauvegardées sont restituables, y compris si l'original principal disparaît : **recette future**.
- Compatibilité IAM / Object Lock / PostgreSQL SQL Serverless en conditions réelles : **recette future**.
- Résultat de test d'ouverture réelle / virtuelle entre 07:00, 08:00 et 09:00, notamment les accès par URL signées : **à tester**.
- Validations finales Safari iOS et Android de retrait/restauration, téléchargement et recherche : **à tester**.
- Confirmation de la date de fin des envois et de l'arrêt programmé de chaque Job : **à vérifier**.

## 11. Journal — Création du second bucket (13 décembre 2026)

**Source : capture de la console Scaleway transmise par l'utilisateur dans la conversation O&G.**

- **Bucket créé :** `og-mariage-backup-2026`. La console affichait l'onglet « Files » avec une liste d'objets vide et la zone « Drag and drop files to get started ».
- **Usage prévu :** copie secondaire des **originaux** du bucket principal `og-mariage-photos`. Ne pas confondre création du conteneur avec copie effective des fichiers.
- **Configuration demandée pendant la création :** région Paris, visibilité privée, cas d'usage Backup & Archiving ; versionnement, Object Lock et chiffrement spécifique laissés désactivés pour l'instant. **Ces paramètres ne sont pas tous recontrôlés sur l'onglet Settings après création** : les vérifier avant de configurer les droits.
- **Statut réellement prouvé par la capture :** le bucket existe ; vide à ce moment ; aucune sauvegarde automatique ni politique d'immutabilité n'est établie.
- **Offre d'essai :** la console affiche **750 Go gratuits au total pour Standard Multi-AZ et Standard One Zone dans l'organisation, pendant 90 jours, expiration le 6 mars 2027**. Cette offre n'établit pas à elle seule la gratuité des API S3, flux, Jobs, PostgreSQL ni la facturation à venir.
- **Correction :** une réponse précédente mentionnait à tort le 8 mars 2027 ; la date affichée par Scaleway sur la capture est bien le **6 mars 2027**.
- **Prochaines vérifications :** onglet Settings du second bucket (région, visibilité, classe, versionnement, Object Lock), revue IAM de l'API et du worker existants, choix de la durée de rétention avant toute activation irréversible, adaptation Codex PR #23, tests de copie/restauration S3 et mesure des coûts.
- **Autorisations :** création du bucket exécutée par l'utilisateur ; aucune autorisation implicite de modifier IAM, activer Object Lock ou déployer un nouveau Job.

## 12. Journal — Vérification du bucket secondaire dans Settings (13 décembre 2026)

**Source : capture Scaleway du bucket `og-mariage-backup-2026`, onglet Settings, fournie par l'utilisateur.** Cette vérification remplace les seules hypothèses de configuration consignées lors de la création.

| Paramètre visible | Valeur constatée |
| --- | --- |
| Bucket visibility | **Private** |
| Bucket encryption (configuration spécifique) | **Disabled** ; Scaleway indique un chiffrement par défaut, ne pas déduire une absence de chiffrement physique |
| Bucket versioning | **Disabled** (bouton « Enable versioning ») |
| Object lock | **Disabled** (bouton d'activation grisé à ce stade) |
| Bucket website | Pas de site web activé (« Enable bucket website » proposé) |
| Offre promotionnelle | **750 Go gratuits**, Standard Multi-AZ/One Zone, organisation, expiration le **6 mars 2027** |

**Conclusion :** visibilité privée confirmée ; aucune copie sauvegardée ni protection Object Lock activée à ce stade. La classe de stockage et les restrictions IAM effectives n'ont pas été vérifiées sur cette capture. Ne pas activer Object Lock avant validation explicite de la durée Compliance et des tests réels. Étape préparatoire possible : versionnement, après vérification des conséquences/coûts ; vérifier également que la PR #23 sera adaptée avant de déployer le Job.

## 13. Journal — Validation de la rétention (13 décembre 2026)

- **Décision utilisateur explicite : OUI pour protéger les sauvegardes en mode Object Lock Compliance pendant 30 jours.** Chaque version d'objet sauvegardée doit être protégée pendant 30 jours à compter de son écriture, sous réserve de configuration effective et vérification.
- La protection est **irrévocable pour la version et la durée de rétention concernées** ; le bucket ne pourra plus désactiver Object Lock une fois activé, ni suspendre le versionnement. La durée d'une version Compliance ne peut être raccourcie. La rétention expire sans effacer automatiquement la copie.
- **Attention : la décision sur la durée ne signifie pas que Object Lock a été activé.** La dernière capture montre encore Versioning et Object Lock désactivés ; aucun objet n'a été sauvegardé dans ce bucket à ce stade.
- **Prochaine action conseillée :** activer d'abord le versionnement du bucket `og-mariage-backup-2026`, vérifier son état, puis préparer l'activation d'Object Lock et la **rétention par défaut COMPLIANCE 30 jours**, à configurer via un outil compatible S3 (Scaleway mentionne AWS CLI). Ne pas confondre l'activation du verrouillage du bucket avec l'application de la rétention par défaut aux futurs objets.
- **Source fournisseur :** https://www.scaleway.com/en/docs/object-storage/how-to/use-object-lock/ ; vérifiée le 13/12/2026.
- **Limite financière :** versionnement et nouvelles versions peuvent augmenter le stockage ; aucune politique de purge ne doit supprimer une version encore protégée.

## 14. Journal — Versionnement activé sur le bucket de sauvegarde (13 décembre 2026)

**Source : capture Scaleway transmise par l'utilisateur**, section « Bucket versioning » du bucket `og-mariage-backup-2026`.

- **Versioning : Enabled**, bouton affiché « Suspend versioning ». Cette configuration est **confirmée**, et non plus simplement envisagée.
- Bucket secondaire toujours à protéger au moyen d'Object Lock ; aucune activation d'Object Lock ou de rétention Compliance 30 jours confirmée à ce stade.
- Les droits IAM et l'automatisation S3 vers S3 restent à configurer/tester ; versionnement ne signifie pas que les originaux ont été copiés.
- Décision préexistante confirmée : rétention Compliance de 30 jours, mais son activation effective reste à réaliser après examen des paramètres réels et de l'irréversibilité.

## 15. Journal — Exigence de remise à zéro avant mariage et précaution Object Lock (13 décembre 2026)

**Nouvelle contrainte explicite utilisateur :** au lancement du mariage le 31/12/2026, il doit rester **zéro photo de test dans les deux buckets** (principal `og-mariage-photos` et sauvegarde `og-mariage-backup-2026`) et **zéro enregistrement de test dans PostgreSQL** (notamment `photos` et `upload_grants`). La remise à zéro doit être contrôlée avec comptage réel, y compris toutes les versions et marqueurs de suppression dans le bucket secondaire, pas seulement la vue Files de la console. **Ne pas effacer de photos de mariage** au passage.

**Risque majeur identifié avant activation :** avec Object Lock **Compliance 30 jours** appliqué à une photo de test, ni le propriétaire ni l'administrateur ne peut supprimer sa version protégée avant la fin de la rétention. Une photo verrouillée mi/décembre ne pourra donc pas être purgée physiquement avant le 31/12. Une suppression simple crée possiblement un marqueur de suppression sans effacer la version, qui reste stockée et éventuellement facturée. Sources officielles : https://www.scaleway.com/en/docs/object-storage/how-to/use-object-lock/ et https://www.scaleway.com/en/docs/object-storage/troubleshooting/object-deletion-issues/ .

**Recommandation opératoire :** ne pas activer encore Object Lock sur le bucket de sauvegarde définitif (la dernière capture ne montre qu'une boîte de confirmation ouverte). Préférer des tests sur un **bucket de recette jetable distinct** avec sa propre rétention courte à convenir ; ne pas confondre test de rétention avec mise en production. Nettoyer soigneusement le bucket principal, le bucket secondaire, leurs éventuelles versions, et PostgreSQL avant le 31/12 ; confirmer l'absence de photos avant d'activer les protections définitives avec `COMPLIANCE` 30 jours. Si des essais doivent encore avoir lieu sur le bucket définitif, les laisser sans verrouillage Compliance jusqu'à la purge finale. **Ne jamais activer une rétention irréversible avant de vérifier ce plan** et les éventuels frais/droits IAM. La décision sur la durée 30 jours pour les vraies photos reste validée ; seul le **moment de son activation** est différé.

**État vérifié :** le bucket secondaire est privé et versionné ; la confirmation effective d'Object Lock et la présence d'éventuels objets doivent être reverifiées dans Settings/versions. Aucun effacement de données n'est autorisé par cette consigne seule.

## 16. Journal — Stratégie pour vérifier Compliance sans photo de test dans les buckets définitifs (13 décembre 2026)

**Objection pertinente de l'utilisateur :** il est contradictoire de proposer un test par upload *après* l'activation du mode Compliance 30 jours sur le bucket définitif si la cible est zéro photo de test au jour du mariage.

**Plan de validation proposé (non exécuté et sous réserve de tests/autorisation des ressources) :**
1. Tester les flux de sauvegarde/récupération avec photos fictives avant activation de la rétention définitive ; maintenir les objets de test supprimables sur les buckets définitifs.
2. Tester **le comportement de Object Lock Compliance** sur un **bucket de recette distinct** avec des objets synthétiques et une période de rétention courte, en gardant à l'esprit que le bucket/versions peuvent rester non supprimables jusqu'à expiration de la durée configurée.
3. Purger et vérifier **tous les objets et versions** des deux buckets définitifs et les lignes de test PostgreSQL, avant le mariage. Obtenir les comptes réels ; ne jamais supprimer des photos légitimes.
4. Activer ensuite Object Lock sur le bucket définitif `og-mariage-backup-2026`, configurer une rétention par défaut **COMPLIANCE 30 jours** ; **ne pas déposer d'objet de test après activation**.
5. Vérifier la configuration effective via API/outil S3 (mode et durée de rétention par défaut) **sans upload de test**. Différencier la preuve de configuration de la preuve comportementale qui ne peut être démontrée sur le bucket définitif sans y écrire un objet.

**Décision à maintenir :** 30 jours Compliance validés pour les vraies photos, mais **moment d'activation** soumis à la fin de la recette et purge finale. Aucun Object Lock activé dans cette conversation ; attendre la confirmation effective via console avant de décrire un état actif.

## 17. Journal — PR #23 refondue par Codex au commit 79e32ea (13 décembre 2026)

**Preuves consultées :** [PR #23](https://github.com/JackA08/photos-mariage/pull/23) ouverte et non fusionnée, tête GitHub `79e32ea0d2932928ff51e369b3ca77cd70c41297` ; [guide technique](https://github.com/JackA08/photos-mariage/blob/feature/22-protection-galerie/docs/GUIDE-SAUVEGARDE-SCALEWAY.md) ; [architecture](https://github.com/JackA08/photos-mariage/blob/feature/22-protection-galerie/docs/protection-22.md) ; [migration 009](https://github.com/JackA08/photos-mariage/blob/feature/22-protection-galerie/backend/migrations/009_s3_backup.sql) ; [budget actualisé](https://github.com/JackA08/photos-mariage/blob/feature/22-protection-galerie/docs/BUDGET-SCALEWAY.md). Codex a fourni les résultats suivants, déclaratifs tant que les journaux d'exécution n'ont pas été contrôlés séparément.

### État exact : développé sur branche, pas déployé

- **Nouvelle architecture codée :** `backend/src/archive.js`, `backup-store.js`, `gallery.js`, `admin.js` et leurs tests. Job autonome exécutant `node src/archive.js`, copie S3 `CopyObject`, HEAD puis lecture de version exacte, SHA-256 en flux, protection contre doublons, reprise, gestion des erreurs et mode `VERSIONED` ou `COMPLIANCE` configurable.
- **Schéma PostgreSQL additionnel `009_s3_backup.sql` :** `gallery_time()`, `backup_runs`, `backup_lease` avec expiration, `s3_backups` par photo (bucket, clé, version, empreinte, octets, protection, rétention, vérifications et erreurs). Il ne faut pas attribuer aux anciennes preuves de copie disque la valeur de preuves S3.
- **Cadence interne :** au plus six copies concurrentes, arrêt de nouvelles prises après 210 s ; bail de 15 minutes avec un seul titulaire ; durée maximale du Job recommandée inférieure au bail (guide : 10 minutes). Le Job ne configure ni bucket ni politique Object Lock.
- **Horaires :** contrôle du 01/01 à 07:00 ; ouverture à 08:00 même si sauvegarde incomplète ; jusqu'à 09:00 seules les photos `ready`, non retirées, et vérifiées sont publiables sous réserve des exceptions de continuité pour des photos déjà publiables ; après 09:00 toutes les photos `ready` non retirées deviennent visibles. Verrouillage manuel admin prioritaire ; ouverture anticipée n'avance pas le seuil de 09:00 ; URL signées existantes valables jusqu'à 5 minutes. Ces détails nécessitent une recette explicite.
- **Retrait/restauration :** preuve de possession par reçu d'envoi IndexedDB, retrait logique, restauration admin, pas de suppression physique ; une récupération technique d'original ne doit jamais lever `hidden_at`.
- **Tests déclarés par Codex :** 53/53 tests Node, 0 échec, 0 ignoré ; syntaxe ; Chromium sur 4 formats ; scénarios 07:00, 08:00, 08:30, 09:00 ; erreurs/reprise, concurrence, SHA-256 et versions S3, retrait et restauration, upload hors ligne. **Les règles IAM, réponses Object Lock et la plupart des échanges fournisseur sont simulés/localisés : ce n'est pas une validation réelle sur Scaleway.**
- **PR :** 28 chemins modifiés par rapport à `main` (la synthèse Codex évoque 20 fichiers nouveaux ou mis à jour dans la seule dernière étape ; ne pas confondre avec l'ensemble de la PR). Aucune fusion ni déploiement.
- **Documentation ajoutée :** `docs/GUIDE-SAUVEGARDE-SCALEWAY.md`, `docs/protection-22.md` adapté, `docs/BUDGET-SCALEWAY.md` enrichi. Ces documents doivent être relus avant configuration.
- **Coût déclaré par Codex :** 3–5 € TTC pour la sauvegarde en enveloppe provisoire et environ 1,03 € TTC pour 34 h de fonctionnement continu selon un exemple théorique, hors franchises et frais annexes ; non vérifié sur la facturation réelle.

### Écart à corriger entre documentation Codex et décisions utilisateur

- Le guide PR #23 indique encore **« 30 jours reste une suggestion »**. **Cette décision a déjà été approuvée explicitement le 13/12/2026 : rétention Object Lock Compliance de 30 jours pour les vraies photos du mariage.**
- **L'activation est en revanche différée** jusqu'à la purge complète des données de test : l'utilisateur exige **zéro photo de test et zéro ancienne version** dans les deux buckets, ainsi qu'aucune donnée de test dans PostgreSQL, avant le mariage.
- Le bucket de sauvegarde définitif `og-mariage-backup-2026` est **déjà créé, privé et versionné**. Object Lock **non activé à la dernière vérification** ; ne pas recréer le bucket principal ou le second bucket. Il faut configurer IAM, secrets, Job, migration 009 et déclencheurs après recette et accord spécifique.
- Pour démontrer le comportement Compliance sans conserver de test verrouillé 30 jours dans le bucket définitif : employer un **bucket de recette séparé** avec courte rétention décidée, puis contrôler la politique définitive sans upload après purge. Ne jamais présenter le contrôle de configuration comme un test comportemental direct.

### Recette bloquante avant toute fusion / mise en production

1. Vérifier la connexion TLS/IAM du nouveau **Job de sauvegarde** vers PostgreSQL Serverless Scaleway, sans élargir les accès de production par facilité.
2. Tester la matrice des permissions S3 : l'API/worker actuel ne doivent pas lire ni supprimer le bucket secondaire ; le Job ne doit pas pouvoir supprimer les versions sauvegardées.
3. En recette isolée : copie d'originaux synthétiques, versions S3, SHA-256, reprise après coupure, anti-doublons, concurrence et restauration depuis une version protégée.
4. Tester Compliance sur un **bucket de recette distinct** et la protection des versions ; confirmer l'absence de fichiers de test verrouillés dans le bucket final.
5. Contrôler exactement les règles horaires (en particulier une sauvegarde manquante à 08:30 puis une publication à 09:00), les URL signées, les retraits/restaurations.
6. Mesurer les coûts réels, la consommation de secrets, les appels S3, les réveils SQL, les performances et la durée de rattrapage.
7. Programmer la fin des envois et du Job de sauvegarde sans arrêter une file encore en attente.
8. Ne pas fusionner `main`, ne pas lancer la migration `009` ni créer le Job en production avant validation explicite.

### Prochaine priorité proposée

**Procéder à une revue de la nouvelle PR puis préparer une recette isolée de la sauvegarde**, sans manipuler pour le moment les deux buckets finaux ni les originaux existants. L'utilisateur doit valider séparément toute création de ressource test payante ou irréversible. L'analyse des permissions et des coûts peut commencer sans modification de Scaleway.

## 18. Journal — Début de l'audit des applications IAM Scaleway (13 décembre 2026)

**Source : capture Scaleway IAM → Applications communiquée par l'utilisateur. Audit en lecture seule, sans modification des droits ni des clés.**

- La console affiche **4 applications** dans l'organisation, **9 politiques IAM** et **5 clés API** au total (compteurs d'onglets visibles).
- Applications affichées : `og-mariage-backend` (1 clé API), `og-mariage-github` (1 clé API), `og-mariage-migrations` (1 clé API), `serverless-namespace-fr-par-ad24f239-4…` (automatiquement créée, 0 clé API visible). Les rôles suggérés par leurs noms restent à **confirmer dans les politiques**.
- Aucune application explicitement intitulée « sauvegarde O&G » n'apparaît dans cette liste. Cela ne prouve pas l'absence de droits de sauvegarde ailleurs.
- **Prochaine vérification :** ouvrir `og-mariage-backend`, relever les politiques/permissions associées sans révéler de secret. Comparer les droits d'accès S3 du backend au besoin d'isoler le futur bucket de sauvegarde ; ne rien retirer aux identités existantes sans tests.
- **État réel :** IAM non modifié, Job secondaire non créé, migration SQL 009 non appliquée, PR #23 encore non fusionnée selon la vérification précédente.

## 19. Journal — Politiques attachées à l'identité backend (13 décembre 2026)

**Source : capture Scaleway IAM > Applications > `og-mariage-backend` > Groups & Policies transmise par l'utilisateur. Contrôle en lecture seule.**

- La section **Groups** n'affiche aucun groupe d'appartenance visible.
- La section **Policies** affiche exactement deux politiques attachées : **`og-mariage-db-access`** (1 règle, 1 scope et 1 permission set affichés) et **`og-mariage-storage-access`** (1 règle, 1 scope et 2 permission sets affichés).
- Leur nom suggère respectivement accès base de données et stockage, mais **leurs droits et ressources visés ne sont pas encore vérifiés** : le nom d'une politique ne suffit pas pour conclure à l'isolation du bucket de sauvegarde.
- **Prochaine action de lecture seule :** ouvrir la politique `og-mariage-storage-access` et relever explicitement scope et permission sets, sans retirer une politique ni changer les permissions. Vérifier si une règle couvre tous les buckets du projet ou uniquement le bucket principal.
- **État d'infrastructure :** aucune politique IAM n'a été modifiée pendant cet audit.

## 20. Journal — Ensembles de permissions Object Storage du backend (13 décembre 2026)

**Source : capture Scaleway de la section Permission sets de la politique `og-mariage-storage-access`.**

- Ensembles de permissions visibles : **`ObjectStorageObjectsRead`** et **`ObjectStorageObjectsWrite`**.
- Ces valeurs confirment des droits de lecture/écriture d'objets, **pas** le périmètre effectif des buckets concernés. La capture ne montre ni Scope ni politique propre au bucket. Ne pas conclure que le bucket de sauvegarde est isolé ou accessible sans cette vérification.
- **Prochaine vérification :** obtenir la section Scope/Resources de cette politique, puis les bucket policies du principal et du secondaire, sans rien modifier.
- **Objectif :** garantir que l'API existante n'a aucun accès au bucket de sauvegarde tout en conservant ses droits nécessaires sur le bucket principal.

## 21. Journal — Périmètre IAM backend confirmé au niveau du projet (13 décembre 2026)

**Source : capture Scaleway de la section Scope associée à la politique `og-mariage-storage-access` ; documentation officielle Scaleway sur la combinaison IAM et bucket policies :** https://www.scaleway.com/en/docs/object-storage/api-cli/combining-iam-and-object-storage/ .

- **Scope observé : `Mariage-311226` (projet entier).** Combiné aux ensembles `ObjectStorageObjectsRead` et `ObjectStorageObjectsWrite` et à l'identité `og-mariage-backend`, cela indique une portée IAM sur les objets Object Storage du projet, **pas** une limitation explicite au seul bucket `og-mariage-photos`.
- **Risque d'isolation :** le bucket privé `og-mariage-backup-2026` est également dans le projet ; sans restrictions de bucket supplémentaires, les droits IAM de l'API peuvent potentiellement s'y appliquer. Il faut vérifier **la politique de bucket effective** avant de conclure à un accès réel ou à un refus.
- **Prochaine vérification en lecture seule :** ouvrir `og-mariage-backup-2026` → Settings/Permissions ou Bucket policy et identifier s'il existe déjà une politique de bucket. **Ne pas appliquer de nouvelle politique à l'aveugle** : une politique restrictive peut aussi bloquer l'accès du propriétaire ou du Job de sauvegarde ; prévoir et vérifier les identités autorisées.
- **Aucun changement IAM** effectué pendant cette vérification ; ne pas réduire les droits de l'API principale, ce qui pourrait interrompre les envois.

## 22. Journal — Localisation de la gestion des Bucket policies (13 décembre 2026)

**Source : capture Scaleway du bucket `og-mariage-backup-2026` sur l'onglet « Lifecycle rules », avec compteur 0, et documentation officielle** https://www.scaleway.com/en/docs/object-storage/how-to/create-bucket-policy/ .

- La capture ne montre **aucune règle de cycle de vie** sur ce bucket (compteur 0). Elle ne permet pas de conclure à l'existence ou à l'absence de **bucket policy** ; ces fonctionnalités sont distinctes.
- Selon la documentation Scaleway, les **Bucket policies** sont consultables depuis la page générale **Object Storage**, via l'onglet du même nom. Depuis cette liste, vérifier l'existence éventuelle d'une politique appliquée à `og-mariage-backup-2026`.
- **Aucune modification effectuée** : ne pas créer de lifecycle rule ni de bucket policy tant que les identités autorisées et le maintien de l'accès administrateur n'ont pas été vérifiés.

## 23. Journal — Audit Bucket policies, région Paris (13 décembre 2026)

**Source : capture Scaleway Object Storage → région PAR → onglet « Bucket policies » transmise par l'utilisateur.**

- La console affiche **2 buckets** et **0 Bucket policy** dans la région Paris au moment de la capture. L'onglet est vide et propose « Create bucket policy ».
- Les permissions IAM de `og-mariage-backend` sont `ObjectStorageObjectsRead`, `ObjectStorageObjectsWrite` à portée **projet `Mariage-311226`**, sans restriction par bucket démontrée. La confidentialité « Private » du bucket ne suffit **pas** à isoler le backend qui dispose de droits IAM au niveau du projet.
- **Conclusion provisoire :** absence de policy spécifique visible pour les buckets de Paris ; isolation de `og-mariage-backup-2026` vis-à-vis du backend **non établie**. Ne pas appliquer une politique au bucket principal de production à l'aveugle.
- Documentation officielle : https://www.scaleway.com/en/docs/object-storage/api-cli/combining-iam-and-object-storage/ et https://www.scaleway.com/en/docs/object-storage/api-cli/bucket-policy/ . Lorsqu'une Bucket policy est posée, **les identités autorisées doivent être explicitement incluses**, faute de quoi elles peuvent perdre l'accès ; IAM et Bucket policy se combinent.
- **Prochaine action recommandée :** inventorier les identités S3 qui doivent accéder au backup (Job dédié à créer et propriétaire/administrateur de secours), puis **préparer une policy uniquement sur le bucket secondaire**, avec lecture/écriture strictement nécessaires et refus implicite du backend/worker. Ne pas enregistrer de policy tant qu'un accès administrateur de secours et la matrice des permissions n'ont pas été vérifiés.

## 24. Journal — Préparation de l'identité IAM du Job de sauvegarde (13 décembre 2026)

**Source : capture Scaleway IAM → Applications → « Create an Application » transmise par l'utilisateur.**

- L'utilisateur est sur le formulaire de création d'une application IAM ; **aucune création confirmée à ce stade**.
- Paramètres recommandés : nom `og-mariage-backup` ; description `Sauvegarde automatique des photos O&G vers le bucket secondaire Scaleway` ; tags facultatifs ; **aucune politique attachée pendant la création**, dans l'attente de la matrice des permissions.
- L'identité doit être distincte de `og-mariage-backend`, `og-mariage-github`, `og-mariage-migrations` et de l'identité automatique Serverless. Elle servira au futur **Job de sauvegarde** et ne doit pas recevoir de droits de suppression, de gestion de politique ou de modification d'Object Lock.
- **Prochaine vérification :** confirmer la création de l'application par l'utilisateur et examiner `Groups & Policies`, sans dévoiler ni créer inutilement des secrets ; ensuite définir les politiques minimales et protections du bucket secondaire avant de tester les accès réels.
- Ne pas confondre création d'identité IAM avec mise en service de la sauvegarde : aucun fichier n'est copié par cette étape.

## 25. Journal — Identité IAM de sauvegarde créée (13 décembre 2026)

**Source : capture Scaleway IAM > application `og-mariage-backup` > Groups & Policies.**

- **Création confirmée** de l'identité IAM distincte `og-mariage-backup`.
- **Aucun groupe ni politique associée** n'apparaît sur la capture. L'identité ne dispose donc d'aucune autorisation héritée visible ; vérifier ultérieurement l'état des clés API et les permissions effectives.
- Il faut maintenant préparer ses accès minimaux : lecture des originaux du bucket principal, copie et vérification des versions du bucket secondaire, connexion PostgreSQL Serverless selon les nécessités du Job.
- **Risque à éviter :** attribuer une politique projet trop large sans bucket policy restrictive permettrait potentiellement l'accès à plusieurs buckets. Préparer les restrictions avant tout essai et confirmer séparément que le backend existant ne lit ni n'écrit dans la sauvegarde.
- **Étape suivante :** consultation du formulaire IAM Create policy (sans soumission) et définition de la matrice des permissions. Aucun changement de permission, aucune clé API ni aucun Job de sauvegarde n'est confirmé par cette capture.

## 26. Journal — Formulaire de création de politique IAM backup (13 décembre 2026)

**Source : capture Scaleway « Create IAM Policy » transmise par l'utilisateur ; documentation officielle** https://www.scaleway.com/en/docs/iam/policies-permissions/create-policy/ .

- **Politique non encore créée.** La fenêtre permet de préciser Name, Description, principal, puis des règles Allow/Deny, Permission sets, Scope et Conditions.
- Paramètres préconisés pour le formulaire : `og-mariage-backup-access`, description du Job ; principal de type **Application** → `og-mariage-backup`, première règle **Allow**. La sélection des permissions/scope n'est pas terminée et **ne doit pas être enregistrée prématurément**.
- Étape suivante : afficher les choix **Select permission sets** via Next et vérifier les droits précis. Les permission sets IAM peuvent avoir une portée projet et doivent être complétés par une **bucket policy restrictive spécifique au bucket secondaire**, avec accès de secours prévu.
- Ne pas modifier le backend existant, ni attribuer des permissions IAM générales de suppression, de gestion des politiques ou de rétention sans vérification.

## 27. Journal — Sélection des permissions IAM Object Storage (13 décembre 2026)

**Source : capture Scaleway du formulaire Create IAM Policy, étape 2 « Select permission sets ».**

- Catégorie actuellement affichée : Resource management > All Products, avec des permission sets généraux tels que `AllProductsFullAccess` et `AllProductsReadOnly`. **Aucun de ces permission sets généraux n'a été sélectionné** sur la capture.
- Guidage : rechercher le produit `Object Storage` pour voir les permission sets propres au stockage. **Ne pas créer la politique** avant de valider la sélection exacte et le scope.
- Risque : les politiques IAM au périmètre projet peuvent être plus larges que souhaité ; la restriction d'accès aux sauvegardes nécessitera une bucket policy et des tests réels de refus d'accès. Aucun droit du backend existant ne doit être retiré à l'aveugle.
- **Statut :** formulaire en cours, politique `og-mariage-backup-access` non confirmée comme créée, aucune modification Scaleway autorisée ou effectuée par l'assistant.

## 28. Journal — Permission sets IAM proposés pour l'identité backup (13 décembre 2026)

**Source : deux captures du formulaire de création IAM Policy, produit Object Storage.** Permission sets visibles : `ObjectStorageBucketPolicyFullAccess`, `ObjectStorageBucketsDelete`, `ObjectStorageBucketsRead`, `ObjectStorageBucketsWrite`, `ObjectStorageFullAccess`, `ObjectStorageObjectsDelete`, `ObjectStorageObjectsRead`, `ObjectStorageObjectsWrite`, `ObjectStorageReadOnly`.

- **Permissions préconisées pour le futur Job `og-mariage-backup` :** `ObjectStorageObjectsRead` et `ObjectStorageObjectsWrite` **seulement**, sous réserve de vérification des opérations S3 réellement autorisées et de la mise en place de règles de bucket restrictives.
- **Ne pas sélectionner :** permissions de suppression, de gestion des buckets, de gestion des politiques, ni accès général `ObjectStorageFullAccess`.
- L'encadrement violet autour de `ObjectStorageBucketPolicyFullAccess` sur la capture ne permet pas de confirmer avec certitude si cette option est cochée : **faire vérifier explicitement sa désélection** avant validation.
- **Limite majeure :** permissions IAM Object Storage au scope du projet `Mariage-311226` ne limitent pas à elles seules le Job aux deux buckets ni les opérations spécifiques de copie ; les bucket policies et les essais de refus effectif restent obligatoires. La simple absence de permission `ObjectsDelete` ne prouve pas l'absence de toute capacité de suppression S3.
- **Prochaine action :** consulter « Select scope » sans créer encore la politique. Aucun nouveau droit n'est confirmé comme attribué dans les captures.

## 29. Journal — Scope de la future politique IAM backup (13 décembre 2026)

**Source : capture Scaleway Create IAM Policy, étape 3 « Select scope ».**

- **Specific Projects** est sélectionné ; seul **`Mariage-311226`** apparaît dans « Select Projects ». **All Projects** n'est pas sélectionné.
- Ce scope est cohérent avec le futur Job O&G mais **ne restreint pas les accès à un bucket donné** ; la future bucket policy et les tests des refus d'accès restent indispensables pour isoler `og-mariage-backup-2026` de `og-mariage-backend`.
- La politique IAM `og-mariage-backup-access` n'est **pas encore confirmée comme créée**. Étape suivante : afficher « Add conditions (optional) », vérifier les éventuelles conditions sans soumettre le formulaire prématurément.

## 30. Journal — Conditions IAM de la politique backup (13 décembre 2026)

- Capture Scaleway du formulaire IAM, étape 4 « Add conditions (optional) », avec Resource-level conditions et Request-level conditions tous deux **vides**.
- Documentation officielle Scaleway [produits prenant en charge les conditions au niveau ressource](https://www.scaleway.com/en/docs/iam/policies-permissions/supported-products-resource-level/) : Object Storage ne figure pas parmi les intégrations mentionnées au relevé ; les restrictions de bucket devront donc passer par une **Bucket policy S3** plutôt que par une condition IAM de ressource.
- Choix recommandé : **aucune condition IAM**, puis « Confirm rule » pour afficher le récapitulatif, et vérifier avant « Create Policy » le principal `og-mariage-backup`, les seules permissions `ObjectStorageObjectsRead` / `ObjectStorageObjectsWrite` et le scope `Mariage-311226`.
- **Précaution :** IAM au niveau projet ne garantit pas la séparation. La politique de bucket restrictive et la vérification des refus du backend restent des étapes bloquantes avant d'utiliser les clés du nouveau Job. **Aucune création effective de policy attestée à cette étape.**

## 31. Journal — Validation du récapitulatif IAM backup (13 décembre 2026)

**Source : capture Scaleway du récapitulatif « Create IAM Policy », fournie par l'utilisateur.**

- **Nom affiché :** `og-mariage-backup-access` ; **principal :** application `og-mariage-backup`.
- Règle #1 **Allow**, permission sets **`ObjectStorageObjectsRead`** et **`ObjectStorageObjectsWrite`**, scope **`Mariage-311226`**, **No condition set**. Aucun permission set explicite de suppression ou d'administration de bucket sélectionné dans ce récapitulatif.
- **La capture ne prouve pas encore la création effective** : le bouton « Create Policy » est encore visible. L'utilisateur est invité à créer cette politique puis à vérifier son attachement à l'application.
- **Risque temporaire important :** si la création est confirmée, les permissions de lecture/écriture des objets s'étendent au projet entier tant que des politiques de bucket restrictives ne sont pas effectives. **Ne pas créer de clé API ni utiliser l'identité `og-mariage-backup` avant d'avoir isolé et vérifié les buckets**, et notamment empêché l'accès de l'API principale au second bucket.
- Ne pas attribuer à cette capture la preuve d'une isolation du bucket secondaire. La prochaine vérification sera la confirmation dans « Groups & Policies ».

## 32. Journal — Politique IAM de sauvegarde effectivement créée (13 décembre 2026)

**Source : capture Scaleway IAM → Applications → `og-mariage-backup` → Groups & Policies.**

- **Politique `og-mariage-backup-access` créée et attachée**, identifiant affiché `f2c4a582-0207-4e90-ab02-bf6d29008738` (ID de politique non secret). La capture montre **1 règle, 1 scope et 2 permission sets**. Aucun groupe visible.
- Récapitulatif vérifié avant soumission : règle **Allow**, permission sets `ObjectStorageObjectsRead` et `ObjectStorageObjectsWrite`, scope `Mariage-311226`, aucune condition. Ce sont des droits au niveau **projet**, pas un cloisonnement au niveau du bucket.
- **Aucune clé API du nouveau principal n'a été confirmée comme créée ni utilisée.** L'identité ne doit pas servir au Job tant que les permissions et refus effectifs n'ont pas été vérifiés.
- **Prochaine action :** préparer une **bucket policy uniquement pour `og-mariage-backup-2026`**, avec accès de l'identité de sauvegarde et de l'utilisateur/identité de secours, refus du backend existant par omission ; garder l'option « Maintain access to bucket » activée et examiner le JSON final avant enregistrement. **Ne pas toucher aux policies du bucket principal** pour l'instant.
- **Avertissement fournisseur :** les Bucket policies refusent implicitement les actions non explicitement autorisées et peuvent exclure l'opérateur. Documentation Scaleway : https://www.scaleway.com/en/docs/object-storage/how-to/create-bucket-policy/ et https://www.scaleway.com/en/docs/object-storage/troubleshooting/lost-bucket-access-bucket-policy/ .

## 33. Journal — Début configuration Bucket policy du backup (13 décembre 2026)

**Source : capture Scaleway « Create bucket policy » transmise par l'utilisateur et documentation officielle de création** https://www.scaleway.com/en/docs/object-storage/how-to/create-bucket-policy/ .

- Formulaire de création affiché avec les sections Bucket policy ID, Region, Bucket, Policy generator / JSON editor, case **Maintain access to bucket** (cochée), Statement ID, Effect, Principals, Actions, Conditions et aperçu JSON.
- **Aucune bucket policy créée ou appliquée à ce stade.** Paramètres de préparation proposés : ID `og-mariage-backup-policy`, région `Paris (PAR)`, bucket exclusivement `og-mariage-backup-2026`, Policy generator, Maintain access cochée, Statement ID `allow-backup-job`, effet Allow.
- **Prochaine vérification :** afficher la liste Principals et sélectionner uniquement l'identité de sauvegarde `og-mariage-backup` dans le statement du Job ; conserver le statement distinct de maintien d'accès de l'opérateur. Puis limiter les Actions aux opérations S3 nécessaires (copie, lecture de version, rétention) et examiner le JSON final avant enregistrement.
- **Alerte majeure :** toute bucket policy mal formée ou ne préservant pas l'accès opérateur peut bloquer le bucket ; ne pas toucher au bucket principal `og-mariage-photos`. Documentation : https://www.scaleway.com/en/docs/object-storage/how-to/create-bucket-policy/ .

## 34. Journal — Liste des principaux et actions S3 pour la future bucket policy (13 décembre 2026)

**Source : trois captures du générateur « Create bucket policy » du bucket de sauvegarde.**

- Principals : la catégorie **Applications** a été choisie ; menu Application(s) montrant `og-mariage-backend`, `serverless-namespace-fr-par-...`, `og-mariage-github`, `og-mariage-migrations`, avec défilement pour trouver `og-mariage-backup`. **Aucune application précisément cochée n'est encore confirmée**.
- Actions : menu S3 détaillé, affichant `All Actions (*)`, `s3:AbortMultipartUpload`, `s3:DeleteBucketWebsite`, `s3:DeleteObject`, `s3:DeleteObjectTagging` et une barre de recherche. **Aucune sélection d'actions n'est confirmée**.
- **Choix visé :** principal `og-mariage-backup` seulement ; jamais « All Principals », « Select all », ni l'API backend. Examiner une liste minimale d'actions S3 : `s3:PutObject`, `s3:GetObject`, `s3:GetObjectVersion`, `s3:GetObjectRetention`, et `s3:ListBucket` seulement si indispensable, sous réserve de disponibilité dans l'interface et de compatibilité avec le code PR #23.
- **Ne sélectionner aucune action de suppression, d'administration ou « All Actions (*) »** pour le Job. Maintenir un accès de secours utilisateur et relire le JSON final avant enregistrement ; vérifier l'isolation effective par des tests de refus une fois la configuration complète.
- **Aucune bucket policy encore créée ou appliquée.**

## 35. Journal — Identité et actions sélectionnées pour la bucket policy (13 décembre 2026)

**Source : capture Scaleway du générateur de bucket policy `og-mariage-backup-2026`.**

- Statement effect : **Allow**. Principal catégorie **Applications**, seule application visiblement choisie : **`og-mariage-backup`**.
- Actions visibles dans la capture : **`s3:PutObject`**, **`s3:GetObject`**, **`s3:GetObjectVersion`**, **`s3:GetObjectRetention`**, plus un élément masqué sous **+1**. L'utilisateur rapporte avoir sélectionné cinq actions ; **vérifier que la cinquième est exactement `s3:ListBucket`**.
- Le formulaire affiche le bucket **`og-mariage-backup-2026`** et un champ **Resource** encore vide : **la configuration n'est pas terminée et n'a pas été appliquée**.
- La syntaxe Scaleway distingue la ressource bucket `og-mariage-backup-2026` nécessaire à `s3:ListBucket` des objets `og-mariage-backup-2026/*` pour PutObject/GetObject/GetObjectVersion/GetObjectRetention. Voir https://www.scaleway.com/en/docs/object-storage/api-cli/bucket-policy/ . Il faut vérifier dans la prévisualisation JSON que les deux portées sont correctement représentées, éventuellement par deux statements.
- **Vigilance :** ne pas activer un accès public (All Principals) ni une suppression S3, et préserver l'accès de secours du propriétaire. Ne pas enregistrer la bucket policy avant revue de son JSON complet.

## 36. Journal — Aperçu JSON final de la Bucket policy backup (13 décembre 2026)

**Source : capture Scaleway du JSON preview, politique `og-mariage-backup-policy`, fournie par l'utilisateur avant création.** L'utilisateur confirme que le cinquième élément caché `+1` est `s3:ListBucket`.

- **Statement 1** `Sid: allow-backup-job`, `Effect: Allow`, `Principal.SCW` : application IAM `og-mariage-backup` (identifiant d'application affiché par la console, non secret). Actions : `s3:PutObject`, `s3:GetObject`, `s3:GetObjectVersion`, `s3:GetObjectRetention`, `s3:ListBucket`. Resources : `og-mariage-backup-2026`, `og-mariage-backup-2026/*`.
- **Statement 2** `Sid: Scaleway secure statement`, `Effect: Allow`, `Action: "*"`, `Principal.SCW` : un **utilisateur Scaleway** (et non l'application backend). Resources : mêmes ressources limitées au bucket secondaire. Cette règle conserve l'accès de secours du propriétaire ; elle reste large pour cette identité utilisateur.
- Version de policy `2023-04-17`. Le JSON ne contient **pas** de règle visant explicitement `og-mariage-backend`, aucune action de suppression pour l'application backup, ni de ressource du bucket principal.
- **État au moment de la capture :** prévisualisation uniquement, bouton « Create bucket policy » encore disponible ; **ne pas considérer la policy comme enregistrée** avant confirmation de la console.
- **Accord donné par l'assistant pour la création de cette seule policy** dans le bucket secondaire, sous réserve d'une confirmation après coup. Après application : vérifier la persistance de la règle de secours et tester les refus S3 réels depuis le backend, puis les accès autorisés du Job. Ne pas créer de clé API avant de préparer la recette et de sécuriser la configuration des secrets.
- **Limite :** cette Bucket policy ne prouve pas seule la protection effective Object Lock ni la réussite de S3 CopyObject ; ces fonctions restent à tester. Sources officielles Scaleway : https://www.scaleway.com/en/docs/object-storage/how-to/create-bucket-policy/ et https://www.scaleway.com/en/docs/object-storage/api-cli/combining-iam-and-object-storage/ .

## 37. Journal — Bucket policy du second bucket créée (13 décembre 2026)

**Source : capture Scaleway Object Storage, région PAR, liste Buckets, transmise par l'utilisateur.**

- La console affiche désormais **Bucket policies : 1**, contre 0 à l'audit précédent. La ligne de `og-mariage-backup-2026` indique **Private**, région **PAR**, et une politique associée dont le nom est tronqué à l'écran `og-mariage-backup-p...`, correspondant au nom `og-mariage-backup-policy` du formulaire vérifié précédemment.
- **Création et association confirmées dans l'interface Scaleway.** Le JSON précédemment prévisualisé autorisait le principal application `og-mariage-backup` sur cinq opérations S3 (`PutObject`, `GetObject`, `GetObjectVersion`, `GetObjectRetention`, `ListBucket`) pour le bucket secondaire et préservait une règle de secours propriétaire. **Vérifier après création que le JSON enregistré est identique** ; aucune preuve opérationnelle d'accès/refus n'est encore disponible.
- La page globale Object Storage affiche **2 buckets**, **250 objets** et **336,52 Mo**. Ces totaux sont **agrégés sur la vue de stockage**, ils ne prouvent pas la présence d'objets dans le bucket secondaire. La colonne Objects pour `og-mariage-backup-2026` affiche un tiret ; **ne pas déduire zéro objet avec certitude sans vérifier l'onglet Files et les versions**.
- **État sécurité :** la bucket policy est configurée, mais son efficacité réelle doit être testée : refus de lecture/écriture depuis l'API backend, autorisation de copie/lecture depuis le Job, refus de suppression par le Job et maintien de l'accès de secours. Ne pas modifier le bucket principal ni créer de clé API tant que la procédure de test et de secret n'est pas définie.
- **Object Lock Compliance 30 jours : toujours différé**, versionnement du bucket secondaire confirmé actif antérieurement ; nécessité de purger toutes les données de test avant verrouillage définitif.
- **Prochaine action suggérée :** vérifier l'onglet Bucket policies pour relire le JSON enregistré, puis confirmer l'accès de secours au bucket via sa page Files. Ensuite préparer une recette S3 contrôlée.

## 38. Journal — Accès console administrateur préservé après Bucket policy (13 décembre 2026)

**Source : capture Scaleway du bucket `og-mariage-backup-2026`, onglet Files, après création de la Bucket policy.**

- L'utilisateur peut toujours **ouvrir et consulter l'onglet Files du bucket**, sans erreur `Access denied` visible. Cela confirme l'accès à la page d'inventaire via la console, mais **ne démontre pas à lui seul** les droits effectifs d'une clé S3 de secours ni les opérations de téléchargement d'une version.
- Aucun objet n'apparaît dans la liste des fichiers ; interface « Drag and drop files to get started ». Cela indique une liste courante vide, **pas une preuve d'absence de versions masquées ou de marqueurs de suppression** dans le bucket versionné. Lors du nettoyage final, vérifier `ListObjectVersions`/versions et supprimer toutes les versions de test non verrouillées.
- La Bucket policy précédemment créée reste à tester avec de **vraies requêtes S3** : refus des identités du backend et du worker, écriture/lecture autorisées par le Job, tentative de suppression refusée, et lecture via identité de secours.
- **Aucune photo n'a été envoyée pendant ce contrôle** ; Object Lock Compliance 30 jours reste non activé avant la purge finale, conformément à l'exigence zéro photo de test au mariage.
- **Prochaine étape :** revoir la politique effective enregistrée puis préparer une recette d'accès S3 avec des identités distinctes. Ne jamais partager de secret dans ChatGPT et ne pas modifier la production existante à l'aveugle.

## 39. Journal — Politique S3 sauvegarde confirmée sur sa page de détail (13 décembre 2026)

**Source : capture Scaleway « og-mariage-backup-policy » / Bucket policy information.**

- **Politique existante :** `og-mariage-backup-policy`, **Version `2023-04-17`**, appliquée à `og-mariage-backup-2026`, interface indiquant **Modified on 13 Dec 2026**.
- L'écran affiche **JSON policy document**, mais son contenu est **replié** derrière « Show ». Le JSON effectif complet n'est **pas encore relu après création** ; ne pas assimiler cette capture au contrôle de chaque règle/action/ressource/principal.
- **Prochaine action de lecture seule :** cliquer « Show » et confronter le JSON à l'aperçu précréation du §36. Ne pas employer « Edit policy », « Apply to another bucket », ni « Delete bucket policy » lors de la vérification.
- **État :** policy créée et affectée ; efficacité des refus S3 backend, autorisations Job et accès de secours à une version réelle **pas encore testée**. Aucun Object Lock activé.

## 40. Journal — Vérification du JSON réellement enregistré de la Bucket policy (13 décembre 2026)

**Source : capture Scaleway du JSON policy document développé, pour `og-mariage-backup-policy`, après création.**

- **Version `2023-04-17`**, Policy ID `og-mariage-backup-policy`.
- **Statement `allow-backup-job`** : `Effect=Allow`; `Principal.SCW` sélectionne exclusivement l'identité application `og-mariage-backup` (ID applicatif visible sur la capture) ; actions réellement enregistrées : **`s3:GetObject`**, **`s3:GetObjectRetention`**, **`s3:GetObjectVersion`**, **`s3:ListBucket`** et **`s3:PutObject`**. Ressources : `og-mariage-backup-2026` et `og-mariage-backup-2026/*`.
- **Statement `Scaleway secure statement`** : `Effect=Allow`, `Action="*"`, principal utilisateur Scaleway de secours, ressources limitées au bucket secondaire et à ses objets. Le propriétaire conserve son accès console (déjà confirmé par Files) ; cette règle de secours est volontairement plus large pour cet utilisateur.
- **Comparaison :** le JSON effectivement enregistré correspond à la prévisualisation contrôlée avant création. Il ne contient pas de principal `og-mariage-backend` ni de permission `s3:DeleteObject` pour l'application de sauvegarde.
- **Limites de la preuve :** validité syntaxique et enregistrement de la policy vérifiés en console ; **les refus/permissions S3 réels ne sont pas encore testés** avec les identités IAM : refus d'accès depuis backend, lecture/copie/version/retention par le futur Job, tentative de suppression refusée, et restauration par une identité de secours. L'absence d'une permission explicite dans la bucket policy ne suffit pas à démontrer toute la sécurité sans une recette d'accès.
- **Configuration restant à réaliser :** clés et secrets de l'identité backup dans un gestionnaire sécurisé, connexion PostgreSQL Serverless, migration `009` de la PR #23 en environnement de recette, définition et déclenchement du Job de sauvegarde. **Object Lock Compliance 30 jours n'est pas activé** ; attendre la purge finale des objets test et la validation de la recette isolée.
- **Prochaine opération recommandée :** préparer un test d'autorisation S3 non destructif sur un objet artificiel exclusivement dans un environnement de recette. Ne pas modifier le bucket principal en production pour conduire ce test.

## 41. Journal — Identité backup sans clé API avant génération (13 décembre 2026)

**Source : capture Scaleway IAM → Applications → `og-mariage-backup` → API keys.**

- La liste de clés API de l'application **`og-mariage-backup` apparaît vide** ; le bouton « Generate an API key » est disponible. Aucune clé propre au Job de sauvegarde n'est confirmée comme créée à ce stade.
- **Prochaine action :** ouvrir le formulaire « Generate an API key » sans le valider, et vérifier nom, portée/projet préféré, date d'expiration et éventuelles limitations disponibles. Les secrets ne doivent jamais être transmis dans ChatGPT, ni placés dans le dépôt GitHub.
- **Utilisation prévue après vérification :** stocker Access Key ID et Secret Access Key dans des secrets Scaleway dédiés et les injecter uniquement dans le Job `og-mariage-backup`. La Bucket policy a été relue et enregistrée, mais **les refus et accès réels ne sont pas encore prouvés**.
- **Prudence :** les identifiants IAM ne constituent ni une autorisation de modifier la production existante ni la preuve d'une sauvegarde effective. Object Lock Compliance 30 jours reste désactivé jusqu'à la purge finale.

## 42. Journal — Formulaire de génération de clé API backup (13 décembre 2026)

**Source : capture Scaleway IAM → Application `og-mariage-backup` → Generate an API key, étape 1 « Generate Key ».**

- Le formulaire montre une description facultative, une expiration préselectionnée à **1 year** (limite d'organisation jusqu'à 1 an), et « Will this API key be used for Object Storage? », initialement sur **No, skip for now**.
- **Réglages conseillés, non encore soumis :** description `Sauvegarde automatique O&G - Job Scaleway`, expiration 1 an (révoquer après le mariage une fois les copies et récupérations achevées), **Yes, set up preferred Project**, projet préféré `Mariage-311226` pour l'authentification S3.
- **Aucune clé API encore générée ni secret transmis.** Ne pas envoyer de Secret Key ou Access Key dans ChatGPT, ni de capture montrant les secrets. Préparer l'injection des identifiants dans Scaleway Secret Manager pour le Job, après audit des coûts et des permissions.
- Prochaine vérification : capture des paramètres finalisés **avant** « Generate API key », en veillant à ne pas diffuser d'identifiant secret après génération.

## 43. Journal — Paramètres de la clé API backup vérifiés avant génération (13 décembre 2026)

**Source : capture Scaleway du formulaire « Generate an API key », configuration complète soumise à contrôle avant clic de création.**

- Application IAM concernée : `og-mariage-backup`.
- Description de la clé : **`Sauvegarde automatique O&G - Job Scaleway`**.
- Expiration sélectionnée : **1 an** ; révocation à planifier après collecte, contrôles et récupération des photos.
- Option « Will this API key be used for Object Storage? » : **Yes, set up preferred Project**.
- Projet préféré explicitement sélectionné : **`Mariage-311226`**.
- **La capture ne démontre pas encore la génération** : le bouton « Generate API key » est visible. L'utilisateur est autorisé à cliquer puis doit conserver **Access Key ID** et **Secret Access Key** hors du chat, avant fermeture de la fenêtre.
- **Prochaine étape :** stockage séparé et sécurisé des deux valeurs dans Scaleway Secret Manager pour le futur Job ; ne pas communiquer les secrets à ChatGPT, ni aux fichiers GitHub, captures ou logs. Aucune clé générée ou stockée n'est encore confirmée dans cette conversation.

## 44. Journal — Génération de la clé API de sauvegarde déclarée (13 décembre 2026)

**Source : confirmation textuelle « c'est fait » par l'utilisateur après la consigne de générer la clé API de l'application `og-mariage-backup`.**

- Clé API dédiée à l'identité `og-mariage-backup` **déclarée comme générée** par l'utilisateur. Paramètres préalablement vérifiés : description `Sauvegarde automatique O&G - Job Scaleway`, expiration 1 an, utilisation Object Storage, preferred project `Mariage-311226`.
- **Aucun identifiant de clé ni secret n'a été transmis dans ChatGPT**. La conservation de la Secret Access Key et la création des secrets Scaleway ne sont pas encore confirmées.
- **Prochaine action prioritaire :** stocker Access Key ID et Secret Access Key dans **Scaleway Secret Manager, région `fr-par`**, sous deux secrets distincts, sans les exposer dans des captures, des logs, GitHub ou le chat. Les futurs Serverless Jobs ne peuvent référencer que des secrets de leur région ; l'accès à Secret Manager est facturé selon les appels et doit être pris en compte dans le budget. Documentation : https://www.scaleway.com/en/docs/serverless-jobs/how-to/reference-secret-in-job/ et https://www.scaleway.com/en/docs/secret-manager/quickstart/ .
- L'enregistrement de la clé **ne prouve pas** l'accès effectif à S3. Contrôles à suivre : refus du backend, permission du Job, connexion SQL et copie/restauration de test en recette isolée.
- **Object Lock Compliance 30 jours** reste volontairement inactif pour permettre une remise à zéro complète des photos tests avant le mariage.

## 45. Journal — Formulaire Secret Manager pour identifiants du Job backup (13 décembre 2026)

**Source : capture Scaleway Secret Manager « Create a Secret », formulaire vide transmis par l'utilisateur.**

- L'utilisateur a ouvert le formulaire de création de secret. Région **Paris** sélectionnée, mode **Add value manually**, type **Opaque**, option de chiffrement **Scaleway-managed encryption key** sélectionnée. Le formulaire comprend également Path, Secret name, description, secret protection, Single access et Time To Live.
- **Aucun secret encore confirmé comme créé** à cette étape. Conseils pour le premier secret : nom `og-mariage-backup-access-key-id`, chemin racine `/`, valeur = Access Key ID de l'application `og-mariage-backup`, description du Job ; réutilisation requise donc ne pas sélectionner Single access ni TTL. Utiliser le chiffrement géré Scaleway. Le deuxième secret distinct contiendra la Secret Access Key, jamais dans le même champ.
- **Ne jamais reproduire les valeurs secrètes dans GitHub, journaux, captures ou conversation** ; ne pas demander de capture après saisie de la valeur. Confirmer seulement l'apparition de noms de secrets dans la liste.
- **Étape suivante :** configurer les secrets, puis leur injection dans le Job sans publier de valeur ; vérifier également les coûts de Secret Manager et la connexion de PostgreSQL Serverless en recette isolée.

## 46. Journal — Premier secret de sauvegarde créé (13 décembre 2026)

**Source : déclaration de l'utilisateur « premier secret fait » après les instructions de création Secret Manager.**

- **Premier secret déclaré créé :** `og-mariage-backup-access-key-id`, région prévue Paris (`fr-par`), type Opaque, valeur = Access Key ID de l'identité `og-mariage-backup`. La valeur secrète n'a pas été communiquée dans ChatGPT et n'est pas consignée dans GitHub.
- **Statut de preuve :** création confirmée verbalement par l'utilisateur, pas encore contrôlée via liste des secrets. Ne pas considérer l'injection au Job ni l'accès réel S3 comme accomplis.
- **Étape suivante :** créer un second secret distinct `og-mariage-backup-secret-access-key`, avec la Secret Access Key ; région Paris, type Opaque, chiffrement géré par Scaleway, chemin `/`, sans accès unique ni durée de vie automatique, sans afficher ou partager la valeur.
- **Après création des deux secrets :** vérifier uniquement leurs noms et leur région (aucun secret affiché), puis préparer les références dans le futur Serverless Job ; confirmer facturation/permissions et effectuer une recette isolée. Aucun Job de sauvegarde ni Object Lock définitif n'est pour l'instant opérationnel.

## 47. Journal — Deuxième secret du Job de sauvegarde déclaré créé (13 décembre 2026)

**Source : confirmation utilisateur « good pour le deuxieme », suite à la consigne de créer le second secret dans Scaleway Secret Manager.**

- **Deuxième secret déclaré créé :** `og-mariage-backup-secret-access-key`, destiné à contenir la **Secret Access Key** de l'identité IAM `og-mariage-backup`, région prévue **Paris (fr-par)**, chiffrement géré par Scaleway, type Opaque, sans TTL ni accès à usage unique.
- Premier secret déclaré créé précédemment : `og-mariage-backup-access-key-id` (Access Key ID). **Les valeurs et identifiants réels n'ont pas été transmis et ne doivent jamais être documentés.**
- L'existence des deux secrets est **confirmée verbalement**, mais la région, les noms effectifs et le rattachement au futur Job ne sont **pas encore vérifiés par la liste Scaleway**. Aucune sauvegarde automatique n'est encore mise en service.
- **Prochaine vérification non sensible :** afficher la liste des secrets de Secret Manager en région PAR, ne montrer que leurs noms (jamais les valeurs), vérifier leur présence et leur éventuelle politique d'accès. Ensuite préparer l'injection des références dans le nouveau Serverless Job de sauvegarde, en tenant compte des coûts et des permissions Secret Manager.
- Ne pas modifier le bucket principal ni appliquer la migration SQL 009 en production avant recette et validation explicite. Object Lock Compliance 30 jours reste désactivé pour préserver l'exigence zéro photo de test au mariage.

## 48. Journal — Deux secrets S3 du Job de sauvegarde confirmés dans Secret Manager (13 décembre 2026)

**Source : capture Scaleway Secret Manager > Root (/), tableau des secrets envoyée par l'utilisateur.**

- Secrets visibles et confirmés par la console : **`og-mariage-backup-access-key-id`** et **`og-mariage-backup-secret-access-key`**.
- Pour chaque secret : **type Opaque**, **1 version**, date de création et dernière mise à jour **13 décembre 2026**, politique éphémère affichée **Never expires**.
- Les secrets figurent dans **Root (/)**. La liste montre également un dossier **`/og-mariage`** préexistant daté du 7 décembre, dont le contenu n'a pas été consulté.
- **Aucune valeur secrète n'a été exposée au modèle ni publiée sur GitHub.** La région n'est pas visible sur ce recadrage ; la création avait été guidée en région Paris, à confirmer lors de la configuration du Job.
- **Portée du constat :** les deux conteneurs de secret existent avec une version chacun. La validité des valeurs, la possibilité de les référencer depuis Serverless Jobs, l'identité autorisée à les lire et les coûts réels ne sont **pas encore vérifiés**.
- **Prochaine priorité :** vérifier l'image de backend réellement disponible sur Scaleway et y intégrer la version de PR #23 **en environnement isolé**, ainsi que la migration SQL `009_s3_backup.sql` sur une base de recette avant toute action en production. Le fichier `backend/src/archive.js` et les tables de 009 sont nécessaires au Job de sauvegarde.
- Ne pas lancer le Job avec une image ancienne ; ne pas appliquer la migration 009 en production sans recette et autorisation spécifiques ; ne pas activer Object Lock Compliance 30 jours sur le bucket final avant purge des données de test.

## 49. Journal — Inventaire initial Container Registry O&G (13 décembre 2026)

**Source : capture Scaleway Container Registry → région PAR, liste Namespaces, transmise par l'utilisateur.**

- **Namespace du registre privé :** `og-mariage-registry`, région `PAR` (Paris), pictogramme de cadenas affiché.
- **Un namespace**, indicateur **Images : 1** ; données utilisées affichées **2,94 Ko** et frais estimés affichés **0,06 €** dans l'écran de registre. Ces chiffres sont des indicateurs de la console et ne permettent pas de connaître la taille réelle, le contenu ni l'état de déploiement d'une image.
- **Aucune liste de noms d'images, tags ou digest** n'est encore affichée sur la capture. La présence du code `archive.js` ou du commit `79e32ea` dans une image déployable **n'est pas démontrée**. Ne pas conclure que la PR #23 est déployée.
- **Prochaine vérification :** ouvrir `og-mariage-registry`, relever le nom de l'image référencée, ses tags/digests, date, taille et éventuellement l'image configurée dans les ressources Container et Jobs actuelles. Ne rien effacer ni reconfigurer.
- **Pré-requis pour le Job S3 :** une image contenant le code de la PR #23 et une base SQL compatible avec la migration `009_s3_backup.sql`, à tester sur environnement isolé avant toute utilisation en production.

## 50. Journal — Image Container Registry identifiée (13 décembre 2026)

**Source : capture Scaleway > Container Registry > `og-mariage-registry` > Images, région PAR.**

- **Une seule image référencée visible : `og-mariage-api`**, avec icône de confidentialité privée.
- Taille affichée par la console : **2,94 Ko** ; date relative de modification : **« 6 days ago »** au moment de la capture. Tag long affiché, commençant par `04995f051414aa05154d6c4601cc4a9f...` (tronqué par la console) ; **ne pas interpréter le tag comme un digest ou un commit sans vérification**.
- L'interface ne démontre ni les couches complètes de l'image ni le code contenu ; **on ne sait pas si cette image contient les modifications de la PR #23** (commit `79e32ea`). Il n'est pas démontré non plus que cette image est celle réellement utilisée par les Serverless Containers/Jobs actuellement opérationnels.
- **Prochaine vérification :** ouvrir `og-mariage-api`, lire tags/digests/taille/horodatage, puis comparer aux références d'images déployées. Ne pas supprimer ni remplacer l'image en production.
- **Pré-requis recette sauvegarde :** publier une image intégrant `backend/src/archive.js` de la PR #23 dans un environnement isolé et exécuter la migration `009_s3_backup.sql` seulement sur une base de recette avant toute mise en service réelle.

## 51. Journal — Identifiant de version image Registry identifié (13 décembre 2026)

**Source : capture Scaleway > Container Registry > `og-mariage-registry` > `og-mariage-api` > versioning.**

- **Une version visible** de l'image `og-mariage-api`. Tag affiché tronqué commençant par `04995f051414aa05154d6c4601cc4a9f...`. **Version ID digest complet affiché : `sha256:77ce70430acd572933540519149baed4bef7952fbcac53364fff3016ec218aea`**.
- Date relative : « 6 days ago » au 13/12/2026. **Ne pas confondre ce digest d'image avec un commit GitHub, une preuve de contenu ou une version de la PR #23.** La taille de 2,94 Ko affichée sur l'écran précédent demeure à expliquer ; elle ne suffit pas à caractériser les couches réelles de l'image.
- **Prochaine vérification :** consulter dans Scaleway Serverless Containers la référence exacte de l'image active de l'API (puis celle du worker si nécessaire), comparer leurs tags/digests à celui de Registry. Ce contrôle est **en lecture seule**.
- Aucun remplacement d'image, aucune publication, suppression ou modification de Job/Container n'a été effectué pendant cette étape. La PR #23 reste une modification sur branche, pas une image déployée démontrée.

## 52. Journal — Namespace Serverless Containers confirmé (13 décembre 2026)

**Source : capture Scaleway Serverless Containers → namespace `og-mariage-api` → Settings, transmise par l'utilisateur.**

- Namespace `og-mariage-api` visible, avec indicateur **Containers : 1** ; l'onglet actif est **Settings du namespace**, et non Settings d'une instance de conteneur.
- Les sections visibles sont Environment variables, Secrets, Tags et Delete namespace ; aucune référence d'image Docker n'apparaît sur cette capture. Ne pas déduire qu'une image spécifique est utilisée par le conteneur.
- **Prochaine vérification en lecture seule :** ouvrir l'onglet **Containers (1)**, puis le conteneur hébergé et sa page Overview/Settings pour relever la référence image et la comparer au registre `og-mariage-registry/og-mariage-api` (digest déjà documenté au §51).
- **Aucune modification effectuée** ; ne pas éditer les variables/secrets du namespace ni utiliser « Delete namespace ». La PR #23 n'est pas considérée comme déployée.

## 53. Journal — Paramètres du conteneur API en production (13 décembre 2026)

**Source : capture Scaleway Serverless Containers > namespace `og-mariage-api` > conteneur `og-mariage-backend` > Overview, fournie par l'utilisateur.**

- **Conteneur identifié :** `og-mariage-backend` dans namespace `og-mariage-api`, région `PAR` ; statut **Ready** au moment de la capture. Dates de création/mise à jour affichées : **7 décembre 2026**.
- **Ressources :** **500 mVCPU**, mémoire **1,02 Go / 1 024 Mo**, autoscaling **0–3 instances**, timeout **300 s**, port **3000**, HTTP/1, connexions HTTPS only activées.
- **Réseau :** endpoint public Scaleway affiché, endpoint privé désactivé, aucune private network affichée. Ne pas modifier sans justification, notamment la disponibilité réelle des envois.
- **Coût affiché dans Options :** simulation mensuelle **9,20 €** avec le réglage de l'estimateur **12 hours/day** ; le détail à l'écran montre mémoire environ **2,63 €** et CPU environ **6,57 €**. **Ne pas confondre simulation avec facturation réelle**, et vérifier la période et les franchises du budget global de 20 € TTC.
- **Limite de la capture :** aucune référence d'image OCI/Docker dans Overview ; elle n'est pas encore comparée au digest du registre `sha256:77ce70430acd572933540519149baed4bef7952fbcac53364fff3016ec218aea`.
- **Prochaine vérification :** ouvrir uniquement **Settings du conteneur**, consulter la référence d'image active, sans modifier la configuration, déployer ou remplacer l'image.

## 54. Journal — Référence d'image du conteneur API identifiée (13 décembre 2026)

**Source : capture Scaleway Serverless Containers > `og-mariage-backend` > Settings > Image, fournie par l'utilisateur.**

- Source d'image sélectionnée : **Scaleway Container Registry**.
- Référence configurée dans le conteneur : **`rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-api`**, tag visible commençant par **`04995f051414aa05154d6c4601cc4a9f...`**, cohérent avec le tag observé dans Container Registry lors des étapes précédentes. La capture montre le champ de référence tronqué à droite ; **ne pas inventer le suffixe du tag**.
- **Port configuré : 3000**. Cette capture est celle des paramètres du conteneur API opérationnel `og-mariage-backend`, pas d'un Job de sauvegarde.
- Une version de l'image existe dans le registre, digest précédemment relevé : **`sha256:77ce70430acd572933540519149baed4bef7952fbcac53364fff3016ec218aea`**. La correspondance exacte du tag complet/digest et le contenu du filesystem de l'image ne sont pas prouvés par cette seule capture ; le début du tag correspond.
- **Ne pas remplacer ni redéployer cette image** : les envois fonctionnent actuellement. Le nouveau code de la PR #23 (commit `79e32ea`) doit être construit dans une image de test **séparément taguée**, sans écraser le tag existant. Un Job de sauvegarde pourra ensuite utiliser cette nouvelle image à condition que l'entrée `node src/archive.js`, les secrets, les droits IAM et la migration `009_s3_backup.sql` soient préparés et testés en recette isolée.
- **Action suivante proposée :** déterminer comment GitHub Actions publie aujourd'hui les images et s'il est possible de construire/pousser automatiquement une image de recette à partir de la branche PR #23, sans déployer l'API ou le worker actuels ni exposer de secrets.
- **Aucune modification de conteneur ou registre n'a été effectuée pendant cet inventaire.**

## 55. Journal — Codex prépare l'image de recette PR #23 ; plan de suite (13 décembre 2026)

**Source : déclaration explicite de l'utilisateur « CODEX travaille » après transmission du prompt de préparation d'une image Docker de recette et de GitHub Actions pour la PR #23.** Ne pas présenter la tâche comme terminée tant que ses résultats ne sont pas examinés sur GitHub.

### Travail demandé à Codex, en cours et non validé

- Auditer les workflows GitHub Actions existants et le Dockerfile `backend/Dockerfile`, en particulier tout déclencheur qui pourrait déployer sur `push`, PR, merge ou tag.
- Préparer **uniquement sur la branche `feature/22-protection-galerie`** un workflow manuel `workflow_dispatch` de **construction d'image Docker de recette** contenant le code du Job `node src/archive.js`, la migration `009_s3_backup.sql` et les dépendances Node.js 22.
- Utiliser une image/référence et un tag **distincts de ceux de production** ; exemple de convention `og-mariage-backup-test:pr23-79e32ea` à confirmer par Codex.
- Prévoir contrôles et tests, documentation et procédure accessible à un non-développeur, sans installation locale de Docker.
- **Interdictions explicites à Codex :** ne pas publier l'image dans Scaleway avant accord ; ne pas fusionner PR #23 ; ne pas modifier `main` ; ne pas déployer Container/Job ; ne pas modifier l'API/worker existants ; ne pas appliquer la migration SQL 009 ; ne pas toucher à Object Lock ni aux photos/secrets de production.

### Plan de reprise précis lorsque Codex répond

1. **Lire son rapport et vérifier sur GitHub** le commit, la PR #23, les fichiers de workflow/Docker et les tests. Identifier toute permission requise pour le registre et tout risque de déclenchement automatique. **Ne pas confondre code committé, workflow exécutable et image publiée**.
2. **Recueillir l'accord utilisateur avant de lancer** la construction/publication de l'image de test vers Container Registry. Confirmer le registre, le nom, le tag immuable et l'absence de remplacement de l'API `og-mariage-backend` ou du worker `og-mariage-photo-worker`. Vérifier le digest et l'absence de déploiement automatique après publication.
3. **Organiser une recette réellement isolée**, adaptée au plafond global **20 € TTC tests inclus** : prévoir une base PostgreSQL Serverless de test et la migration `009_s3_backup.sql` sur celle-ci (pas en production), objets synthétiques, compartiments/buckets de recette séparés en cas de test Compliance, et un Job de sauvegarde avec la nouvelle image, secrets référencés sans les exposer.
4. **Tester les accès réels** : S3 source → destination via `CopyObject`, HEAD et lecture exacte versionnée, SHA-256, reprise après interruption, absence de doublons, refus API backend/worker sur le bucket de sauvegarde, refus de suppression par le Job, accès opérateur secours, et connexion SQL Serverless en TLS. Vérifier les permissions exactes sans élargir aveuglément le périmètre du backend.
5. **Tester les règles fonctionnelles** du CDC §10 : contrôle 07:00, ouverture globale 08:00 malgré incident, photo `ready` non sauvegardée invisible à 08:30 puis visible à 09:00, poursuite de sauvegarde, photos tardives, retrait avec reçu de navigateur, restauration admin et protection des URL signées. Distinguer simulation horaire et preuve sur Scaleway réel.
6. **Mesurer coûts et charge** sur l'environnement de recette, vérifier les 750 Go gratuits annoncés jusqu'au **6 mars 2027** et les frais non couverts (requêtes, réseau, Serverless Jobs, Secret Manager, SQL, registre). Décider de la fin des envois et du Job en préservant les retries hors ligne.
7. **Avant production :** obtenir un nouvel accord explicite pour migration SQL, déploiement de la PR et mise en service des Jobs ; procéder à la purge contrôlée des données de test : **zéro photo test et zéro ancienne version dans les deux buckets définitifs, zéro ligne de test dans PostgreSQL**. Ensuite seulement activer Object Lock **COMPLIANCE 30 jours** sur le bucket définitif (durée déjà approuvée), vérifier la politique effective sans déposer d'objet de test sous verrou 30 jours.
8. **Réactiver le worker de dérivés le 30/12/2026 à 18:00** : CRON `0 3 1 * *` → `*/5 * * * *`, rappel ChatGPT préexistant. Le Job de sauvegarde aura sa **propre** programmation, durée de service et alerte ; ne pas les confondre.
9. Après recette et déploiement autorisé : test final de la galerie et de l'administration ; QR code et consignes invités ; surveillance pendant le mariage ; récupération et contrôle des originaux sur deux supports personnels après l'événement.

### Travaux parallèles possibles sans dépendre de Codex

- **Vérifier la facturation réelle Scaleway à date**, la franchise Object Storage et les dépenses de Secret Manager / SQL / Registry, sans modifier la configuration.
- **Décider de la fenêtre d'envoi et de rattrapage** après minuit le 01/01 : une photo envoyée hors ligne peut arriver tard ; ne pas stopper les Jobs automatiquement avant la fin souhaitée.
- Préparer le **plan de recette** avec photos synthétiques, critères de réussite et budget maximum de tests, mais **ne pas créer de ressources payantes sans accord**.
- Préparer QR code, consignes invités, tests visuels et procédure de support sans toucher à l'API en production.

**État au moment de ce relevé :** Codex travaille ; son résultat n'est pas encore connu. La bucket policy S3 et les deux secrets de l'identité `og-mariage-backup` ont été préparés et vérifiés sur captures ; image de recette, Job de backup et migration SQL en recette restent à réaliser. Aucune sauvegarde secondaire réelle n'est confirmée.

## 56. Journal — Consommation Scaleway relevée par produit (13 décembre 2026)

**Source : deux captures de la vue Scaleway Billing/Consumption, pagination 1/2 et 2/2, fournies par l'utilisateur.** Toutes les lignes portent le projet `Mariage-311226` et la colonne **Cost (VAT excl.)**. **La plage de dates de facturation, l'éventuel total facturé et les crédits additionnels ne sont pas visibles** dans les captures ; le présent relevé additionne strictement les lignes montrées, pas une facture définitive.

| Catégorie / produit | Coût HT affiché |
| --- | ---: |
| Registry - External bandwidth | +0,04 € |
| Registry - Storage | +0,01 € |
| Multi-AZ Standard free-trial | -0,01 € |
| Standard Multi-AZ | +0,01 € |
| Secret Manager | +0,04 € |
| Serverless Containers - CPU | +0,14 € |
| Serverless Containers Free Tier | -0,20 € |
| Serverless Containers - Memory | +0,06 € |
| Serverless Jobs - CPU | +0,01 € |
| Serverless Jobs - CPU Pack | -0,02 € |
| Serverless Jobs - Memory | +0,01 € |
| Serverless SQL Database - CPU consumption | +0,75 € |
| Serverless SQL Database - Storage consumption | +0,05 € |
| **Net visible HT** | **0,89 €** |

**Groupes nets calculés :** PostgreSQL Serverless **0,80 € HT** ; Container Registry **0,05 € HT** ; Secret Manager **0,04 € HT** ; Object Storage **0,00 € HT** après déduction ; Serverless Containers **0,00 € HT** après franchise ; Serverless Jobs **0,00 € HT** après franchise. **Si TVA à 20 % applicable**, total indicatif **1,07 € TTC**, soit environ **5,4 %** du plafond global **20 € TTC** ; marge indicative **18,93 € TTC** tant que les données et le périmètre facturés ne changent pas.

**Précautions de lecture et suite :**
- Les remises/crédits apparaissent avec signe négatif ; les agrégats nets peuvent masquer des consommations réelles qui augmenteront quand les franchises seront dépassées.
- La **période exacte du relevé n'est pas visible** : demander ou vérifier le filtre de date et la facture/consommation totale avant de présenter le 0,89 € HT comme coût cumulé de décembre.
- Le stockage de sauvegarde sur 30 jours, les invocations fréquentes de Jobs, la consommation de secrets, les appels S3, l'export final des originaux et la recette isolée peuvent augmenter la dépense.
- **Aucun plafond automatique** n'est configuré pour arrêter les frais ; comparer régulièrement la facturation à l'enveloppe TTC et vérifier les alertes disponibles avant tests à forte charge.
- La confirmation du budget ne donne pas autorisation de créer/déployer des ressources. Le Job de sauvegarde n'est pas encore opérationnel ; Codex prépare l'image de recette.

## 57. Journal — Date de fin des envois validée (13 décembre 2026)

**Décision explicite de l'utilisateur : conserver l'envoi des photos ouvert jusqu'au dimanche 3 janvier 2027 à 20:00, heure de Paris (`Europe/Paris`).** Cette échéance remplace les anciennes propositions de fin plus précoce ou de disponibilité limitée au jour du mariage.

### Décision fonctionnelle

- **Date/heure limite pour les nouveaux envois d'invités : `2027-01-03T20:00:00+01:00`**, soit dimanche **03/01/2027 à 20:00** en Europe/Paris.
- Les invités peuvent reprendre leurs envois différés ou hors ligne avant cette échéance, si le téléphone retrouve la connexion et que l'application et l'API sont accessibles. **Une photo encore uniquement dans la file hors ligne après 20:00 n'est pas garantie envoyée** : prévoir une indication explicite dans l'interface et vérifier le comportement du code.
- **Galerie :** reste soumise aux décisions distinctes d'ouverture le 01/01/2027 à **08:00**, sauvegardes nécessaires pour publication avant **09:00**, puis affichage des photos `ready` même non sauvegardées secondairement après **09:00**. Cette validation ne change pas ces règles.
- **Jobs et sauvegarde :** ne pas arrêter automatiquement le traitement des dérivés ni la copie des originaux à 20:00 précises si des envois admis avant cette limite attendent encore d'être finalisés. Prévoir un **rattrapage après 20:00**, avec arrêt conditionné à des files vidées / absence d'erreurs persistantes et à la vérification des copies. L'heure de fin exacte du rattrapage et des déclencheurs **n'est pas encore arbitrée** ; proposer une marge mesurable plutôt que de présumer un arrêt immédiat.
- **Codex PR #23 :** intégrer cette échéance dans la configuration `BACKUP_END_AT` du Job et son calendrier, sans modifier le système en production tant que la recette ne l'a pas validée. Vérifier également l'existence d'une fermeture des uploads côté serveur et son interaction avec la reprise hors ligne : **à développer/tester si absent**, ne pas annoncer la fonction comme déployée.
- **Budget :** prendre en compte environ quatre jours de disponibilité du 31/12 au 03/01 inclus, plus rattrapage, au lieu du modèle de 34 heures évoqué précédemment. Recalculer les éventuelles invocations du worker et du backup Job et les coûts totaux sous le plafond cible de **20 € TTC tests inclus**.
- **Statut :** décision validée, **non encore vérifiée ni implémentée dans le code ou la production**. Ne pas déclencher des ressources Scaleway ni fusionner la PR sur ce seul accord.

## 58. Journal — Rapport final Codex : construction de recette Docker PR23 validée (13 décembre 2026)

**Sources :** rapport Codex transmis par l'utilisateur le 13/12/2026 ; [run GitHub Actions 49150701742](https://github.com/JackA08/photos-mariage/actions/runs/49150701742), vérifié via GitHub (`verify` **success**, `publish-backup` **skipped**) ; fichiers du dépôt `.github/workflows/registry-manual.yml`, `scripts/verify-backup-image.sh`, `docs/IMAGE-RECETTE-PR23.md` lus directement sur `feature/22-protection-galerie`.

### Résultat confirmé

- [PR #23](https://github.com/JackA08/photos-mariage/pull/23) toujours **ouverte et non fusionnée**, nouvelle tête observée `14896728e5baa00b4fb4ec60bc1e796ec253e357` ; **attention :** la révision du *backend* empaqueté est figée sur `79e32ea0d2932928ff51e369b3ca77cd70c41297` par empreinte de l'arbre `backend`, et ne correspond donc pas nécessairement au dernier SHA de la branche.
- GitHub Actions [exécution 49150701742](https://github.com/JackA08/photos-mariage/actions/runs/49150701742) : job `verify` conclu **success**, job `publish-backup` conclu **skipped**. Rapport Codex : **35 tests Node réussis**, **18 tests PostgreSQL ignorés volontairement**, image Docker Linux AMD64 construite et contrôlée, Node 22.23.5, utilisateur UID 1000, `src/archive.js`, `src/backup-store.js`, `migrations/009_s3_backup.sql` et modules requis présents. Contrôles locaux additionnels actionlint/Chromium signalés par Codex ; pas de recette Scaleway.
- Image candidate à publier **après accord explicite** : `rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-backup-test:pr23-79e32ea`. Taille locale indicative **270 Mo**. La construction temporaire n'a **pas** été publiée et l'image n'est **pas encore dans le Registry**. ID local du runner consigné par Codex `sha256:69fb82ee1807ea164bae0c082c7fa6956da5825a2963ffb679b69336d477e869` ; **ne pas confondre avec un digest enregistré dans Registry**.
- Workflow adapté sur la seule branche de la PR : `.github/workflows/registry-manual.yml`, action exclusivement **`workflow_dispatch`**, paramètres `publish` (par défaut **false**) et `confirmation` (vide). Contrôle repo, branche, confirmation exacte, image et tag fixes, reconstruction préalable, vérification que le tag n'existe pas ; aucune commande de déploiement/migration. `backend-ci.yml` demeure un workflow distinct.
- **Risque de fusion future :** la PR remplace le workflow manuel de publication API à son chemin historique ; **avant merge**, rétablir/organiser le workflow API sur `main` et déplacer le workflow de recette dans un fichier dédié pour ne pas casser la publication habituelle. Ce correctif n'est **pas encore réalisé**.
- Secrets GitHub/webhooks : consultation bloquée (403) selon Codex, **donc non vérifiés**. Le secret pour la publication recette serait `SCW_BACKUP_TEST_REGISTRY_SECRET_KEY`, limité à un **environnement GitHub `scaleway-backup-test`** à créer. L'identité doit avoir des droits Container Registry appropriés et ne doit **pas** utiliser les secrets S3 `og-mariage-backup-access-key-id` ou `og-mariage-backup-secret-access-key`. Conserver l'environnement historique `scaleway-registry-publish` intact.
- **Publication non autorisée ou exécutée à ce stade.** PR non fusionnée, main inchangée, jobs/Containers Scaleway inchangés, migration 009 non appliquée, Object Lock inactif. Tests fournisseur et SQL réels toujours à faire.

### Prochaines étapes opérationnelles, dans l'ordre

1. **GitHub > Settings > Environments :** créer et configurer `scaleway-backup-test`, limiter aux déploiements depuis la branche `feature/22-protection-galerie`, configurer une **approbation humaine obligatoire si disponible** et vérifier les restrictions de branche. Si le plan GitHub ne permet pas l'approbation requise, ne pas prétendre qu'elle existe : examiner une alternative de sûreté avant publication. Ne pas modifier `scaleway-registry-publish`.
2. **Identité de publication vers Container Registry :** vérifier une clé IAM distincte autorisée à publier dans le registre, et configurer dans l'environnement GitHub la variable secrète `SCW_BACKUP_TEST_REGISTRY_SECRET_KEY` avec une permission minimale. Ne pas utiliser les deux secrets S3 stockés dans Scaleway Secret Manager. Ne jamais coller les secrets en conversation ou en fichier Git.
3. **Après nouvel accord de l'utilisateur :** lancer manuellement `.github/workflows/registry-manual.yml` depuis **`feature/22-protection-galerie`**, cocher `publish`, confirmation `PUBLIER-RECETTE-79e32ea` ; faire approuver l'environnement et contrôler que le Registry affiche `og-mariage-backup-test:pr23-79e32ea` avec son digest, sans impact sur le conteneur API ni le photo-worker existants.
4. **Après autorisation séparée et budget revu :** préparer une **base SQL de recette** (appliquer `009_s3_backup.sql` uniquement en recette), un **Serverless Job `og-mariage-backup-test`** sans déclencheur avec `node src/archive.js`, 500 mVCPU, 1 GiB, ressources S3 synthétiques isolées, et les secrets injectés depuis Secret Manager. Tester le chemin SQL et S3 avant toute prod.
5. Tests concrets : refus d'accès S3 du backend au bucket secondaire, lecture/copie/version/sha256 du Job, reprise/retry, refus suppression, restaurations, incidents, règles temporelles et maîtrise des coûts. **Zéro photo de test** (versions comprises) dans les buckets définitifs à l'ouverture du mariage ; Object Lock COMPLIANCE 30 jours **validé pour les vraies photos, à activer après purge finale seulement**.
6. **Échéance fonctionnelle validée :** fin des nouveaux uploads le **03/01/2027 à 20:00 Europe/Paris** ; conserver ensuite une fenêtre de rattrapage des traitements/backup encore à préciser. Les exemples de fin du Job dans les documents Codex sont indicatifs et doivent être actualisés.

### Prochain point de contrôle utilisateur

Consulter **GitHub Settings > Environments**, sans encore créer de secret ni publier d'image ; vérifier si `scaleway-backup-test` existe et quelles protections sont disponibles. La publication ne doit pas être lancée avant examen des droits et des garde-fous.


### 13/12/2026 — Capture utilisateur : GitHub Environments et facturation Scaleway

**Constat visuel confirmé par trois captures :**
- Dans GitHub **Settings → Environments**, les seuls environnements visibles sont `scaleway-registry-publish` et `github-pages`, avec chacun « 1 protection rule ». **`scaleway-backup-test` n'existe pas encore sur cet écran**. Cette mention ne prouve pas quelle protection exacte est disponible ; consulter ses options à la création.
- Facturation Scaleway, deux pages de la liste « Cost (Vat excl.) » du projet **Mariage-311226** : Containers Registry bandwidth 0,04 €, Registry storage 0,01 €, Object Storage Multi-AZ Standard free-trial -0,01 €, Object Storage Standard Multi-AZ 0,01 €, Secret Manager 0,04 €, Serverless Containers CPU 0,14 €, Containers Free Tier -0,20 €, Containers Memory 0,06 €, Serverless Jobs CPU 0,01 €, Jobs CPU Pack -0,02 €, Jobs Memory 0,01 €, Serverless SQL CPU 0,75 €, SQL storage 0,05 €. **Total de ces lignes = 0,89 € HT, soit 1,068 € TTC si TVA 20 %** ; la période du tableau n'est pas visible : **ne pas extrapoler** le total à une facture complète. Le SQL représente à lui seul 0,80 € HT.
- L'utilisateur a de nouveau fourni le rapport Codex indiquant [GitHub Actions 49150701742](https://github.com/JackA08/photos-mariage/actions/runs/49150701742) et la préparation du candidat image `og-mariage-backup-test:pr23-79e32ea` : construction **réussie**, publication **ignorée**, tests PostgreSQL **non exécutés**. Une image construite dans GitHub Actions n'est pas encore présente dans Scaleway Container Registry.

**Étape précise pour reprendre :** sur l'écran **GitHub > Settings > Environments** déjà ouvert, cliquer sur **New environment**, saisir `scaleway-backup-test`, puis examiner les options de protection avant toute publication. Garder `scaleway-registry-publish` et `github-pages` inchangés. Pour la future protection, limiter à `feature/22-protection-galerie`, vérifier les restrictions disponibles et la possibilité d'une approbation manuelle selon plan du dépôt. Ne pas renseigner de clé S3 comme secret GitHub ; le secret de registre à préparer ultérieurement est `SCW_BACKUP_TEST_REGISTRY_SECRET_KEY`.

**Important :** ce relevé ajoute une preuve visuelle à l'analyse précédente. Il ne valide ni le second bucket, ni l'Object Lock, ni le Job de sauvegarde, ni une migration SQL. La dernière documentation de Codex indique que **la rétention Compliance de 30 jours a été approuvée pour les vraies photos**, à ne configurer qu'après nettoyage complet de l'environnement définitif et validation d'une recette isolée. Ne pas effacer ce changement d'arbitrage au profit d'une ancienne version du CDC.


## 59. Point de reprise confirmé — Création environnement GitHub de recette (13/12/2026)

**Source : nouvelle capture utilisateur de la page GitHub `Settings → Environments → Add` et demande explicite de consignation exhaustive.** Cette section est **le point de reprise prioritaire** : lire en premier lors de la prochaine conversation, avant d'entreprendre toute action.

### État exact au moment de la capture

- Dépôt : **`JackA08/photos-mariage`**.
- Page affichée : **`Environments / Add`**, formulaire « Name * » et bouton vert **`Configure environment`**.
- Le champ « Name » contient **`scaleway-backup-test`**.
- **Le bouton `Configure environment` n'a pas encore été confirmé comme cliqué** et l'environnement `scaleway-backup-test` n'est donc **pas attesté comme créé** à partir de cette seule capture.
- Les environnements préexistants repérés précédemment sont **`scaleway-registry-publish`** (publication API historique) et **`github-pages`** ; **ne jamais les modifier ni les supprimer** pour cette recette.
- **Prochaine action précise :** faire cliquer l'utilisateur sur le bouton vert **`Configure environment`**. La création de cet environnement GitHub **n'est pas** une publication dans Scaleway et ne déploie pas l'API ; ensuite demander une capture des **options de protection** de cet environnement.
- **À vérifier dans le nouvel environnement, avant toute publication :** restriction des branches de déploiement à **`feature/22-protection-galerie`** ; mécanisme de revue humaine / Required reviewers si disponible pour ce dépôt et ce plan ; restrictions de tags ; secret d'environnement distinct **`SCW_BACKUP_TEST_REGISTRY_SECRET_KEY`** seulement après audit d'une identité de publication Container Registry limitée aux droits nécessaires. Si « Required reviewers » n'est pas disponible, le noter explicitement et choisir une alternative prudente avant de publier.
- **Ne pas coller les secrets S3** `og-mariage-backup-access-key-id` ni `og-mariage-backup-secret-access-key` dans GitHub : ils existent uniquement dans Scaleway Secret Manager pour l'exécution du **Job**, pas la publication Docker. Aucune valeur secrète ne doit apparaître dans les captures ou le suivi.

### Résultats techniques déjà acquis — ne pas recommencer

- **PR #23** (branche `feature/22-protection-galerie`) : sauvegarde progressive dans second bucket via Job, contrôle SHA-256/version, reprise, retrait par reçu propriétaire, galerie ouverte à 08:00, publication de toutes les photos `ready` à 09:00 malgré un incident de sauvegarde. **PR encore ouverte et non fusionnée lors du dernier contrôle**.
- Rapport Codex final « Image Docker de recette prête » : [run GitHub Actions #49150701742](https://github.com/JackA08/photos-mariage/actions/runs/49150701742) **verify réussi**, **publish-backup ignoré**. 35 tests réussis, **18 tests SQL ignorés**, image Linux/amd64 Node 22, démarrage `node src/archive.js`, modules `archive.js`, `backup-store.js`, migration `009_s3_backup.sql` présents. Révision du backend figée `79e32ea`. **Une construction GitHub réussie n'implique pas que l'image soit poussée dans Scaleway**.
- Workflow manuel de branche PR #23 `.github/workflows/registry-manual.yml` : **`workflow_dispatch` uniquement**, cases `publish` décochée par défaut, confirmation de publication distincte, tag figé `rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-backup-test:pr23-79e32ea`. **Aucun publish autorisé à ce stade.** Le workflow a été adapté à l'emplacement du workflow API historique : **avant une future fusion de la PR, prévenir l'écrasement du workflow de production** en séparant les chemins.
- **Image production à préserver** : `rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-api`, conteneur `og-mariage-backend` Ready, CPU 500 mVCPU, mémoire 1024 Mo, port 3000, max 3 instances, timeout 300 s. Le worker distinct `og-mariage-photo-worker` doit aussi rester inchangé.
- **Bucket de sauvegarde définitif** `og-mariage-backup-2026` : déjà créé, privé, versionnement activé, policy `og-mariage-backup-policy` enregistrée et revue ; IAM `og-mariage-backup` avec politique `og-mariage-backup-access` ; deux secrets Scaleway Secret Manager créés et confirmés par capture (1 version chacun, sans TTL). **Accès S3 refusés/acceptés non testés réellement** et **aucune copie physique secondaire démontrée**. Object Lock délibérément **désactivé** pendant les tests.
- **Décision utilisateur :** Object Lock **COMPLIANCE 30 jours approuvé** pour les photos du mariage. Ne l'activer **qu'après purge** de toutes les photos et versions de tests des deux buckets définitifs et des lignes SQL de tests ; aucune photo fictive ne doit être verrouillée pendant 30 jours dans le bucket définitif.
- **Fenêtre d'envoi :** fin validée **dimanche 03/01/2027 à 20:00 Europe/Paris** ; sauvegarde/traitement peuvent continuer après cette limite pour rattraper les files d'attente. Galerie ouverte **01/01 à 08:00**, seules les photos `ready` sauvegardées entre 08:00 et 09:00, toutes les `ready` à partir de 09:00.
- **Coût Scaleway** : dernier relevé détaillé **0,89 € HT**, indicatif **1,07 € TTC** (TVA 20 %), *somme des lignes affichées*, pas facture définitive ; poste dominant SQL 0,80 € HT. Budget cible **20 € TTC tests inclus**. Vérifier la période comptable.
- **Automatisation existante :** rappel **30/12/2026 à 18:00** pour modifier CRON du worker de dérivés de `0 3 1 * *` à `*/5 * * * *`. Ne pas confondre avec la future cadence du Job de sauvegarde.

### Séquence restante après création de l'environnement GitHub

1. Vérifier les restrictions de branche et revue humaine de `scaleway-backup-test`.
2. Auditer / préparer une **identité distincte de publication Container Registry** et ajouter son secret **d'environnement** `SCW_BACKUP_TEST_REGISTRY_SECRET_KEY`, sans le transmettre au chat. Vérifier les permissions effectives ; pas de réutilisation des clés S3 du Job.
3. **Après nouvel accord explicite**, exécuter manuellement le workflow de publication sur `feature/22-protection-galerie` et vérifier que l'image de recette apparaît avec un nouveau digest dans Scaleway, sans remplacement d'image production.
4. Mettre en place une **recette isolée** : base SQL distincte, migration 009 sur cette base uniquement, Serverless Job de test sans trigger automatique, secrets injectés depuis Scaleway, photos synthétiques, vérification CopyObject, SHA-256, versions, retries, refus S3, restauration, règles de publication 08:00/09:00 et coûts réels.
5. Nettoyer les photos/versions et tables SQL de test avant le mariage ; obtenir accord distinct pour migration, fusion/déploiement et activation définitive de Compliance 30 jours. Aucune étape de production n'est autorisée par la seule création d'un environnement GitHub.

**Consigne permanente de l'utilisateur :** tenir ce fichier à jour automatiquement après chaque jalon, sans demander d'autorisation pour l'écriture documentaire ; **mais aucune fusion, publication, création de ressource payante, migration, suppression, ni déploiement sans accord spécifique**. Toujours préciser « confirmé par capture », « déclaré par Codex », « testé localement » ou « vérifié sur Scaleway réel ».


## 60. Journal — Environnement GitHub scaleway-backup-test créé, protections à configurer (13/12/2026)

**Source : capture utilisateur GitHub Settings → Environments → Configure scaleway-backup-test, reçue après création de l'environnement.**

- **Environnement GitHub `scaleway-backup-test` désormais créé**, page « Configure scaleway-backup-test » ouverte.
- Dans « Deployment protection rules », **Required reviewers** décoché, **Wait timer** décoché ; **Allow administrators to bypass configured protection rules** coché. Bouton « Save protection rules » visible.
- Dans « Deployment branches and tags », menu **No restriction** : aucune limitation de branche actuellement enregistrée.
- Dans « Environment secrets », message **This environment has no secrets** ; le secret de registre `SCW_BACKUP_TEST_REGISTRY_SECRET_KEY` n'existe pas encore dans cet environnement (et le statut de tout éventuel secret repository/organization reste à contrôler).
- Dans « Environment variables », message **This environment has no variables**.
- **Prochaine action en interface :** cocher **Required reviewers** et examiner les utilisateurs/équipes sélectionnables **sans enregistrer immédiatement**. Vérifier si une revue indépendante est réalisable : l'auteur d'un déploiement ne peut pas forcément approuver sa propre exécution, selon les paramètres GitHub et le compte. Ne pas présumer que l'administrateur peut approuver lui-même. Examiner ensuite la désactivation du contournement administrateur et la restriction à `feature/22-protection-galerie`, puis enregistrer les règles validées.
- **Important :** le nom de l'environnement existe, **pas encore ses protections ni son secret**. Ne pas lancer le workflow avec `publish=true` ni créer de clé GitHub/Scaleway supplémentaire avant revue des permissions de publication.
- **Protéger l'API en service :** ne pas modifier `scaleway-registry-publish`, `github-pages`, les tags existants ou le conteneur `og-mariage-backend`.

## 61. Journal — Required reviewers activé dans le formulaire GitHub recette (13/12/2026)

**Source : capture GitHub `Settings → Environments → scaleway-backup-test → Deployment protection rules`.**

- **Required reviewers** a été **coché dans le formulaire** ; la liste `Search for people or teams...` est encore vide sur la capture. **Aucun approbateur n'est confirmé comme sélectionné ni règle enregistrée à cet instant.**
- L'option **Prevent self-review** est actuellement **décochée**, ce qui pourrait permettre au seul utilisateur de lancer et d'approuver son propre workflow selon les règles de GitHub. Si une validation réellement indépendante est exigée, il faudra un deuxième approbateur et cocher cette case ; ne pas présenter l'auto-approbation comme une séparation des tâches.
- **Wait timer** apparaît décoché. L'option « Allow administrators to bypass configured protection rules » était cochée sur l'écran précédent, son état actuel n'étant pas visible entièrement sur cette nouvelle capture.
- **Étape suivante :** rechercher et sélectionner le compte GitHub `JackA08` comme reviewer si l'utilisateur gère seul la publication, vérifier qu'il apparaît dans la sélection ; puis examiner la case de contournement administrateur et la restriction aux seuls déploiements de la branche `feature/22-protection-galerie`, avant de sauvegarder.
- **Aucun secret GitHub ajouté et aucune image publiée à ce stade.** La protection doit être effectivement enregistrée et vérifiée avant tout lancement de `publish=true`.

## 62. Journal — Reviewer JackA08 sélectionné avant sauvegarde des règles GitHub (13/12/2026)

**Source : capture GitHub Settings → Environments → Configure `scaleway-backup-test`, fournie par l'utilisateur.**

- **Required reviewers** coché et **`JackA08` sélectionné comme reviewer**. La zone « Add up to 5 more reviewers » montre qu'un reviewer est ajouté.
- **Prevent self-review** décoché : l'utilisateur peut potentiellement approuver un workflow qu'il a lancé, sous réserve des règles GitHub applicables. **Ce n'est pas une approbation indépendante**.
- **Wait timer** décoché.
- **Allow administrators to bypass configured protection rules** coché sur la capture : recommandation de le **décocher** pour éviter le contournement des règles, puis cliquer **Save protection rules**.
- **Deployment branches and tags : No restriction** ; la branche **`feature/22-protection-galerie`** n'est donc pas encore la seule autorisée. Configurer ensuite la restriction à cette branche exacte.
- **Environment secrets : aucun**, **Environment variables : aucune** ; aucun secret de publication `SCW_BACKUP_TEST_REGISTRY_SECRET_KEY` n'a encore été ajouté.
- **Statut important :** les choix sont **visibles dans le formulaire, pas encore confirmés comme enregistrés** par une capture après sauvegarde. Aucun workflow de publication lancé, aucune image poussée vers Container Registry, aucun changement de l'API/worker en production.
- **Étape précise pour reprendre :** décocher l'option de contournement administrateur, conserver Required reviewers / JackA08 et Prevent self-review décoché, enregistrer les règles. Ensuite examiner « Deployment branches and tags » et limiter la branche avant toute configuration d'identifiants ou publication.

## 63. Journal — Protection reviewers de l'environnement GitHub enregistrée (13/12/2026)

**Source : confirmation explicite de l'utilisateur « c'est bon c'est enregistré » après la consigne de sauvegarder les Deployment protection rules de `scaleway-backup-test`.**

- **Enregistrement déclaré effectué** des règles de protection de l'environnement GitHub `scaleway-backup-test`. Dernière configuration montrée avant sauvegarde : Required reviewers activé, reviewer `JackA08`, Prevent self-review décoché, Wait timer décoché. L'utilisateur avait été guidé pour **désactiver « Allow administrators to bypass configured protection rules »** avant de cliquer Save protection rules ; ce dernier état n'est **pas recontrôlé par capture après enregistrement**, donc à vérifier dans la console si besoin.
- **Aucune protection de branche encore confirmée** ; le dernier écran affichait « Deployment branches and tags: No restriction ». Les secrets et variables d'environnement étaient vides.
- **Étape exacte suivante :** sur la même page, ouvrir **Deployment branches and tags → No restriction**, sélectionner l'option permettant de restreindre à une branche choisie (`Selected branches and tags` le cas échéant), puis ajouter **`feature/22-protection-galerie`** comme seule branche autorisée. Vérifier la configuration enregistrée avant de créer le secret de registre.
- Le workflow `.github/workflows/registry-manual.yml` attend l'environnement `scaleway-backup-test` et doit exclusivement publier l'image `og-mariage-backup-test:pr23-79e32ea` après validation distincte. **Ne pas déclencher `publish`, ne pas ajouter de secret S3 à GitHub, ne pas toucher à l'environnement historique `scaleway-registry-publish`.**

## 64. Journal — Règle de branche GitHub de recette saisie, avant validation (13/12/2026)

**Source : capture GitHub `Environments → Configure scaleway-backup-test → Add deployment branch or tag rule` fournie par l'utilisateur.**

- Le menu **Deployment branches and tags** affiche désormais **Selected branches and tags** en arrière-plan.
- Dans la fenêtre d'ajout, **Ref type = Branch**, **Name pattern = `feature/22-protection-galerie`** (correspondance exacte, sans wildcard). Le bouton vert **Add rule** est visible.
- **La capture ne démontre pas encore l'ajout effectif** : la fenêtre est toujours ouverte. L'utilisateur doit cliquer sur **Add rule**, puis vérifier dans la page que cette branche apparaît dans les règles et qu'aucune autre branche ni tag n'est autorisé.
- **Statut des protections enregistré précédemment sur déclaration de l'utilisateur :** reviewer `JackA08`, Required reviewers actif, Prevent self-review décoché ; l'option d'interdiction du contournement administrateur devra être confirmée sur la page après sauvegarde si nécessaire.
- **État des secrets de l'environnement :** aucun secret de publication encore enregistré. Ne pas réutiliser les identifiants S3 du Job. La publication OCI `og-mariage-backup-test:pr23-79e32ea` demeure interdite avant vérification des permissions et accord distinct.
- **Point de reprise suivant :** obtenir la capture de la règle créée, puis préparer la clé de registre destinée au secret GitHub d'environnement `SCW_BACKUP_TEST_REGISTRY_SECRET_KEY`. Ne pas modifier `main`, l'API/worker de production ou `scaleway-registry-publish`.

## 65. Journal — Restriction de branche de l'environnement GitHub recette confirmée (13/12/2026)

**Source : confirmation utilisateur « c'est bon ça apparait bien » après clic sur « Add rule » dans l'environnement GitHub `scaleway-backup-test`.**

- **Règle déclarée enregistrée et visible** dans « Deployment branches and tags » : **Ref type = Branch**, motif exact **`feature/22-protection-galerie`**, mode **Selected branches and tags**. La restriction est confirmée verbalement par l'utilisateur ; aucune capture post-ajout n'a encore été reçue. Aucune autre branche ou règle de tag n'était prévue.
- Les règles de revue humaine avaient été enregistrées auparavant selon confirmation utilisateur : reviewer **`JackA08`**, Required reviewers coché, Prevent self-review décoché. L'option « Allow administrators to bypass configured protection rules » devait être décochée, mais **son état enregistré n'a pas été confirmé par capture**. Ne pas annoncer une revue indépendante : l'auteur peut approuver lui-même si cette option est permise.
- **Aucun secret GitHub d'environnement ni publication d'image n'a encore été attesté.** Le workflow Codex de `feature/22-protection-galerie` attend `SCW_BACKUP_TEST_REGISTRY_SECRET_KEY` et doit publier exclusivement `rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-backup-test:pr23-79e32ea` après nouvelle autorisation.
- **Prochaine action en lecture seule :** auditer dans Scaleway IAM l'application existante `og-mariage-github`, en particulier ses politiques, scopes et permission sets Container Registry, puis déterminer si une identité de publication isolée est nécessaire. Ne pas réutiliser les secrets S3 (`og-mariage-backup-access-key-id`, `og-mariage-backup-secret-access-key`) pour la publication Docker. Éviter de créer des clés nouvelles ou de réutiliser celles de production sans analyser la portée.
- **Les deux services de production doivent demeurer inchangés :** conteneur `og-mariage-backend` et Job `og-mariage-photo-worker`. Aucun SQL 009 exécuté, aucun Object Lock activé, aucune image de recette publiée.

## 66. Journal — Identité IAM de publication GitHub inspectée (13/12/2026)

**Source : capture Scaleway IAM > Applications > `og-mariage-github` > Groups & Policies, communiquée par l'utilisateur.**

- Identité existante **`og-mariage-github`** ; aucun groupe visible dans la section Groups.
- Une seule politique affichée : **`og-mariage-registry-access`** (ID de politique non secret `8d873d64-ba1b-48bc-8df9-6590321b8f45`), avec **1 règle, 1 scope et 1 permission set**.
- Cette seule capture **ne montre pas le contenu du permission set ni la portée du scope**. Ne pas supposer que la politique autorise uniquement la publication d'images Docker ou qu'elle limite l'identité à l'image de recette ; la portée doit être examinée.
- **Prochaine action en lecture seule :** ouvrir `og-mariage-registry-access` et relever les valeurs exactes des sections Permission sets et Scope. Ne pas modifier la politique historique, ne pas consulter ni publier de clé secrète.
- **Contexte de reprise :** environnement GitHub `scaleway-backup-test` créé, reviewers et restriction à `feature/22-protection-galerie` enregistrés selon confirmations de l'utilisateur ; secret `SCW_BACKUP_TEST_REGISTRY_SECRET_KEY` non encore créé dans GitHub, publication Docker non effectuée.
- **Règle de sécurité :** aucune publication ou modification de `og-mariage-api`, de `og-mariage-backend` ou du worker `og-mariage-photo-worker` sans accord spécifique. L'image de recette envisagée reste `og-mariage-backup-test:pr23-79e32ea`.

## 67. Journal — Audit permission Registry FullAccess et limite d'isolation (13/12/2026)

**Source : capture Scaleway IAM, politique `og-mariage-registry-access` attachée à `og-mariage-github`; documentation officielle Scaleway [Permission sets](https://www.scaleway.com/en/docs/iam/policies-permissions/permission-sets/) (consultée le 13/12/2026).**

- **Permission set réellement présent : `ContainerRegistryFullAccess`**, **scope = `Mariage-311226`**, **No condition set**. L'identité existante peut créer/lire/modifier/supprimer des ressources Container Registry du projet ; elle **n'est pas limitée** à un seul tag ou à `og-mariage-backup-test`.
- **Point technique majeur :** le catalogue IAM Scaleway présente pour Container Registry essentiellement **`ContainerRegistryReadOnly`** et **`ContainerRegistryFullAccess`**. Une nouvelle application avec ce même `FullAccess` dans le même projet **ne réduit pas la portée des opérations Registry** : elle isole la clé du workflow historique, mais **ne garantit pas l'impossibilité d'effacer une image de production**. Ne pas promettre un compte « push-only » par simple création d'application sans vérifier un mécanisme de restriction réel.
- **Choix sûreté :** soit préparer un **Registry dans un projet de recette distinct** et y donner `ContainerRegistryFullAccess` exclusivement, ce qui nécessite de revoir par Codex la référence d'image actuellement figée dans le workflow avant publication ; soit accepter explicitement le risque résiduel d'une identité dédiée FullAccess au projet actuel, en s'appuyant sur le workflow à tag fixe, son refus d'écrasement et la revue humaine. **Le second choix ne constitue pas un cloisonnement IAM fort.**
- L'application historique `og-mariage-github` et son secret doivent rester intacts. **Aucune nouvelle clé ni publication lancée**. Étape suivante : choix de la stratégie de publication après avoir exposé la limitation, avant de créer `SCW_BACKUP_TEST_REGISTRY_SECRET_KEY`.

## 68. Décision utilisateur — Publication de recette dans le projet Scaleway actuel (13/12/2026)

**Source : réponse explicite utilisateur « 1 » au choix entre (1) identité Registry séparée dans le projet existant et (2) projet de recette distinct.**

### Arbitrage validé

- **Option 1 retenue : simplicité**, garder le projet Scaleway existant **`Mariage-311226`** et son registre privé **`og-mariage-registry`**, sans créer un autre projet.
- Préparer une **nouvelle application IAM dédiée à la publication du candidat Docker** distincte de `og-mariage-github` (historique de publication API) et de `og-mariage-backup` (exécution du Job S3). **Nom proposé**, à confirmer sur le formulaire : `og-mariage-registry-backup-test`.
- **Risque accepté en connaissance du choix :** si la permission Registry disponible est `ContainerRegistryFullAccess` au scope du projet `Mariage-311226`, la clé peut techniquement administrer **toutes les images du registre du projet**, pas uniquement `og-mariage-backup-test`. Une nouvelle identité sépare les identifiants/leur révocation, mais **ne crée pas une permission push-only ni un cloisonnement des images au sein du projet**.
- Mesures compensatoires requises : clé dédiée et révocable, secret d'environnement GitHub **`SCW_BACKUP_TEST_REGISTRY_SECRET_KEY`**, environnement `scaleway-backup-test` limité à `feature/22-protection-galerie` avec revue humaine, workflow `workflow_dispatch` et valeurs figées pour l'image `rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-backup-test:pr23-79e32ea`, refus des tags préexistants, aucune commande de déploiement, et revue des automatisations externes. Prévoir révocation de la clé dédiée après recette.
- **Ne pas réutiliser** le secret Registry historique de GitHub, ni les identifiants Object Storage de `og-mariage-backup`. Ne pas supprimer ni modifier `og-mariage-api`, le conteneur `og-mariage-backend`, le photo-worker, ou les environnements historiques GitHub.
- **Prochaine action de l'utilisateur :** ouvrir Scaleway IAM → Applications → **Create application**, préparer l'identité distincte sans lui attribuer de droits avant vérification. Cela **n'autorise pas encore à lancer une publication** : le premier push Docker de recette doit recevoir un accord explicite séparé.
- **État technique inchangé :** Codex a construit l'image en GitHub Actions (35 tests réussis, 18 SQL ignorés) mais le candidat n'est pas publié. Migration `009` et Job de sauvegarde non déployés, Object Lock Compliance 30 jours différé après purge complète des tests.

## 69. Proposition utilisateur — Déploiement PR23 en production avec retour arrière préparé (13/12/2026)

**Source : question de l'utilisateur : « si on fusionne et que ça marche pas on pourra revenir à la version précédente ? Au pire on sécurise la version en cours en sauvegardant tout, on déploie la PR 23, on test. Si ça ne marche pas, on revient à la version en cours ».**

- **Nouvelle stratégie proposée par l'utilisateur, non encore exécutée ni autorisation inconditionnelle de fusion :** simplifier le parcours, sans deuxième projet Scaleway de recette ; conserver un état restaurable du système actuel, fusionner/déployer la PR #23, faire une recette sur l'infrastructure actuelle, et **redéployer l'ancienne version si nécessaire**.
- **Réponse technique :** le rollback de code Git, du site statique et de l'image API/worker est envisageable si les commits, images/tags/digests, secrets, variables et paramètres sont conservés. **Scaleway Serverless Containers n'offre pas de rollback automatique** : il faut redéployer l'ancienne image manuellement. Documentation : https://www.scaleway.com/en/docs/serverless-containers/reference-content/containers-limitations/ ; GitHub revert PR : https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/reverting-a-pull-request/ .
- **Attention majeure SQL/données :** revenir à l'ancienne image **ne remet pas PostgreSQL dans son état initial**. Avant migration 009, vérifier qu'elle est strictement additive, qu'un ancien backend peut fonctionner avec ces tables supplémentaires, et tester le chemin inverse. Faire une sauvegarde SQL restituable ; ne **jamais** écraser la base avec un snapshot antérieur après réception de nouvelles photos sans préserver leurs lignes et objets S3.
- **Blocage avant fusion :** Codex a indiqué que la PR #23 modifie le workflow GitHub manuel `.github/workflows/registry-manual.yml` de publication de l'API ; rétablir/organiser le workflow historique de production avant merge pour ne pas casser les futures publications API.
- **Autre blocage de qualité :** 18 tests PostgreSQL ont été ignorés dans l'exécution Docker de recette ; exécuter des tests SQL dans une base de test contrôlée, sans appliquer la migration 009 aveuglément à la base actuelle. Vérifier également l'authentification S3 et la lecture/écriture/récupération réelles, les règles 08:00/09:00 et les retraits.
- **Protection des photos :** garder les originaux du bucket principal ; ne pas activer Object Lock Compliance 30 jours sur des photos de test ; maintenir la possibilité de nettoyage intégral avant le mariage. **Aucune suppression des photos en cas de rollback**.
- **Prochaine décision explicite à obtenir** : approbation par l'utilisateur du plan précis de mise en production après audit des risques et de la procédure de retour arrière. Ne pas traiter la question exploratoire comme ordre de fusionner/déployer.


## 70. Décision majeure — Environnement de tests jusqu'au 31/12, zéro conservation obligatoire avant le mariage (13/12/2026)

**Source : déclaration explicite de l'utilisateur, à considérer comme arbitrage prioritaire pour les futures décisions de déploiement et de rollback.**

### Phases du projet et valeur des données

**Avant le 31 décembre 2026 — Phase de tests/évolution**
- L'application O&G est **actuellement utilisée par seulement deux personnes** pour la tester, faire évoluer les fonctionnalités et valider les déploiements.
- **Aucune photo présente ou transmise pendant cette phase ne nécessite de conservation définitive.** La perte de l'intégralité des photos de test est **explicitement acceptable** pour l'utilisateur.
- **Conséquence importante :** ne pas imposer des sauvegardes/restaurations complexes de données de test comme prérequis automatique à tout déploiement. La priorité est de **pouvoir revenir rapidement à la dernière version fonctionnelle du code et de l'infrastructure** si une évolution casse l'application.
- Un déploiement défectueux qui entraîne une perte des photos de test **n'est pas un incident bloquant en lui-même**. Il faut en revanche préserver l'accès au code, les configurations essentielles, les identifiants et un chemin éprouvé de redéploiement de la dernière version fonctionnelle. Les clés/secrets ne doivent jamais être exposés dans GitHub.
- **Les suppressions de données doivent rester délibérées et contrôlées** : la tolérance à la perte autorise la stratégie technique mais ne constitue pas un ordre immédiat de supprimer des fichiers ou des tables sans avertissement ni validation spécifique.

**Avant ouverture du jour J — Préparation indispensable**
- **Objectif impératif : zéro photo de test dans les deux buckets définitifs** `og-mariage-photos` et `og-mariage-backup-2026`, **y compris toutes les versions S3, delete markers et multipart uploads de tests**, et zéro ligne de test dans PostgreSQL (`photos`, `upload_grants` et données techniques associées, à vérifier selon schéma).
- Vérifier les comptages réels et leur cohérence ; ne pas se contenter d'une liste « Files » vide dans la console (un bucket versionné peut conserver des versions cachées). Contrôler que les ressources et les Jobs ne recréent pas des données de test après la purge.
- Finaliser l'application, les permissions, le parcours d'envoi et le pipeline backup **avant le début réel des envois du mariage le 31/12/2026** ; faire les essais, préparer le rollback et figer la version finale.
- **Object Lock Compliance 30 jours** a été accepté pour les **vraies photos du mariage**, mais son activation dans le bucket définitif est différée **jusqu'après la purge complète des tests et avant les premiers envois réels**, avec vérification de la politique de rétention sans créer de photo de test verrouillée.

**À compter du 31 décembre 2026 — Exploitation réelle**
- **Le 31 décembre est le jour J.** L'application sera finalisée et **gelée** : l'utilisateur ne souhaite plus de changements ni de déploiements fonctionnels pendant l'événement et la collecte des photos, sauf éventuelle intervention d'urgence strictement nécessaire et explicitement validée.
- **Aucune perte de photo réelle n'est acceptable.** À partir des premiers envois des invités, la priorité devient la sécurité, l'intégrité, la rétention, la récupération et la disponibilité des originaux. Ne pas appliquer la tolérance à la perte des photos de tests aux photos du mariage.
- Les invités peuvent continuer à envoyer jusqu'au **03/01/2027 20:00 Europe/Paris** (décision distincte déjà actée), les Jobs pouvant continuer après cette heure pour terminer les opérations acceptées avant la clôture.
- Les règles d'ouverture de galerie prévues restent : **01/01/2027 08:00**, puis publication de toutes les photos `ready` non retirées à **09:00**, avec les contrôles de sauvegarde progressifs établis.

### Conséquences pour PR #23 et stratégie de déploiement

- **Stratégie de déploiement simplifiée désormais privilégiée :** jusqu'au jour J, autoriser des déploiements d'essai sur **l'infrastructure actuelle**, puisque les photos présentes sont jetables. Une infrastructure de recette Scaleway totalement doublée **n'est pas requise uniquement pour éviter la perte de données de tests**. Le nouveau Job peut être testé progressivement et désactivé si besoin ; prévoir des tests réels de copies/versions/permissions et un nettoyage final.
- **Condition essentielle de rollback :** noter le commit GitHub, le digest/tag immuable de l'ancienne image Docker de l'API/worker, les variables/configurations et le chemin pour remettre en service cette version. **Ne pas confondre rollback du code et restauration SQL**. Puisque les données tests sont jetables, une remise à zéro SQL est possible **si** elle est nécessaire et explicitement décidée.
- **PR #23 ne doit pas être fusionnée aveuglément** : vérifier les effets sur le workflow historique `registry-manual.yml`, les migrations SQL et leur ordre, l'exécution du Job. Les 18 tests PostgreSQL ignorés au dernier build doivent être traités par une étape de recette adaptée, mais l'objectif n'est plus d'exiger la sauvegarde intégrale des photos actuelles.
- **Aucun déploiement, merge, suppression, migration ou activation irréversible d'Object Lock n'est autorisé par cette simple décision de principe** : l'utilisateur a demandé de **consigner** les arbitrages, pas d'exécuter ces opérations immédiatement.
- **Ce point prime sur les anciennes recommandations excessivement conservatrices** imposant une copie/restitution de toutes les photos de test avant le 31/12. Seule la capacité de restaurer rapidement la **dernière version fonctionnelle de l'application** est indispensable pendant la phase de tests.


## 71. Point projet Kanban et nouvelle idée — export global des photos par l'administration (13/12/2026)

**Source : demande utilisateur d'un point projet en vue Kanban, avec fonctionnalités livrées, qualifiées, non qualifiées et autres jalons ; nouvelle idée d'administration « choisir la date de la galerie pour télécharger toutes les photos ».** Aucune demande d'implémentation dans cette instruction. **Codex vient de recevoir un prompt de préparation de PR #23 : sécuriser rollback du code, corriger la publication historique API, exécuter les tests SQL ignorés, revoir backup, fournir plan de déploiement et rollback ; pas d'action cloud ni de fusion autorisée.**

### Kanban consolidé — qualification et état réel

**LIVRÉ / utilisable sur l'infrastructure actuelle (preuve de tests utilisateur, sous réserve de recette finale multi-appareils)**
- PWA GitHub Pages et identité prénom/nom sur téléphone ; interface accueil, identification, ajout, suivi des envois, galerie et administration existante.
- Capture caméra, sélection multiple et envoi des originaux via API Scaleway et Object Storage primaire, reprise de file d'attente IndexedDB ; essais réels **90/90 envois réussis** en réseau mobile (plus 60 images de test traitées).
- Backend Node API sur Serverless Containers, SQL Serverless PostgreSQL (DBeaver) et stockage primaire avec dérivés et états `stored` → `ready`.
- Job de traitement d'images `og-mariage-photo-worker` exécuté manuellement et automatiquement ; trigger volontairement repoussé au cron mensuel `0 3 1 * *`, rappel le 30/12 à 18:00 pour `*/5 * * * *`.
- Galerie « Toutes les photos » / « Mes Photos », recherche, verrouillage d'ouverture et administration date/heure, ouverture immédiate : fonctions présentes dans parcours/CDC ; **recette exhaustive du comportement actuel sur Scaleway à reconfirmer**.
- Téléchargement individuel des photos de galerie prévu dans le parcours actuel, à vérifier sur appareils réels pour l'enregistrement effectif dans photothèque iOS/Android.
- Infrastructure prête pour backup : second bucket `og-mariage-backup-2026`, versioning actif, IAM `og-mariage-backup`, bucket policy et secrets Secret Manager. **Ces configurations ne signifient pas que la sauvegarde fonctionne déjà.**

**EN COURS DE DÉVELOPPEMENT / REVUE — PR NON FUSIONNÉES**
- **PR #23 ouverte (branche `feature/22-protection-galerie`, head observé `14896728e5baa00b4fb4ec60bc1e796ec253e357`)** : second Job de copies S3 vérifiées SHA-256/version, reprise, migration SQL 009 additive ; ouverture de galerie J+1 08:00/09:00 et contrôle à 07:00 ; retrait logique par navigateur détenteur du reçu et restauration admin. Code développé/testé localement **mais pas déployé** ; Codex travaille sur plan de rollback, tests PostgreSQL manquants et risque de remplacement du workflow `registry-manual.yml`. Build CI de l'image backup validé, publication Registry non exécutée.
- **PR #24 ouverte (head `9bebe28dbf461c23824ecb3f20cb46d7fcc3af99`)** : banc de charge local 10/25/50 invités, 100/250/500 envois réussis ; 337 refus temporaires HTTP 429 au palier 50 avec retries ; pas de recette Scaleway à 200 invités.
- Prototype branche `codex/og-share-five` : sélection/partage groupé d'environ cinq images ; aucune garantie de véritable enregistrement direct en photothèque iPhone ou Android ; ne pas présenter comme livrée.

**QUALIFIÉ À RÉALISER / VALIDER**
- Finaliser PR #23 après retour Codex ; préparer un point de rollback fiable sans obligation de restaurer les photos de test ; faire tests PostgreSQL, merger/déployer avec autorisation et tester le Job backup sur le projet Scaleway actuel.
- Déclenchement progressif de copie, reprise en échec, preuve d'intégrité et restauration d'originaux depuis le bucket secondaire ; vérification des permissions refusées à l'API.
- Règles galerie J+1 07:00 / 08:00 / 09:00, manuelle vs automatique ; fin d'acceptation uploads **03/01/2027 à 20:00**, backlog traité après.
- Retrait logique photo par navigateur possédant le reçu, restauration admin, et non-exposition via URLs déjà émises (TTL max 300 s prévu).
- Protection Object Lock Compliance 30 jours pour photos réelles seulement, **activation après purge des tests**, valider fonctionnement/prix.
- Recette appareils iPhone/Android pour HEIC/HEIF, images lourdes 48 MP, hors-ligne, affichage, recherche, téléchargement, et charge/performance réelle 200 invités sous budget.
- Téléchargement groupé de quelques **originaux** dans la photothèque native : demande/attente déjà évoquée, sans ZIP ; fonctionnalités et comportements iOS/Android à qualifier/valider avant engagement, actuellement prototype non validé.
- Nettoyage complet avant mariage : PostgreSQL (données de test), bucket principal, backup versionné (versions + delete markers + transferts incomplets), zéro photo de test prouvé ; puis mise en service finale et gel de l'app le 31/12.
- Récupération finale des originaux sur **deux supports indépendants** après le mariage ; ne pas détruire les ressources avant inventaire et vérification.
- Budget **20 € TTC tests inclus**, pas une garantie ; consommation antérieure photographiée ~**0,89 € HT** au relevé utilisateur, période/montants exacts à confirmer à chaque étape.

**IDÉES ÉVOQUÉES MAIS À QUALIFIER (ne pas les développer sans arbitrage)**
- **NOUVEAU : bouton dans l'espace d'administration permettant de définir/choisir une « date de galerie » pour télécharger TOUTES les photos**. Formulation exacte utilisateur : « la possibilité d'avoir un bouton dans mon espace administration qui permet de choisir la date de la galerie pour télécharger toutes les photos ». À clarifier ultérieurement : la « date » désigne-t-elle une date de téléchargement/planification de disponibilité de l'export, une sélection des photos prises/envoyées à une date donnée, ou la date d'ouverture de galerie existante ? **Ne pas confondre ni supposer**. À qualifier aussi : export des originaux en pleine qualité, format de livraison (ZIP, lots, synchronisation/export cloud), volume jusqu'à 20 000 photos, frais/limites navigateur/mobile, possibilité de déclencher plusieurs fois, droits admin, sécurisation et intégrité. **Cette préférence d'absence de ZIP relevée pour le téléchargement groupé côté invités n'est pas nécessairement applicable à cet export administratif** ; demander la préférence dédiée au moment de la qualification.
- Idées plus anciennes : albums/favoris (non arbitrés), éventuel traitement/retraitement des images rejetées, supports QR code et consignes invités (éléments opérationnels à préparer, pas nécessairement des fonctions logicielles). Ne pas les annoncer comme validées.
- La fonctionnalité de sélection de plusieurs photos à enregistrer directement dans la photothèque mobile **a déjà été demandée**, avec refus du ZIP sur ce parcours. La formulation est suffisamment claire sur l'objectif mais **la faisabilité/UX exacte reste à qualifier et tester**, notamment iOS.

### Consigne de reprise

- Protéger la distinction **« CE N'EST PAS LE JOUR J »** : 2 testeurs, photos actuelles jetables ; priorité au rollback de l'application, pas à la préservation des photos de test.
- **Ne pas confondre** « livré », « prêt dans une branche/PR », « infrastructure configurée » et « idée non spécifiée ».
- Aucune mise en production ni développement de la nouvelle idée admin engagé par cette demande de Kanban ; le seul changement est **la mise à jour autorisée du journal**.


## 72. Planning corrigé — RÉPÉTITION GÉNÉRALE IMPÉRATIVE LE 19/12/2026

**Décision explicite de l'utilisateur le 13/12/2026 : « revoit ton planning la répétition générale doit se faire le 19/12 ». Cette date PRÉVAUT sur le planning indicatif de la section 71 (24–29 décembre) qui est désormais obsolète pour la répétition générale.**

### Jalon fixé

- **SAMEDI 19 DÉCEMBRE 2026 : RÉPÉTITION GÉNÉRALE O&G**. Il ne faut plus la repousser aux 24–29 décembre.
- L'application reste en **phase de tests** le 19/12 : les photos d'essai ne sont pas à conserver ; consulter en priorité la section **« CE N'EST PAS LE JOUR J »**.

### Planning révisé, proposé autour du jalon ferme

| Dates | Travaux / livrables visés | Caractère |
| --- | --- | --- |
| 13–15/12 | Réponse de Codex sur la PR #23 : rollback, corrections du workflow Registry historique, tests PostgreSQL manquants, finalisation code, fusion et déploiement seulement après accord explicite. | Préparation urgente / objectif |
| 16–18/12 | Recette réelle : copie vers deuxième bucket, intégrité, reprise/restauration, ouverture de galerie et retrait, admin, smartphones, premiers essais de charge ; correction des blocages. | Objectif préalable à la répétition |
| **19/12** | **RÉPÉTITION GÉNÉRALE** du parcours de bout en bout avec plusieurs téléphones : identification, prises/sélections, uploads, reprise, dérivés, sauvegardes, consultation et ouverture de galerie, scénarios administrateur. Observer temps, erreurs, coût, et consigner résultats. | **Date imposée par l'utilisateur** |
| 20–23/12 | Corriger les défauts de la répétition, refaire les contrôles ciblés et sécuriser la réversibilité. | Correctifs |
| 24–29/12 | Stabilisation, contrôles et préparatifs invités (QR code/consignes), coût, seuils et monitoring ; éviter de grandes évolutions. | Préparation |
| 30/12 | Nettoyage complet des photos test PostgreSQL et deux buckets **y compris versions S3**, contrôle « zéro photo », activation Object Lock Compliance 30 jours **après** purge et seulement après validation, vérification config définitive ; reminder réactivation worker à 18 h. | Bascule sous validation |
| **31/12** | **JOUR J** : application figée, aucune perte de photo réelle acceptable. | Exploitation réelle |

**Cette répartition des travaux est une proposition de planning, pas un engagement d'achèvement ou une preuve de réussite.** Si une fonctionnalité indispensable ne peut pas être livrée avant le 19, **maintenir la répétition le 19** en indiquant explicitement les scénarios non testables et les blocages ; ne pas présenter le test partiel comme une recette complète.

### Priorité de validation le 19 décembre

Parcours idéal à tester :
1. Ouvrir la PWA depuis un iPhone et un Android, s'identifier.
2. Prendre/choisir plusieurs photos, en envoyer en réseau normal, provoquer une interruption puis reprendre.
3. Vérifier intégrité de l'original, métadonnées et états PostgreSQL ; exécuter le worker `og-mariage-photo-worker` pour produire les dérivés.
4. Si PR #23 déployée et Job créé avec accord, contrôler la copie dans `og-mariage-backup-2026`, sa version et son empreinte, et la restitution d'un original depuis la sauvegarde.
5. Contrôler que la galerie est verrouillée avant l'heure ; tester l'ouverture 08:00/09:00 par horloge de test contrôlée ou procédure non destructive appropriée, et les fonctions d'administration/retrait si déployées.
6. Relever les erreurs/latences et la consommation Scaleway ; documenter les tests réussis, non réalisables et échoués.

**Ne pas créer un deuxième projet de recette. Ne pas déclencher de merge, déploiement, migration, suppression ou changement Object Lock sur la seule base de ce planning.**


## 73. Codex termine la PR23 : fusionnable, rollback validé localement, préparation de la bascule (13/12/2026)

**Source : compte rendu final fourni par l'utilisateur de Codex + audit en lecture seule du dépôt GitHub par l'assistant le 13/12/2026.**

### Statut vérifié sur GitHub
- [PR #23](https://github.com/JackA08/photos-mariage/pull/23) : **ouverte, non fusionnée, `mergeable=true`**, cible `main`, HEAD exact **`64b912a19777db8b45f28394ee860a1e18685299`**. Codex dit avoir poussé trois commits exclusivement sur `feature/22-protection-galerie`.
- Guide exact [`docs/MISE-EN-SERVICE-23.md`](https://github.com/JackA08/photos-mariage/blob/feature/22-protection-galerie/docs/MISE-EN-SERVICE-23.md) disponible, ainsi que [`docs/IMAGE-RECETTE-PR23.md`](https://github.com/JackA08/photos-mariage/blob/feature/22-protection-galerie/docs/IMAGE-RECETTE-PR23.md).
- Le workflow historique **`.github/workflows/registry-manual.yml`** est retrouvé avec son entrée `workflow_dispatch` et publication `og-mariage-api`, environnement `scaleway-registry-publish`. Le nouveau workflow sauvegarde **`.github/workflows/backup-manual.yml`** est séparé sur la branche PR23, avec tag cible **`og-mariage-backup-test:pr23-3861368`** (ANNULE le précédent tag `pr23-79e32ea` devenu obsolète).
- **Attention : aucun workflow run `pull_request` trouvé pour le nouveau HEAD dans le contrôle de l'outil** : les 110 tests réussis sont **déclarés par Codex** et documentés, pas indépendamment revérifiés dans GitHub Actions sur le HEAD.

### Résultats Codex rapportés
- PostgreSQL 16 **54/54**, PostgreSQL 18 **54/54** ; tests rollback PostgreSQL16 et 18 **1 chacun** : **110 tests au total**, sans échec, et plus aucun test SQL ignoré dans les suites SQL. Les vérifications de construction de l'image backup sans SQL restent distinctes, avec des tests SQL ignorés dans ce sous-processus de build mais couverts par les suites précédentes.
- Migration 008 puis 009 et compatibilité de l'ancienne API après ces migrations testées localement. Galerie Chromium sur quatre dimensions et reprise d'envois simulées.
- Récupération des références : frontend/main **`082b350f8575a525db91064a454ec145d38032b4`**, backend ancien commit **`04995f051414aa05154d6c4601cc4a9f2625312d`**, image API secours **`rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-api:04995f051414aa05154d6c4601cc4a9f2625312d-47884080807-1`**, digest annoncé **`sha256:77ce70430acd572933540519149baed4bef7952fbcac53364fff3016ec218aea`**. **Ne pas présumer que cette image est la révision actuellement active sur Scaleway : à contrôler dans la console avant fusion.**
- Image backup candidate **`rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-backup-test:pr23-3861368`**, backend révision **`3861368602f2dbf5430b4e3e412bfcee4d3ec65c`**, Docker build local réussi, **image NON publiée**.
- Aucune migration réelle, copie S3 réelle, IAM réel, restauration physique, Object Lock, merge, déploiement ou nettoyage final effectué.

### Nouveau point critique rollback
- **L'ancienne API ne connaît pas les retraits logiques de la PR23 : elle pourrait rendre de nouveau visibles des photos retirées**. **Avant tout redéploiement de l'ancienne API, verrouiller la galerie**, vérifier réponse 423, maintenir le verrou jusqu'à déploiement d'une version qui respecte les retraits, et tenir compte des URLs signées encore valides pendant leur TTL ~5min. Ne pas considérer le rollback comme une restauration fonctionnelle parfaite de la nouvelle galerie.
- Les migrations 008 et 009 sont additives et **n'ont pas besoin d'être annulées** pour redéployer l'ancienne API selon tests locaux.
- **Une fusion sur main peut mettre automatiquement GitHub Pages à jour**, contrairement à la publication Docker Scaleway (manuelle). Planifier une interruption des essais et vérifier les SW/cache sur iPhone/Android.

### Bascule envisagée (aucune action autorisée encore)
1. Confirmer dans Scaleway **l'image API réellement active** (tag intégral et digest vs image de secours) et **l'image/configuration du worker**; relever URL/variables techniques non secrètes et vérifier la disponibilité réelle des images.
2. Prévenir les deux testeurs, interrompre les uploads, verrouiller la galerie, tester readyz et noter les références, contrôle budgétaire.
3. **Après accord explicite seulement**, merger PR23 avec commit de fusion, surveiller GitHub Pages, publier manuellement l'image API et l'image backup depuis leurs workflows (à adapter les restrictions d'environnement pour `main`), appliquer SQL 008+009 puis remplacer l'image conteneur API, créer Job backup sans trigger.
4. Recetter réellement IAM, S3, empreintes/restauration, galerie et retrait ; si défaillance, suivre procédure de rollback (verrouillage d'abord, ancienne image, Git revert de la PR si nécessaire).
5. Avant le 19/12 : viser une **répétition générale** réaliste, photos jetables. Aucune activation Object Lock définitive avant le nettoyage complet du 30/12.

### Décisions fonctionnelles en suspens, NE PAS OUBLIER
- **Fin des sauvegardes** : Codex suggère **04/01/2027 12:00 Europe/Paris** avec prolongation si backlog. **Non validée comme coupure inconditionnelle** : les copies doivent continuer si des photos éligibles attendent encore.
- **Fermeture automatique des nouveaux envois** le **03/01/2027 à 20:00 Europe/Paris** est **décidée**, mais **Codex annonce que l'API actuelle ne l'applique pas automatiquement**. Il faut développer/valider cette règle AVANT le gel du 31/12. Distinguer nouveaux envois et confirmations/reprises d'envois acceptés avant l'échéance.
- Stratégie choisie « **CE N'EST PAS LE JOUR J** » : zéro conservation obligatoire des photos test, **pas** de deuxième projet de recette ; rollback de l'application prioritaire, nettoyage complet SQL+buckets avant mariage ; protections irréversibles à activer après purge et accord distinct.
- La répétition générale est **fixée au samedi 19/12/2026**.

**Prochaine action recommandée à l'utilisateur :** ouvrir la console Scaleway > Serverless Containers > `og-mariage-backend` > Settings > Image et montrer le tag complet de l'image actuellement en exécution, SANS ouvrir ni divulguer de secrets. Aucune fusion avant cette vérification.

## 74. Capture Scaleway — image API actuellement configurée, tag tronqué à confirmer (13/12/2026)

**Source : capture utilisateur Scaleway Serverless Containers > `og-mariage-backend` > Settings > Image.**

- Source de l'image sélectionnée : **Scaleway Container Registry**. Champ image visible : `rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-api:04995f051414aa05154d6c4601cc4a9f2625312d-478840...`, **texte tronqué visuellement** à droite par la largeur du champ. Port 3000 confirmé.
- Le préfixe correspond à l'ancienne image de secours référencée par Codex, tag complet **attendu** `04995f051414aa05154d6c4601cc4a9f2625312d-47884080807-1` et digest antérieurement relevé dans Container Registry `sha256:77ce70430acd572933540519149baed4bef7952fbcac53364fff3016ec218aea`. **Ne pas affirmer l'identité exacte du tag à partir de cette seule capture**.
- **Prochaine action demandée** : utiliser le bouton **Copier** à droite du champ Image (pas `Edit`) puis coller le nom d'image complet dans le chat. Confirmer ensuite la disponibilité de cette image/digest dans Container Registry. **Aucune modification de configuration, fusion ou publication autorisée à ce stade.**

## 75. Confirmation exacte de l'image API Scaleway à conserver pour rollback (13/12/2026)

**Source : copie littérale du champ Image de Scaleway fournie par l'utilisateur après capture des Settings du conteneur `og-mariage-backend`.**

- **Tag complet configuré et confirmé :** `rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-api:04995f051414aa05154d6c4601cc4a9f2625312d-47884080807-1`.
- Correspond exactement à la référence API de secours identifiée par Codex dans `docs/MISE-EN-SERVICE-23.md`. **Digest connu antérieurement via registre :** `sha256:77ce70430acd572933540519149baed4bef7952fbcac53364fff3016ec218aea`. Sa disponibilité actuelle dans Registry et sa concordance exacte tag→digest sont **à revérifier avant bascule** ; une image configurée ne prouve pas qu'on puisse la retélécharger pour un rollback.
- Port 3000 confirmé par capture précédente. Ancienne image **à ne pas supprimer/purger**.
- **Prochaine action en lecture seule :** relever l'image, le tag et les paramètres (ressources, timeout, commande/arguments, secrets référencés, trigger et fuseau) du Job actuel `og-mariage-photo-worker`. Ne pas déployer, fusionner PR23, créer le Job de sauvegarde ni toucher aux configurations sans accord.

## 76. Capture Scaleway — image et dimensionnement du worker photo actuel (13/12/2026)

**Source : capture utilisateur Scaleway Serverless Jobs > `og-mariage-photo-worker` > Settings, haut de page.**

- Le Job de traitement d'images existant **`og-mariage-photo-worker`** utilise la même image que l'API de secours, tag **entièrement visible** sur la capture : `rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-api:04995f051414aa05154d6c4601cc4a9f2625312d-47884080807-1`.
- Ressources du Job : **1 120 mVCPU**, **2 048 MB RAM**.
- Onglet **Triggers (1)** visible, confirmant l'existence d'un déclencheur mais **ne prouvant pas la valeur de son CRON** ; la dernière valeur déclarée par l'utilisateur reste `0 3 1 * *` et doit être remise à `*/5 * * * *` le 30/12 à 18:00 selon le rappel déjà programmé.
- **Autres paramètres non visibles** : timeout, commande/arguments, variables et références de secrets, fuseau, rétention des logs et détails d'exécution. Ne jamais exposer les valeurs de secrets. L'utilisateur doit faire défiler la page Settings et envoyer une capture de timeout et commande/arguments (en masquant toute valeur sensible).
- **Attention** : le nom de l'image actuellement configurée est confirmé pour API et worker, mais la disponibilité de son tag et le digest correspondant dans Container Registry sont à revalider avant tout rollback. Le **Job de sauvegarde**, distinct, n'est pas encore créé. Ne pas modifier le Job de traitement actuel.
- **PR #23** reste ouverte/non fusionnée, et aucune migration SQL, publication ou déploiement n'a été exécuté à cette étape.

## 77. Capture Overview du worker : configuration complémentaire et historique de succès (13/12/2026)

**Source : capture Scaleway Serverless Jobs > `og-mariage-photo-worker` > **Overview** communiquée par l'utilisateur.**

- Job en région **PAR**, ressources **1 120 mVCPU**, **2 048 MB RAM**, **1 000 MB stockage éphémère**.
- Champ **Secret reference : 3/20** (nombre de références ; ni noms ni valeurs visibles, ne pas les demander).
- Historique « Job runs » visible avec **huit exécutions réussies** sur les dates 7, 9 et 13 décembre 2026 ; 13/12 à **18:19** durée ~**1 min 18 s**, et 13/12 à **18:40** durée ~**5 s**. Les heures de l'interface et leur fuseau exact doivent être interprétés avec prudence ; l'historique est une preuve d'exécution mais pas de tous les traitements possibles.
- Panneau **Monthly estimated cost** montre une **estimation 1,64 €** (Memory 0,43 €, mVCPU 1,21 €) pour des hypothèses affichées « Average active time = 1 hour/day » ; **n'est ni une facture ni la dépense réellement encourue**.
- Capture de l'onglet Overview, **pas** de la section basse de Settings demandée précédemment. La commande, les arguments et le timeout restent **inconnus** ; prochaine manipulation : Settings puis défiler pour les voir, sans aucune modification ni révélation de secrets.
- L'image exacte du Job a été confirmée en section 76 : `rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-api:04995f051414aa05154d6c4601cc4a9f2625312d-47884080807-1`.
- **Aucune opération de fusion/déploiement/migration/création de Job backup n'est autorisée par la capture.**

## 77. Confirmation utilisateur — image de secours toujours présente dans Container Registry (13/12/2026)

**Source : confirmation explicite utilisateur « oui c'est bon » après consigne de vérifier dans Scaleway Container Registry la présence du tag `og-mariage-api:04995f051414aa05154d6c4601cc4a9f2625312d-47884080807-1`.**

- L'utilisateur **confirme que le tag de l'ancienne image API est toujours visible dans le registre Scaleway** `og-mariage-registry`, image `og-mariage-api`. C'est aussi l'image actuellement configurée pour `og-mariage-backend` et le Job `og-mariage-photo-worker`, preuves aux sections 75–76.
- Digest précédemment relevé : `sha256:77ce70430acd572933540519149baed4bef7952fbcac53364fff3016ec218aea`. **Le nouveau contrôle ne comporte pas de capture de concordance tag/digest ni d'essai de redéploiement** ; ne pas inventer ce niveau de vérification. Interdire toute purge de l'image de secours avant la fin des tests.
- Statut PR #23 revérifié au même moment via GitHub : **`open`**, merged **`false`**, mergeable **`true`**, HEAD **`64b912a19777db8b45f28394ee860a1e18685299`**.
- **Prochaine étape recommandée avant fusion :** prendre une fenêtre sans essais des deux testeurs, verrouiller la galerie via administration et vérifier qu'elle est effectivement inaccessible, puis demander **un accord distinct de fusion**. Une fusion sur main peut déclencher une mise à jour automatique GitHub Pages ; publication Docker et migrations PostgreSQL restent manuelles. Les anciens retraits logiques ne sont pas respectés par l'API de secours ; en rollback la galerie doit rester verrouillée.
- Des paramètres additionnels worker (commande, arguments, timeout) ne figurent pas dans les captures ; ne pas bloquer indéfiniment pour ces champs si l'image de secours et les principales ressources sont connues, mais signaler explicitement l'incertitude. Ne pas modifier le Job de traitement actuel.
- **Aucune fusion ni aucun déploiement effectué à cette étape.**

## 78. Galerie verrouillée par l'administrateur avant fusion PR23 (13/12/2026)

**Source : déclaration de l'utilisateur « c'est bon c'est vérouillé » après ouverture du panneau admin `https://jacka08.github.io/photos-mariage/?admin=1` et demande de verrouillage.**

- **L'utilisateur confirme que la galerie O&G a été verrouillée dans l'administration** en préparation d'une possible fusion de PR23. Pas encore de test indépendant d'un accès public donnant HTTP 423 ; **ne pas inventer ce contrôle**. Le verrou de galerie n'empêche **pas automatiquement l'envoi de photos**. Les deux testeurs doivent interrompre leurs essais avant la fusion ; cela reste à confirmer.
- Dernier contrôle GitHub simultané : PR23 **`open`**, merged **`false`**, mergeable **`true`**, head **`64b912a19777db8b45f28394ee860a1e18685299`**.
- Références de secours : même image API et worker `rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-api:04995f051414aa05154d6c4601cc4a9f2625312d-47884080807-1` ; présence de tag Registry confirmée par utilisateur ; publication/déploiement non engagés.
- **Prochaine décision : demander séparément l'autorisation explicite de fusionner la PR23** après vérification des éventuels derniers contrôles. Attention : une fusion `main` peut déclencher automatiquement GitHub Pages et rendre l'interface incohérente avec l'ancienne API jusqu'au déploiement. **Ce verrouillage n'autorise pas à lui seul un merge**.
- Stratégie « CE N'EST PAS LE JOUR J » reste prioritaire : deux testeurs et photos jetables, retour arrière de la dernière version de code fonctionnelle exigé. Répétition générale samedi 19/12.


## 79. PR #23 FUSIONNÉE DANS MAIN — validation utilisateur, preuves et suite obligatoire (13/12/2026)

**ÉVÉNEMENT MAJEUR — Fusion explicitement autorisée par l'utilisateur : « oui vas y tu peux fusionner. S'il y a des tests que tu peux faire fait les. Indique moi les prochaines étapes à faire. Je vais devoir y aller, consigne l'ensemble des informations dans ton document. »**

### Opération GitHub exécutée, preuves vérifiées

- PR : **https://github.com/JackA08/photos-mariage/pull/23**, titre **« #22 — Sauvegarde S3 progressive, galerie à 8 h / 9 h et retrait par reçu »**.
- Avant fusion, GitHub API a confirmé **`state=open`**, **`merged=false`**, **`mergeable=true`**, base **`main`**, HEAD de branche **`64b912a19777db8b45f28394ee860a1e18685299`**. La fusion a été demandée avec **`merge_method=merge`** et **`expected_head_sha`** pour empêcher l'intégration inopinée d'un commit plus récent.
- Réponse GitHub **`merged=true`**, « Pull Request successfully merged », **SHA du commit de fusion `4d21be22385dd734312d3517d0be69ec01c0618d`**.
- Contrôle APRÈS fusion : PR23 **`state=closed`, `merged=true`, `merge_commit_sha=4d21be22385dd734312d3517d0be69ec01c0618d`**.
- Contrôle de présence sur **`main`** : les deux fichiers de workflow existent :
  - **`.github/workflows/registry-manual.yml`**, conservant l'entrée manuelle de publication de l'API historique.
  - **`.github/workflows/backup-manual.yml`**, publication distincte de l'image de sauvegarde.
- Contrôle GitHub Actions : pour **`push`** sur le SHA de fusion, `fetch_commit_workflow_runs` a retourné **0 exécution au moment du contrôle**. **Ne pas présenter ce résultat comme un test CI réussi, ni comme garantie qu'aucun workflow Pages ou autre run asynchrone n'arrivera ensuite.** Codex avait déclaré avoir exécuté localement 54/54 tests PostgreSQL16 et 54/54 PostgreSQL18, plus 2 tests de rollback (110 au total), et diverses vérifications Chromium/Docker, mais ces résultats **ne sont pas nouveaux tests exécutés par l'assistant suite au merge**.
- La fusion peut **redéployer automatiquement GitHub Pages**. **Le statut réel du déploiement Pages et la version servie aux deux téléphones restent à vérifier**. Un décalage entre interface `main` mise à jour et API Scaleway historique est possible ; **maintenir la galerie verrouillée et les essais suspendus** jusqu'à la bascule contrôlée.
- À la demande antérieure de l'utilisateur, la galerie a été verrouillée dans l'administration **selon sa confirmation**, sans vérification HTTP 423 indépendante. **L'arrêt des uploads par les deux testeurs n'a pas été confirmé** ; prévenir les testeurs avant nouvelles manipulations.

### INFRASTRUCTURE — AUCUN DÉPLOIEMENT SCALEWAY RÉALISÉ PAR CETTE FUSION

- **API `og-mariage-backend`** : dernière image CONFIGURÉE et copiée littéralement par l'utilisateur (non retestée à cet instant) `rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-api:04995f051414aa05154d6c4601cc4a9f2625312d-47884080807-1` ; digest précédemment relevé `sha256:77ce70430acd572933540519149baed4bef7952fbcac53364fff3016ec218aea`. L'utilisateur a confirmé que le tag est **toujours présent dans Container Registry**. **NE PAS LE SUPPRIMER** : c'est l'image de secours de l'API et du worker. La véritable capacité de re-déploiement n'a pas été testée.
- **Worker existant `og-mariage-photo-worker`** : même image que l'API, **1 120 mVCPU, 2 048 MB RAM, stockage temporaire 1 000 MB**, paramètres commande/timeout non visibles, trigger présent ; dernier CRON déclaré **`0 3 1 * *`**, rappel **30/12 à 18:00** pour `*/5 * * * *`. Ne pas modifier le worker lors de cette migration.
- **Job `og-mariage-backup` NON créé**, backup automatique **NON en service** ; bucket secondaire/versionné `og-mariage-backup-2026`, politique IAM/bucket et deux secrets Secret Manager préparés. Object Lock **NON activé** ; ne pas l'activer avant purge finale du 30/12.
- **PostgreSQL Scaleway** : migrations **008 et 009 NON exécutées** par l'assistant ni par la fusion, leur présence réelle en base reste à contrôler avant tout lancement. Tests locaux Codex ont validé compatibilité de l'ancienne API après 008+009 ; l'ancienne API **ignore les retraits logiques**, donc en retour arrière il faut **verrouiller la galerie AVANT le redéploiement et conserver le verrou** tant que les nouvelles fonctions sont nécessaires.
- **Images Docker nouvelles NON publiées** : API nouvelle à construire/publier manuellement, image backup attendue `rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-backup-test:pr23-3861368`, workflow backup avec confirmation `PUBLIER-RECETTE-3861368`. Ne pas réutiliser les anciens tags de build `pr23-79e32ea`.
- **Environnements GitHub** : `scaleway-backup-test` autorise jusque-là `feature/22-protection-galerie`, `scaleway-registry-publish` autorise jusque-là `develop-v2.1` (selon guide Codex). Les deux devront **autoriser explicitement `main`** pour publications manuelles post-fusion tout en conservant les reviewers. Secret `SCW_BACKUP_TEST_REGISTRY_SECRET_KEY` non attesté présent ; possibilité de publier dans le registre du projet actuel avec permission `ContainerRegistryFullAccess` étendue, risque accepté par utilisateur en sélectionnant option 1, **mais aucune nouvelle identité ou clé dédiée n'a été créée/confirmée**. Ne pas réutiliser les secrets S3 à cette fin.

### SUITE CONCRÈTE ET ORDRE RECOMMANDÉ — aucune de ces actions NON autorisées distinctement n'est engagée

1. **Contrôler le déploiement GitHub Pages** depuis Actions/Pages et vérifier que la galerie est bien verrouillée ; prévenir les deux testeurs de suspendre uploads et essais jusqu'à prochaine instruction. Sur la base historique, contrôler `/readyz` sans publier de secret.
2. **Préparer et approuver la publication MANUELLE des nouvelles images sur le registre actuel** depuis le nouveau `main`, après adaptation des restrictions GitHub Environments (branches/main et reviewers) et vérification des clés Registry, sans toucher à l'image de secours. Exécuter d'abord les workflows **`publish=false`** pour valider la fusion et les builds ; vérifier les sorties. Les publications **`publish=true`** attendent un accord distinct de l'utilisateur.
3. **Vérifier l'état réel du schéma PostgreSQL** et la connectivité TLS/session du SQL Serverless ; appliquer migrations 008 puis 009 **sur approbation explicite**, vérifier `schema_migrations`, tables backup et compatibilité ; l'ancienne API doit continuer à fonctionner.
4. **Déployer manuellement la nouvelle image API** dans `og-mariage-backend` en préservant les variables, ressources, endpoint, secrets. Contrôler `/readyz`, interface et galerie verrouillée, upload de test, worker, dérivés. Si problème, guide de rollback ci-dessous.
5. **Créer le Job backup séparé SANS TRIGGER**, avec `BACKUP_MODE=VERSIONED`, connexions SQL/S3 et secrets séparés, déploiement uniquement sur accord. Exécuter tests réels de copies/versions/SHA256/reprise, refus d'accès API, restauration de version précise ; aucune suppression ni Object Lock.
6. **Recetter la galerie** : protection par date 08/09, retrait par reçu, restauration admin, absence d'exposition et impact URLs signées ; conserver verrou tant qu'ancienne API ou bascule incomplète.
7. **Répétition générale IMPÉRATIVE le samedi 19 décembre 2026** sur plusieurs appareils avec photos jetables. Corriger ensuite, puis **30 décembre** purge complète test SQL + deux buckets y compris versions/markers, vérification à zéro, ensuite activation Compliance 30 jours et programmation séparée des Jobs après accord, avant les premiers vrais uploads du **31 décembre**.
8. **Ne pas oublier l'exigence fonctionnelle non codée** : fermeture automatique des nouveaux envois **le 03/01/2027 20:00 Europe/Paris** en conservant la finalisation des transferts acceptés avant l'échéance ; départ Job au-delà tant que backlog. Codex suggère **04/01/2027 12:00** comme cible de surveillance/arrêt conditionnel, **pas** de coupure forcée si backlog présent.

### Documents et règles de reprise
- [Procédure Codex déploiement, rollback, nettoyage](https://github.com/JackA08/photos-mariage/blob/main/docs/MISE-EN-SERVICE-23.md) — **maintenant dans `main`**.
- [Guide publication backup](https://github.com/JackA08/photos-mariage/blob/main/docs/IMAGE-RECETTE-PR23.md).
- [Guide Job sauvegarde](https://github.com/JackA08/photos-mariage/blob/main/docs/GUIDE-SAUVEGARDE-SCALEWAY.md).
- [Cahier des charges §10 dans main](https://github.com/JackA08/photos-mariage/blob/main/CAHIER_DES_CHARGES.md).
- **CE N'EST PAS LE JOUR J** : jusqu'au 30 décembre, deux testeurs, **photos jetables** ; l'objectif du rollback est la **dernière version fonctionnelle**, pas une restauration des photos. Le **31 décembre**, app figée et conservation de chaque photo réelle indispensable.
- **Interdictions permanentes** : aucune publication Docker, migration SQL, déploiement Scaleway, modification de secrets/droits, suppression, Object Lock, nouvelle ressource, activation de trigger sans approbation expresse. L'autorisation de fusion du 13 décembre **ne vaut pas** autorisation de ces étapes distinctes.


## 80. Autorisation autonome GitHub Pages, workflows et publications Docker — contrôles et limitations outils (13/12/2026)

**Instruction utilisateur explicite :** « tu ne peux pas faire cela tout seul ? 1. vérifier GitHub Pages ; 2. lancer les vérifications GitHub Actions sans publication ; 3. publier les deux images Docker dans le registre Scaleway, après vérification des autorisations GitHub et ton accord. Tu as mon accord si besoin ». **Accord accordé pour les trois actions dans leur ordre sûr**, pas pour déployer la nouvelle image sur Serverless Containers, appliquer une migration en prod, modifier le worker/Job, supprimer des données ou activer Object Lock.

### Contrôles effectués par l'assistant dans ce tour

1. **Lecture du dépôt `main` via connecteur GitHub :** les workflows `.github/workflows/registry-manual.yml` et `.github/workflows/backup-manual.yml` existent bien. Leur configuration a été inspectée en lecture seule. La sauvegarde a une garde `github.ref == refs/heads/main`, `publish` vaut `false` par défaut, confirmation de publication **`PUBLIER-RECETTE-3861368`**, environnement protégé **`scaleway-backup-test`**, secret requis **`SCW_BACKUP_TEST_REGISTRY_SECRET_KEY`**, image cible exacte `rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-backup-test:pr23-3861368`. Le workflow API garde l'environnement **`scaleway-registry-publish`**, secret **`SCW_REGISTRY_SECRET_KEY`**, confirmation **`PUBLISH-SCALEWAY`**, publication sous un tag unique `GITHUB_SHA-RUN_ID-RUN_ATTEMPT`. Rien n'écrase volontairement le tag de secours API.
2. **Contrôles GitHub Actions lecture seule sur le merge SHA `4d21be22385dd734312d3517d0be69ec01c0618d`** : aucune exécution `push` retournée par `fetch_commit_workflow_runs` et aucun `status` retourné par `get_commit_combined_status` à l'instant de consultation. **Cela ne vaut pas validation des tests sur main et ne démontre pas qu'aucun déploiement Pages n'a eu lieu.**
3. **Vérification publique de Pages tentée** depuis `web.run` vers `https://jacka08.github.io/photos-mariage/` et `?admin=1` : outil a répondu **« URL is not accessible via this tool »** ; une autre tentative HTTP depuis le conteneur a échoué sur résolution DNS. **Site et comportement du verrouillage non vérifiables par les accès disponibles**. **Ne pas prétendre avoir testé l'interface ni la réponse 423**. Cela n'établit pas que le site est en panne : c'est une limite des outils du tour.
4. **Recherche des actions GitHub disponibles** via `ALL_TOOLS` : connecteur `mcp__GitHub__` expose lecture de workflows/logs, consultation d'état, possibilité de relancer des jobs existants et fusion de PR, **mais aucune action de déclenchement d'un nouveau workflow `workflow_dispatch`**, aucune action de modification des règles GitHub Environments ou d'ajout de secret, aucun navigateur interactif. Les deux vérifications **`publish=false` n'ont donc pas été déclenchées**. La relance d'un ancien run au SHA précédent n'est pas une validation du commit fusionné et n'a pas été utilisée.
5. Les workflows de publication ont un prérequis connu : **autoriser `main` dans les deux environnements de publication** ; `scaleway-backup-test` n'autorisait que `feature/22-protection-galerie`, et `scaleway-registry-publish` autorisait antérieurement `develop-v2.1`. Le secret **`SCW_BACKUP_TEST_REGISTRY_SECRET_KEY` n'a jamais été confirmé créé** ; la création d'une application Registry dédiée a été envisagée puis remplacée par la décision utilisateur de ne pas complexifier, sans générer la clé. **Éviter de révéler ou réutiliser les clés Object Storage**. Le secret API historique pourrait exister mais son état n'a pas été recontrôlé.
6. **Aucune image Docker n'a été publiée**, aucune opération Scaleway, migration SQL, changement de secret, règles d'environnement ou ressources effectuée. **L'accord de l'utilisateur reste consigné**, mais une publication ne doit pas être tentée à l'aveugle sans vérification/approbation effective dans GitHub.

### Prochaine action humaine minimale et reprise

- GitHub Actions : lancer manuellement depuis `main` les deux workflows **en laissant `publish` décoché**, pour valider la version fusionnée (API: https://github.com/JackA08/photos-mariage/actions/workflows/registry-manual.yml ; backup: https://github.com/JackA08/photos-mariage/actions/workflows/backup-manual.yml). Fournir résultats et liens runs ; assistant peut relire les logs/actions via connecteur dès qu'un run est créé.
- Avant publication, adapter dans GitHub Settings → Environments les **branches autorisées** des environnements `scaleway-registry-publish` et `scaleway-backup-test` pour inclure explicitement `main`, garder reviewers. Vérifier la clé de registre destinée à l'image de sauvegarde (actuellement non attestée) sans afficher sa valeur. L'utilisateur a autorisé les publications mais celles-ci doivent être **strictement des images nouvelles**, et non un déploiement API/Job.
- Vérifier le statut GitHub Pages via UI GitHub → Actions/Pages et l'accès web avec navigateur/testeur ; garder galerie verrouillée et les deux testeurs sans upload jusqu'à validation de la bascule contrôlée.
- Si l'utilisateur souhaite une exécution entièrement assistée (clics et publication) plutôt que manuelle, **ChatGPT Work avec navigateur cloud/Computer Use** peut piloter les écrans sous contrôle utilisateur et approbations, mais les outils de cette conversation ne fournissent pas cet accès. Ne pas promettre pouvoir cliquer à la place du propriétaire dans ce chat.
- **Règle prioritaire « CE N'EST PAS LE JOUR J »** : les photos actuelles sont jetables, 19/12 répétition générale, dernier code opérationnel sauvegardé par image secours ; aucune modification des ressources en exploitation sans autorisation ciblée.

## 81. GitHub Actions — vérification API main lancée après fusion PR23 (13/12/2026)

**Source : capture utilisateur GitHub Actions montrant l'exécution manuelle du workflow `Prepare or publish registry image manually` sur la branche `main`, statut initial `Queued`.**

- L'utilisateur a lancé le workflow historique de vérification / publication de l'API sur **`main`** après fusion de PR23. La capture montre un événement **Manually run by JackA08**, statut **Queued**. La capture ne révèle pas les valeurs des inputs `publish` et `confirmation` ; l'instruction donnée était **`publish=false`** et confirmation vide. **Ne pas attester qu'aucune publication est possible depuis la seule capture** ; lire les jobs.
- Contrôle GitHub API Actions par `fetch_commit_workflow_runs`, event `workflow_dispatch` pour SHA de fusion `4d21be22385dd734312d3517d0be69ec01c0618d` : **run ID `49172477930`**, nom `Prepare or publish registry image manually`, statut **`in_progress`**, conclusion **`null`** au moment du contrôle. Page : https://github.com/JackA08/photos-mariage/actions/runs/49172477930 . **Ni succès ni échec confirmés**.
- L'assistant a demandé de lancer séparément le workflow `Verify or publish backup image manually` via https://github.com/JackA08/photos-mariage/actions/workflows/backup-manual.yml, branche **main**, **publish décoché**, confirmation vide. **Ce second lancement n'est pas encore confirmé**.
- **Aucune modification Scaleway ni publication d'image Docker confirmée** au moment du relevé. La procédure de fusion et rollback reste en section 79, l'accord de publication donné par l'utilisateur en section 80.
- **Prochaine action assistant :** contrôler `49172477930` (jobs verify Postgres16/18, job publish éventuel) puis contrôler le run de sauvegarde sur main ; n'accepter le passage aux publications qu'après réussite des deux vérifications et validation des restrictions/identifiants Registry.

## 82. Vérifications GitHub Actions main : API réussie, backup en cours (13/12/2026)

**Source : capture utilisateur du deuxième workflow manuel GitHub Actions sur `main`, statut initial `Queued`, et interrogation GitHub API Actions.**

- **API:** workflow `Prepare or publish registry image manually`, run **`49172477930`** : **`completed/success`**. Détails jobs : **`verify (16)=success`**, **`verify (18)=success`**, **`publish=skipped`**. Preuve : https://github.com/JackA08/photos-mariage/actions/runs/49172477930 . **Aucune image API publiée par ce run.**
- **Sauvegarde:** workflow `Backup PR23 · main · vérification locale`, run **`49172668966`**, trouvé via Github API avec statut **`in_progress`**, `conclusion=null`, job `verify=in_progress`. Preuve : https://github.com/JackA08/photos-mariage/actions/runs/49172668966 . Capture initiale : `Queued`. **Ne pas présumer du résultat final**, ni de la publication d'image.
- Les deux workflows ont été lancés par l'utilisateur sur la branche `main` après fusion PR #23 (`4d21be22385dd734312d3517d0be69ec01c0618d`). Les consignes étaient `publish=false` et confirmation vide. C'est confirmé pour l'API par `publish=skipped`. La conclusion backup reste à vérifier.
- **Étape suivante :** contrôler `49172668966` jusqu'à conclusion réelle et vérifier que `publish-backup=skipped`, puis envisager l'ajout de `main` dans les branches autorisées des environnements protégés `scaleway-registry-publish` et `scaleway-backup-test`, vérifier les secrets Registry (en particulier `SCW_BACKUP_TEST_REGISTRY_SECRET_KEY` non attesté présent) avant toute publication.
- L'utilisateur a explicitement autorisé la publication des deux images Docker **dans le registre existant** après contrôles ; cela ne comprend pas déploiement, exécution de migration PostgreSQL, création de Job, suppression, ni Object Lock. **Dernière image API/worker utilisée en exploitation et conservée :** `og-mariage-api:04995f051414aa05154d6c4601cc4a9f2625312d-47884080807-1`.

## 83. Les deux vérifications GitHub Actions main ont réussi, aucune publication Docker (13/12/2026)

**Source : second contrôle Github API des workflows du commit de fusion `4d21be22385dd734312d3517d0be69ec01c0618d`.**

- **API, run `49172477930` : `completed/success`** ; jobs `verify (16)=success`, `verify (18)=success`, `publish=skipped`. https://github.com/JackA08/photos-mariage/actions/runs/49172477930
- **Backup, run `49172668966` : `completed/success`** ; jobs `verify=success`, `publish-backup=skipped`. https://github.com/JackA08/photos-mariage/actions/runs/49172668966
- **Conclusion : les deux vérifications ont réussi sur `main`, aucune image Docker n'a été publiée pendant ces deux exécutions.** Cela valide les builds/tests embarqués dans les workflows, pas les permissions IAM réelles ni les sauvegardes S3 sur Scaleway.
- **Prochaines étapes préparatoires à la publication autorisée par l'utilisateur :** ouvrir GitHub Settings → Environments ; ajouter la branche exacte `main` aux branches autorisées de **`scaleway-registry-publish`** et **`scaleway-backup-test`** en conservant les reviewers/protections ; vérifier la présence du secret historique `SCW_REGISTRY_SECRET_KEY` et du secret dédié `SCW_BACKUP_TEST_REGISTRY_SECRET_KEY` (non attesté, une identité/clé Registry peut encore être nécessaire). Ne pas afficher les valeurs. **Important : permission ContainerRegistryFullAccess scoped projet partagée avec prod, sans isolation par image** ; ne pas toucher à l'image de secours.
- Avant `publish=true`, vérifier branche main, confirmations exactes `PUBLISH-SCALEWAY` pour API et `PUBLIER-RECETTE-3861368` pour backup, résultat de vérification, approbation d'environnement et absence d'écrasement de tag. Les images publiées ne sont pas automatiquement déployées.
- Aucun déploiement API, Job, migration SQL, suppression ni activation Object Lock réalisé.

## 84. Capture GitHub — environnement de publication API à sécuriser avant ajout main (13/12/2026)

**Source : capture utilisateur GitHub Settings → Environments → Configure `scaleway-registry-publish`.**

- **Deployment protection rules :** `Required reviewers` **non coché**, `Wait timer` **non coché**, `Allow administrators to bypass configured protection rules` **coché**. Contrairement à `scaleway-backup-test`, ce premier environnement ne requiert pas encore d'approbation humaine.
- **Deployment branches and tags :** `Selected branches and tags`, **1 branche autorisée `develop-v2.1`**, **0 tag**. **`main` n'est pas encore autorisée** pour la publication API.
- **Environment secrets :** **« This environment has no secrets »**. Cela **n'exclut pas** la présence d'un secret de niveau repository nommé `SCW_REGISTRY_SECRET_KEY`, que le workflow API attend ; il faudra vérifier son existence sans révéler sa valeur.
- **Environment variables :** aucune.
- **Action demandée à l'utilisateur :** cocher `Required reviewers` et choisir `JackA08`, conserver `Prevent self-review` décoché pour permettre son approbation si Github l'autorise, décocher `Allow administrators to bypass configured protection rules`, enregistrer `Save protection rules`. Puis ajouter la règle `main` sans supprimer `develop-v2.1`, mais **pas encore fait**.
- **Précondition :** les deux workflows de vérification sur `main` ont réussi (runs API `49172477930` et backup `49172668966`), leurs jobs de publication ont été `skipped`. **Aucune image publiée ni modification du runtime Scaleway**. L'utilisateur a autorisé les publications dans Registry, sans déploiement.

## 85. Approbation obligatoire configurée pour publication API — confirmation utilisateur (13/12/2026)

**Source : utilisateur « c'est fait » en réponse directe à la consigne de sécuriser l'environnement GitHub `scaleway-registry-publish`.**

- L'utilisateur déclare avoir **activé Required reviewers avec `JackA08` comme approbateur**, laissé `Prevent self-review` décoché, **décoché le contournement administrateur** et cliqué sur **Save protection rules**. **Confirmation déclarative, aucune capture post-sauvegarde reçue** ; revérifier dans la page avant la publication si nécessaire.
- Au contrôle précédent, le mode de branche était **Selected branches and tags**, avec uniquement `develop-v2.1` et aucun tag ; **`main` n'a pas encore été ajoutée**.
- **Prochaine action utilisateur :** dans GitHub Settings → Environments → `scaleway-registry-publish` → Deployment branches and tags → **Add deployment branch or tag rule** ; choisir `Branch`, saisir **`main`** (motif exact), **Add rule**. **Ne pas supprimer `develop-v2.1`**, ne pas ajouter de tags.
- Le workflow API GitHub Actions `49172477930` a été exécuté avec succès (verify PostgreSQL16 et 18 ; publish skipped) et celui de sauvegarde `49172668966` a été validé (verify success ; publish-backup skipped). **Aucune image publiée ni modification du runtime Scaleway**.
- Après l'ajout de main, vérifier la disponibilité du secret attendu `SCW_REGISTRY_SECRET_KEY` (peut être de niveau repo, bien qu'aucun secret propre à l'environnement ne soit présent). La seconde publication nécessite encore l'adaptation de `scaleway-backup-test` et le secret `SCW_BACKUP_TEST_REGISTRY_SECRET_KEY` non attesté.

## 86. Branche main autorisée pour publication API — confirmation utilisateur (13/12/2026)

**Source : réponse utilisateur « ok » à la consigne d'ajouter la règle de branche exacte `main` dans l'environnement GitHub `scaleway-registry-publish`.**

- **Confirmation déclarative** que `main` apparaît désormais comme branche autorisée pour cet environnement, en plus de `develop-v2.1` (sans retirer la branche existante). **Pas de capture après sauvegarde**, et aucune modification réalisée par l'assistant dans les réglages GitHub.
- Les protections Required reviewers / `JackA08`, contournement administrateur décoché, avaient été déclarées enregistrées à l'étape précédente, sans capture post-enregistrement.
- **Prochaine action recommandée :** ouvrir l'environnement `scaleway-backup-test`, où la branche `feature/22-protection-galerie` était autorisée, et y ajouter **`main`** comme nouvelle règle de branche sans retirer l'existante, conserver les protections. Ensuite inspecter la **présence des secrets GitHub** : `SCW_REGISTRY_SECRET_KEY` (API, peut être au niveau repository) et `SCW_BACKUP_TEST_REGISTRY_SECRET_KEY` (backup, possiblement absent). Ne pas afficher ni communiquer leurs valeurs.
- Les runs de vérification sont réussis : API `49172477930` (verify PG16/18 success, publish skipped), sauvegarde `49172668966` (verify success, publish-backup skipped). **Aucune image publiée dans le registre ni API/Job déployé.**

## 87. Branche main autorisée pour publication backup — confirmation utilisateur (13/12/2026)

**Source : réponse utilisateur « ok » à la consigne d'ajouter la règle de branche exacte `main` à l'environnement GitHub `scaleway-backup-test`.**

- L'utilisateur confirme avoir ajouté **`main`** aux branches autorisées de **`scaleway-backup-test`**, en conservant la branche `feature/22-protection-galerie`. Confirmation **déclarative sans capture post-ajout**, non vérifiée par API faute de commande GitHub Environments accessible.
- L'autre environnement **`scaleway-registry-publish`** autorise désormais `develop-v2.1` et `main` selon confirmations utilisateur. Les protections Required reviewers / approbateur `JackA08`, et contournement administrateur décoché ont été déclarés enregistrés ; pas de capture de contrôle ultérieure.
- GitHub Actions : deux runs de vérification sur `main` **réussis** (API `49172477930` avec verify PG16+PG18 success et publication skipped ; backup `49172668966` verify success et publication skipped). **Images Docker nouvelles pas encore publiées**, aucune migration SQL ni déploiement.
- **Prochaine étape : contrôler uniquement l'existence des SECRETS GitHub**, sans dévoiler leur valeur. Dans `Settings → Secrets and variables → Actions`, rechercher **`SCW_REGISTRY_SECRET_KEY`** dans Repository secrets (image API) et dans `scaleway-backup-test → Environment secrets` rechercher **`SCW_BACKUP_TEST_REGISTRY_SECRET_KEY`** (image backup). Les secrets Opaque de Scaleway Secret Manager pour S3 ne conviennent **pas** à la publication Registry et ne doivent pas être recopiés.
- Ne pas déclencher `publish=true` avant de vérifier la présence des secrets, les scopes du compte d'identité Registry et les protections d'environnement. L'utilisateur a autorisé les publications dans le registre existant, mais **pas** le remplacement du conteneur API actif ni la création du Job backup.

## 88. Secret GitHub Registry API présent — confirmation utilisateur (13/12/2026)

**Source : réponse explicite utilisateur « il apparait » à la demande de chercher `SCW_REGISTRY_SECRET_KEY` dans GitHub Settings → Secrets and variables → Actions → Repository secrets.**

- **Secret `SCW_REGISTRY_SECRET_KEY` présent au niveau Repository secrets**, selon confirmation utilisateur. **Valeur non consultée et non divulguée** ; sa validité réelle et ses droits Registry ne seront prouvés que lors d'une publication contrôlée.
- Rappels : les deux environnements `scaleway-registry-publish` et `scaleway-backup-test` autorisent `main` selon confirmations utilisateur, et les vérifications sur `main` ont réussi (API run `49172477930` ; backup run `49172668966` ; jobs de publication skipped).
- **Prochaine action :** consulter GitHub Settings → Environments → `scaleway-backup-test` → Environment secrets et vérifier uniquement l'EXISTENCE du secret **`SCW_BACKUP_TEST_REGISTRY_SECRET_KEY`**. Ce secret n'avait pas été créé au dernier point documenté. **Ne pas confondre avec les secrets S3 Scaleway Secret Manager** (`og-mariage-backup-access-key-id` et `og-mariage-backup-secret-access-key`) et ne pas afficher de clé. Si absent, préparer une identité/clé de publication Registry distincte avant publication du backup.
- **Aucune nouvelle image Docker publiée**, aucun changement de conteneur, migration SQL, Job ou Object Lock. Accord utilisateur de publication Registry déjà consigné section 80, mais publication soumise aux contrôles effectifs.

## 89. Secret Registry du workflow backup absent — identité dédiée à préparer (13/12/2026)

**Source : capture utilisateur GitHub Environments > `scaleway-backup-test` > Environment secrets.**

- Capture indique explicitement **« This environment has no secrets »** : aucun secret d'environnement enregistré pour `scaleway-backup-test`. Les variables d'environnement sont également vides. **Le workflow `backup-manual.yml` attend `SCW_BACKUP_TEST_REGISTRY_SECRET_KEY` ; aucune publication de l'image backup ne doit être lancée avant sa configuration.**
- L'autre secret GitHub `SCW_REGISTRY_SECRET_KEY`, destiné au workflow API historique, est **présent au niveau repository** selon confirmation utilisateur. Ne pas demander sa valeur ni la révéler. L'utilisateur a choisi de conserver le registre et le projet Scaleway existants (option 1), avec conscience que ContainerRegistryFullAccess au scope projet n'est pas isolé à une image.
- **Prochaine action demandée :** Scaleway IAM → Applications → Create application avec nom proposé `og-mariage-registry-backup-test`, description `Publication Docker sauvegarde O&G via GitHub Actions`, **sans attribuer de politique pour l'instant** ; envoyer capture de Groups & Policies. Prévoir ensuite une politique `ContainerRegistryFullAccess` restreinte au projet `Mariage-311226` (pas de permission granulaire push-only connue), générer une clé API distincte, et saisir la valeur **uniquement dans le formulaire GitHub du secret d'environnement**, jamais dans le chat ni dans le journal ; puis vérifier protections/review et effectuer la publication Docker autorisée.
- Distinguer strictement cette nouvelle identité Registry de `og-mariage-backup` utilisée par le futur Job de copie S3 et de `og-mariage-github` utilisée historiquement par la publication API.
- **Aucune nouvelle identité créée par l'assistant, aucun secret ajouté ni image Docker publiée** à cette étape. Les workflows de contrôle sont réussis sur main : API run `49172477930` (verify PG16/18 success ; publish skipped) et backup run `49172668966` (verify success ; publish-backup skipped). Ne pas toucher à l'image de secours de l'API/worker.


## 90. Publication de l’image de sauvegarde confirmée (13/12/2026)

Consolidation le 14/12/2026 à 00 h 14 Europe/Paris. Sources : captures Scaleway et GitHub, approbation déclarée par le propriétaire et [journaux de publication](https://github.com/JackA08/photos-mariage/actions/runs/49174830429/job/151273943907).

- Application dédiée `og-mariage-registry-backup-test` créée. Règle présentée : ContainerRegistryFullAccess sur Mariage-311226, périmètre partagé accepté en section 89. Secret SCW_BACKUP_TEST_REGISTRY_SECRET_KEY désormais présent dans scaleway-backup-test. Revue JackA08 requise, contournement administrateur désactivé, main autorisée et branche historique conservée.
- Exécution nº 2 sur main, commit `4d21be22385dd734312d3517d0be69ec01c0618d`. Vérification et publication réussies. Le 13/12 à 23 h 50 min 55 s Europe/Paris, Docker a confirmé `rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-backup-test:pr23-3861368`, empreinte `sha256:a61461f96b95b9f5d698aab357b2cb9d5345052154fb7216eb0d97a9d1a41afd`. Tag privé visible dans Scaleway. Conserver l’image API de secours et le worker existant. Ce workflow ne lance aucune copie de photos.

## 91. Préparation du Job et accès SQL (14/12/2026 à 00 h 14 Europe/Paris)

Sources : captures du formulaire, Secret Manager, PostgreSQL et politique IAM enregistrée, accord explicite du propriétaire sur la portée SQL.

- Le propriétaire rappelle la priorité de la section 70. Photos jetables jusqu’au 30/12 inclus. Utiliser les ressources existantes pour les essais autorisés, sans infrastructure parallèle pour conserver les essais. Garder la possibilité de revenir au code opérationnel. Répétition le 19/12, purge contrôlée sur accord le 30/12, puis vérification à zéro avant toute activation approuvée de Compliance 30 jours.
- Formulaire de og-mariage-backup-test à Paris en préparation uniquement. Cible : image section 90, 580 mVCPU, 1 024 Mo, stockage temporaire 1 000 Mo, 10 min, zéro relance, commande `node`, argument `src/archive.js`, sans déclencheur. Revérifier image et commande. Huit variables visibles, dont DATABASE_SSL=true, og-mariage-photos vers og-mariage-backup-2026 en VERSIONED. Dates de test et références de secrets à compléter.
- Politique og-mariage-backup-access : règle S3 conservée. Ajout confirmé de ServerlessSQLDatabaseDataReadWrite à og-mariage-backup sur Mariage-311226, sans condition. Risque accepté : toutes les bases Serverless SQL du projet sont potentiellement accessibles avec les clés de cette identité. En cas de problème, suspendre les essais et faire valider le retrait de la seule règle SQL.
- Base og-mariage-db PostgreSQL 18 disponible à Paris. Deux secrets S3 visibles, connexion SQL dédiée au Job non confirmée. Pour PGUSER utiliser l’ID de l’application IAM associée à la clé. Le propriétaire possède une entrée « API BACKUP STORAGE » à rapprocher localement de la clé section 43. Ne communiquer aucune valeur.
- Suite : vérifier la correspondance de la clé, préparer DATABASE_URL dans Secret Manager, contrôler TLS et schema_migrations en lecture seule. État de 008 et 009 inconnu. Accord distinct avant migration, création ou exécution du Job. Aucun test de copie ou de restauration confirmé. Surcoût TTC inconnu. Aucun changement de code ni de PR.
- Consigne réitérée par le propriétaire : mettre à jour ce journal à chaque décision importante selon la section 10.

## 92. Secret PostgreSQL du Job de sauvegarde (14/12/2026 à 00 h 20 Europe/Paris)

Le propriétaire confirme la création de `og-mariage-backup-db-url` après préparation du formulaire Secret Manager à Paris, chemin racine. La valeur reste confidentielle. La connexion à og-mariage-db, TLS et les droits effectifs restent à tester.

Prochaine étape dans le formulaire du Job sans déclencheur : associer les références suivantes comme variables d’environnement.

| Variable | Secret |
| --- | --- |
| DATABASE_URL | og-mariage-backup-db-url |
| BACKUP_ACCESS_KEY_ID | og-mariage-backup-access-key-id |
| BACKUP_SECRET_ACCESS_KEY | og-mariage-backup-secret-access-key |

Vérifier les dates et les migrations 008 et 009 avant exécution. En cas d’erreur de connexion, contrôler la référence et l’identité IAM sans exposer la valeur. Aucune création ni exécution du Job confirmée. Aucun changement de code ou de PR. Coût TTC supplémentaire inconnu.

## 93. Trois références de secrets dans le formulaire du Job (14/12/2026 à 00 h 24 Europe/Paris)

La capture du propriétaire montre le passage de 0 à 3 références sur 20, toutes en version 1 et de type Environment Variable. DATABASE_URL est lisible. Les noms S3 sont tronqués. Vérifier les trois associations de la section 92 au crayon, sans afficher les valeurs. La capture indique 0,03 € pour 10 000 appels, coût TTC réel inconnu.

Proposition pour les essais manuels selon backend/src/archive.js au commit 4d21be2 : début le 13/12/2026 à minuit et fin provisoire le 04/01/2027 à midi, heure de Paris. Ces bornes ne programment aucun lancement. Retirer BACKUP_START_AT avant le mariage et réévaluer la fin selon les copies restantes. Aucune validation des dates définitives, création ou exécution attestée. Contrôler TLS et migrations 008/009 avant exécution. Aucun changement de code ni de PR.

## 94. Marge après la répétition du 19 décembre (14/12/2026 à 00 h 26 Europe/Paris)

Le propriétaire propose de garder les 20, 21 et 22 décembre inclus pour corriger et retester si nécessaire. Pour ces essais, conserver le Job sans déclencheur et arrêter les lancements manuels après le 22. Cet arrêt repose sur le planning, sans blocage automatique.

Le [code de sauvegarde](https://github.com/JackA08/photos-mariage/blob/4d21be22385dd734312d3517d0be69ec01c0618d/backend/src/archive.js) rejette toute fin antérieure ou égale au 03/01/2027 à 20 h Paris. Conserver la proposition du 04/01 à midi pour BACKUP_END_AT. Avant le mariage, retirer BACKUP_START_AT de test et revoir la fin selon le rattrapage. Aucune modification Scaleway, exécution ou PR à cette étape. Coût TTC des essais éventuels inconnu.

## 95. Contrôle du formulaire avant création (14/12/2026 à 00 h 27 Europe/Paris)

Capture du propriétaire : Job og-mariage-backup-test à Paris, 1 024 Mo, dix variables dont les deux dates de test et trois références en version 1. Les champs Registry namespace, Image et Tag sont encore vides. Sélectionner og-mariage-registry puis og-mariage-backup-test et pr23-3861368. Vérifier ensuite dans Execution la commande node, l’argument src/archive.js et la limite de 10 minutes. Aucune création ni exécution confirmée. Maintenir les contrôles SQL avant lancement et les essais manuels sans déclencheur.

## 96. Image et commande du Job vérifiées (14/12/2026 à 00 h 28 Europe/Paris)

La capture du propriétaire confirme la sélection dans le formulaire de Paris de `og-mariage-registry/og-mariage-backup-test:pr23-3861368`, commande `node`, argument `src/archive.js`, durée maximale 10 minutes et mémoire 1 024 Mo. Le point signalé en section 95 est résolu. Vérifier la conservation des références et variables avant de créer uniquement la définition sans déclencheur ni lancement immédiat. Création non confirmée. Avant le premier essai, contrôler TLS et les migrations 008 et 009 en lecture seule. Aucune sauvegarde attestée. Coût TTC inconnu.

## 97. Job de sauvegarde créé sans déclencheur (14/12/2026 à 00 h 29 Europe/Paris)

La capture Overview du propriétaire confirme la création de `og-mariage-backup-test` à Paris le 14 décembre. Le Job affiche 560 mVCPU (correction des 580 indiqués en section 91), 1 024 Mo de mémoire, 1 000 Mo de stockage temporaire et trois références de secrets. Aucun déclencheur et aucune exécution. Le nom complet de l’image est tronqué sur cet écran, voir la sélection en section 96.

L’estimateur Scaleway affiche 0,82 € par mois pour une heure active par jour. Coût réel TTC inconnu. Garder le Job inactif pendant le contrôle en lecture seule de schema_migrations dans DBeaver sur og-mariage-db. Les migrations 008 et 009, la connexion TLS du Job et la copie des photos restent à vérifier. Aucune migration ni exécution autorisée par la seule création. Aucun changement de code ou de PR.

## 98. Reprise DBeaver pour un mois (14/12/2026 à 00 h 31 Europe/Paris)

Le propriétaire signale une perte de connexion après un accès d’une heure et demande un mois. Expiration de la clé à vérifier. Aucune nouvelle clé générée à ce stade. Le Job reste sans déclencheur et sans exécution connue.

### Mode opératoire pour la reprise

1. Dans DBeaver, clic droit sur la connexion existante → Modifier la connexion. Repérer le nom d’utilisateur (UUID). Dans Scaleway → IAM → API keys, vérifier l’expiration de la clé DBeaver et le principal associé. Si la clé reste valide, tester une reconnexion avant de la remplacer. Si le principal est inconnu ou partagé avec un service, vérifier son rôle avant de poursuivre.
2. Si la clé a expiré, générer une clé réservée à DBeaver pour le même principal SQL autorisé. Préférer une identité à droits limités. Description proposée `O&G DBeaver SQL 1 mois`, expiration **1 month**, Object Storage **No**. Vérifier la date affichée. La durée concerne la validité de la clé, une session peut se fermer avant. Conserver la Secret Key dans un gestionnaire de mots de passe. Ne jamais la joindre à une capture ou au journal. Ne modifier aucune clé du Job, de l’API ou du worker.
3. Dans DBeaver, conserver l’hôte de la base indiqué par Scaleway, le port 5432 et la base og-mariage-db. Utilisateur = UUID du principal IAM propriétaire de la clé. Mot de passe = Secret Key. Conserver TLS avec sslmode=require au minimum. Tester, enregistrer, puis ouvrir un éditeur SQL sur cette connexion.
4. Exécuter uniquement ces contrôles en lecture seule.

```sql
SELECT current_database(), current_user;
SELECT name, applied_at FROM schema_migrations ORDER BY name;
```

Vérifier la base avant la seconde requête. Relever les lignes 008 et 009 ou leur absence. En cas d’erreur, relever le message expurgé et vérifier identité, droits et TLS avant toute modification. Ne lancer ni migration ni Job. Révoquer la clé temporaire à la fin du besoin. Aucun changement de code ou de PR. Coût TTC de l’usage SQL inconnu.

[Expiration des clés IAM](https://www.scaleway.com/en/docs/iam/credentials/create-api-keys/) · [Connexion PostgreSQL](https://www.scaleway.com/en/docs/serverless-sql-databases/how-to/connect-to-a-database/)

## 99. Clé DBeaver générée (14/12/2026 à 11 h 00 Europe/Paris)

Le propriétaire confirme la génération après sélection proposée de Myself (IAM user) pour un mois. Vérifier la date effective dans IAM. Cette clé hérite des droits personnels du titulaire. La conserver hors du dépôt et des services de l’application. Prochaine étape : reporter PGUSER et la Secret Key dans la connexion DBeaver existante, tester avec TLS puis contrôler les migrations en lecture seule selon la section 98. Reconnexion non confirmée. Aucune migration ni exécution du Job à cette étape.

## 100. Reconnexion DBeaver confirmée (14/12/2026 à 11 h 02 Europe/Paris)

Le propriétaire confirme être connecté après renouvellement de sa clé personnelle. La durée effective reste à vérifier dans IAM. Prochaine étape sur og-mariage-db : lire schema_migrations pour vérifier 008 et 009. La connexion du Job avec sa propre identité reste à tester. Aucune migration ni exécution du Job à cette étape.

## 101. Historique SQL arrêté à 007 (14/12/2026 à 11 h 03 Europe/Paris)

La capture DBeaver montre sept migrations enregistrées le 07/12, de 001 à 007. Aucune entrée pour 008_gallery_protection.sql ou 009_s3_backup.sql. État de référence attendu par docs/MISE-EN-SERVICE-23.md au commit 4d21be2. Vérifier en lecture seule la base et la présence éventuelle d’objets partiels. Garder le Job inactif. Avant migration, confirmer droits, TLS, stabilité de session pour le verrou et accord explicite. Utiliser le mécanisme de migration du dépôt, sans inscription manuelle. Aucune modification SQL, de code ou de PR.

## 102. Base et version confirmées avant migration (14/12/2026 à 11 h 06 Europe/Paris)

La capture DBeaver confirme og-mariage-db sous PostgreSQL 18.7. Les appels à to_regclass pour backup_runs et backup_lease retournent NULL dans le chemin de recherche courant. La colonne s3_backups est hors champ. Compléter le contrôle en lecture seule des objets 008 et 009 avant toute décision de migration. Aucun lancement du Job ni changement SQL.

## 103. Troisième résultat du contrôle SQL (14/12/2026 à 11 h 06 Europe/Paris)

Le propriétaire indique NULL pour la dernière colonne de la requête de la section 102, nommée `s3_backups`. Les trois tables de 009 ne sont donc pas trouvées dans le chemin de recherche courant. Le contrôle distinct des sept tables dans public reste à confirmer. Aucune migration ni exécution du Job.

## 104. Contrôle des sept tables (14/12/2026 à 11 h 07 Europe/Paris)

Le propriétaire confirme zéro ligne dans information_schema.tables pour les sept tables de 008 et 009 dans public. Résultat cohérent avec l’historique 001–007, limité aux tables visibles du compte. Préparer la migration depuis le commit vérifié, contrôler droits et compatibilité du verrou de session avec le mode de connexion. Accord explicite encore requis avant modification. Job maintenu à l’arrêt.

## 105. Verrou de migration sur Scaleway (14/12/2026 à 11 h 08 Europe/Paris)

[Scaleway](https://www.scaleway.com/en/docs/serverless-sql-databases/reference-content/known-differences/) ne garantit pas pg_advisory_lock, utilisé par backend/src/db/migrate.js au commit 4d21be2. Risque si deux migrations concurrentes. Avant accord, vérifier les droits et prévoir une exclusion des migrations concurrentes indépendante du verrou de session. Piste à valider : verrou de table transactionnel sur schema_migrations avec relecture de l’historique sous verrou. Aucun script modifié ou exécuté.

## 106. Quatre contrôles de droits positifs (14/12/2026 à 11 h 09 Europe/Paris)

La capture DBeaver montre quatre valeurs vraies pour la session opérateur : CREATE sur public, SELECT sur photos, INSERT sur schema_migrations et droits du rôle propriétaire de public.photos via pg_has_role. Les droits du Job restent à tester séparément. Ces contrôles ne prouvent ni la stabilité de la session ni la réussite de la migration. Prochaine décision du propriétaire : autoriser 008 puis 009 sur og-mariage-db sous réserve de TLS et d’exclusion des migrations concurrentes (§105). Aucune migration, exécution du Job ou modification applicative effectuée.

## 107. Accord et procédure DBeaver pour 008 puis 009 (14/12/2026 à 11 h 11 Europe/Paris)

Le propriétaire a autorisé les deux migrations sur og-mariage-db. **Exécution Scaleway en attente de confirmation.** Aucun lancement du Job ou déploiement autorisé par cette étape.

Les deux scripts de backend/migrations au [commit validé](https://github.com/JackA08/photos-mariage/tree/4d21be22385dd734312d3517d0be69ec01c0618d/backend/migrations) sont intégrés sans modification dans une seule instruction PostgreSQL. Adaptation au §105 : le bloc verrouille la table de suivi pour la transaction et vérifie l’historique avant toute modification. Il inscrit chaque migration après son SQL. En cas d’erreur, PostgreSQL annule tout le bloc. Tests locaux PGlite sur 001–007 avec nom de base adapté : succès 7 → 9, rejet de mauvaise base et de seconde application, retour à 7 après erreur simulée durant 009. Aucun changement de code applicatif. Coût SQL réel inconnu.

### Installation unique dans DBeaver

Utiliser un nouvel éditeur sur la connexion TLS og-mariage-db en auto-commit, sans transaction ouverte. Pendant un moment sans envoi ni autre migration, copier **tout le bloc ci-dessous** et exécuter la sélection en une instruction avec Ctrl + Entrée. La table photos peut être brièvement verrouillée. En cas d’erreur ou de coupure, contrôler l’historique avant toute reprise. Ne jamais ajouter de ligne à la main.

```sql
DO $migration$
BEGIN
  IF current_database() <> 'og-mariage-db' THEN
    RAISE EXCEPTION 'Base incorrecte';
  END IF;
  SET LOCAL search_path = public, pg_temp;
  SET LOCAL lock_timeout = '4s';
  LOCK TABLE public.schema_migrations IN EXCLUSIVE MODE NOWAIT;
  IF (SELECT array_agg(name ORDER BY name) FROM public.schema_migrations)
    IS DISTINCT FROM ARRAY['001_initial_schema.sql',
    '002_uploads.sql',
    '003_derivatives.sql',
    '004_gallery_lock.sql',
    '005_admin.sql',
    '006_backup_inventory.sql',
    '007_upload_grant_integrity.sql'] THEN
    RAISE EXCEPTION 'Historique différent de 001 à 007';
  END IF;
  IF EXISTS (SELECT FROM pg_attribute WHERE attrelid='public.photos'::regclass
    AND attname IN ('hidden_at','withdrawal_nonce') AND NOT attisdropped)
    OR to_regprocedure('public.gallery_time()') IS NOT NULL
    OR EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace
      AND relname IN ('archive_runs','archived_photos','visibility_audit',
      'photos_archive_cutoff','archive_health','backup_runs','backup_lease','s3_backups'))
  THEN RAISE EXCEPTION 'Objets déjà présents, vérifier le schéma'; END IF;
  SET LOCAL search_path = public, pg_temp;
-- 008_gallery_protection.sql
ALTER TABLE photos ADD COLUMN IF NOT EXISTS hidden_at timestamptz,
  ADD COLUMN IF NOT EXISTS withdrawal_nonce uuid NOT NULL DEFAULT gen_random_uuid();

CREATE TABLE IF NOT EXISTS archive_runs (
  id uuid PRIMARY KEY,
  verified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  manifest_sha256 text NOT NULL CHECK (manifest_sha256 ~ '^[0-9a-f]{64}$'),
  photo_count integer NOT NULL CHECK (photo_count >= 0),
  total_bytes bigint NOT NULL CHECK (total_bytes >= 0)
);
CREATE TABLE IF NOT EXISTS archived_photos (
  photo_id uuid PRIMARY KEY REFERENCES photos(id),
  run_id uuid NOT NULL REFERENCES archive_runs(id)
);
CREATE TABLE IF NOT EXISTS visibility_audit (
  photo_id uuid NOT NULL REFERENCES photos(id),
  action text NOT NULL CHECK (action IN ('withdraw','restore')),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS photos_archive_cutoff ON photos(original_stored_at)
  WHERE original_stored_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS archive_health (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  healthy boolean NOT NULL
);
INSERT INTO archive_health(healthy) VALUES(false) ON CONFLICT DO NOTHING;

INSERT INTO public.schema_migrations(name) VALUES ('008_gallery_protection.sql');
-- 009_s3_backup.sql
-- Separate ledger: local archive attestations from 008 never certify an S3 version.
CREATE OR REPLACE FUNCTION gallery_time() RETURNS timestamptz
LANGUAGE sql STABLE AS $$ SELECT statement_timestamp() $$;

CREATE TABLE IF NOT EXISTS backup_runs (
  id uuid PRIMARY KEY,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  audit_due boolean NOT NULL,
  copied_bytes bigint NOT NULL DEFAULT 0,
  verified integer NOT NULL DEFAULT 0,
  failures integer NOT NULL DEFAULT 0,
  pending integer,
  outcome text NOT NULL DEFAULT 'running'
);

CREATE TABLE IF NOT EXISTS backup_lease (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  holder uuid,
  expires_at timestamptz
);
INSERT INTO backup_lease DEFAULT VALUES ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS s3_backups (
  photo_id uuid PRIMARY KEY REFERENCES photos(id),
  bucket text NOT NULL,
  object_key text NOT NULL,
  version_id text,
  digest text,
  bytes bigint,
  protection text,
  retain_until timestamptz,
  verified_at timestamptz,
  checked_at timestamptz,
  previously_public boolean NOT NULL DEFAULT false,
  attempts integer NOT NULL DEFAULT 0,
  last_attempt timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_error text,
  run_id uuid NOT NULL REFERENCES backup_runs(id),
  CHECK (verified_at IS NULL OR (
    version_id IS NOT NULL AND version_id NOT IN ('','null')
    AND digest IS NOT NULL AND digest ~ '^[0-9a-f]{64}$'
    AND bytes IS NOT NULL AND bytes > 0
    AND protection IS NOT NULL AND (protection = 'VERSIONED' OR
      (protection = 'COMPLIANCE' AND retain_until IS NOT NULL AND retain_until > verified_at))
  ))
);

INSERT INTO public.schema_migrations(name) VALUES ('009_s3_backup.sql');
END;
$migration$;
```

### Vérification après exécution

```sql
SELECT name, applied_at FROM public.schema_migrations ORDER BY name;
```

Attendu : neuf lignes de 001 à 009. Laisser le Job arrêté en attendant la vérification du schéma et des accès.

## 108. Arrêt contrôlé de la tentative 008–009 (14/12/2026 à 11 h 15 Europe/Paris)

Capture DBeaver : P0001, historique différent de 001 à 007, ligne 17 du bloc. Le contrôle a interrompu cette tentative avant toute modification du schéma ou de l’historique. La liste du §107 correspond aux sept fichiers du commit 4d21be2. Cause de l’écart à déterminer dans public.schema_migrations. Ne pas relancer, contourner le contrôle ni modifier les lignes. Comparer les noms exacts et leur ordre en lecture seule. Job maintenu à l’arrêt.

## 109. Neuf migrations visibles après le refus (14/12/2026 à 11 h 17 Europe/Paris)

La capture DBeaver de public.schema_migrations montre maintenant neuf lignes, dont 008 et 009 (longueurs 26 et 17). Une exécution réussie avant la tentative refusée expliquerait P0001, sans certitude sur la chronologie. Ne pas rejouer le bloc du §107. Vérifier en lecture seule les horodatages et les objets SQL avant tout essai du Job. Aucun lancement attesté.

## 110. Sept tables confirmées après migration (14/12/2026 à 11 h 22 Europe/Paris)

Capture DBeaver à 11 h 21 min 58 s sur public : archive_health, archive_runs, archived_photos, visibility_audit, backup_lease, backup_runs et s3_backups sont visibles, contre zéro au §104. Avec les neuf lignes du §109, ces résultats confirment la présence des tables attendues. Ne pas rejouer le §107. La chronologie du refus P0001 reste incertaine.

Contrôler les droits de l’identité du Job sur photos, gallery_settings, backup_lease, backup_runs et s3_backups selon backend/src/archive.js au commit 4d21be2. La session personnelle ne démontre pas les accès du Job. Aucun lancement, changement de droits ou test S3 confirmé.

## 111. Identité IAM et contrôle PostgreSQL (14/12/2026 à 11 h 23 Europe/Paris)

Capture DBeaver : aucun rôle nommé exactement comme l’UUID de og-mariage-backup dans pg_roles. Ce résultat ne démontre pas un refus IAM. La [documentation Scaleway](https://www.scaleway.com/en/docs/serverless-sql-databases/how-to/manage-permissions/) inclut SELECT, UPDATE, INSERT et DELETE dans ServerlessSQLDatabaseDataReadWrite. Ne pas élargir les droits ni créer de rôle SQL. Prochain contrôle proposé : connexion TLS distincte depuis DBeaver avec le principal du Job, sans enregistrer la clé, puis tests de lecture. La configuration réelle du Job et les accès S3 resteront à tester. Aucune exécution ou modification SQL.

## 112. Connexion DBeaver de test déclarée réussie (14/12/2026 à 11 h 27 Europe/Paris)

Le propriétaire indique être connecté après la préparation de la copie O&G - TEST BACKUP. Vérifier que la copie utilise bien le principal de sauvegarde et non les identifiants personnels hérités. Contrôler en lecture seule la base et les privilèges SQL déclarés sur les cinq tables du §110. Ce test ne valide pas encore les secrets injectés dans Scaleway ni les accès S3. Aucun lancement du Job ou changement de droits signalé.

## 113. Sept contrôles de privilèges SQL positifs (14/12/2026 à 11 h 31 Europe/Paris)

Les deux captures DBeaver montrent og-mariage-db et le rôle SQL role_readwrite. PostgreSQL confirme SELECT sur photos et gallery_settings, INSERT et UPDATE sur backup_runs et s3_backups, UPDATE sur backup_lease. Le rôle affiché ne suffit pas à identifier le principal IAM. Vérifier localement l’utilisateur de la connexion de test et lire les cinq tables pour relever les compteurs avant essai. Les écritures, les secrets du Job et les accès S3 restent à tester. Aucun lancement du Job signalé.

## 114. État initial avant essai manuel (14/12/2026 à 11 h 33 Europe/Paris)

DBeaver confirme la lecture des cinq tables. Les captures indiquent 63 lignes dans photos (recette), 1 dans gallery_settings, 0 dans backup_runs, 1 dans backup_lease et 0 dans s3_backups. La ligne de verrou est prévue par la migration. Sa disponibilité dépend du titulaire et de l’expiration. Le nombre d’originaux référencés reste à contrôler avec original_object_key. Ces résultats ne prouvent ni le contenu des buckets ni l’identité IAM de la connexion. Aucun lancement du Job signalé.

## 115. Originaux référencés et disponibilité du verrou (14/12/2026 à 11 h 41 Europe/Paris)

La capture DBeaver indique 62 lignes avec original_object_key renseigné et un verrou disponible au moment du contrôle. Le relevé précédent comptait 63 lignes dans photos. À données inchangées, une ligne sans référence est exclue de la sélection du Job. Aucun fichier manquant sur S3 ne peut être déduit de cet écart. La confirmation du principal IAM dans DBeaver et le feu vert pour un premier essai manuel restent attendus. Aucun lancement signalé.

## 116. Identifiant DBeaver vérifié (14/12/2026 à 12 h 08 Europe/Paris)

Le propriétaire confirme que l’utilisateur de la connexion DBeaver commence par 5890ed52, préfixe de l’application og-mariage-backup. Le menu Actions propose Run job pour un essai manuel unique avec la configuration enregistrée, sans planification. L’exécution et les accès effectifs du Job à SQL et S3 restent à confirmer.

## 117. Échec du premier essai manuel (14/12/2026 à 12 h 10 Europe/Paris)

La capture Scaleway montre une exécution de og-mariage-backup-test (préfixe 3ac59f21), début affiché 12 h 08, fin 12 h 09, durée 7 secondes, statut Failed. Cause et éventuelles copies partielles inconnues. Avant toute relance, examiner les logs et comparer backup_runs et s3_backups aux compteurs du §114. Le message générique de archive.js peut couvrir plusieurs exceptions et ne suffit pas à conclure à une erreur SQL.

## 118. Diagnostic du premier essai (14/12/2026 à 12 h 14 Europe/Paris)

À 12 h 09 min 03, le Job affiche le message générique de archive.js. À 12 h 13, DBeaver ne voit aucune ligne dans public.backup_runs. Dans le code de référence, l’insertion précède les copies S3. Si le Job cible bien cette base et ce schéma, l’échec intervient au plus tard à l’insertion. Vérifier localement le format de DATABASE_URL (config.js refuse les options TLS dans l’URL), les références et les variables du Job. Cause non établie. Aucune relance ni modification signalée.

## 119. Vérification du suffixe de connexion (14/12/2026 à 12 h 16 Europe/Paris)

Le suffixe transmis ne montre pas de paramètre sslmode. Des antislashs apparaissent dans le message. Vérifier localement s’ils figurent dans la version 1 du secret ou proviennent du formatage du message. Si présents, ils peuvent invalider l’hôte ou modifier le nom de base. Aucune correction ni relance confirmée.

## 120. Suffixe SQL confirmé (14/12/2026 à 12 h 19 Europe/Paris)

Le propriétaire confirme la terminaison attendue sans antislash ni option TLS. Conserver la version actuelle. Vérifier localement que l’utilisateur de l’URL correspond à l’application de sauvegarde, car le modèle de connexion Scaleway affiché précédemment indiquait un autre principal. Vérifier ensuite les noms complets des variables de secrets du Job. Cause encore inconnue.

## 121. Utilisateur SQL du secret de sauvegarde confirmé (14/12/2026 à 17 h 27 Europe/Paris)

Le propriétaire confirme que l’URL du secret commence par le protocole PostgreSQL et l’identifiant de l’application og-mariage-backup attendus. L’authentification du Job reste à vérifier. Contrôler les associations des trois références, dont les deux noms de variables S3 étaient tronqués à l’écran. Une variable absente peut faire échouer loadConfig avant toute requête SQL. Aucune modification ni relance signalée.

## 122. Références de secrets contrôlées (14/12/2026 à 17 h 32 Europe/Paris)

Le propriétaire confirme les trois associations attendues en variables d’environnement, version 1. La cause reste inconnue. Examiner les options d’exécution ponctuelle pour tester le chargement de la configuration et une lecture SQL depuis le Job, sans afficher de secrets ni appeler la copie S3. Aucun changement de configuration ni nouvel essai signalé.

## 123. Diagnostic ponctuel proposé (14/12/2026 à 19 h 04 Europe/Paris)

La fenêtre Scaleway permet de remplacer commande et arguments pour une seule exécution. Proposition de vérifier le chargement de la configuration, la construction du client de stockage et SELECT(1) via le pool du Job. Ne pas appeler archive.js ni afficher les valeurs des secrets. Aucun diagnostic lancé à ce stade.

## 124. Aperçu des arguments du diagnostic (14/12/2026 à 19 h 04 Europe/Paris)

La capture montre node comme point d’entrée mais le formulaire découpe le JavaScript en plusieurs arguments et retire les apostrophes. Ne pas exécuter cette saisie. Entourer l’argument complet de guillemets doubles et vérifier que CMD présente un seul élément avec les apostrophes internes conservées. Aucun résultat de diagnostic à ce stade.

## 125. Aperçu du diagnostic corrigé (14/12/2026 à 19 h 05 Europe/Paris)

La capture montre un seul argument --eval avec les apostrophes conservées. Le diagnostic prévu initialise le client de stockage et exécute SELECT 1, sans tester les accès aux objets ni lancer la copie. Exécution et résultat non confirmés.

## 126. Connexion SQL réussie depuis le Job (14/12/2026 à 19 h 07 Europe/Paris)

La capture du diagnostic a9004569 affiche CONFIG, STORAGE, SQL puis SQL_OK à 19 h 05 min 57. Le chargement de la configuration, la construction du client S3 et SELECT 1 ont réussi lors de cet essai. Les dates de la fenêtre de sauvegarde, les écritures SQL et les accès aux objets restent à vérifier. La cause du premier échec reste ouverte. Contrôler les deux dates enregistrées avant une nouvelle sauvegarde.

## 127. Fenêtre de recette vérifiée (14/12/2026 à 19 h 08 Europe/Paris)

Le JSON affiché indique VERSIONED, début le 13/12/2026 à 00 h et fin le 04/01/2027 à 12 h, heure de Paris. Les deux dates respectent les contrôles de archive.js et couvrent le premier essai. Aucun changement proposé au JSON. Prochaine vérification proposée depuis le Job avec SELECT et EXPLAIN sans ANALYZE sur les trois premières opérations SQL, sans copie S3 ni écriture. Cause du premier échec toujours inconnue.

## 128. Aperçu du diagnostic SQL vérifié (14/12/2026 à 19 h 08 Europe/Paris)

CMD présente un argument --eval avec lecture de la base, du rôle et du schéma puis trois EXPLAIN sans ANALYZE. Ces variantes simplifiées testent la planification des opérations sur backup_lease et backup_runs. Elles ne valident ni les écritures effectives ni les accès S3. Résultat en attente.

## 129. Diagnostic SQL réussi depuis le Job (14/12/2026 à 19 h 10 Europe/Paris)

La capture de l’exécution 2b11f9f2 montre og-mariage-db, role_readwrite et public, puis VERROU, SUIVI, INSERTION et DIAGNOSTIC_OK à 19 h 09 min 20. Les trois EXPLAIN simplifiés passent. Les écritures et les copies S3 restent à vérifier. Cause du premier échec non établie. Proposition sous réserve d’accord du propriétaire pour un seul nouvel essai manuel VERSIONED avec journalisation des étapes et codes d’erreur sans secrets, sans déclencheur.

## 130. Deuxième essai manuel autorisé (14/12/2026 à 19 h 12 Europe/Paris)

Le propriétaire donne son accord pour un essai unique VERSIONED avec traces des étapes SQL et codes d’erreur S3 sans secrets, via les options ponctuelles. Aucun nouveau résultat Scaleway à ce stade. Concernant l’hypothèse d’une galerie vide, le dernier contrôle SQL indiquait 63 lignes et 62 références, sans preuve de présence des fichiers. Simulation de la fonction archive de référence avec réponses SQL simulées et sélection vide, résultat success avec zéro copie. Le suivi précède la sélection. Une source vide ne suffit donc pas à expliquer le premier échec.

## 131. Préfixes du stockage source et préparation du second essai (14/12/2026 à 19 h 13 Europe/Paris)

La capture de og-mariage-photos montre derivatives, health, originals et stage. Elle ne confirme pas la présence des 62 originaux référencés. La commande ponctuelle appelle archive avec traces SQL et S3. Simulation avec la fonction de référence et des réponses fictives sur un objet, succès puis erreur S3 404 avec bilan partial. Ces simulations ne testent pas Scaleway. Le deuxième essai réel autorisé reste à lancer.

## 132. Présence de photos confirmée dans originals (14/12/2026 à 19 h 14 Europe/Paris)

Le propriétaire confirme après ouverture du dossier que des photos sont présentes. Le rapprochement avec les 62 références SQL et la lecture par le Job restent à vérifier pendant l’essai.

## 133. Aperçu du deuxième essai manuel (14/12/2026 à 19 h 14 Europe/Paris)

La capture montre un argument --eval avec contrôle du mode VERSIONED, appel à archive et traces SQL et S3. Le bord droit est partiellement coupé. Vérifier node et une seule instance dans la fenêtre ponctuelle. Lancement et bilan non confirmés.

## 134. Deuxième essai manuel réussi avec traces (14/12/2026 à 19 h 16 Europe/Paris)

Scaleway affiche Succeeded pour le run 24a8f171 (19 h 14 à 19 h 15, 22 secondes). Le bilan applicatif 9556bcd4 indique audit=false, copiedBytes et readBytes de 160 164 328 chacun, verified=62, failures=0. Les champs pending et outcome sont coupés sur la capture. Confirmer le bilan dans backup_runs et les preuves de versions dans s3_backups. La commande ponctuelle a appelé archive en mode VERSIONED. La cause du premier échec reste indéterminée. La commande standard, la restauration et la protection COMPLIANCE restent à valider séparément. Aucune nouvelle exécution autorisée par ce constat.

## 135. Suivi des sauvegardes confirmé en base (14/12/2026 à 19 h 17 Europe/Paris)

La capture DBeaver de public.s3_backups confirme 62 lignes, 62 dates de vérification, 62 identifiants de version renseignés, aucune erreur enregistrée et 160,16 Mo. Ces totaux concordent avec le §134. Reste à confirmer le bilan final de backup_runs. Prochaine étape proposée sous réserve d’accord, un passage manuel standard sans options pour tester la commande enregistrée. À données et configuration inchangées hors audit, attendre zéro octet copié et zéro élément en attente. Aucun nouveau lancement ni déclencheur confirmé.

## 136. Passage standard sans nouvelle copie (14/12/2026 à 19 h 19 Europe/Paris)

Après accord pour un lancement manuel sans options, Scaleway indique Succeeded en 1 seconde à 19 h 17 (895c9022). Le bilan applicatif f693ad6e montre audit=false, copiedBytes=0, readBytes=0, verified=0, failures=0 et pending=0. Aucun original recopié lors de ce passage. Les 62 vérifications du §135 restent celles du passage précédent. La commande standard fonctionne sur ce cas sans travail en attente. L’échec initial reste inexpliqué. Prochain contrôle proposé, récupérer une version exacte en privé et comparer taille et SHA-256 sans toucher à la source ni à la visibilité.

## 137. Sélection pour le test de récupération (14/12/2026 à 19 h 19 Europe/Paris)

La requête sur la plus petite sauvegarde vérifiée renvoie une ligne du bucket og-mariage-backup-2026 avec identifiant de version. La capture tronque la clé et le SHA-256. Comparer les métadonnées à celles de photos et utiliser les valeurs complètes de DBeaver pour récupérer la version exacte dans un dossier privé. Aucun téléchargement ni contrôle local confirmé.

## 138. Échantillon de récupération de plus de 1 Mo (14/12/2026 à 19 h 20 Europe/Paris)

DBeaver affiche 1 005 775 octets et les deux comparaisons positives entre photos et s3_backups pour l’objet sélectionné. Les métadonnées SQL concordent. La vérification indépendante du fichier reste à faire par téléchargement privé de la version exacte puis comparaison de la taille et du SHA-256 local. Aucune modification de la source ou de la visibilité.

## 139. Contrôle visuel de l’échantillon (14/12/2026 à 19 h 22 Europe/Paris)

La capture Scaleway affiche un objet de 1,01 Mo et le propriétaire fournit une image lisible. La taille arrondie concorde avec le §138. La version exacte et l’intégrité du fichier téléchargé restent à confirmer par comparaison de version_id, de la taille en octets et du SHA-256 calculé localement avec les valeurs PostgreSQL.

## 140. Intégrité de la photo récupérée vérifiée localement (14/12/2026 à 19 h 25 Europe/Paris)

Le résultat PowerShell communiqué indique 1 005 775 octets, comme en base. Les 64 caractères du SHA-256 local correspondent au nom de l’objet affiché dans Scaleway, à la casse près. Le code forme ce nom avec l’empreinte de l’original. Le contrôle des métadonnées SQL du §138 et la lecture visuelle du §139 complètent ce test sur un échantillon. La version S3 effectivement téléchargée reste à confirmer séparément. Aucune remise en place ni modification de visibilité signalée.

## 141. Envoi de trois photos pour la recette incrémentale

Le propriétaire confirme avoir envoyé trois nouvelles photos. Le dernier relevé comptait 62 sauvegardes vérifiées. Avant tout lancement, contrôler dans PostgreSQL les originaux référencés, les nouvelles lignes sans sauvegarde et les éventuelles reprises. À périmètre inchangé, on attend 65 originaux dont 62 déjà vérifiés et 3 nouveaux. Aucun lancement supplémentaire signalé.

## 142. État SQL avant le test incrémental

La capture DBeaver confirme 65 originaux référencés, 62 vérifications enregistrées, 3 photos sans ligne de sauvegarde et 0 erreur. Pour un passage manuel standard à périmètre inchangé, attendre 3 vérifications, 0 échec et 0 en attente, puis confirmer 65 sauvegardes vérifiées en base. Aucun résultat de ce passage à ce stade.

## 143. Passage incrémental réussi sur trois originaux (14/12/2026 à 19 h 53 Europe/Paris)

Scaleway affiche Succeeded en 2 secondes pour le lancement standard 5f35cb6e. Le bilan applicatif bac5249c indique audit=false, copiedBytes et readBytes de 1 210 603 chacun, verified=3, failures=0 et pending=0. Ces compteurs concordent avec les trois nouveaux originaux du §142. À confirmer avec la même requête DBeaver après passage, 65 originaux, 65 vérifiés, 0 nouveau et 0 erreur. Aucun autre lancement nécessaire pour ce contrôle.

## 144. Test incrémental confirmé en base (14/12/2026 à 19 h 55 Europe/Paris)

La capture DBeaver après le passage standard du §143 confirme 65 originaux référencés, 65 sauvegardes vérifiées, 0 nouvelle photo sans sauvegarde et 0 erreur. Le test incrémental sur trois ajouts est validé. Ce contrôle ne nécessite aucune relance. La planification du Job de sauvegarde reste distincte de celle du worker de dérivés. Aucun déclencheur ajouté.

## 145. Préparation du calendrier de sauvegarde (14/12/2026 à 19 h 55 Europe/Paris)

Le contrôle du §144 a été effectué sur la connexion O&G - TEST BACKUP. Conserver les essais manuels pour la répétition du 19 et les reprises éventuelles jusqu’au 22 décembre inclus. Aucune activation aujourd’hui.

Le 30 décembre, après accord, purge des tests et contrôle à zéro, vérifier Object Lock COMPLIANCE 30 jours, le mode du Job et le retrait du démarrage anticipé. Préparer séparément du worker les déclencheurs de sauvegarde en Europe/Paris. Proposition de trois règles pour aligner les lancements sur la fin configurée à midi le 4 janvier 2027, sous réserve de disponibilité dans la console.

- 31 décembre 2026 avec `*/5 * 31 12 *`.
- 1er au 3 janvier 2027 avec `*/5 * 1-3 1 *`.
- 4 janvier de 00 h à 11 h 55 avec `*/5 0-11 4 1 *`.

Vérifier les prochaines dates avant activation, premier passage le 31 à minuit. Contrôler l’audit du 1er janvier à 7 h. Si nécessaire prolonger avant échéance la fenêtre du Job et les déclencheurs avec accord. Après bilan sans erreur ni attente, retirer les règles récurrentes pour éviter une relance annuelle. Aucun déclencheur créé.

## 146. Formulaire de planification Scaleway contrôlé (14/12/2026 à 19 h 57 Europe/Paris)

La capture de og-mariage-backup-test indique Triggers 0. Le formulaire accepte plusieurs déclencheurs, le type CRON et Europe/Paris. Fermer par Cancel pendant la recette manuelle. Pour le 30 décembre, après les contrôles du §145 et accord, prévoir backup-31-dec, backup-01-03-jan et backup-04-jan avec les trois expressions respectives du §145. Laisser Command et Arguments vides si l’image conserve le démarrage vérifié node src/archive.js. Le champ horaire affiché 0 * * * * ne correspond pas au calendrier prévu. Aucun déclencheur créé.

## 147. Variante à un déclencheur proposée par le propriétaire (14/12/2026)

La capture du worker de dérivés confirme la règle mensuelle `0 3 1 * *`. Le propriétaire propose le même principe pour le Job de sauvegarde. Création possible dès décembre avec un seul déclencheur og-mariage-backup-5min en Europe/Paris. Au 14 décembre, `0 3 1 * *` ne démarrera que le 1er janvier à 03 h si la règle reste inchangée. Aucun passage automatique pendant la recette de décembre. Création non confirmée.

Si cette variante est retenue, elle remplace les trois règles des §145–146. Le 30 décembre, après purge vérifiée, protection COMPLIANCE 30 jours et retrait de BACKUP_START_AT de recette, modifier le même déclencheur en `*/5 * * * *`. Vérifier le calendrier et le premier passage utile du 31 à minuit. Les lancements du 30 avant minuit peuvent consommer des ressources même si la sauvegarde reste inactive. Le 4 janvier avant midi, contrôler les dernières sauvegardes et prolonger BACKUP_END_AT avant échéance si nécessaire. Supprimer uniquement le déclencheur de sauvegarde après validation finale, idéalement le 4. Le conserver jusqu’au 5 ne prolonge pas la fenêtre applicative. Le worker reste géré séparément.

## 148. Rappel du 30 décembre complété et formulaire mensuel validé

Le rappel existant du 30/12/2026 à 18 h Europe/Paris a été modifié et reste actif. Il couvre la purge des seules données de test après accord, le contrôle à zéro dans PostgreSQL et les deux buckets avec versions, marqueurs et transferts de test, la protection COMPLIANCE 30 jours après validation, la préparation des deux Jobs et le passage des deux déclencheurs à `*/5 * * * *` avec vérification des exécutions. Le rappel ne réalise aucune opération.

La capture du formulaire og-mariage-backup-5min confirme la règle mensuelle `0 3 1 * *`, Europe/Paris et les champs Command et Arguments vides. Création conseillée sur og-mariage-backup-test selon le §147, enregistrement non encore confirmé.

## 149. Préparation de la publication de l’image API pour la répétition du 19 décembre (14/12/2026)

Contrôle GitHub du 14 décembre. La branche main pointe toujours sur `4d21be22385dd734312d3517d0be69ec01c0618d`. Parmi les trois exécutions manuelles de ce commit, seule la sauvegarde a fait l’objet d’une publication confirmée. Pour l’API, le [contrôle réussi](https://github.com/JackA08/photos-mariage/actions/runs/49172477930) avait ignoré la publication (§83).

Prochaine étape proposée au propriétaire, lancer registry-manual.yml sur main avec publication cochée et confirmation PUBLISH-SCALEWAY. Vérifier la révision avant approbation, puis relever le tag et le digest. Le workflow publie et relit l’image privée sans modifier le conteneur actif ni le worker. Aucun lancement effectué à cette étape. Conserver l’image de secours du §75.

## 150. Publication API nº 5 en attente d’approbation (14/12/2026)

Le propriétaire a lancé le [workflow nº 5](https://github.com/JackA08/photos-mariage/actions/runs/49367914654) sur main selon sa capture. GitHub retrouve cette exécution pour le commit du §149. Les contrôles PostgreSQL 16 et 18 ont réussi. Le job publish attend l’approbation de scaleway-registry-publish. Aucune publication confirmée à ce stade. Le déploiement du conteneur reste une opération séparée.

## 151. Image API publiée et relue le 14/12/2026 à 20 h 06 Europe/Paris

Approbation confirmée par le propriétaire. Le [job publish nº 5](https://github.com/JackA08/photos-mariage/actions/runs/49367914654/job/151933071231) a réussi. Le registre a fourni la même empreinte à la publication et au téléchargement de contrôle.

- Image `rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-api:4d21be22385dd734312d3517d0be69ec01c0618d-49367914654-1`
- Empreinte `sha256:7c5cf6a8b067ae5c60776834504254f2a34d62bd3f29b12a9c1097a4b0c527bc`

Aucun déploiement effectué par ce workflow. Contrôler l’image active de og-mariage-backend et conserver la référence de secours du §75 avant toute décision de déploiement. Laisser le worker inchangé.

## 152. Contrôle du conteneur avant déploiement (14/12/2026)

La capture des paramètres montre le port 3000 et le préfixe de l’image de secours du §75. La fin du tag est tronquée. Vérifier la disponibilité des deux tags et leurs empreintes dans Container Registry avant de modifier le conteneur. Aucun déploiement effectué à cette étape.

## 153. Vue des images du registre Scaleway (14/12/2026)

La capture de og-mariage-registry montre og-mariage-api en privé avec le préfixe du nouveau tag 4d21be2238… et un second tag signalé par « +1 ». L’identité du second tag et les empreintes ne sont pas visibles. Vérifier le détail avant déploiement.

## 154. Identification du second tag API dans le registre (14/12/2026)

Sur la capture, l’infobulle Additional montre 04995f051414aa05154d6c4601cc4a9f… en complément de 4d21be22385dd734312d3517d0be69e… sur og-mariage-api. Les préfixes correspondent aux références des §75 et 151. Les suffixes et les empreintes restent à contrôler dans le détail des tags. Aucun changement de conteneur signalé.

## 155. Empreintes des deux versions API confirmées dans Scaleway (14/12/2026)

La capture Versions de og-mariage-api confirme les deux empreintes SHA256 complètes. La ligne 04995f… correspond à la référence de secours du §75 et la ligne 4d21be… à la publication du §151. Les tags sont affichés en abrégé. Le registre contient les deux versions. Aucun redéploiement de secours testé à cette étape.

Préparer la sélection du nouveau tag dans les paramètres du conteneur existant og-mariage-backend, port 3000 et autres réglages inchangés. Aucun déploiement effectué à cette étape.

## 156. Nouvelle image sélectionnée dans le formulaire du backend (14/12/2026)

La capture des paramètres de og-mariage-backend montre la région PAR, og-mariage-registry, l’image og-mariage-api, le tag sélectionné 4d21be22385dd734312d3517d0be69ec01c061… et le port 3000. Le champ supérieur affiche encore 04995f… . Le préfixe sélectionné concorde avec le §151. Enregistrement et déploiement non confirmés. Après enregistrement par le propriétaire, vérifier la révision active, Ready, /readyz (200) et le verrou de galerie.

## 157. Conteneur Ready après la sélection de l’image (14/12/2026)

La capture Overview indique Ready pour og-mariage-backend, mis à jour le 14 décembre en PAR, 500 mVCPU, 1,02 GB, 0 à 3 instances, délai 300 s. Le tag actif reste à confirmer dans Settings. Les requêtes GET /readyz et /v1/photos depuis l’environnement assistant ont été bloquées par son proxy (CONNECT 403) avant toute réponse de l’API. Vérifier depuis le poste du propriétaire le résultat ready (200) et le verrou de galerie (423).

## 158. Réponse de disponibilité de l’API confirmée (14/12/2026)

La capture du navigateur du propriétaire après ouverture de /readyz affiche `{"status":"ready"}`. Le corps correspond à la réponse attendue. Il ne précise ni le tag actif ni le code HTTP. Prochain contrôle public sur GET /v1/photos, attendu HTTP 423 avec GALLERY_LOCKED tant que la galerie est verrouillée.

## 159. Liste publique des photos verrouillée (14/12/2026)

La capture du navigateur sur GET /v1/photos montre GALLERY_LOCKED et « La galerie ouvrira bientôt. ». Aucune liste de photos renvoyée. Le code HTTP 423 attendu ne figure pas sur la capture. Ce contrôle porte sur la liste publique uniquement. Vérifier ensuite dans l’administration le mode de verrouillage et le bilan de sauvegarde sans modifier l’ouverture.

## 160. Administration accessible et suivi de sauvegarde visible (14/12/2026)

La capture indique 0 en attente, 0 en erreur, dernier passage terminé à 19 h 53 min 14 s (Paris). À 20 h 17, le seuil de 15 minutes de admin-ui.js suffit à expliquer « Sauvegarde à contrôler ». Ce délai est attendu en cadence mensuelle.

Le verrou manuel reste actif malgré la date affichée du 01/01/2027 à 08 h (Paris). Il bloque l’ouverture automatique. Enregistrer cette date future via l’administration remet forced_locked à false selon backend/src/admin.js. Vérifier le message de programmation automatique avant le mariage. Aucune modification signalée. Prochain test proposé sous verrou manuel, envoyer une photo de test inédite et vérifier le compteur avant sauvegarde.

## 161. Ouverture automatique programmée et rappel du 30 décembre complété (14/12/2026)

Le propriétaire a cliqué sur « Enregistrer la date ». La capture confirme que la galerie est verrouillée avec ouverture automatique le 01/01/2027 à 08 h 00, heure de Paris. Le compteur est passé de 0 à 1 en attente, avec 0 erreur. Dernier passage affiché à 19 h 53 min 14 s. Le retour à zéro après sauvegarde reste à vérifier.

Le rappel existant du 30/12/2026 à 18 h Europe/Paris reste actif. Une cinquième étape demande de contrôler la programmation après les dernières manipulations, de réenregistrer la date si la galerie a été manipulée ou reverrouillée et de vérifier le message après actualisation. Aucun changement automatique de la galerie.

## 162. Retour à zéro du compteur de sauvegarde (14/12/2026)

La capture de l’administration affiche 0 en attente et 0 en erreur après le passage terminé à 20 h 21 min 13 s (Paris). L’alerte a disparu. Le cycle 0 → 1 → 0 du compteur est confirmé. La galerie reste verrouillée avec ouverture automatique prévue le 01/01/2027 à 08 h (Paris). Le statut de traitement de la dernière photo et les références de ses deux dérivés restent à contrôler séparément.

## 163. Contrôle avant lancement du worker photo (14/12/2026)

La capture DBeaver des cinq derniers originaux montre cinq sauvegardes vérifiées. Les quatre plus récents ont le statut `stored` et aucune référence de miniature ou de consultation. Le cinquième est `ready` avec les deux références. La requête limitée à cinq lignes ne mesure pas toute la file. Prochain contrôle proposé, lancer manuellement og-mariage-photo-worker une fois avec ses réglages habituels puis répéter la requête sans ouvrir la galerie.

## 164. Contrôle après traitement des photos (14/12/2026)

La nouvelle capture DBeaver montre les cinq derniers originaux au statut ready, avec références de miniature et de consultation renseignées et sauvegarde vérifiée pour chacun. Les quatre lignes récentes étaient au statut stored au §163. La requête limitée à cinq lignes ne vérifie ni l’ensemble des originaux ni l’affichage réel des fichiers. Prochaine étape proposée, contrôler les totaux sans modifier l’ouverture programmée.

## 165. Contrôle global des originaux avant le test invité (14/12/2026)

La capture DBeaver indique 66 originaux, 66 au statut ready, 66 références de miniatures, 66 références de consultation, 66 sauvegardes vérifiées et aucune erreur de sauvegarde enregistrée. L’affichage côté invité reste à tester. Après une ouverture temporaire, réenregistrer le 01/01/2027 à 08 h (Paris), puis vérifier la fermeture et la programmation automatique. Aucune ouverture confirmée à cette étape.

## 166. Galerie accessible côté invité pendant le test (14/12/2026)

La capture de « Toutes les photos » montre huit miniatures entièrement visibles sur deux colonnes. La consultation en grand et le téléchargement d’un original restent à tester. Après les essais, réenregistrer le 01/01/2027 à 08 h (Paris) et contrôler le retour à la fermeture programmée.

## 167. Essai sur iPhone du téléchargement et du partage (14/12/2026)

Le propriétaire indique que « Télécharger l’original » ouvre une nouvelle page Safari. Il préfère « Partager », qui propose ensuite l’enregistrement dans iOS. Le code de gallery-ui.js demande l’original dans les deux cas et transmet le fichier au partage natif quand il est pris en charge. La présence effective dans Photos reste à confirmer. Amélioration proposée sur iPhone, mettre en avant « Enregistrer ou partager » et conserver le téléchargement en option secondaire. Aucun changement de l’interface effectué.

## 168. Proposition de bouton unique « Enregistrer » (14/12/2026)

Le propriétaire signale que les deux boutons s’assombrissent ensemble. Dans gallery-ui.js, la fonction original désactive les deux commandes pendant le traitement. Le propriétaire propose un bouton unique « Enregistrer » avec partage natif sur iPhone et téléchargement sur Android et les autres appareils.

Recommandation à tester sur appareils réels. Vérifier que le navigateur accepte le partage du fichier original sur iOS, guider vers « Enregistrer l’image », prévoir un téléchargement de secours en cas d’indisponibilité et respecter l’annulation sans lancer de téléchargement. Afficher « Préparation… » pendant la récupération. Aucun changement de code ni déploiement.

## 169. Bouton unique « Enregistrer » validé (14/12/2026)

Le propriétaire valide le partage natif du fichier original sur iPhone et iPad et le téléchargement de l’original sur Android, ordinateur et appareils non reconnus. Prévoir le téléchargement si le partage est indisponible et respecter toute annulation.

Au clic, le bouton garde son apparence et son libellé. Aucun assombrissement, aucun texte « Préparation… », aucun message sur le double clic. Ignorer silencieusement les clics répétés pendant le traitement. Cette décision remplace la proposition d’affichage du §168. Interface inchangée à ce stade.

## 170. Enregistrement dans Photos sur iPhone et filtre personnel (14/12/2026)

Le propriétaire confirme que l’image enregistrée via le partage iOS apparaît bien dans sa photothèque et que « Mes Photos » affiche uniquement ses propres envois lors de cet essai. Aucune comparaison binaire du fichier enregistré sur iPhone. Prochain test proposé dans « Toutes les photos », rechercher le second testeur, essayer un nom absent et effacer la recherche.

## 171. Recherche par invité validée (14/12/2026)

Le propriétaire confirme les cinq essais dans « Toutes les photos » avec le prénom du second testeur, ses premières lettres, le nom de famille, un prénom inexistant et le retour à la liste après effacement. Prochaine vérification proposée, comparer la présence de « Retirer de la galerie » selon le navigateur ayant envoyé la photo, sans effectuer de retrait.

## 172. Retrait confirmé sur iPhone et contrôle sur la photo d’un tiers (14/12/2026)

Le propriétaire indique avoir confirmé le retrait de sa photo dans la fenêtre prévue et constaté sa disparition. Il ne pouvait pas retirer la photo d’un autre invité depuis l’interface. Ces observations concernent le parcours invité. Vérifier ensuite hidden_at, la référence de l’original et la sauvegarde en lecture seule. La restauration existe dans backend/src/admin.js, sans bouton dédié identifié dans le panneau admin actuel. Aucune restauration effectuée.

## 173. Conservation après retrait et préparation de la section Photos retirées (14/12/2026)

Le propriétaire approuve la visualisation et la restauration dans l’administration. La capture DBeaver donne 1 dans les cinq colonnes pour la photo retirée. Elle conserve les références de l’original, de la miniature et de la consultation, ainsi que la trace de sauvegarde vérifiée. Aucune relecture S3 déduite de ce comptage.

Correctif local photos-retirees.patch préparé sur 4d21be22385dd734312d3517d0be69ec01c0618d. Liste paginée authentifiée, aperçus temporaires, confirmation et appel de la restauration administrative existante. Huit tests client API et service worker réussis. Parcours Chromium mobile simulé, essai SQL local PGlite sur schéma réduit avec stockage simulé. Suite PostgreSQL complète, essais sur téléphone et restauration réelle à faire. Aucun code poussé, aucune publication ni restauration réelle. Prévoir la mise à jour API avant l’interface et rétablir la programmation de la galerie après les essais.

## 174. Correctif galerie et administration publié sur GitHub (14/12/2026 à 22 h 54 Europe/Paris)

À la demande du propriétaire, reprise des modifications locales et publication sur la branche feature/og-enregistrer-retraits dans la [PR nº 25](https://github.com/JackA08/photos-mariage/pull/25) vers main. Commit `9c9ae858f9913d4a1f3c90e7c2b69080576afdf6`. Les 13 fichiers publiés ont les mêmes empreintes Git que les fichiers testés. Aucun changement de main ou déploiement Scaleway par cette opération.

- Bouton unique Enregistrer sans changement visuel, protection silencieuse contre les doubles clics, partage natif sur iPhone/iPad compatibles et téléchargement de secours ou sur les autres appareils. Annuler le partage ne télécharge rien.
- Texte fixe demandé « Rendez vous demain (01/01) pour voir toutes les photos à 9h ! ». La programmation de 8 h et les règles de publication de 9 h restent inchangées. Le mot « demain » correspond au 31 décembre.
- Section Photos retirées, liste paginée authentifiée, miniatures temporaires, restauration avec confirmation. La nouvelle route nécessite une mise à jour de l’API avant utilisation.
- 33 tests réussis, aucun ignoré, dans les cinq fichiers concernés avec Node 24, PostgreSQL 18.7 local et stockage simulé. Parcours invité et administration validés sous Chromium avec données fictives, appareils et partage simulés. Pas d’essai de cette révision sur téléphone réel, ni de restauration réelle. Après les essais sur la galerie ouverte, réenregistrer le 01/01/2027 à 08 h Paris et vérifier le verrouillage automatique.

## 175. Fusion, publication et déploiement de la PR25 (14/12/2026, soirée Europe/Paris)

Le propriétaire a corrigé le lien d’administration : https://jacka08.github.io/photos-mariage/?admin=1. Il a confirmé le reverrouillage manuel de la galerie puis autorisé explicitement la fusion de la PR #25. GitHub a confirmé la fusion dans main au commit `0251d7d481437cae623ae2330fcf6299127cf415` (HEAD testé de la PR `9c9ae858f9913d4a1f3c90e7c2b69080576afdf6`). Aucun workflow PR n’était visible avant fusion. Le [workflow manuel nº 6](https://github.com/JackA08/photos-mariage/actions/runs/49403783808) lancé et approuvé par le propriétaire a réussi : vérifications PostgreSQL 16 et 18 et publication. Les logs du [job publish](https://github.com/JackA08/photos-mariage/actions/runs/49403783808/job/152060951143) confirment la publication et la relecture le 14/12 à 23 h 03 Paris, avec le même digest.

- Nouvelle image `rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-api:0251d7d481437cae623ae2330fcf6299127cf415-49403783808-1`, digest `sha256:001616e490739efd6129895c79bd4bffa2315407389858c1e661281f9aa966d8`.
- Image de retour arrière immédiat : `rg.fr-par.scw.cloud/og-mariage-registry/og-mariage-api:4d21be22385dd734312d3517d0be69ec01c0618d-49367914654-1`, digest `sha256:7c5cf6a8b067ae5c60776834504254f2a34d62bd3f29b12a9c1097a4b0c527bc` (voir §151). Conserver le verrou pendant toute incohérence API/interface.
- Captures Scaleway : région PAR, registre og-mariage-registry, image og-mariage-api, port 3000, préfixe du nouveau tag sélectionné conforme. Le propriétaire confirme ensuite le statut Ready du conteneur. Tag actif complet après déploiement non revérifié ; aucun changement de worker, Job de sauvegarde ou migration SQL rapporté.
- Prochaines étapes : contrôler /readyz puis /v1/photos verrouillé, vérifier actualisation GitHub Pages et nouveau texte, tester Enregistrer sur iPhone/iPad et Android, annulation et doubles clics, puis retrait et restauration admin réels. Après recette, réenregistrer l’ouverture automatique du 01/01/2027 à 08 h Paris et vérifier le verrouillage programmé. Aucun de ces nouveaux tests réels n’est encore confirmé. Coût supplémentaire non mesuré. PR #24 non modifiée.

## 176. Contrôles API après déploiement PR25 (14/12/2026, Europe/Paris)

Les deux captures navigateur transmises par le propriétaire montrent `/readyz` avec `{"status":"ready"}` et `/v1/photos` avec `GALLERY_LOCKED` et le message « La galerie ouvrira bientôt. ». Les corps JSON attendus sont confirmés ; codes HTTP et tag actif complet non affichés. La galerie reste verrouillée. Prochain test : actualiser la PWA sur iPhone et contrôler le nouveau message fixe annonçant 9 h, avant toute ouverture temporaire. Aucun autre changement d’infrastructure ni de données. Coût non mesuré.

## 177. Recette du message de galerie verrouillée et ajustements demandés (14/12/2026, Europe/Paris)

La capture du propriétaire confirme l’affichage du nouveau message de la PR25 dans la PWA. Le propriétaire demande de descendre le texte et le symbole de verrouillage, jugés trop hauts, et de remplacer exactement le message par « Rendez-vous demain (01/01) à 9h pour voir toutes les photos ! ». Proposition assistant : déplacer également le petit cœur avec le bloc, d’environ 10 à 12 % de la hauteur de l’écran, avec adaptation responsive ; position précise à valider visuellement. Conserver la charte graphique. Correction frontend à réaliser ultérieurement, sans changement des règles d’ouverture 8 h / 9 h ni de l’API. Aucun changement de code ou déploiement effectué. Poursuivre les tests Enregistrer et restauration avant de regrouper les correctifs. Coût non mesuré.

## 178. Recette réelle du bouton Enregistrer sur iPhone (14/12/2026, Europe/Paris)

Le propriétaire confirme le succès du parcours demandé sur iPhone : bouton unique Enregistrer, ouverture du partage natif et enregistrement dans la photothèque. Validation déclarative sur appareil réel, sans comparaison binaire du fichier ni mesure de durée. Annulation du partage, clics répétés, Android et restauration administrative restent à tester. Après recette, rétablir l’ouverture automatique du 01/01/2027 à 08 h Paris et contrôler le verrouillage. Aucun changement de code ni d’infrastructure effectué par l’assistant. Coût non mesuré.

## 179. Annulation du partage iOS validée

Le propriétaire confirme que l’annulation du partage natif après Enregistrer fonctionne sur son iPhone, sans téléchargement ni nouvelle page Safari. Prochain test : clics répétés, absence de changement visuel, ouverture unique du partage puis réutilisation du bouton. Android et restauration administrative restent à tester. Aucun changement de code ou d’infrastructure.

## 180. Protection contre les clics multiples validée sur iPhone (Europe/Paris)

Le propriétaire confirme le succès du test de clics répétés sur Enregistrer : pas d’assombrissement, un seul menu de partage et bouton réutilisable après fermeture. Validation déclarative sur appareil réel. Restent la recette Android et la restauration administrative. Aucun changement de code ni d’infrastructure. Après les essais, rétablir l’ouverture automatique du 01/01/2027 à 08 h Paris et vérifier le verrouillage.

## 181. Report de la recette Android

Le propriétaire demande de reporter le test de téléchargement Android à la répétition générale du 19/12/2026, conformément à la proposition précédente. Test non réalisé, non validé. Poursuivre la recette de la section Photos retirées dans l’administration : vérifier liste, miniature et commande de restauration avant tout essai de restauration. Après recette, rétablir l’ouverture automatique du 01/01/2027 à 08 h Paris et vérifier le verrouillage. Aucun changement de code ni d’infrastructure.

## 182. Recette réelle de la restauration administrative PR25

La capture du propriétaire confirme la présence de la section Photos retirées, de la miniature, du nom et de la date de retrait ainsi que du bouton Restaurer. Le propriétaire confirme ensuite l’affichage du message de confirmation et la réapparition de la photo dans la galerie après restauration. Parcours de restauration validé sur environnement réel ; disparition de la liste des retraits et ouverture/enregistrement de l’original restauré non explicitement confirmés. Android reporté au 19/12. Restent les ajustements graphiques et textuels du §177. Demander au propriétaire de réenregistrer le 01/01/2027 à 08 h Paris afin de rétablir l’ouverture automatique, puis vérifier le verrouillage. Aucun changement de code ni d’infrastructure effectué par l’assistant.

## 183. Validation complète de la restauration administrative PR25

Le propriétaire confirme sur appareil réel que la photo restaurée a disparu de la liste Photos retirées et qu’elle peut être enregistrée normalement depuis la galerie. Ces confirmations complètent le §182 : recette fonctionnelle de la restauration administrative entièrement validée. Le téléchargement Android demeure reporté au 19/12/2026. Corrections graphiques et textuelles du §177 à traiter via Codex. La remise en état du verrouillage et de l’ouverture automatique à 08 h reste à confirmer. Aucun changement de code ni d’infrastructure effectué par l’assistant.

## 184. Remise en état de la galerie après recette PR25

Le propriétaire confirme le verrouillage de la galerie et l’ouverture automatique programmée au 01/01/2027 à 08 h Europe/Paris après les tests de restauration. La recette iPhone et administrative PR25 est terminée ; Android reste reporté au 19/12. Les ajustements graphiques et textuels du §177 sont confiés à Codex, sans fusion ni déploiement autorisés. Aucun changement de code ni d’infrastructure effectué par l’assistant.

## 185. Relevé budgétaire Scaleway du 14 décembre 2026

Deux captures Billing/Consumption du projet Mariage-311226, coût HT, pages 1 et 2 : Registry 0,05 €, Secret Manager 0,05 €, PostgreSQL CPU 1,03 € et stockage 0,06 €, Containers CPU 0,18 € + RAM 0,08 € - franchise 0,26 €, Jobs CPU 0,01 € + RAM 0,01 € - pack 0,02 €, Object Storage 0,01 € - essai gratuit 0,01 €. Total brut 1,48 €, déductions 0,29 €, net 1,19 € HT soit 1,43 € TTC à TVA supposée 20 %, marge 18,57 € TTC sur plafond 20 €. Filtre de dates et facture définitive non visibles. Comparaison au §56 : +0,30 € HT dont +0,29 € SQL et +0,01 € secrets, sous réserve de périmètre comparable. Les offres gratuites ne garantissent pas la gratuité future.

Tarifs publics consultés : https://www.scaleway.com/fr/tarifs/managed-databases/ (SQL 0,13572 €/vCPU/h HT, stockage 0,000272 €/Go/h), https://www.scaleway.com/fr/tarifs/serverless/ et https://www.scaleway.com/fr/tarifs/storage/. Risque budgétaire principal : les deux Jobs toutes les cinq minutes peuvent maintenir la base éveillée (fenêtre minimale de facturation de cinq minutes). Sur 108 h du 31/12 à minuit au 04/01 à midi, 0,25/0,5/1 vCPU moyen facturé correspond à environ 4,40/8,79/17,59 € TTC de CPU SQL, hors autres charges. Hypothèses de sensibilité, pas des mesures. Mesurer lors de la répétition du 19/12 et examiner la facturation après délai de remontée, sans modifier la cadence définitive sans accord. Conserver le modèle 4 Mo/original + 0,67 Mo dérivés et une copie de sauvegarde : 34,68/86,7/173,4 Go pour 4 000/10 000/20 000 photos, hors stage et versions supplémentaires. Vérifier solde et échéance de l’offre 750 Go ainsi que les transferts sortants. Aucun changement de code ni d’infrastructure effectué.


## 186. Galerie verrouillée — PR #26 ouverte le 14 décembre 2026

[PR #26](https://github.com/JackA08/photos-mariage/pull/26) vers main, branche `fix/og-galerie-verrouillee` créée depuis `0251d7d481437cae623ae2330fcf6299127cf415`, commit `c1c593f636026a39c7f2ce88831cfdfe2ad4c2ef`.

Annonce exacte « Rendez-vous demain (01/01) à 9h pour voir toutes les photos ! ». Ouverture programmée inchangée au 01/01/2027 à 08 h Europe/Paris (§184). Le cadenas, le titre et le cœur descendent ensemble. Ajustement du filet doré sur les écrans courts. Fichiers modifiés : index.html, style.css, service-worker.js et les tests frontend frontend.test.js et service-worker.test.js dans backend/test.

Captures locales avant/après sous Chromium, état verrouillé simulé. Déplacements mesurés arrondis : 320 × 568 (+78 px), 390 × 844 (+93 px), 430 × 932 (+103 px), 1280 × 800 (+106 px). Texte exact et retour à l’accueil vérifiés, aucun chevauchement visible ni défilement sur ces formats. Tests frontend, service worker et client API : 20/20 réussis. Vérification du cache PWA sur serveur local : 25 ressources, nouveau HTML et CSS présents, ancien cache retiré et cache tiers conservé. git diff --check réussi.

Test Android réel prévu le 19 décembre. Aucune intervention sur l’infrastructure, le backend, les règles de galerie, les actions photo ou la PR #24. PR #26 en attente de validation, aucune fusion ni mise en production.

## 187. Fusion PR26 — correction graphique galerie verrouillée (Europe/Paris)

Après contrôle du diff et accord explicite du propriétaire (« go »), GitHub confirme la fusion de la PR #26 dans main au commit `9f0abcd480c4b889d8ce162eae48e16bd1a11fcc`, HEAD contrôlé `c1c593f636026a39c7f2ce88831cfdfe2ad4c2ef`. Les 20 tests locaux et les mesures graphiques sont déclarés par Codex (§186), non réexécutés par l’assistant. Aucun changement de backend ni de Scaleway. La publication effective GitHub Pages et le rendu sur iPhone restent à confirmer. Prochain contrôle : actualiser la PWA, vérifier le texte exact et le positionnement du cadenas/texte/cœur, sans ouvrir la galerie. La programmation automatique à 08 h reste inchangée. PR24 non modifiée par cette intervention ; coût non mesuré.

## 188. Validation visuelle de la PR26

Le propriétaire confirme que la première capture après fusion affichait encore l’ancienne version. Après actualisation, il confirme que la nouvelle version est visible et accepte de conserver le positionnement actuel pour le moment. Correction graphique validée pour la suite du projet, sans nouveau développement demandé. Aucun changement de code ni d’infrastructure effectué. Poursuivre le cadrage de l’export global administrateur pendant les travaux Codex sur la PR24.

## 189. Validation du besoin d’enregistrement multiple côté invité

Le propriétaire valide l’évolution proposée : bouton Sélectionner en haut de la galerie, sélection/désélection des miniatures, compteur, Annuler et bouton Enregistrer (X) fixe en bas, sélection conservée entre pages et filtres, compatible Toutes les photos et Mes Photos, sans Tout sélectionner. Originaux sans compression, aucun ZIP ni application à installer. Limites de précaution initiales 20 photos et 100 Mo par lot. Sur iOS/iPadOS, préparer les fichiers puis second clic explicite pour partage natif de plusieurs fichiers avec contrôle canShare, annulation sans téléchargement de secours ; Android et ordinateur : téléchargements successifs ou alternative explicite compatible. Les capacités réelles de partage et d’enregistrement groupé, notamment HEIC, restent à tester sur téléphones. Préserver les droits de visibilité et le verrouillage, gérer les erreurs, la mémoire et les reprises. Privilégier frontend seul, conserver l’enregistrement individuel, retrait/restauration et règles 08 h/09 h. Prompt de développement fourni au propriétaire pour Codex ; lancement non encore confirmé. Aucune fusion, aucun déploiement, aucun test Scaleway autorisé. Ne pas modifier PR24 ni le chantier export administrateur. Coûts additionnels possibles de trafic/API, non mesurés. Aucun changement de code ni d’infrastructure effectué par l’assistant.


## 190. Sélection multiple des originaux invités — 14 décembre 2026

Branche [feat/og-selection-photos](https://github.com/JackA08/photos-mariage/tree/feat/og-selection-photos) publiée depuis main 9f0abcd, commit c8f8b16. [PR vers main à retrouver par branche](https://github.com/JackA08/photos-mariage/pulls?q=is%3Apr+head%3Afeat%2Fog-selection-photos). [Rapport, douze captures et protocole de recette](https://github.com/JackA08/photos-mariage/blob/c8f8b16/docs/selection/README.md).

Sélection conservée entre pages et filtres, limites O&G de 20 photos et 100 Mo décimaux. Originaux en série avec revalidation des droits. Second clic de partage sur iOS, demandes successives ailleurs et reprise manuelle. Cache PWA renouvelé. 20 tests Node ciblés réussis, contrôle de syntaxe et git diff --check réussis. Parcours Chromium locaux réussis aux quatre formats, API et mobiles simulés, cinq téléchargements locaux vérifiés octet par octet. Retrait et restauration simulés. Le système peut bloquer les téléchargements ou ne pas proposer l’enregistrement groupé. Trafic supplémentaire possible, coût non mesuré. Recette sur appareils physiques à réaliser après accord, notamment HEIC et lots mixtes pour la répétition du 19/12.

Aucune modification de l’API, de la base, de l’infrastructure, des horaires ou des autres chantiers. Aucun test Scaleway, aucune fusion ni aucun déploiement.


## 191. Récupération des originaux sur Windows — PR #27 ouverte le 14 décembre 2026

[PR #27](https://github.com/JackA08/photos-mariage/pull/27) vers main, branche `feat/export-originaux-windows`, commit `2d79a17acca039c4e77e81016d5db953a61de59c` issu de `9f0abcd480c4b889d8ce162eae48e16bd1a11fcc`. Douze fichiers ajoutés uniquement dans [outils/export-originaux-windows](https://github.com/JackA08/photos-mariage/tree/2d79a17acca039c4e77e81016d5db953a61de59c/outils/export-originaux-windows). Guide README.md, inventaire.sql DBeaver, lancement Lancer.cmd après installation de Python 3.12, rapport TESTS.md.

Choix du CSV pour éviter un nouvel accès SQL permanent. Lecture S3 avec Boto3, interface Tkinter, contrôle d’espace, SHA-256 et taille, reprise locale SQLite, rapport par objet, photos retirées incluses. Classement par nom et prénom saisis. Pour les homonymes exacts, une colonne groupe permet une distinction manuelle si elle est connue. Les objets sans correspondance sont signalés séparément. Seconde source limitée à la version vérifiée de og-mariage-backup-2026 avec contrôle d’intégrité.

Tests locaux fictifs : 17/17 réussis, y compris depuis l’archive extraite. PostgreSQL local PGlite avec migrations 001 à 009, fenêtre Tk sur écran virtuel avec quatre images générées. 20 000 petits JPEG et 200 invités simulés, 20 000 revérifiés sans nouveau téléchargement. Budget de 160 Go simulé. Restent à valider sur le poste Windows 11 le lancement natif, DPAPI, DBeaver et, uniquement après accord, les droits et transferts Scaleway. Aucun accès aux photos réelles, aucune clé créée, aucune intervention sur l’application, l’infrastructure ou la PR #24. Aucun abonnement requis. Trafic et requêtes S3 potentiellement facturables, non mesurés. Pas de fusion ni déploiement.

## 192. Arbitrages backlog du 14 décembre 2026

Décisions explicites du propriétaire : 29 tâches conservées, 5 abandonnées, 4 à discuter. Abandon F01 albums, F02 favoris, F04 export global admin remplacé par outil Windows, F05 export par date/période, E05 consignes d’utilisation supplémentaires. Conservation D01–D03 (charge PR24, export Windows, sélection multiple invité), T01–T09 et T11–T13 (recettes), E01–E04 et E06–E15 (exploitation). À discuter F03 retraitement administratif, F06 tableau de supervision, F07 alertes, T10 permissions. Recommandations de ChatGPT non encore validées : abandon des trois nouveaux développements F03/F06/F07 au profit des reprises automatiques et outils existants, conserver T10 contrôles manquants de permissions. Le propriétaire précise qu’il ne pourra pas intervenir les 31/12 et 01/01 : privilégier autonomie et reprise sans intervention, contrôle 07 h automatique, distinguer procédure de secours préparée et intervention effective non garantie. QR statique possible dès maintenant sur https://jacka08.github.io/photos-mariage/ sous réserve de conserver cette adresse, test avant impression. Object Lock Compliance 30 jours conservé, activation après purge autorisée le 30/12 ; intégrer stockage résiduel jusque début février selon dernière version protégée et vérifier les tarifs. Source officielle https://www.scaleway.com/en/docs/object-storage/how-to/use-object-lock/. Aucun changement de code ni d’infrastructure effectué. Planning proposé : 15–18/12 terminer et recetter les trois chantiers, 19/12 répétition, 20–23/12 correctifs indispensables, 24–29/12 stabilisation, 30/12 préparation définitive, 31/12–04/01 exploitation automatique, export et arrêt progressif après contrôles. Dates intermédiaires proposées, non garanties. Lancement de l’enregistrement multiple non confirmé par retour Codex à ce stade.


## 193. PR #24 actualisée — charge locale et répétition O&G (14 décembre 2026 à 23:49, Europe/Paris)

[PR #24](https://github.com/JackA08/photos-mariage/pull/24) ouverte vers `main`, branche `codex/issue-21-charge-upload`, commit `072118f9fefd825e12a6bbe5b4862c52eaa292da`. Base contrôlée `9f0abcd480c4b889d8ce162eae48e16bd1a11fcc` avec les PR #23, #25 et #26 déjà fusionnées. Conflits résolus dans les tests Chromium et cache PWA. Aucun fichier applicatif, accès Scaleway, test réel, fusion, déploiement, nouveau réglage, ouverture ni suppression de données par ce jalon. Les branches concernant la sélection des originaux et l’export sont hors périmètre.

- **Preuves locales.** 5/10/25/50 invités, dix photos par invité, un transfert actif, JPEG et HEIC : 50/100/250/500 originaux respectivement, tous sécurisés et relus, ainsi que les 900 versions secondaires, sans doublon. Envoi à 50 en 2 min 52 s et 302 confirmations temporairement refusées puis récupérées. Huit photos rendues par scénario, contrôle complémentaire de deux HEIC parmi huit dérivations. Les paliers 100/200 ont été arrêtés avant tout envoi par le contrôle disque. 71 tests backend, Chromium envoi/galerie/admin et requête de rapprochement PostgreSQL en lecture seule validés. [Rapport et preuves](https://github.com/JackA08/photos-mariage/blob/072118f9fefd825e12a6bbe5b4862c52eaa292da/docs/RAPPORT-CHARGE-REPRISE.md)
- **Diagnostic.** Les 337 anciens 429 à 50 venaient du créneau unique de confirmation de l’instance locale. L’attente et les reprises expliquent le délai long avant preuve. Le verrou de réservation, les trois connexions du pool, les dérivations et la file de sauvegarde sont des limites séparées. La simulation prolongée 4 000/10 000/20 000 suppose une pointe et une cadence donnée. Les performances Scaleway et 200 simultanés restent à prouver.
- **19 décembre, répétition maintenue.** Paliers 5/10/25/50/100/200 préparés sur l’infrastructure en place. Le propriétaire doit autoriser le premier lancement puis valider les preuves, la vidange des files et le budget avant chaque hausse. Gardes de date (19–22 décembre selon accord), hôte et bucket, nombre, durée, volume et arrêt. Consultation après ouverture séparément autorisée. Android, iPhone, reprise réseau, vérification de la version S3, rattrapage des dérivés et recouvrement entre les deux Jobs à mesurer. Aucun changement de CRON ou de date d’ouverture demandé par ce jalon. [Protocole](https://github.com/JackA08/photos-mariage/blob/072118f9fefd825e12a6bbe5b4862c52eaa292da/docs/RECETTE-CHARGE-SCALEWAY.md)
- **Budget.** Dernier relevé connu 1,43 € TTC, 18,57 € de marge sur 20 €. Réserve proposée pour la recette de 2 € TTC comprise dans le plafond. Pour 20 000 photos, l’hypothèse explicite de 0,50 vCPU SQL moyen et les coûts modélisés donnent 18,76 € TTC en comptant le relevé et cette réserve. À 1 vCPU moyen, 27,55 € TTC. Le prix contractuel et le reliquat des franchises restent à confirmer. Les FAQ officielles ont été revues, les grilles publiques étant bloquées dans cet environnement. Priorité au delta SQL d’une période inactive, de passages vides, puis d’un lot avec les deux Jobs avant de fixer le dimensionnement. Dépense Scaleway de cette reprise : 0 €. [Budget et méthode de mesure](https://github.com/JackA08/photos-mariage/blob/072118f9fefd825e12a6bbe5b4862c52eaa292da/docs/BUDGET-CHARGE-O-G.md)

## 194. Backlog définitif — validation des quatre derniers arbitrages (14 décembre 2026)

Le propriétaire valide explicitement : F03 retraitement administratif manuel, F06 nouveau tableau de supervision, F07 alertes automatiques **abandonnés** ; T10 contrôle des permissions de sécurité **conservé**. Aucun arbitrage fonctionnel restant parmi les 38 lignes initiales : **30 conservées, 8 abandonnées**. Les suppressions du backlog ne suppriment aucun mécanisme de reprise automatique, journalisation, outil de supervision existant ni contrôle d’intégrité. L’application doit rester autonome les 31/12 et 01/01 ; aucun nouveau développement de confort hors périmètre sans nouvelle décision explicite.

### Backlog de référence (remplace la vue d’arbitrage du §192, sans effacer l’historique)

| ID | Travail conservé | État / jalon |
| --- | --- | --- |
| D01 | PR #24 banc de charge | Actualisée, tests locaux jusqu’à 50 invités ; 100/200 bloqués par garde disque ; revue et autorisation avant recette réelle (§193) |
| D02 | Outil Windows d’export par invité | Livrable et tests locaux disponibles selon §191 ; validation Windows et Scaleway à faire |
| D03 | Enregistrement multiple côté invité | Branche publiée, 20 tests ciblés réussis selon §190 ; revue, identification de la PR et recette physique à faire |
| T01 | Charge réelle Scaleway | Paliers progressifs autorisés séparément, recette du 19/12 selon §193 |
| T02 | Traitement massif des miniatures et aperçus | À mesurer pendant la charge |
| T03 | Sauvegarde massive des originaux | À mesurer pendant la charge |
| T04 | HEIC/HEIF | Recette physique à compléter |
| T05 | Photos 48 MP | À compléter |
| T06 | Photos jusqu’à 50 Mo | À compléter |
| T07 | Saturation et reprises | À compléter sur Scaleway |
| T08 | Ouverture automatique 08 h/09 h | À compléter |
| T09 | Récupération d’un original depuis une version S3 de sauvegarde | À compléter |
| T10 | Permissions de sécurité | Contrôles résiduels en lecture/essais autorisés : accès galerie, retrait par reçu, séparation IAM et droits de secours/export |
| T11 | Recette export Windows | À faire sur poste utilisateur et avec données de test, accès réels sur accord |
| T12 | Enregistrement individuel Android | 19/12 |
| T13 | Enregistrement multiple iPhone/Android | Après disponibilité du code, recette réelle le 19/12 si prêt |
| E01 | Procédure de secours | À préparer, sans intervention prévue du propriétaire les 31/12 et 01/01 |
| E02 | Budget Scaleway 20 € TTC | Suivi, dernier relevé 1,43 € TTC ; projections §193, non garanties |
| E03 | Répétition générale | 19/12 |
| E04 | QR code statique | À créer/tester sur https://jacka08.github.io/photos-mariage/ avant impression |
| E06 | Purge complète des tests | 30/12, accord spécifique requis et zéro données de test prouvé |
| E07 | Object Lock Compliance 30 jours | 30/12 après purge et accord, coûts résiduels à vérifier |
| E08 | Deux Jobs toutes les cinq minutes | 30/12, accord et vérification effective |
| E09 | Vérification programmation galerie | 30/12 |
| E10 | Gel de l’application | Avant premiers envois réels 31/12 |
| E11 | Contrôle automatique des sauvegardes | 01/01/2027 07 h Europe/Paris |
| E12 | Fermeture des envois | 03/01/2027 20 h Europe/Paris |
| E13 | Finalisation puis arrêt des Jobs | Après vérification des files, fenêtre cible jusqu’au 04/01 midi, à prolonger si nécessaire |
| E14 | Export et deux copies personnelles indépendantes | Après mariage, intégrité et complétude vérifiées |
| E15 | Arrêt progressif des ressources payantes | Après contrôles et accord ; conserver versions Compliance jusqu’à expiration individuelle |

**Abandonnés (8)** : F01 albums, F02 favoris, F03 retraitement administratif manuel, F04 export global dans O&G (remplacé par D02), F05 export par date/période, F06 nouveau tableau de supervision, F07 nouvelles alertes automatiques, E05 consignes supplémentaires d’utilisation. Ne pas réintroduire sans arbitrage.

**Planning de référence** : 15–18/12 revue des livrables et préparation des essais, recette export et QR ; 19/12 répétition générale et charge réelle progressive selon protocole §193, dans les limites autorisées ; 20–23/12 correctifs indispensables et non-régression ; 24–29/12 stabilisation, sécurité, budget et secours ; 30/12 mise en service après accords ; 31/12–04/01 exploitation automatique ; ensuite export, contrôles et arrêt progressif. Les dates intermédiaires sont des objectifs, pas des garanties. Aucun changement de code, d’infrastructure, de PR ou de données. Seul ce journal est actualisé.


## 195. PR #24 — autonomie du mariage et fin de la préparation (14 décembre 2026 à 23:51, Europe/Paris)

Le §192 indique que le propriétaire ne pourra pas intervenir les 31 décembre et 1er janvier. Le protocole du 19 demande de vérifier le fonctionnement sans intervention des deux Jobs, le contrôle automatique de 07 h, la reprise et la visibilité 08 h/09 h. Un secours humain éventuel ne remplace pas ces vérifications. Les versions Compliance tardives peuvent prolonger la facturation du stockage jusqu’au début février. La [PR #24](https://github.com/JackA08/photos-mariage/pull/24) porte désormais le commit `005360d805e9195a5f0eebc5b9d8a6622a652394`. Le changement est documentaire. Les résultats et limites du §193 restent valides. Aucun changement Scaleway, test réel, ouverture, purge ou fusion. [Protocole](https://github.com/JackA08/photos-mariage/blob/005360d805e9195a5f0eebc5b9d8a6622a652394/docs/RECETTE-CHARGE-SCALEWAY.md) · [Budget](https://github.com/JackA08/photos-mariage/blob/005360d805e9195a5f0eebc5b9d8a6622a652394/docs/BUDGET-CHARGE-O-G.md)

## 196. Revue et fusion PR28 — sélection multiple (Europe/Paris)

Le propriétaire autorise explicitement la fusion de la PR #28 si revue favorable. Diff examiné au HEAD c8f8b1645d9d8706df9fa8583d1e60a01eaa67b1 : gallery-ui.js, index.html, style.css, service-worker.js, test cache, script Playwright et documentation/captures. Aucun backend, SQL, infrastructure, upload ni règles horaires modifiés. Contrôles : sélection persistante, limites 20/100 Mo, lecture séquentielle, second clic iOS, gestion annulation, alternatives manuelles, cache renouvelé et droits vérifiés par API existante. Rapport Codex : 20 tests ciblés, parcours simulés, cinq fichiers locaux identiques ; non réexécutés par ChatGPT ; aucun run pull_request retourné pour HEAD. Limites non bloquantes pour recette : mémoire réelle, HEIC, téléchargements bloqués, surcroît d'appels API (deux par photo au minimum et contrôle toutes les cinq secondes), délai de détection d'un retrait/verrouillage et impossibilité de révoquer les fichiers déjà remis au système. À mesurer le 19/12 ; si échec, corriger ou retirer la fonctionnalité avant mariage. Fusion GitHub confirmée au commit 9bdc915d8ad30efca4d427fd3122dac76a5cdea0, méthode merge avec SHA attendu. Aucun déploiement Scaleway requis ni effectué ; publication Pages automatique à vérifier, galerie à conserver verrouillée hors recette autorisée. 0 run push retourné au contrôle immédiat. PR24/27 non modifiées par cette intervention ; vérifier leur compatibilité avec main actualisé. Prochaine étape : actualisation iPhone, recette sélection et enregistrement groupé sur photos jetables après autorisation d'ouverture temporaire, puis reverrouiller et confirmer programmation 01/01 08h. Android le 19/12. Coût additionnel non mesuré.

## 197. Recette iPhone PR28 — lot de cinq photos et ajustement ergonomique

Le propriétaire confirme que le bouton Sélectionner est visible sur PC mais absent dans la session Safari normale, y compris après actualisation avec ?v=28. En navigation privée Safari sur iPhone, le bouton apparaît : ancienne version/cache de la session normale fortement suspecté, cause précise non isolée. Ne pas effacer IndexedDB, reçus ou données de navigation. Le propriétaire confirme le succès de la recette d'enregistrement groupé de cinq photos sur iPhone en navigation privée. Demande : supprimer la sélection après enregistrement. Proposition : après résolution réussie du partage natif, vider la sélection et revenir à la galerie normale ; conserver la sélection en cas d'annulation ou d'erreur. La résolution du partage ne prouve pas l'écriture effective dans Photos. Ne pas changer le parcours Android sans traiter les téléchargements silencieusement bloqués. Restent à tester 10/20 photos, annulation et cas limites, Android le 19/12 et actualisation sûre de la PWA. Aucun changement de code ni d'infrastructure effectué ; correctif à confier à Codex, fusion séparée après revue et accord.

## 198. Retour à la galerie après partage natif — PR #29

[PR #29](https://github.com/JackA08/photos-mariage/pull/29) ouverte vers main, branche `fix/og-fin-partage` issue de `9bdc915`, commit `4f0846c`. Après résolution réussie du partage natif du lot actif, la sélection est vidée et la galerie reprend son fonctionnement normal. Annulation, erreur de partage et téléchargements sans confirmation conservent les choix. La résolution du partage ne garantit pas l’écriture dans Photos.

Tests locaux réussis, 20/20 tests Node ciblés, npm run check, git diff --check et parcours Chromium 156 aux quatre formats. Partage mobile simulé, erreur puis reprise, annulation, blocage des téléchargements, cinq fichiers téléchargés localement, enregistrement individuel et retrait/restauration simulés. Cache PWA v2-fin-partage, rechargement à l’installation, 25 ressources vérifiées en local dont le JS corrigé, ancien cache O&G retiré et cache tiers conservé. Aucun effacement des reçus ni d’IndexedDB.

La recette iPhone du §197 concerne la PR #28. Après autorisation de publication, contrôler la mise à jour en session Safari normale et PWA, puis le retour après partage et le maintien des choix après annulation. Aucun test Scaleway, aucune fusion ni aucun déploiement.

## 199. Recette iPhone PR28 — lot de vingt photos

Le propriétaire confirme le succès de l'enregistrement de 20 photos sur iPhone. Demande ergonomique supplémentaire : rendre explicite la limite de vingt photos simultanément près du bouton Enregistrer. Proposition : compteur dynamique « Enregistrer (X/20) » et mention « 20 photos maximum à la fois » sous le bouton. Maintenir le plafond de 100 Mo. Regrouper avec la désélection après partage réussi (§197) dans le prochain correctif Codex ; aucune modification du code ou de l'infrastructure effectuée. Durée, formats exacts et poids du lot non mesurés. Recette Android et annulation du partage multiple encore à confirmer.

## 200. Revue et fusion PR29 — désélection après partage natif

Après revue des quatre fichiers modifiés (gallery-ui.js, service-worker.js, backend/test/service-worker.test.js, scripts/test-selection.py), le propriétaire donne explicitement son accord (« fusionne »). HEAD vérifié 4f0846c8b229102fdcdadd133c5e4bf6ce40a97f, fusion confirmée dans main au commit 20a3ee04dd8f5b26023fbc2de1531e4c1314545c. Après résolution du partage natif, reset de la sélection ; annulation/erreur conservent les choix ; téléchargements Android et ordinateur inchangés. Limite de 20 photos déjà affichée selon le propriétaire, donc pas de changement de libellé demandé (rectification du §199). Nouveau cache v2-fin-partage, préchargement avec cache reload ; ne pas effacer IndexedDB ni les reçus. Tests Codex 20/20 et Chromium rapportés, non réexécutés par ChatGPT. Aucun changement backend ni Scaleway. Publication GitHub Pages à confirmer (0 run push retourné au contrôle immédiat). Restent à valider sur iPhone en session normale : actualisation, partage réussi et désélection, annulation et conservation de la sélection. Aucun autre merge ni changement de données effectué. Garder la galerie verrouillée hors recette autorisée et vérifier sa programmation finale à 08h le 01/01/2027.

## 201. Recette physique PR29 — correctif fonctionnel validé, actualisation Safari non résolue

Le propriétaire confirme sur iPhone en navigation privée : enregistrement de cinq photos et retour automatique au mode normal OK ; annulation du partage de cinq photos et conservation de la sélection OK. L'actualisation en navigation normale reste en échec malgré la PR29. Les essais précédents de 5 et 20 photos sont acquis (§197 et §199). La recette fonctionnelle iPhone de la sélection multiple est favorable pour les parcours essayés, mais la recette d'actualisation PWA reste ouverte et Android reste prévu le 19/12. Cause précise non isolée ; demander un diagnostic ciblé des caches HTTP, service worker et cycle de mise à jour, sans effacement de données locales ni changement des envois. Aucun nouveau changement de code, d'infrastructure ou fusion effectué. Ne pas considérer le renouvellement du cache de PR29 comme une résolution démontrée.

## 202. Revue préparatoire PR27 et PR24

À la demande du propriétaire, revue sans fusion des PR27 et PR24. GitHub retourne open et mergeable=false pour les deux au contrôle, après les fusions PR28/29 ; cause exacte du statut PR27 non isolée (diff limité aux douze fichiers de l'outil indépendant). PR24 touche notamment backend/test/service-worker.test.js, à réconcilier avec le cache PR29. PR27 HEAD 2d79a17acca039c4e77e81016d5db953a61de59c : lecture des modules récupération, stockage, index local, interface, SQL et lanceur ; opérations S3 ListObjectsV2/GetObject, vérification taille/SHA, secours par version explicite, DPAPI facultatif. Revue favorable de principe, recette Windows et permissions réelles indispensables ; tests Codex non réexécutés. PR24 HEAD 005360d805e9195a5f0eebc5b9d8a6622a652394 : revue du lanceur réel et protocole, garde de dates 19–22/12, plafond et arrêt, audit avant hausse. Pas de preuve de capacité 100/200 ni de coût contractuel. Revue préparatoire favorable, pas audit exhaustif de tous modules. Les deux outils peuvent être utilisés depuis leurs branches sans fusion, sous réserve d'accord distinct pour accès et essais réels. Recommander mise à jour des branches par Codex et tests de non-régression avant fusion. Priorité immédiate : installation locale Windows PR27 puis recette autorisée sur données de test ; préparation PR24 sans lancement réseau avant accord et date. Aucun code, infrastructure, données, fusion ou test Scaleway modifié/exécuté.

## 203. Actualisation Safari normale finalement observée

Le propriétaire signale que la nouvelle interface apparaît désormais en navigation normale Safari sur iPhone, après les essais précédemment effectués en navigation privée. Un délai de propagation/cache ou de cycle du service worker est plausible, sans preuve de la cause exacte ni mesure du délai. Recommandation : suspendre tout nouveau correctif de cache non indispensable, contrôler les mises à jour lors de la répétition du 19/12 et privilégier le gel avant mariage. Confirmer le correctif PR29 en navigation normale avant clôture complète. Aucun changement de code ou d'infrastructure effectué.

## 204. Fin de session — reprise de la recette Windows

Le propriétaire interrompt la session car son quota Codex est atteint. À la prochaine session, priorité à la recette locale de l'outil Windows PR27 : télécharger/extracter la branche feat/export-originaux-windows, repérer outils/export-originaux-windows, vérifier Python 3.12 et lancer Lancer.cmd, puis préparer l'inventaire DBeaver et les droits S3 strictement en lecture seule. Téléchargement et installation non confirmés à ce stade. Essai sur photos jetables et contrôle des originaux, classement, empreintes et reprise uniquement après accord pour accès réel. Les PR27 et PR24 restent à actualiser sur main par Codex lorsque son quota le permettra ; prompts fournis, aucune fusion. PR24 reste sans exécution Scaleway avant accord spécifique et fenêtre de répétition 19–22/12. PR28/29 fusionnées, recette iPhone fonctionnelle validée en navigation privée ; nouvelle interface apparue ensuite en navigation normale, délai de mise à jour non mesuré, ne pas lancer de nouveau correctif cache pour le moment. Android et répétition le 19/12. Dernier état de verrouillage de la galerie après les essais non reconfirmé : vérifier avec le propriétaire à la reprise, conserver ouverture programmée du 01/01/2027 à 08h Paris et règle de publication complète à 09h. Aucun changement de code, d'infrastructure, de données ou de configuration effectué ; seul le journal est actualisé.


## 205. PR #24 — actualisation du banc de charge le 15 décembre 2026

[PR #24](https://github.com/JackA08/photos-mariage/pull/24) rebasée séparément sur main `20a3ee04dd8f5b26023fbc2de1531e4c1314545c` après #28 et #29. Ancien sommet `005360d`, nouveau `586a92180a95d84a43a4e1cb1ecd74db59b0d8fa`. Mise à jour avec vérification du sommet attendu. GitHub confirme la PR ouverte, fusionnable et non fusionnée. L’arbre distant correspond exactement à celui testé.

Conflit unique dans backend/test/service-worker.test.js. Le test utilise le cache réellement installé, contrôle le nettoyage des anciennes versions dont galerie-verrouillee et selection-photos, simule la résolution des URL relatives par Request et vérifie le rechargement. Aucun changement fonctionnel. Les fichiers de la galerie et du service worker sont identiques à main.

Node 22, contrôle syntaxique et 71/71 tests sur chacune des versions PostgreSQL 16 et 18 locales, aucun test ignoré. Chromium valide les envois, la sélection multiple, la sortie après partage réussi et le parcours galerie sur les quatre formats. Banc en boucle locale uniquement, palier de 5 invités, 50 originaux et 50 versions secondaires vérifiés, zéro doublon. Aucun essai Scaleway, aucune fusion ni mise en production.

## 206. PR #27 — actualisation de l’outil Windows le 15 décembre 2026

[PR #27](https://github.com/JackA08/photos-mariage/pull/27) déjà signalée fusionnable au contrôle initial, mais en retard. Rebase indépendant sans conflit sur le même main `20a3ee0`. Ancien sommet `2d79a17`, nouveau `2d76d6072d8c745062d7033f691b6de2456e5a5e`. GitHub confirme la PR ouverte, fusionnable et non fusionnée. Les 12 fichiers de l’outil sont inchangés et constituent la totalité du diff. Arbre distant identique à celui testé.

17/17 tests Python fictifs réussis. Node 22, contrôle syntaxique et 65/65 tests sur PostgreSQL 16 puis 18, aucun test ignoré. Scénarios Chromium d’envoi et de sélection réussis. Le scénario de galerie historique de main échoue sur le cache obsolète photos-mariage-v2-23-sauvegarde. Le scénario actualisé de la #24, exécuté localement sur la #27 sans l’y intégrer, passe aux quatre dimensions. Les changements de #28 et #29 sont conservés. Pas de test Windows natif ni d’accès aux données réelles ou à Scaleway. La recette Windows reste à effectuer selon le §204. Aucun déploiement, aucune fusion ni modification de main.


## 207. PR #24 et #27 — vérification complémentaire après synchronisation

Contrôle du 15 décembre 2026 à 13:31 (heure de Paris). GitHub confirme que les deux PR sont ouvertes et fusionnables sur `main` (`20a3ee04dd8f5b26023fbc2de1531e4c1314545c`). Les commits de fusion des PR #28 et #29 figurent dans l’historique des deux branches. Les fichiers de la galerie et du service worker sont identiques à ceux de `main`. Les branches distantes comportaient déjà les résolutions décrites aux §205 et §206 lors du contrôle final.

- **PR #24, commit `586a92180a95d84a43a4e1cb1ecd74db59b0d8fa`.** Vérification syntaxique et 71 tests Node réussis sur le commit distant avec PostgreSQL 16 local. La résolution du conflit dans le test du service worker valide le cache actif, le nettoyage des versions précédentes et le rechargement des ressources. Les parcours Chromium d’envoi, de sélection, de sortie après partage et de galerie sur quatre dimensions ont réussi. L’essai local de cinq invités et dix photos synthétiques chacun a vérifié 50 originaux et leurs 50 versions de sauvegarde, avec zéro doublon. [PR #24](https://github.com/JackA08/photos-mariage/pull/24)
- **PR #27, commit `2d76d6072d8c745062d7033f691b6de2456e5a5e`.** Synchronisation reproduite sans conflit. Arbre testé identique au commit distant. Vérification syntaxique, 65 tests Node et 17 tests Python réussis. L’inventaire SQL sur PostgreSQL 16 local a contrôlé deux originaux fictifs, la conservation de la version de stockage et l’exclusion des réservations sans original. Les parcours Chromium de sélection et de sortie après partage ont réussi. La recette Windows native reste ouverte. [PR #27](https://github.com/JackA08/photos-mariage/pull/27)

Aucun changement des fonctionnalités existantes lors de la synchronisation, aucun test Scaleway, aucune fusion des PR et aucun déploiement.

## 208. Première recette réelle Windows PR27 — 15 décembre 2026

Le propriétaire a installé et lancé l'outil indépendant de la PR27 sur son PC Windows, exporté l'inventaire SQL via DBeaver en CSV et créé l'application IAM og-export-windows ainsi que la politique dédiée og-export-windows-readonly (ObjectStorageReadOnly, périmètre projet Mariage-311226 selon configuration guidée ; permissions effectives détaillées non auditées indépendamment). Clés non communiquées. Capture du résultat réel : 67 téléchargées, 0 déjà vérifiées, 0 restantes, 0 erreurs, 0 récupérées du secours, 0 sans fiche SQL, 0 anomalies du principal. Rapport Rapport_20261215_135855_128682.csv. Le propriétaire confirme la présence des dossiers par invité et des photos dans OG_TEST. Premier téléchargement et classement validés sur données de test ; contrôles taille/SHA réussis selon l'outil, rapport détaillé non inspecté. Restent à valider : second passage sans nouveau téléchargement, interruption/reprise sur destination distincte, lecture effective d'une version de sauvegarde sans altérer les originaux, permissions et mémorisation DPAPI si souhaitée. Ne pas supprimer ni modifier d'objet distant pour simuler un incident. PR27 non fusionnée. Aucun changement de code ni opération distante effectuée par ChatGPT ; création IAM réalisée par le propriétaire dans la console. Coût du test non mesuré.

## 209. Recette Windows PR27 — deuxième passage sans téléchargement inutile (15 décembre 2026)

Capture utilisateur du second passage : 0 téléchargées, 67 déjà vérifiées, 0 restantes, 0 erreurs, 0 récupérées du secours, 0 sans fiche SQL, 0 anomalies du principal. Rapport Rapport_20261215_201252_141551.csv. Réutilisation des fichiers locaux et contrôle d'intégrité selon l'outil validés ; rapport détaillé non inspecté. Prochaine recette : interruption volontaire puis reprise dans une nouvelle destination locale vide, sans modifier l'export initial ni les objets distants. Récupération effective depuis le secours encore non démontrée ; ne pas altérer les originaux distants pour provoquer un échec. Aucun changement de code ou d'infrastructure, aucune fusion. Coût non mesuré.

## 210. Recette Windows PR27 — interruption et reprise validées (15 décembre 2026)

Le propriétaire confirme que le test d'arrêt volontaire et de reprise fonctionne sur son PC Windows. Compteurs détaillés de ce test non communiqués. Neuf des dix points de la checklist de recette sont validés selon les retours utilisateur. Reste à démontrer le téléchargement effectif depuis une version certifiée du bucket secondaire, sans supprimer ni modifier les originaux distants. Préférer un test non destructif avec un inventaire de recette distinct et un mécanisme contrôlé, ou une lecture directe de version pour vérifier les droits (ne pas confondre avec validation du repli automatique). Aucun changement de code, d'infrastructure ni fusion. Coûts et rapport détaillé restent non vérifiés.

## 211. Recette Windows PR27 — récupération versionnée réelle validée (15 décembre 2026)

Test non destructif avec CSV distinct : une seule ligne SQL correspondant à une sauvegarde vérifiée, clé principale fictive sous originals/TEST-SECOURS/, références de version et empreinte de secours réelles. Premier passage : 67 originaux hors inventaire, 1 anomalie principale simulée, 1 erreur AccessDenied, aucun secours. Politique bucket og-mariage-backup-2026 version 2023-04-17 examinée : application export absente des autorisations. Le propriétaire a ajouté via console une règle Allow allow-export-windows pour son application dédiée, action s3:GetObjectVersion uniquement, ressource og-mariage-backup-2026/originals/*, en conservant les deux règles existantes du job et administrateur. Second passage réel (capture) : 68 téléchargées, 0 déjà vérifiées, 0 restantes, 0 erreurs, 1 récupérée du secours, 67 sans fiche SQL, 1 anomalie principale volontaire. Rapport Rapport_20261215_202934_321219.csv ; propriétaire confirme colonne erreur vide pour la ligne test secours. Le code impose concordance de version explicite, taille et SHA-256 avant validation du téléchargement ; rapport complet non inspecté indépendamment. Les 67 sans fiche SQL résultent du CSV volontairement partiel. Destination affichée C:/OG-Test, différente du chemin de destination distinct recommandé : ne pas considérer son contenu comme export final ni le réutiliser pour l'export du mariage. Recette fonctionnelle des dix points de la checklist PR27 validée, hors audit exhaustif des droits négatifs, mesure des coûts et test réel à 20 000 photos. La mémorisation des clés est cochée sur la capture, mais la restitution DPAPI après redémarrage n'est pas démontrée. Aucun original distant modifié ou supprimé pour ce test ; aucun changement de code ni fusion. La modification de politique a été réalisée par le propriétaire. Capture console précédente : franchise totale 750 Go sur classes Standard Multi-AZ/One Zone jusqu'au 06/03/2027 ; bucket secondaire privé, versioning activé, Object Lock désactivé, chiffrement affiché désactivé, 66 objets et 163,7 Mo au moment de la capture. À contrôler séparément : écart 67 originaux / 66 objets secondaires à cet instant, retard éventuel non diagnostiqué, protection et chiffrement avant mariage. Prochaine étape : actualisation PR27 par Codex si nécessaire, revue et fusion sur accord, puis préparation PR24. Ne pas supprimer de données distantes à partir des rapports.

## 212. Fusion PR27 et PR24 — guide utilisateur export (15 décembre 2026)

Le propriétaire donne son GO pour les deux fusions. PR27 HEAD 2d76d6072d8c745062d7033f691b6de2456e5a5e, diff limité aux douze fichiers de l'outil Windows ; fusion confirmée f7a29c9beaebae0193769081574ee4e32c21b600. PR24 HEAD 586a92180a95d84a43a4e1cb1ecd74db59b0d8fa : statut mergeable=false immédiatement après PR27, puis true lors du nouveau contrôle ; fusion confirmée 47c2ce3ad3f0b15f6129077996311be0fb2274e2. Diff limité aux tests/outils/documentation et package.json. Tests Codex des branches actualisées rapportés aux §205/206, non réexécutés par ChatGPT ; aucun test réel de charge lancé. Aucun redéploiement Scaleway requis ou effectué. Guide utilisateur PDF de quatre pages fourni dans la conversation (Guide_O_G_recuperation_photos.pdf), reprenant préparation du PC, export DBeaver, permissions existantes, téléchargement/reprise, contrôles et deux copies indépendantes. Guide technique permanent dans main/outils/export-originaux-windows/README.md. Utiliser un dossier neuf pour l'export final, attendre la fin effective des envois et sauvegardes, vérifier avant tout arrêt. Les données de test ne constituent pas une sauvegarde finale. Les coûts et la capacité 200 invités restent à vérifier. Prochaine priorité : préparer la répétition du 19/12 et vérifier la galerie verrouillée/programmé, sans opération réelle sans accord.

## 213. Deux évolutions à cadrer avant répétition — vidéos et copie locale des prises de vue

Le propriétaire demande d'ajouter l'intégration vidéo au backlog des fonctionnalités à cadrer (F08), sans engagement de livraison ni développement autorisé. Étudier formats, durée/poids, capture, reprise, lecture, traitement, sauvegarde, export Windows, sécurité, charge et budget. Nouvelle demande F09 : conserver dans la photothèque personnelle les photos prises via O&G tout en les envoyant à Scaleway. Revue du main : index.html ligne 66 input type=file accept=image/* capture=environment, app-ui.js gestion caméra. Le Web ne dispose pas d'une API standard pour écrire silencieusement dans Photos iOS ; Web Share exige un geste utilisateur et une destination choisie. Sources https://www.w3.org/TR/html-media-capture/ et https://developer.mozilla.org/en-US/docs/Web/API/Web_Share_API. Variante envisageable : bouton facultatif d'enregistrement local à partir du File déjà capturé, sans téléchargement Scaleway, sous réserve de préserver la file IndexedDB, les envois et la reprise ; sur Android destination dépendante du navigateur. Alternative existante : appareil photo natif puis ajout depuis la photothèque O&G. Gains éventuels de trafic sortant uniquement, non chiffrés ; aucun gain sur stockage et sauvegardes. Recommander de ne pas imposer un partage à chaque prise ni modifier le parcours stable avant validation du propriétaire. F08/F09 sont des sujets de cadrage supplémentaires hors backlog définitif des 30 tâches, sans réouverture des autres arbitrages. Aucun code, infrastructure, déploiement ou fusion modifié ; seul journal actualisé.

## 214. Arbitrage F09 — conservation locale après capture, évolution possible (15 décembre 2026)

Le propriétaire valide la conservation au backlog comme évolution possible, sans autorisation de développement. F09 : après « Utiliser la photo » dans l'appareil photo natif, sécuriser d'abord l'original dans la file locale O&G et poursuivre automatiquement l'envoi Scaleway, puis afficher une fenêtre intégrée « Souhaitez-vous également enregistrer cette photo dans votre photothèque ? » avec « Enregistrer la photo » et « Non, merci ». Le premier choix déclenche le menu natif de partage/enregistrement à partir du fichier local, sans téléchargement Scaleway ; le second, l'annulation ou une erreur n'affectent pas l'envoi. Retour à l'écran d'ajout. Aucun enregistrement silencieux dans Photos iOS ni garantie de destination sur Android ; action native de l'utilisateur nécessaire. Ne pas solliciter cette fenêtre pour les imports depuis la photothèque. Préserver la file IndexedDB, les reçus, la reprise hors ligne, l'original et les transferts en cours ; recette physique iPhone/Android et vérification des risques de doublons et de suspension du navigateur. Économie potentielle de trafic sortant, non chiffrée, sans gain sur stockage/sauvegarde. F08 vidéos demeure à cadrer. F09 statut « Évolution possible — parcours retenu, décision de réalisation en attente », hors périmètre des 30 tâches validées ; aucune date de livraison ni priorité supplémentaire imposée avant répétition. Aucun changement de code, d'infrastructure ou de données ; seul le journal est actualisé.

## 215. Préparation répétition : budget actualisé, audit sécurité et supports de recette (15 décembre 2026)

Deux captures de facturation projet Mariage-311226 : Registry trafic 0,04 € + stockage 0,01 € HT ; Object Storage Multi-AZ 0,01 € compensé par -0,01 € ; Secret Manager 0,06 € ; Containers CPU 0,23 € + RAM 0,09 € compensés par -0,32 € ; Jobs CPU 0,01 € + RAM 0,01 € compensés par -0,02 € ; SQL CPU 1,27 € et stockage 0,07 €. Total 1,45 € HT / 1,74 € TTC (TVA 20 %), reste 18,26 € TTC sur plafond 20 €. SQL 1,34 € HT (92,4 %). Delta apparent +0,31 € TTC par rapport au relevé 14/12, sous réserve de filtre identique (période non visible). Ancien modèle 20 000 photos réajusté du seul delta : 19,07 € TTC à 0,5 vCPU SQL moyen et 27,86 € à 1 vCPU, réserve recette 2 € TTC incluse ; non garanti. Priorité à mesure inactivité, Jobs à vide, cadence et lots utiles, sans changement de dimensionnement. Prompt d'audit sécurité en lecture seule fourni pour assistant IA dans VS Code ou Codex : revue code/configuration documentaire, écarts et preuves, sans correction, sans accès distant, sans secret ; droits effectifs et chiffrement à vérifier dans console avec propriétaire. Supports remis dans conversation : OG_Recette_19_decembre.xlsx (52 cas, statuts et commentaires, synthèse, paliers, budget) et OG_Feuille_de_route_19_decembre.pptx (8 slides). Sources docs/RECETTE-CHARGE-SCALEWAY.md, docs/BUDGET-CHARGE-O-G.md, docs/charge-envois/audit-repetition.sql. Tous les cas sont initialement à tester/reconfirmer ; seuils proposés et GO distinct par palier, pas de test réel ni opération infra engagés. Nouvelle tâche F10 « Revue du front / interface » : propriétaire travaille de son côté, reprise uniquement à sa demande, aucun périmètre ni développement engagé ; F08 et F09 restent facultatives. Aucun changement de code, d'infrastructure ni de données ; seul journal actualisé.

## 216. QR code et préparation de l'audit (15 décembre 2026)

E04 : le propriétaire confirme avoir créé le QR code O&G avec QRCode Monkey. Création terminée ; scan iPhone/Android, vérification de la destination directe https://jacka08.github.io/photos-mariage/ et test sur exemplaire imprimé restent à confirmer. Audit sécurité confié à Copilot dans VS Code pour préserver le quota Codex ; copie de travail séparée au commit 47c2ce3 observée sur la capture, ancien espace préservé. Rapport attendu avant arbitrage des correctifs ; aucun accès Scaleway ni modification de code autorisés. F10 reste en attente du propriétaire. Aucun changement de code, d'infrastructure ou de données ; seul journal actualisé.

## 217. QR code validé et retour audit statique Copilot

E04 : propriétaire confirme que le QR code fonctionne ; tâche clôturée sur déclaration utilisateur, appareils et support imprimé non précisés. Copilot a audité en lecture seule le worktree détaché au SHA 47c2ce3ad3f0b15f6129077996311be0fb2274e2, journal jusqu'au §215, sans exécuter de test ni accéder à Scaleway. Rapport transmis : aucun constat critique/élevé rapporté, un constat moyen (backup-store.js lignes 45-48, CopyObject sans paramètre explicite de chiffrement). ChatGPT a relu le fichier à ce SHA et confirme l'absence de paramètre ; cela ne prouve pas l'absence de chiffrement effectif si le bucket impose un défaut. Rapport succinct, couverture exhaustive non démontrée. Documentation Scaleway SSE-ONE : https://www.scaleway.com/en/docs/object-storage/how-to/enable-sse-one/ ; chiffrement par défaut des nouveaux objets, non rétroactif. Proposition à valider : vérifier les buckets puis envisager SSE-ONE via console sans modification du code, vérifier copie, métadonnées de chiffrement, SHA-256 et récupération Windows sur nouveaux objets de test. Contrôler IAM/SQL effectifs et Object Lock Compliance le 30/12 après purge et accord. Aucun correctif, changement de configuration ni test réel engagé. Seul journal actualisé.

## 218. Activation SSE-ONE du bucket de sauvegarde et recette fonctionnelle (15 décembre 2026)

Sur accord du propriétaire, activation SSE-ONE sur og-mariage-backup-2026 via console Scaleway. Capture Settings finale confirme le chiffrement par défaut des nouveaux objets avec clés natives Scaleway. Nouvelle photo envoyée puis Job og-mariage-backup-test lancé manuellement ; run a287e4cc-a15b-46b6-979d-13237ffe2887, log 23:31:19 : copiedBytes=4151996, readBytes=4151996, verified=2, failures=0, pending=0, outstanding=0, outcome=success, durationMs=1383. Capture objet privé Standard Multi-AZ de 1,43 MB, modifié le 15/12 à 23:31 ; le propriétaire confirme téléchargement via console et ouverture réussie. Configuration et compatibilité fonctionnelle validées. Métadonnée de chiffrement de la version individuelle non affichée, à confirmer via S3 HEAD lors de la recette ; récupération avec identité Windows après chiffrement non encore retestée. Anciennes versions non rechiffrées rétroactivement ; purge des essais prévue le 30/12 sur accord. Aucun changement de code, de droits, de déclencheurs ou de rétention ; aucune intervention Codex. Surcoût non mesuré. Les captures des deux Jobs montrent chacun un trigger, sans confirmer leur cadence. Chiffrement du bucket principal, droits IAM/SQL et Object Lock restent à vérifier séparément. Seul journal modifié par ChatGPT ; opérations console effectuées par le propriétaire.

## 219. Chiffrement du bucket principal — recette fonctionnelle favorable

Après accord pour activer SSE-ONE sur og-mariage-photos, le propriétaire indique que les deux Jobs (photo-worker et backup-test) sont Succeeded et que la nouvelle miniature est visible sur son téléphone. Compatibilité fonctionnelle de la chaîne d'envoi/traitement/sauvegarde favorable sur déclaration utilisateur. Capture du réglage SSE-ONE du principal, logs détaillés avec compteurs et métadonnées de chiffrement des versions individuelles non transmis ; à confirmer lors de la recette. Téléchargement de l'original avec l'identité Windows après chiffrement reste à reconfirmer. Ne pas confondre succès du Job et preuve que chaque photo est sauvegardée. Aucun changement de code, de permissions, de cadence, de rétention ni intervention Codex. Surcoût non mesuré. Restent notamment IAM/SQL, Object Lock le 30/12, verrouillage galerie à reconfirmer après essais. Seul journal actualisé par ChatGPT.

## 220. Audit IAM — inventaire et quatre politiques principales

Captures console propriétaire : 7 applications IAM, 12 politiques, 5 groupes et 9 clés API. Applications : og-export-windows, og-mariage-backend, og-mariage-backup, og-mariage-github, og-mariage-migrations, og-mariage-registry-backup-test et identité automatique serverless-namespace. Aucun groupe affiché sur les lignes applications, héritages à confirmer. Politiques examinées : og-mariage-db-access (backend, ServerlessSQLDatabaseDataReadWrite), og-mariage-storage-access (backend, ObjectStorageObjectsRead et ObjectStorageObjectsWrite), og-mariage-backup-access (backup, mêmes deux ensembles Object Storage et ServerlessSQLDatabaseDataReadWrite dans une deuxième règle), og-export-windows-readonly (export Windows, ObjectStorageReadOnly). Toutes les règles observées sont Allow, scope projet Mariage-311226, sans condition. Separation des identités et périmètre projet favorables ; droits effectifs sur les objets non certifiés par ces seules captures. Vérifier politiques S3 des deux buckets, notamment séparation lecture/écriture et suppression de versions secondaires, puis droits SQL effectifs et identité réellement utilisée par le worker. Politique og-mariage-cors-temp affichée sans principal : ne pas supprimer sans vérification et accord. Autres politiques migrations, registre et namespace restent à examiner selon besoin. Aucun changement de permission, code, infrastructure ni donnée ; seul journal actualisé. Le propriétaire demande une consignation régulière ; conserver la mise à jour après chaque étape significative.

## 221. Audit stockage — configuration du principal et inventaire des politiques S3

Captures console : og-mariage-photos privé, SSE-ONE explicitement confirmé, versioning désactivé, Object Lock désactivé, site web désactivé, une règle lifecycle affichée (contenu non vérifié). Onglet général Object Storage région PAR : deux buckets, une seule politique spécifique, og-mariage-backup-policy version 2023-04-17 associée à og-mariage-backup-2026, modifiée le 15/12. Aucune politique spécifique au principal visible. Celui-ci repose sur IAM et les mécanismes d'accès S3 applicables ; les ensembles d'écriture IAM du backup et du backend sont à l'échelle du projet. Risque de privilèges excessifs du backup sur le principal, opérations effectives à déterminer ; ne pas créer de politique restrictive sans inventaire des actions requises et validation des parcours. Vérifier le JSON actuel de la politique secondaire, notamment l'absence de droits de suppression et le cloisonnement des identités, puis poursuivre SQL. Franchise 750 Go jusqu'au 06/03/2027 reconfirmée sur capture. Aucun changement de configuration, code ou données ; seul journal actualisé.

## 222. Audit IAM — politique du bucket secondaire vérifiée

JSON actuel fourni par le propriétaire : version 2023-04-17, og-mariage-backup-policy. Trois Allow : application backup (GetObject, GetObjectRetention, GetObjectVersion, ListBucket, PutObject sur bucket et objets), utilisateur administrateur (Action *), application export Windows (GetObjectVersion sur originals/* uniquement). Aucun Allow backend/worker, aucun DeleteObject/DeleteObjectVersion/PutObjectRetention pour les applications. Documentation Scaleway https://www.scaleway.com/en/docs/object-storage/api-cli/bucket-policy/ confirme que cette version requiert à la fois autorisation IAM et bucket pour les actions sur les objets. Cloisonnement secondaire favorable sur configuration observée ; pas de tests négatifs destructifs, identité du worker et permissions SQL effectives à confirmer. Object Lock Compliance reste nécessaire pour protéger contre suppression par administrateur, à activer le 30/12 après purge et accord. Ne pas modifier cette politique. Principal sans politique spécifique : durcissement à arbitrer séparément après inventaire des actions et identités, pas de modification immédiate. Prochain contrôle : inventaire PostgreSQL en lecture seule depuis DBeaver, puis privilèges des rôles et tables. Aucun changement de code, d'infrastructure ou de droits ; seul journal actualisé.

## 223. Audit PostgreSQL — inventaire des rôles et connexions DBeaver

Captures de requêtes SELECT : cinq rôles non pg_* observés, role_admin, role_monitoring, role_readonly, role_readwrite et role_superadmin. Tous ont LOGIN et INHERIT ; seul role_superadmin présente SUPERUSER, CREATEDB, CREATEROLE et BYPASSRLS. Les deux connexions DBeaver interrogent og-mariage-db : O&G role_admin, O&G TEST BACKUP role_readwrite, current_user=session_user dans les deux cas. Aucun superutilisateur utilisé par ces deux connexions. Cela ne prouve pas les identités réelles des applications déployées. Prochaine vérification : privilèges effectifs par table des rôles admin/readwrite/readonly, propriétaires, droits du schéma et identités techniques sans révéler de secrets. Aucune modification SQL, IAM, code ou infrastructure ; seules lectures utilisateur et mise à jour du journal.

## 224. Audit SQL — privilèges effectifs des tables

CSV export_resultat_OG_.csv fourni et lu : 42 lignes, 14 tables publiques (admin_audit, admin_login_window, admin_sessions, archive_health, archive_runs, archived_photos, backup_lease, backup_runs, gallery_settings, photos, s3_backups, schema_migrations, upload_grants, visibility_audit). role_admin et role_readwrite ont chacun SELECT/INSERT/UPDATE/DELETE/TRUNCATE sur les 14 tables ; role_readonly a SELECT uniquement parmi ces cinq droits. Risque de privilèges excessifs pour les identités techniques utilisant role_readwrite, notamment altération des métadonnées, paramètres galerie et références de secours ou vidage des tables. Les droits S3 restent indépendants. Aucun incident ni exploit invité démontré ; droits DDL, ownership, héritages et identités effectives des services non établis par ce CSV. Ne pas révoquer les privilèges d'un rôle partagé sans analyse des besoins et vérification des contraintes Scaleway. Recommander contrôle non destructif des propriétaires, privilèges schéma et sessions, puis arbitrage de durcissement avant tout changement. Export SQL en lecture seule à privilégier avec role_readonly si accès disponible. Aucun changement de droits, code, infrastructure ni données ; seul journal actualisé.

## 225. Audit SQL — droits du schéma et appartenance aux rôles

Capture DBeaver du 15/12 à 23:58:20 : role_admin, role_readonly et role_readwrite ont USAGE sur public. CREATE sur public uniquement pour role_admin. pg_has_role MEMBER vers role_admin vrai uniquement pour role_admin lui-même ; MEMBER vers role_superadmin faux pour les trois. Aucun héritage administratif détecté via ces deux rôles pour readonly/readwrite. Les privilèges DELETE/TRUNCATE de readwrite constatés au §224 restent un risque résiduel ; absence de CREATE sur public ne prouve pas absence de droits DDL sur objets possédés. Prochain contrôle en lecture seule : propriétaires des tables publiques et, si nécessaire, identités des services actifs (sans secrets). Recommandation provisoire : ne pas modifier les rôles partagés avant analyse des dépendances ; arbitrage explicite nécessaire. Aucun changement de code, droits SQL/IAM, infrastructure ou données ; seul journal actualisé.

## 226. Audit PostgreSQL — propriété des tables et recommandation

Capture DBeaver : les 14 tables du schéma public sont toutes détenues par role_admin (admin_audit, admin_login_window, admin_sessions, archive_health, archive_runs, archived_photos, backup_lease, backup_runs, gallery_settings, photos, s3_backups, schema_migrations, upload_grants, visibility_audit). Résultat favorable : aucun des rôles readonly/readwrite n'est propriétaire de ces tables ; absence d'appartenance aux rôles administratifs et absence de CREATE sur public déjà observées au §225. Les droits DELETE/TRUNCATE du rôle readwrite restent un risque résiduel. Recommandation ChatGPT, non encore arbitrée par le propriétaire : conserver les permissions partagées avant mariage plutôt que risquer une régression. Restent à confirmer identités effectives des services, politiques IAM secondaires et arbitrage sur les droits excessifs du principal et de SQL ; Object Lock Compliance prévu le 30/12 après purge et accord. Ne pas déclarer l'audit exhaustif ni les risques acceptés avant décision. Aucun changement de droits, code, infrastructure ou données ; seul journal actualisé.

## 227. Purge intermédiaire des photos de recette — accord et inventaire initial

Le propriétaire autorise explicitement la purge complète des photos de test avant répétition, puis une nouvelle purge après essai d'envoi. Galerie verrouillée selon propriétaire ; ce verrouillage ne suspend pas les uploads. Captures DBeaver : 69 photos ready et 1 reserved, total 70 lignes photos ; 7 upload_grants, 69 s3_backups, 0 archived_photos. La réservation restante doit être diagnostiquée avant suppression ; absence de transfert actif non démontrée. Contrôler âge de la réservation, files locales, Jobs actifs, inventaire S3 principal et secondaire y compris versions, delete markers et MPU. Préserver paramètres galerie, schéma SQL, identités, buckets, chiffrement et déclencheurs. ChatGPT ne dispose pas d'accès direct à Scaleway/SQL ; exécution par propriétaire. Aucun effacement ni changement de configuration effectué ; seul journal actualisé. Purge finale du 30/12 et activation Compliance restent des jalons séparés.

## 228. Purge intermédiaire — inventaire S3 et réservation ancienne

Réservation SQL restante créée le 11/12/2026 à 14:58:39 +0100, ancienneté supérieure à 4 jours, status reserved, original_object_key NULL. Probable essai abandonné ; ne démontre pas à elle seule l'absence de transfert. Principal og-mariage-photos : 278 objets affichés, 355,77 Mo, 0 part, aucun MPU incomplet selon propriétaire ; préfixes derivatives/, health/, originals/, stage/. Conserver health/ et configuration du bucket. Secondaire og-mariage-backup-2026 : 69 objets affichés, 169,07 Mo, 0 part, aucun MPU incomplet confirmé par capture, préfixe originals/ uniquement. Versioning actif, Object Lock désactivé ; SSE-ONE actif sur les deux buckets. Total affiché 347 objets / 524,84 Mo, hors éventuelles versions non comptabilisées. Cohérence apparente 69 ready / 69 lignes sauvegardes / 69 objets secondaires, sans rapprochement individuel. Avant purge : confirmer absence de Jobs actifs, cadence des déclencheurs, suspension effective des envois et files locales, expiration des URL déjà émises ; inventaire des versions et delete markers du secondaire. Accord de purge déjà acquis au §227. Aucun effacement ni changement de configuration effectué ; seul journal actualisé.

## 229. Purge intermédiaire — test de suppression groupée sur bucket versionné

Le propriétaire confirme absence de Jobs Running/Pending au moment du contrôle. Sur accord de purge §227, essai console de suppression du seul sous-dossier originals/05711be5-c0b7-442c-a95c-ceb816c571bb du bucket secondaire. Avant : 69 objets, 169,07 Mo ; après : 70 objets, 169,07 Mo, 0 part. Résultat compatible avec ajout d'un delete marker sans suppression de la version originale ; à confirmer par ListObjectVersions, pas de preuve individuelle encore. Capture précédente montre option Delete version distincte de Mark as deleted. Ne pas répéter la suppression groupée. Recommandation : outil local d'inventaire et purge explicite par VersionId, incluant marqueurs, avec vérification zéro et protection de health/ ; aucune clé à transmettre dans le chat. Suspension effective des envois et absence de déclenchement imminent restent à confirmer. Aucun effacement supplémentaire ni modification de configuration effectué par ChatGPT ; journal seul actualisé.

## 230. Purge intermédiaire — second essai de suppression groupée

Le propriétaire confirme avoir supprimé un deuxième sous-dossier du bucket secondaire depuis la console : compteur passé de 70 à 71 objets (69 initialement). Deux essais concordants avec la création de delete markers, à confirmer par inventaire ListObjectVersions. Volume après deuxième essai non communiqué. Arrêter les suppressions groupées ; privilégier un outil local réutilisable supprimant explicitement les versions et marqueurs des seuls préfixes de test, avec inventaire et contrôle final, conservation de health/ et garde calendaire avant le mariage. Aucun autre effacement, changement de configuration ou exécution de script par ChatGPT ; journal seul actualisé.

## 231. Outil local de purge S3 réutilisable — 16 décembre 2026

Sur demande du propriétaire, création du ZIP OG_Purge.zip livré dans la conversation, sans changement du dépôt applicatif. Python 3.12, lanceur Windows, boto3, README et 7 tests unitaires fictifs réussis. Inventaire paginé des objets du principal et versions/delete markers du secondaire, refus préfixes inattendus, préservation health/, contrôle Object Lock, versioning et MPU, comparaison d'inventaires avant suppression, suppression explicite par VersionId au secondaire, rapports JSON, garde calendaire avant 31/12 minuit Paris (horloge locale), vérification finale. Aucun accès réel Scaleway ni test Windows réalisé. L'outil ne suspend pas les envois ni les Jobs, ne garantit pas l'absence de concurrence et ne modifie pas SQL ; procédure SQL séparée après validation S3. Identité temporaire proposée og-mariage-purge avec IAM ObjectStorageObjectsRead, ObjectStorageObjectsDelete, ObjectStorageBucketsRead, scope Mariage-311226 ; aucune permission de suppression de bucket. Ajouter au secondaire uniquement les actions nécessaires à inventaire/configuration et suppression versionnée sur originals/*, en conservant les règles existantes ; Application ID attendu. Clé courte durée, révocation après usage. Sources https://www.scaleway.com/en/docs/object-storage/reference-content/s3-iam-permissions-equivalence/ et https://www.scaleway.com/en/docs/object-storage/troubleshooting/object-deletion-issues/. Correction de précision audit précédent : ObjectStorageObjectsWrite ne comprend pas DeleteObject selon grille officielle ; distinction écriture/effacement à conserver. Premier lancement inventaire uniquement. Aucun nouvel effacement ni changement IAM effectué par ChatGPT ; journal seul actualisé.

## 232. Identité de purge — arbitrage de durée de validité

Application og-mariage-purge créée selon retour propriétaire (ID 5b0d2779-9217-4069-a09d-1f98153126eb). Capture de préparation de politique IAM og-mariage-purge-access conforme aux trois permission sets proposés et scope projet Mariage-311226 ; sauvegarde effective à confirmer. JSON de politique secondaire fourni avec deux règles dédiées d'inventaire et de suppression versionnée, application effective non confirmée. Le propriétaire retient une clé API à expiration personnalisée au 31/12/2026 plutôt qu'une heure, pour réutilisation lors de la purge finale du 30/12. Recommandation : expiration à minuit Paris si disponible, conservation sécurisée hors chat, révocation explicite et retrait des droits temporaires après purge finale avant les premiers envois réels. La garde calendaire locale du script reste inchangée. Aucun accès réel, aucune clé reçue, aucune suppression effectuée par ChatGPT ; journal seul actualisé.

## 233. Purge intermédiaire — premier inventaire réel Python réussi

Le propriétaire rapporte le premier lancement de OG_Purge sous Windows avec ses identifiants dédiés, non communiqués dans le chat. Rapport local inventaire_20261215_233121_404470.json (contenu complet non consulté). Principal : 276 objets ciblés, 355767888 octets, aucune version ni marqueur, 2 objets techniques conservés. Secondaire : 69 versions et 2 delete markers, 169072676 octets, total 71 éléments. Total ciblé 347 éléments, 524840564 octets. Concordance avec les deux essais de suppression groupée et les compteurs précédents. Accès d'inventaire réel opérationnel ; droits de suppression non encore démontrés. Le propriétaire est au menu 1/2, aucune purge Python encore confirmée. Avant choix 2, confirmer files locales vides, absence d'envois, Jobs inactifs sans déclenchement imminent et expiration des autorisations d'envoi, puis utiliser le contrôle de double inventaire intégré. Accord de purge déjà acquis au §227. SQL à purger ensuite séparément avec conservation des paramètres, schéma et données techniques nécessaires. Aucun accès aux clés ni exécution distante par ChatGPT ; journal seul actualisé.

## 234. Purge intermédiaire S3 réussie — 16 décembre 2026

Le propriétaire rapporte l'exécution réelle du script OG_Purge après confirmation PURGE O&G TESTS. Quatre rapports lot_purge (20261215_233252_330948, 233255_084145, 233256_041041, 233257_395804) et contrôle_final_20261215_233257_632186.json. Sortie : « S3 : zéro objet de recette, zéro version, zéro marqueur. health/ préservé. PostgreSQL non modifié. » Les 347 éléments de l'inventaire précédent représentent 524840564 octets. Succès déclaré par outil, rapports détaillés non inspectés indépendamment. Aucun nouvel envoi avant purge SQL. Préserver paramètres galerie, sessions/admin audit, migrations et lignes singleton archive_health/backup_lease ; supprimer les données de photos et dépendances explicitement, sans CASCADE, en transaction avec contrôle des compteurs et garde avant mariage. Clé de purge conservée selon arbitrage §232 jusqu'à purge finale, puis révocation. Aucune opération distante exécutée par ChatGPT ; journal seul actualisé.

## 235. Purge SQL — première tentative sans effet constaté

Captures DBeaver du 16/12 : sortie « there is no transaction in progress », statistiques de la dernière instruction COMMIT, contrôle suivant inchangé (70 photos, 7 upload_grants, 69 s3_backups, 0 archived_photos, 6 backup_runs). La purge SQL n'est pas validée ; cause exacte non démontrée (exécution partielle probable). S3 reste purgé selon §234. Proposer une seule instruction DO atomique, exécutée intégralement sur O&G role_admin, avec garde calendaire, contrôle des compteurs attendus et absence de grants non expirés, verrouillage des tables concernées et suppression explicite des dépendances sans CASCADE. Maintenir les envois et Jobs suspendus ; vérifier ensuite les compteurs et les réglages galerie. Aucune exécution SQL ni suppression supplémentaire par ChatGPT ; journal seul actualisé.

## 236. Purge PostgreSQL validée et recette de reprise restante

Le propriétaire confirme le succès de la seconde procédure SQL (bloc DO atomique, verrou NOWAIT, garde calendaire, contrôle des compteurs 70/7/69, des grants non expirés et du lease backup). Requête de contrôle : zéro dans les cinq colonnes photos, upload_grants, s3_backups, archived_photos, backup_runs, sur déclaration utilisateur. S3 déjà contrôlé à zéro objet de recette/version/marqueur, health préservé (§234). Première purge intermédiaire réussie sur les compteurs contrôlés. Pour le 30/12, réutiliser OG_Purge et adapter les valeurs attendues du bloc DO au nouvel inventaire ; conserver la garde, les verrous et les contrôles d'activité, ne pas utiliser CASCADE. Vérifier encore gallery_settings (forced_locked, opens_at, opened_at), les lignes singleton et les tables annexes si nécessaire. Essai d'un nouvel envoi puis traitement et sauvegarde, suivi d'une seconde purge autorisée au §227, restent à réaliser. Attention aux anciennes files locales et compteurs des téléphones ; ne pas effacer de photo réelle. Aucun accès SQL/S3 par ChatGPT ; journal seul actualisé.

## 237. Reprise après purge et compteur local persistant

Le propriétaire confirme l'envoi et la sécurisation d'une photo après purge SQL/S3, ainsi que les deux Jobs Succeeded. Contrôle SQL demandé : total photos, ready, s3_backups, sauvegardes vérifiées sans erreur ; attendu 1/1/1/1, non encore confirmé. Le téléphone affiche toujours « Photos envoyées : 40 » : cohérent avec la persistance locale des compteurs indépendante de la purge serveur ; mécanisme exact et valeur non vérifiés dans cette session. Ajouter au plan de préparation finale le contrôle et la remise à zéro des données locales de recette sur les appareils de test, uniquement après confirmation que leurs files sont vides ; ne jamais supprimer des données locales d'un invité contenant des photos en attente. Étudier si une réinitialisation centralisée est nécessaire, sans engager de développement. Seconde purge autorisée au §227 après validation ; nouvel inventaire SQL/S3 requis, adapter les garde-fous du bloc DO. Aucun changement de code, infrastructure ou données par ChatGPT ; journal seul actualisé.

## 238. Recette de reprise après purge validée

Le propriétaire confirme le contrôle SQL 1/1/1/1 : une photo totale, une ready, une référence s3_backups, une sauvegarde vérifiée sans erreur. Avec les deux Jobs Succeeded et l'envoi sécurisé rapportés au §237, reprise fonctionnelle après purge S3/SQL validée pour ce scénario. Seconde purge autorisée au §227 à réaliser après nouvelle confirmation d'inactivité, expiration des URL et inventaires S3/SQL actualisés. Le nombre de grants n'est pas encore connu ; ne pas réutiliser les anciens compteurs 70/7/69. Compteur local 40 indépendant du serveur, remise à zéro des appareils de recette prévue après purge finale, files vides impérativement. Aucun changement de code ni opération distante par ChatGPT ; journal seul actualisé.

## 239. Seconde purge validée — clôture de la recette de purge

Le propriétaire rapporte avoir effectué la seconde purge S3, puis constaté 1 photo, 1 grant, 1 sauvegarde et 1 autorisation non expirée. Capture DBeaver : expiration le 16/12/2026 à 00:53:39 CET, heure du contrôle 00:46:45 CET. Première tentative SQL infructueuse ; cause exacte non démontrée (anciens compteurs fixes et grant non expiré). Après expiration, le propriétaire confirme le succès du nouveau bloc DO sans compteurs prédéfinis et du SELECT de contrôle à zéro. Seconde purge S3 déclarée par le propriétaire, rapport détaillé non consulté. Nouvelle procédure SQL : exécuter le bloc entier avec Ctrl+A puis Ctrl+Entrée dans DBeaver sur O&G, vérifier validation de transaction et compteurs. Garde base og-mariage-db, limite 31/12/2026 00:00 Paris, LOCK NOWAIT, refus grants non expirés, lease backup actif ou photos processing ; suppression explicite des dépendances, reset backup_lease et archive_health, sans modification de gallery_settings. Attention : cette version supprime toutes les photos sans comparaison à un inventaire attendu ; contrôle et validation préalable de l'inventaire, arrêt des envois/Jobs et vérification S3 impératifs. Conserver C:\OG_Purge, script Purge_SQL.sql et clé dédiée jusqu'à la purge finale, puis révoquer. Cycle purge/reprise/seconde purge validé sur scénario de recette, pas de test de charge réel. Reste à contrôler paramètres de galerie, état des déclencheurs, et remettre à zéro les compteurs locaux des appareils de recette après files vides lors de la préparation finale. Aucun changement de code, SQL ou infrastructure par ChatGPT ; journal seul actualisé.

## 240. Fin de session du 16 décembre — compteurs locaux à vérifier

Recette samedi 19/12 : 4 à 5 participants maximum, iPhone et Android. Procédure proposée : fermer O&G, supprimer les données du site jacka08.github.io dans Safari (Réglages > Apps > Safari > Avancé > Données de sites) ou Chrome Android (Paramètres > Paramètres des sites > Tous les sites), puis rouvrir. Uniquement après confirmation que la file locale est vide ; peut aussi effacer les données d'autres applications de la même origine. Le propriétaire rapporte un résultat apparemment non concluant sur son iPhone, contrôle reporté au matin. La suppression des données locales devrait normalement être immédiate ; cause non établie, vérifier navigateur/contexte utilisé et persistance effective avant toute évolution. Ne pas considérer la procédure validée. Purges S3 et SQL précédemment validées sur scénario de recette (§239). Prochaines étapes : compteurs locaux, paramètres galerie, déclencheurs Jobs, préparation recette du 19/12. Aucun changement de code ou infrastructure ; journal seul actualisé.

## 241. Précision diagnostic suppression locale iPhone

Le propriétaire précise que l'entrée github.io (~18 Mo) dans Réglages Safari > Avancé > Données de sites réapparaît immédiatement après suppression et retour dans les réglages, Safari et O&G fermés selon son retour. Cause non démontrée : suppression non effective, affichage iOS persistant, stockage WebKit ou autre contexte possibles. Ne pas attribuer à un délai de propagation GitHub. Test proposé au matin : redémarrage complet iPhone, suppression ciblée avant réouverture Safari, contrôle immédiat de l'entrée puis des compteurs. Éviter la suppression globale des données Safari. Si échec persistant, étudier une remise à zéro ciblée des compteurs O&G, sans toucher aux files ni aux photos sauvegardées, avec garde file vide ; aucun développement autorisé à ce stade. Documentation Apple https://support.apple.com/fr-fr/105082 et historique WebKit https://bugs.webkit.org/show_bug.cgi?id=160463 (ne prouve pas le bug actuel). Journal seul actualisé.

## 242. Réinitialisation locale — outil de recette existant retrouvé

Le propriétaire confirme que suppression Safari et redémarrage iPhone ne réinitialisent ni compteurs ni identité. Lecture main index.html, app-ui.js lignes 2041–2061 et 465–479, photo-queue.js lignes 470–480 : bouton caché sur écran suivi accessible via ?test=1, confirmation puis rechargement et effacement transactionnel des stores photos, queueStates, receipts. Ne supprime rien sur Scaleway mais détruit les photos locales en attente et reçus/droits de retrait ; à utiliser exclusivement en recette après contrôle file vide et fermeture des autres onglets. Identité photosInvitesUtilisateur et ancien compteur photosInvitesEnvoyees dans localStorage ne sont pas explicitement effacés par ce bouton. Proposer essai réel du bouton existant, vérifier compteurs ; évolution éventuelle pour identité, garde file vide et désactivation avant mariage à arbitrer. Aucun changement de code ni déploiement ; journal seul actualisé.

## 243. Accord évolution reset local de recette

Le propriétaire approuve l'amélioration de l'outil existant ?test=1 afin de transmettre le lien aux 4–5 testeurs après la recette. Travail de développement à confier à Codex selon séparation pilotage/développement : accès direct à une page de remise à zéro explicite, sans devoir ressaisir une identité ; garde file vide et aucun transfert actif, y compris autres onglets, recontrôle atomique avant toute suppression ; effacer compteurs et identité O&G uniquement, reçus de test après confirmation explicite, écran accueil, retour URL normale ; aucune suppression serveur ni photothèque, aucun localStorage.clear global. Désactiver le mode destructif avant mariage (garde date Paris et retrait du code avant mise en service), aucune fusion ni déploiement sans validation. Tests unitaires et navigateur, cas hors ligne, concurrence, annulation, stockage indisponible, date limite ; recette iPhone/Android. Accord de développement acquis, non de fusion/déploiement. Journal seul modifié par ChatGPT.

## 244. Recette du 19 décembre — réinitialisation locale protégée

Suite aux §242–243, [PR #30](https://github.com/JackA08/photos-mariage/pull/30), branche `codex/reset-recette-19-dec`, commit `5cb0148`. Page dédiée via `?test=1` sans saisie d’identité. Confirmation explicite de la perte des reçus et droits de retrait. Verrou inter-onglets `og-uploads` et contrôle de `photos` et `queueStates` dans la transaction d’effacement des reçus. Suppression ciblée des clés O&G, retour à l’accueil sans paramètre. Aucun fichier en attente supprimé. Aucune opération sur Scaleway ou la photothèque.

**Résultats locaux sur données fictives**

- `node --test scripts/test-reset.cjs` réussit les 3 tests de garde (URL, minuit Paris, verrou absent ou occupé). Syntaxe JS et `git diff --check` validés.
- `python scripts/test-reset.py` réussit 4 parcours Chromium en émulation mobile (Pixel 5 et iPhone 13, chacun en ligne et hors connexion après mise en cache). Accès direct, annulation, ancien marqueur de confirmation inopérant, verrou de transfert simulé dans un autre onglet, photo seule, état de file seul, confirmations concurrentes, stockage local refusé, expiration page ouverte, retour URL normale, compteurs à zéro, identité et reçus absents après actualisation, clés voisines conservées. En ligne, une réponse de suivi simulée tardive ne recrée pas le reçu.
- **À valider** sur iPhone Safari et Android Chrome physiques, notamment avec un vrai transfert. WebKit indisponible (téléchargement HTTP 403). Utiliser le même navigateur et contexte que pendant les essais. Aucun test de charge ou transfert Scaleway.

**Avant mariage** — tous les reçus locaux sont concernés, sans distinction test/réel. La garde au 31/12/2026 à 00 h Paris dépend de l’horloge du téléphone. Après la dernière remise à zéro, retirer le code de recette et renouveler le cache selon `docs/RESET-RECETTE-30-PHOTOS.md` de la PR #30. Vérifier la désactivation en ligne et hors connexion. Aucune fusion ni aucun déploiement effectué.

## 245. Revue ChatGPT des PR 30 et 31

Lecture directe métadonnées et patches GitHub : PR30 brouillon fusionnable, head 5cb01487a0febe29a3468714044ba0b03f174d84, 7 fichiers, front uniquement ; PR31 brouillon fusionnable au moment de lecture, journal uniquement. Section 244 reprise à l'identique sur branche canonique par ChatGPT selon autorisation journal ; ne pas fusionner PR31 sans revérifier sa pertinence. Contrôle statique : transaction IndexedDB vérifie photos et queueStates, efface uniquement receipts, verrou og-uploads partagé avec drain, clés locales ciblées, garde horaire Paris et renouvellement cache. Réponse tardive de suivi protégée contre recréation de reçu. Tests Codex rapportés, non réexécutés par ChatGPT ; aucun workflow pull_request trouvé pour ce head. WebKit et appareils réels non validés. Recommandation fusion PR30 après accord explicite, puis test iPhone réel et Android au plus tard le 19/12 ; retrait définitif avant mise en service le 30/12, garde locale insuffisante seule. Aucun merge, déploiement ou changement applicatif effectué.

## 246. Fusion PR30 après GO propriétaire

GO explicite du propriétaire le 16/12. PR30 vérifiée head 5cb01487a0febe29a3468714044ba0b03f174d84 et base main 47c2ce3ad3f0b15f6129077996311be0fb2274e2 conformes à la revue, sortie du brouillon puis fusion GitHub réussie, commit de merge 4279f8802835871947213d4fe79c72dc6aaf9b10. Front uniquement. PR31 non fusionnée (contenu déjà intégré au journal §244). Publication GitHub Pages et test physique non encore confirmés ; contrôler page ?test=1, titre « Fin des tests du 19 décembre », annulation, confirmation après file vide, retour accueil, identité redemandée, compteurs à zéro et persistance après actualisation. Android à tester au plus tard le 19/12. Ne pas utiliser l'ancien bouton destructif si ancienne version en cache. Retrait définitif de la fonction avant mariage le 30/12. Aucun changement Scaleway, SQL ou buckets.

## 247. Recette physique iPhone de la PR30 — 7/7

Le 16/12, le propriétaire confirme les sept contrôles réels : affichage de la nouvelle page, annulation, confirmation avec file vide, retour accueil, nom/prénom redemandés, tous compteurs à zéro, persistance après actualisation. Publication effective de la nouvelle interface constatée par le propriétaire sur son iPhone ; validation nominale physique 7/7. Abandon de la procédure de suppression des données Safari pour O&G. Lien de recette à transmettre aux 4–5 testeurs après sécurisation des photos et file vide : https://jacka08.github.io/photos-mariage/?test=1 ; utiliser le même navigateur/contexte que pendant les essais, fermer les autres onglets. Reste à tester sur Android physique et à vérifier le refus de reset en présence de vraies photos en attente/transfert actif, au plus tard le 19/12. Tests Codex simulés déjà réussis, non équivalents à ces tests réels. Retrait définitif de la fonction et renouvellement du cache avant mise en service le 30/12, avec contrôle en ligne/hors connexion. Prochaines vérifications : paramètres galerie et déclencheurs des deux Jobs. Aucun changement de code ou infrastructure par ChatGPT ; journal seul actualisé.


## 248. Éditeur graphique local et test intégré de l’accueil — sauvegarde et fusion PR33

Le 16/12/2026, Codex livre la PR32 en brouillon sur outil-editeur-visuel : atelier local Windows, trois écrans, import visuel, réglages responsive, export JSON/ZIP. Le propriétaire lance l’outil et exporte OG.zip pour l’accueil uniquement (12 sélecteurs communs, base 4279f88). PR33 : comparaison Codex sur quatre tailles Chromium Linux, zéro pixel au-delà de 5/255 par canal, écart maximal 3/255, parcours identification et galerie simulés validés. Comparaison avec le projet importé, non avec la planche cible. Chillax et Beautiful absentes ; rendu physique à vérifier. PR32 reste indépendante et non fusionnée.

Après GO explicite du propriétaire pour sauvegarder puis fusionner : main et version GitHub Pages précédente confirmées au commit 4279f8802835871947213d4fe79c72dc6aaf9b10 (déploiement n°39, run 49760115291, succès build/deploy). Branche de sauvegarde `sauvegarde/production-20261216-avant-pr33` créée et pointeur vérifié sur ce SHA. Renouvellement du seul nom de cache PWA de v3-recette-19 à v4-accueil-editeur-20261216 dans la PR33 (85f0efa3a7be17d47c152ea9183c43eb55c59ebd) ; fusion réussie sur main, commit 8386dec540fa54ac48f5b26db5a2ea2b41364c0d. Déploiement Pages n°40 (run 49892413764) terminé avec succès, confirmé dans GitHub Actions ; recette physique iPhone/Android restant à faire. Aucun changement backend, Scaleway, SQL ou données distantes. En cas de retour arrière : annuler le merge par un nouveau commit (ne pas réécrire main, restaurer le CSS sauvegardé et donner au cache une nouvelle version unique), publier puis vérifier en ligne/hors connexion.


## 249. Correctif du cœur rouge sur iPhone — PR34

Le 16/12, capture Safari iPhone du propriétaire : cœur de l’accueil rouge (glyphe emoji au lieu du doré demandé après PR33). Accord explicite de corriger et redéployer. PR34 : uniquement le cœur de l’accueil remplacé dans index.html par un SVG inline décoratif, fill currentColor héritant de #ab7433 et dimensions 0.8em ; les autres écrans restent inchangés. Cache PWA renouvelé à v5-coeur-svg-20261216. Comparaison GitHub : exactement deux fichiers, une ligne dans chacun ; fusion sur main 576ea99eea2175d7c7a13909077cdc432b394ab2. Publication GitHub Pages n°41 (run 49893449629) confirmée réussie ; rendu iPhone à confirmer par le propriétaire. Aucun changement backend, données, galerie ou file d’attente. Branche de sauvegarde §248 conservée. L’éditeur local PR32 (ancienne base) n’est pas modifié : lors de l’intégration graphique finale, conserver le SVG et répercuter la correction dans la base de l’atelier ; ne pas réintroduire le texte emoji via l’export.

## 250. Validation physique iPhone du rendu de l’accueil

Le 16/12/2026, après publication du correctif PR34 (déploiement Pages n°41), le propriétaire confirme sur son iPhone que le rendu lui semble conforme et que le cœur est redevenu doré. Le cycle édition locale → export ZIP → intégration → déploiement → contrôle physique est validé pour le premier essai sur l’accueil. Les autres écrans, les formats Android physiques et le rendu définitif restent à valider. Conserver le SVG du cœur lors des prochaines intégrations. Aucun changement de code ni déploiement supplémentaire à ce stade.


## 251. Nouvelle composition accueil V2 — sauvegarde et PR35

Le 16/12/2026, nouvel export OG (1).zip (projet V2, reprise V1, base 576ea99, accueil seul, toutes tailles, aucune police ajoutée). Avant intégration, vérification du déploiement Pages n°41 réussi (commit 576ea99eea2175d7c7a13909077cdc432b394ab2), création et vérification de la nouvelle référence `sauvegarde/production-20261216-avant-og-v2` sur ce SHA. Conserver aussi la sauvegarde §248.

PR [#35](https://github.com/JackA08/photos-mariage/pull/35), branche `front/accueil-og-v2-20261216`, head a7c1ffe6829b51776d691306f3bf407fd915b22b, cinq fichiers : accueil-v2.css, index.html, service-worker.js et deux SVG (monogramme, fond ; images 13 et 14 identiques dédupliquées). CSS exporté ciblé accueil, cœur SVG PR34 conservé, cache v6-accueil-og-v2-20261216 et pré-cache des nouveaux fichiers. Contrôles statiques réussis (autres sections, boutons, scripts inchangés, XML SVG sans script, cohérence ZIP/assets, syntaxe SW et hashes Git). Recette visuelle non exécutée : binaire Chromium indisponible. Chillax et Beautiful restent non embarquées. PR fusionnable lors du contrôle, mais fusion vers main bloquée par le contrôle de sécurité en attente d'autorisation explicite de publication. Main et production restent sur 576ea99 ; aucun changement backend, Scaleway, données ou PR32. Après accord, fusionner PR35 et vérifier le déploiement Pages, puis tests physiques sur téléphones. Retour arrière par revert du merge et cache neuf, sans réécriture de main.


## 252. Publication de l’accueil V2 — PR35

GO explicite du propriétaire le 16/12/2026. Avant fusion, contrôle PR35 ouverte et fusionnable, head a7c1ffe6829b51776d691306f3bf407fd915b22b, base et main 576ea99eea2175d7c7a13909077cdc432b394ab2, cinq fichiers, point de restauration `sauvegarde/production-20261216-avant-og-v2` vérifié sur ce même SHA. Fusion réussie : f95294cc46c55ec81bacfd3f4ab3812ee399fdce. Déploiement GitHub Pages n°42, run 49912634194, terminé avec succès et head conforme. Cache v6-accueil-og-v2-20261216. Validation visuelle réelle et hors connexion sur iPhone/Android restant à faire, Chromium local indisponible lors de l’intégration (§251). Aucun changement backend, Scaleway, données ni PR32. Retour arrière si nécessaire par revert du merge et cache neuf, après accord du propriétaire.


## 253. Dernier export graphique du 24 décembre — PR36

Le 24/12/2026, le propriétaire transmet OG (2).zip et autorise explicitement modifications, fusion et déploiement pour essai téléphone. Production précédente Pages n°42, commit f95294cc46c55ec81bacfd3f4ab3812ee399fdce, vérifiée ; nouvelle référence de restauration `sauvegarde/production-20261224-avant-front-final` créée et vérifiée sur ce SHA. Export V2 reprise V1 base 576ea99, règles communes aux tailles : accueil (titre CMU Serif, position, monogramme Halimun), galerie verrouillée (décors, retour, verrou, titre et cœur), galerie ouverte (en-tête, décor et graisse titre). Remplacement intégral de accueil-v2.css, SVG déjà présents et identiques réutilisés, aucun calque dupliqué. Police Halimun fournie dans le ZIP, déclaration CSS embarquée reliée par son alias OG-8f21ae1369e26c877484 ; licence web non vérifiée. Cache v7-front-20261224, police précachée. Chillax et Beautiful restent non embarquées. Contrôles statiques réussis : JSON et export concordants, sélecteurs DOM présents, assets, cache, syntaxe SW et hashes Git. Chromium binaire indisponible : pas de recette visuelle quatre formats ni hors ligne. PR [#36](https://github.com/JackA08/photos-mariage/pull/36), head 6c614acd4a14f20c0ba307f98f2263ce53dd90b6, trois fichiers (accueil-v2.css, TTF, service-worker.js), fusion c9a72d30457bd942db90b04c16a9557342597e1f. Déploiement Pages n°43 run 51600545477 confirmé réussi et head conforme. HTML et cœur SVG accueil inchangés, aucun changement scripts métier, backend, Scaleway, données, galerie effective ou PR32. Recette réelle iPhone/Android restant à faire, ouverture galerie réelle à ne pas déclencher uniquement pour un test visuel. Retour arrière par revert du merge et cache neuf après accord.


## 254. Publication export atelier V3 six écrans — PR37

Le 24/12/2026, le propriétaire transmet OG (3).zip et demande intégration directe et publication pour essai téléphone. Atelier V3 livré en ZIP séparé, conserve format V2 base 576ea99 et six écrans (identification, application, suivi ajoutés) ; simulations locales uniquement. Production précédente Pages n°43 sur c9a72d30457bd942db90b04c16a9557342597e1f confirmée ; sauvegarde `sauvegarde/production-20261224-avant-front-v3` créée et vérifiée sur ce SHA. Export OG (3).zip : règles existantes reprises, modifications graphiques identification (monogramme SVG, déplacements), ajout et suivi, taille du cœur de la galerie verrouillée et texte « Rendez-vous demain à 9h pour voir toutes les photos ! ». Le SVG image-19 est identique au monogramme existant ; images et TTF déjà en production, réutilisés ; cœur SVG accueil préservé. Feuille accueil-v2.css remplacée sans cumul, HTML modifié uniquement pour le libellé de la galerie verrouillée (hors saut de ligne final), cache v8-front-six-ecrans-20261224. Contrôles statiques réussis : JSON et export concordants, 59 sélecteurs CSS correspondent à des éléments DOM (pseudo-éléments vérifiés par leur support), ressources/cache, syntaxe SW et hashes Git. Aucun code de simulation intégré. Chromium indisponible : recette visuelle quatre formats et réelle non exécutée. PR [#37](https://github.com/JackA08/photos-mariage/pull/37) head 43a6926d894d69740c312d5957b96cf3c479296c, trois fichiers (accueil-v2.css, index.html et service-worker.js). Fusion 918cd7b011cc5d42e4e3644cf32b05fcffcb6d44, déploiement Pages n°44 run 51606859912 confirmé réussi et head conforme. Aucun changement scripts métier, backend, Scaleway, données, paramètres de galerie ou PR32. Restent validation physique iPhone/Android et hors connexion. Retour arrière par revert du merge et cache neuf après accord.
