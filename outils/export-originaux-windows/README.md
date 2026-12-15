# O&G — Récupérer les originaux sous Windows 11

**Pour les mariés et l’administrateur uniquement.** Le résultat comprend les photos retirées de la galerie. Gardez le CSV, le rapport et les fichiers dans un emplacement privé, hors des dossiers partagés ou synchronisés. Ne les joignez jamais à une demande d’assistance.

## 1. Préparer le PC une fois

1. Si vous avez téléchargé le ZIP GitHub, faites **clic droit → Extraire tout**. Copiez le dossier complet `outils/export-originaux-windows` dans un dossier court, par exemple `C:\OG`. Ne lancez rien depuis le ZIP. Si vous avez le petit ZIP autonome, extrayez directement son dossier.
2. Installez [Python 3.12.10 pour Windows 64 bits](https://www.python.org/downloads/release/python-31210/) depuis python.org, rubrique **Files → Windows installer (64-bit)**. Si Python 3.12 est déjà installé avec le lanceur `py`, pip et Tcl/Tk, passez cette étape. Conservez ces composants dans l’installation standard. Inutile de modifier le PATH.
3. Créez un dossier de destination vide, par exemple `D:\Mariage`, sur un disque local ou USB privé, idéalement NTFS. Évitez les clés FAT32 et tout dossier OneDrive, Dropbox, Google Drive, réseau ou partagé. Seuls certains emplacements OneDrive et chemins réseau sont bloqués automatiquement. Pour 160 Go de photos, prévoyez par exemple 180 Go libres. Branchez le PC et suspendez la veille pendant le transfert.
4. Utilisez uniquement des accès **déjà autorisés en lecture seule**. Si vous n’en avez pas, arrêtez-vous à cette étape. Ne saisissez jamais les clés du backend ou du job de sauvegarde.

| Ressource | Accès nécessaires à Paris |
|---|---|
| DBeaver, connexion PostgreSQL correspondant aux photos | SELECT sur les colonnes utilisées de public.photos et public.s3_backups |
| og-mariage-photos | Lister sous originals/ (ListBucket avec préfixe), lire ces objets (GetObject) |
| og-mariage-backup-2026 | Lire les versions exactes sous originals/ (GetObjectVersion) |

Les permissions effectives dépendent des règles Scaleway. Le programme ne peut pas vérifier si une clé possède des droits trop larges. Il ne crée ni compte ni clé. Aucun droit d’écriture, de suppression ou de modification n’est nécessaire.

## 2. Exporter le fichier des invités avec DBeaver

1. Quand les derniers envois et sauvegardes sont terminés, ouvrez la connexion à la **bonne base**. Vérifiez le nom de la base et de la connexion. Un inventaire de test associé au stockage final donnerait des résultats erronés.
2. Ouvrez un éditeur SQL sur cette connexion. Ouvrez `inventaire.sql` avec le Bloc-notes, copiez son contenu dans cet éditeur, puis exécutez le SELECT avec **Ctrl + Entrée**. Il inclut tous les originaux référencés, y compris les photos retirées ou sans miniature.
3. Dans les résultats, clic droit → **Exporter les données → CSV**. Exportez **toutes les lignes**, sans limite ni sélection. Activez les en-têtes en première ligne, UTF-8, séparateur point-virgule, guillemet double comme délimiteur de texte, guillemets internes doublés et valeurs NULL vides. Enregistrez par exemple dans `D:\Inventaires\invites.csv`. Vérifiez le nombre de lignes exportées. Ne réenregistrez pas ce fichier avec Excel.
4. En cas d’homonymes exacts, la base ne contient pas d’identifiant unique d’invité. À défaut d’information, toutes les lignes ayant les mêmes nom et prénom partagent le même dossier avec des numéros différents. Si vous savez les distinguer, remplacez dans le SELECT le champ `''::text AS groupe` par une expression de ce type avant d’exporter, avec les vrais identifiants des photos concernées uniquement dans votre éditeur local.

```sql
CASE WHEN p.id::text IN ('identifiant-photo-1', 'identifiant-photo-2')
     THEN 'famille' ELSE '' END AS groupe
```

Conservez les mêmes groupes pour chaque reprise. Ne modifiez pas les autres colonnes. Le préfixe `v:` de la version empêche son arrondi par un tableur. Le CSV évite un nouvel accès SQL permanent, un pilote PostgreSQL et un mot de passe de base dans l’outil.

## 3. Télécharger ou reprendre

1. Double-cliquez sur **Lancer.cmd** (peut apparaître comme « Lancer »). La première fois, laissez la fenêtre noire ouverte. Elle installe les bibliothèques gratuites dans votre profil Windows depuis PyPI avec vérification des empreintes. Attendez la fenêtre **O&G**. Les prochaines ouvertures réutilisent cette installation.
2. Cliquez sur **Choisir** pour sélectionner le CSV, puis sur le second **Choisir** pour sélectionner la destination.
3. Renseignez la clé d’accès et la clé secrète Scaleway en lecture seule. La mémorisation est facultative. Elle utilise la protection Windows DPAPI du compte courant dans `%LOCALAPPDATA%\OG-Originaux\acces.dat`. Les programmes de votre session peuvent y accéder. Sur un PC partagé, laissez la case décochée. Pour oublier les clés, fermez l’outil et supprimez uniquement ce fichier local.
4. Cliquez sur **Télécharger ou reprendre**. Le logiciel liste les objets, rapproche les deux inventaires, revérifie les fichiers locaux et contrôle l’espace avant de lire les photos. La barre compte les lignes traitées, erreurs comprises. Pendant le contrôle local, le compteur de lignes restant à traiter peut rester haut. Une relecture de 160 Go prend du temps.
5. Pour faire une pause, cliquez sur **Arrêter** et attendez la confirmation. Un appel réseau peut encore être en cours. Ne fermez pas la fenêtre noire. Relancez ensuite avec le même CSV et la même destination. N’ouvrez qu’une instance par destination. Si de nouvelles photos sont arrivées, exportez un CSV actualisé avant le prochain passage.
6. Ouvrez le dernier **Rapport_…csv** dans la destination, avec le séparateur point-virgule et les colonnes au format texte. Contrôlez les erreurs, les photos sans fiche et les anomalies du principal, même si la barre est pleine.

## 4. Lire les résultats

Exemple de fichier : `Dupont_Alice\Dupont_Alice_photo_001.jpg`. Les numéros s’allongent après 999. Les accents sont conservés. Les caractères incompatibles avec Windows sont remplacés. Les dossiers en collision reçoivent un suffixe. Un fichier existant n’est jamais remplacé. Si la copie locale est abîmée, une autre copie est créée sous un numéro disponible.

| Dans le rapport | Signification et action |
|---|---|
| téléchargée / déjà vérifiée | Voir fichier, source, octets_lus, sha256_lu et integrite. « Déjà vérifiée » implique une nouvelle lecture locale. |
| retiree = oui | Photo retirée de la galerie, réservée à l’administrateur. |
| anomalie_principal | Objet absent, accès refusé, taille ou empreinte incorrecte, ou incident de lecture. Une copie locale déjà validée peut suffire. |
| source = secours | Copie de la version indiquée, y compris une éventuelle clé .repair. Contrôlez version_lue et integrite. Le stockage principal reste inchangé. |
| erreur | Aucun original validé. Consultez anomalie_principal et erreur, vérifiez l’export et les droits, puis relancez. Aucune autre version n’est essayée à l’aveugle. |
| en attente | Arrêt ou espace insuffisant. Libérez de l’espace ou reprenez. Les erreurs sont comptées séparément des lignes restantes. |
| photo_id vide | Objet sans fiche SQL. Consultez _Sans_correspondance et refaites un export exhaustif. Sans SHA-256 dans la clé, seule la taille S3 est comparable, l’empreinte locale sert aux reprises. Un fichier .bin n’est pas reconnu, ne l’ouvrez pas arbitrairement. |

Ne déplacez pas les photos et conservez `.og-index.sqlite` avec les dossiers. Cet index associe chaque clé à sa copie. Sa perte ou une modification de classement peut entraîner des doublons. Seuls les fichiers terminés sont repris. Après arrêt brutal, un fichier caché `.og-….part` peut subsister et occuper de la place. Il ne compte jamais comme photo validée. En cas d’échec avant la fin de la liste distante ou de disque totalement plein, un rapport complet peut être impossible.

**Ne supprimez rien de Scaleway à partir de ce rapport.** Un fichier déjà valide localement n’est pas retéléchargé pour auditer la copie distante. Le contrôle distant de ces fichiers se limite à la présence et à la taille listées. Les objets absents à la fois du CSV et du stockage principal sont indétectables par cet inventaire.

## Dépannage et fonctionnement

- **Python introuvable** — réparez l’installation 3.12 avec Python Launcher, pip et Tcl/Tk, puis relancez. Si l’installation des paquets échoue, vérifiez Internet et les règles de votre poste. Ne contournez pas les contrôles de sécurité.
- **AccessDenied / NoSuchKey** — vérifiez que les accès sont ceux de Paris, que les droits couvrent le préfixe et les versions, et que le CSV est récent. N’accordez pas de droits d’écriture.
- **Manque de place** — le calcul additionne les octets restant à écrire, 4 Kio par fichier et 256 Mio de réserve, puis contrôle de nouveau le disque avant chaque transfert. Prévoyez une marge pour le système de fichiers et les rapports.
- **Coût** — aucun abonnement logiciel. Les opérations S3 et le trafic sortant peuvent être facturés selon votre offre Scaleway.
- **Technique** — Python/Tkinter et Boto3 réutilisent une connexion HTTPS vers s3.fr-par.scw.cloud sans lancer AWS CLI par fichier. Pas de connexion SQL depuis le programme. Seuls ListObjectsV2 et GetObject (avec VersionId pour le secours) sont utilisés. L’ETag sert au contrôle de changement, jamais comme empreinte SHA-256. Les octets sont écrits par blocs dans le dossier final, relus, puis renommés sans réencodage. La reconnaissance des formats repose sur les signatures, sans décodage intégral. Le secours exige une ligne vérifiée sans dernière erreur, le bon bucket, la bonne clé, une version explicite confirmée dans la réponse et la concordance taille et SHA-256. Aucune réparation distante.
