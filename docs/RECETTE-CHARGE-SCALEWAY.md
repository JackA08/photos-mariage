# O&G — Recette de charge du 19 décembre 2026

**Procédure préparée. Exécution sur accord explicite du propriétaire.** La répétition du 19 décembre reste impérative. Les ressources déjà en place dans le projet O&G à Paris servent aux essais autorisés. Toute ouverture de galerie, exécution de Job, purge, modification de configuration ou mise en production nécessite son propre accord. La PR #24 contient des outils opérateur et des tests locaux. Aucune fusion n’est requise pour lancer le banc depuis un checkout de sa branche.

## Préparer la session

- Relever les déploiements actifs et les digests de retour arrière, l’ouverture prévue au 1er janvier à 08 h Paris, la publication complète à 09 h, la fenêtre et la cadence des deux Jobs. Vérifier les derniers passages, les versions S3, l’espace, l’existence de sauvegardes attendues et l’absence de protection irréversible sur les essais à purger. Le journal rapporte que la sauvegarde et la restauration sont opérationnelles pour les cas déjà essayés. Ce constat est distinct de la capacité en charge. [Journal du projet](https://github.com/JackA08/photos-mariage/blob/docs/og-reprise-20261213/docs/ETAT_PROJET.md)
- Vérifier le relevé courant TTC et la disponibilité de la vue CPU PostgreSQL, des connexions, du nombre de réplicas API, de CPU/RAM, des journaux Jobs et de la facturation. Désigner un opérateur qui lance et un observateur qui peut arrêter. Consigner l’heure de Paris du lancement et de la fin de chaque phase.
- Faire d’abord le parcours sur un iPhone et un Android, un transfert actif par navigateur. Inclure un JPEG et un HEIC, une coupure avec reprise, l’arrière-plan puis retour, et le rapprochement des reçus. La charge Node exerce la même API et ses reprises, avec des délais propres au banc. Elle n’exerce ni IndexedDB, ni Web Locks, ni Wake Lock, ni le partage natif, ni un réseau mobile réel. Le parcours de galerie mobile comprend la navigation, la recherche et Android reporté au 19.
- Porter chaque phase et chaque Job dans la chronologie. Distinguer une photo marquée sécurisée côté client, une preuve d’original, l’état `ready`, la copie secondaire avec identifiant de version, puis la relecture. Pour vérifier le chemin complet, faire les contrôles ci-dessous après **chaque** palier. Le 19 peut rester une recette partielle si le temps, le budget ou les seuils bloquent les paliers hauts.

## Paliers et feux verts

| Palier | Invités | Photos par invité | Originaux | Budget initial de PUT¹ | Attente max proposée après le dernier original, dérivés / sauvegarde |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 5 | 10 | 50 | 0,32 Go | 10 / 10 min |
| 2 | 10 | 10 | 100 | 0,64 Go | 15 / 10 min |
| 3 | 25 | 10 | 250 | 1,55 Go | 20 / 15 min |
| 4 | 50 | 10 | 500 | 3,10 Go | 35 / 20 min |
| 5 | 100 | 10 | 1 000 | 6,20 Go | 65 / 30 min |
| 6 | 200 | 10 | 2 000 | 12,40 Go | 125 / 45 min |

¹ Plafond client, avec marge de reprise sur les fixtures actuelles. Inclut les PUT retentés et peut être resserré. Le trafic interne S3, les dérivés, les sauvegardes, les requêtes et les sorties réseau sont à observer séparément. Maximum 600 secondes d’envoi par palier. Les délais de rattrapage sont des seuils de recette proposés, à valider avant de lancer, avec la cadence des Jobs observée. Le délai n’autorise aucune modification ou relance automatique d’un Job.

**Réussite** — Tous les originaux attendus sont sécurisés et vérifiables, aucun doublon, aucune perte ni erreur définitive. Les deux files reviennent à zéro pour le marqueur du palier et les nombres de dérivés et de sauvegardes égalent le nombre attendu. Rejouer une confirmation sur la même clé, télécharger des versions de sauvegarde identifiées et comparer taille et empreinte, au moins trois originaux représentatifs dont un HEIC. P95 proposé du début de l’envoi à la preuve, reprises incluses, ≤ 90 s. Consigner P99, taux 429, débits et coût. Si le propriétaire valide, établir l’audit du palier suivant.

**Arrêt immédiat** — Toute discordance d’intégrité, doublon, données hors marqueur, échec définitif, échec d’un contrôle de preuve, problème de droits, protection de rétention inattendue ou coût hors enveloppe. Par prudence, arrêter aussi si CPU/RAM ou connexions approchent leur limite pendant deux minutes, si les trois instances API restent occupées avec baisse du débit, si les 429 de confirmation dépassent 20 % avec une dégradation du débit, ou si les 5xx/transport inattendus dépassent 5 % sur 20 à 40 requêtes. Le banc arrête également sur plafond de volume, délai, 65 s sans original ou saturation de confirmation pendant 25 s avec plus de 20 % de 429 récents. L’observateur arrête plus tôt si les métriques du fournisseur le justifient.

## Lancer ou arrêter

1. Installer Node.js 22 et exécuter `npm --prefix backend ci` depuis la branche de la PR #24. Dans un dossier de travail privé, générer un identifiant aléatoire de huit caractères hexadécimaux, par exemple `node -e "console.log(require('node:crypto').randomBytes(4).toString('hex'))"`. Le plan ci-dessous s’imprime localement et ne contacte aucun service.

   ```bash
   node backend/test-support/upload-load-scaleway.cjs --plan
   node backend/test-support/upload-load-scaleway.cjs --simulate
   ```

2. Une fois l’accord explicite reçu, créer dans ce dossier un fichier opérateur non versionné. Ce modèle est volontairement inutilisable avant renseignement des horaires et accord. Pour la répétition, renseigner des bornes du 19 décembre avec le format `2026-12-19T14:00:00+01:00` et une expiration au plus une heure après. Les reprises éventuelles après la répétition peuvent être approuvées séparément jusqu’au 22 décembre inclus. Le garde calendaire refuse toute autre date, notamment le mariage. Le lanceur n’accepte que l’API O&G et les URL signées du bucket principal avec la clé attendue. Il ne paramètre ni identité SQL, ni secret S3, ni destination alternative.

   ```json
   {
     "confirmation": "À renseigner après accord explicite",
     "api": "https://ogmariageapiad24f239-og-mariage-backend.functions.fnc.fr-par.scw.cloud",
     "mode": "upload",
     "guests": 5,
     "runId": "abcdef12",
     "notBefore": "À renseigner",
     "expiresAt": "À renseigner",
     "maxSeconds": 600,
     "maxPhotos": 50,
     "maxTransferBytes": 320000000
   }
   ```

   Le mot de confirmation après accord est `O&G RECETTE APPROUVÉE`. Il atteste une décision consignée par l’opérateur, sans constituer un mécanisme d’authentification fournisseur. Pour 10 et au-delà, ajouter `"previousAudit": "audit-palier-precedent.json"` dans le même dossier privé. Ce fichier synthétise uniquement les mesures réellement observées et signées par le propriétaire dans le journal. Exemple de forme après un premier palier réussi sur Scaleway.

   ```json
   {
     "target": "scaleway", "guests": 5, "runId": "abcdef12",
     "ownerApproved": true, "reportSuccess": true,
     "secured": 50, "ready": 50, "backedUp": 50,
     "lost": 0, "duplicates": 0, "errors": 0
   }
   ```

3. Lancer depuis la racine du dépôt, garder la fenêtre visible. La commande exige un rapport inexistant et consomme un marqueur d’usage par couple identifiant/mode dans le dossier du permis. Utiliser un seul poste de lancement et conserver les fichiers d’usage. Les clés d’idempotence sont déterministes pour le même identifiant et la même photo de synthèse.

   ```text
   node backend/test-support/upload-load-scaleway.cjs --execute --mode upload --guests 5 --approval chemin/accord.json --stop-file chemin/ARRET --output chemin/recette-5.json
   ```

   Le bouton d’arrêt est **Ctrl+C** ou la création du fichier `ARRET` au chemin choisi. Le lanceur annule ses requêtes et reprises. Une opération déjà reçue par l’API ou un Job peut continuer. Relever les preuves et les files après arrêt et contrôler les réservations du marqueur, même quand aucune preuve n’a été reçue. Le banc ne supprime aucune donnée réelle. Ne pas supprimer le fichier d’arrêt ou changer l’identifiant pour relancer sans diagnostic et nouvel accord.

4. **Jobs et audit.** Observer les Jobs autorisés depuis la console existante. Pour chaque lot, relever temps actif et facturable, succès/échec, volumes copiés et relus, nombre `verified`, attente, temps de fin. Avec la cadence temporaire, les deux Jobs peuvent nécessiter des lancements manuels autorisés et distincts. Tenir un relevé de la file à la dernière confirmation puis toutes les cinq minutes jusqu’à vidange. Utiliser le SQL en lecture seule et comparer les UUID reçus, même si des sorties de job concernent d’autres essais. Vérifier la clé d’objet et la version exacte du bucket secondaire. Recalculer le SHA-256 hors ligne, par exemple avec `Get-FileHash -Algorithm SHA256` dans PowerShell. Le fichier SQL calcule un retard agrégé approximatif, car `verified_at` peut correspondre au début du passage. Les délais par photo s’affinent avec le relevé des finitions. [Requête d’audit](charge-envois/audit-repetition.sql)
5. **Galerie distincte.** Choisir d’abord 5 lecteurs, puis la concurrence validée, une fois les écritures et les Jobs stabilisés. L’ouverture temporaire est effectuée par le propriétaire après accord. Le lanceur n’ouvre ni ne reverrouille. Créer un nouveau permis de mode `gallery`, avec le même `runId`, un `"uploadReport": "recette-5.json"`, un plafond de lecture (≤ 100 Mo) et une fenêtre autorisée. Remplacer `--mode upload` par `--mode gallery` et fournir un nouveau rapport. Le lanceur contrôle la liste et une miniature par lecteur du seul lot de recette. Une galerie verrouillée arrête la mesure. Tester à part le plein écran, la recherche, la restauration admin, le bouton d’enregistrement et le retour à l’ouverture programmée du 01/01/2027 à 08 h après accord du propriétaire.
6. **Nettoyage différé sur accord.** Préparer l’inventaire par `OGLOAD`, identifiant, UUID et date, puis rapprocher PostgreSQL, objets temporaires, originaux, dérivés, versions secondaires, marqueurs de suppression et éventuels transferts incomplets. Fournir cet inventaire avant toute demande de purge. Contrôler que la liste exclut les autres essais ou les vrais envois. Faire ensuite vérifier le zéro test et la récupération avant toute activation de Compliance. Aucun script de purge n’est fourni par le lanceur.

## Vérifier l’autonomie avant le mariage

Le propriétaire a indiqué qu’il ne pourra pas intervenir les 31 décembre et 1er janvier. Profiter de la répétition du 19 pour vérifier un envoi qui reste en file, un déclenchement automatique de chacun des deux Jobs sous contrôle et la reprise d’une exécution interrompue, uniquement avec les accords nécessaires. Pour le mariage, vérifier après préparation que le contrôle automatique de 07 h fonctionne, que la galerie ouvre à 08 h avec sa condition de sauvegarde et que la publication des photos prêtes s’étend à 09 h même si la copie tarde. Garder la cadence de cinq minutes de référence et le rattrapage avant l’arrêt du 4 janvier. Une relance par le propriétaire ne constitue pas un filet de sécurité. Identifier séparément la personne de secours, si disponible. [Journal, §192](https://github.com/JackA08/photos-mariage/blob/docs/og-reprise-20261213/docs/ETAT_PROJET.md#192-arbitrages-backlog-du-14-décembre-2026)

## Mesures et étapes séparées

| Phase | Mesure |
| --- | --- |
| Référence et envoi | HTTP par étape et code, octets admis, P50/P95/P99 et moyenne, photos/min, pertes, reprises, doublons, instances et CPU/RAM API, connexions et attente PostgreSQL. |
| Files | Heures de sécurisation, traitement des dérivés et vérification de la version de sauvegarde. Drainer chacune et mesurer le retard du dernier élément. Si les Jobs se chevauchent, noter leur durée et la charge concurrente. |
| Galerie | Paliers séparés, pages, filtre, 423 attendu avant ouverture, consultation et téléchargements réels sur téléphones autorisés. |
| Facturation | Avant/après, noter région, date, fuseau, palier, CPU/vCPU·h PostgreSQL et outil de mesure, réplicas, CPU/Gio·s Jobs et API, volumes S3, franchises et TVA. Le budget projeté est une autorisation de décision, pas une limite appliquée par le fournisseur. [Budget comparatif](BUDGET-CHARGE-O-G.md) |
