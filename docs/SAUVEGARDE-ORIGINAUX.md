# Récupérer toutes les photos originales

Prévoyez deux supports indépendants, par exemple un disque de sauvegarde
et un second disque externe. Pour 20 000 fichiers de 8 Mo, réserver au
moins 160 Go par copie, plus une marge. Si vous avez des fichiers proches de
50 Mio, lire le total exact indiqué dans le premier manifeste. Utiliser un
dossier au chemin court sur Windows, par exemple `D:\OG`. L’application
reste disponible tant que des téléphones doivent synchroniser leurs photos.

## 1. Télécharger vers le premier disque

Installer Node.js 22 si nécessaire. Ouvrir PowerShell dans le dossier du
projet. Remplacer l’adresse exemple par l’adresse HTTPS validée du backend
et le dossier par celui du premier support.

```powershell
node .\scripts\sauvegarde-photos.cjs telecharger "https://api.example.invalid" "D:\OG"
```

Entrer le mot de passe administrateur dans le terminal lorsqu’il est demandé.
La saisie est masquée. Aucune clé Scaleway ni installation npm n’est
nécessaire pour ce script. Les originaux sont groupés par invité, chacun
dans son propre sous-dossier pour conserver le nom en cas de doublon.
Caractères interdits et noms réservés sur Windows sont adaptés dans le chemin
local. Le manifeste garde le nom d’origine.

Le téléchargement se fait par trois fichiers maximum. Pour le reprendre,
relancer exactement la même commande vers le même dossier. Les photos
déjà conformes sont vérifiées puis sautées. Les fichiers manquants ou abîmés
sont récupérés. Une ancienne copie corrompue est renommée avec `.invalide-`
pour rester identifiable. Après un arrêt brutal, un fichier temporaire `.part`
peut rester dans le dossier. Il ne fait partie ni du manifeste ni de la copie
vérifiée. Ne lancer qu’un outil par dossier et ne pas ouvrir les rapports
dans un éditeur qui les verrouille pendant les écritures.

## 2. Vérifier la première sauvegarde

Ouvrir `rapport-sauvegarde.json`. Vérifier `completeSnapshot: true`,
`checkedLatestInventory: true`, `inventoryUnchanged: true` et une liste
`failures` vide. Le nombre `validCount` doit correspondre à
`expectedCount` et `validBytes` à `expectedBytes`. Le script compare
chaque fichier au SHA-256 et à la taille publiés par le serveur. Le manifeste
JSON permet de refaire le contrôle hors ligne. Le fichier
`inventaire-originaux.csv` est lisible dans Excel et contient les métadonnées
et chemins utiles. Ces fichiers contiennent des noms d’invités. Garder les
deux copies dans un emplacement protégé.

Si l’inventaire a évolué pendant le téléchargement, relancer la commande
`telecharger` vers le même dossier. N’écraser ni le contenu de dossiers
de photos ni le manifeste avec un ancien export. Si un objet est indiqué
manquant côté stockage, identifier son identifiant et faire examiner
l’incident avant toute décision d’arrêt.

## 3. Faire et contrôler une seconde copie

Copier le dossier complet sur un autre disque physique dans un dossier de destination qui n’existe pas encore. Vérifier l’espace,
puis copier dans l’Explorateur ou utiliser PowerShell.

```powershell
Copy-Item -Path "D:\OG" -Destination "E:\OG" -Recurse
node .\scripts\sauvegarde-photos.cjs verifier "E:\OG"
```

Cette commande recalcule les empreintes directement sur le second support,
sans requête réseau. Ouvrir le rapport de cette copie et comparer les
nombres, volumes et date `snapshot` à la première. Vérifier
`completeSnapshot: true`. `checkedLatestInventory` vaut false en mode
hors ligne, car la comparaison au dernier inventaire est effectuée sur le
premier disque lors du téléchargement. Débrancher le second support après
éjection, le reconnecter et refaire la vérification si possible.
Pour vérifier de nouveau le premier disque hors ligne, archiver auparavant
son rapport de téléchargement. Le fichier de rapport est réécrit à
chaque vérification.

## 4. Vérifier les envois encore en attente

Demander aux invités qui ont vu une erreur de rouvrir l’application en
ligne et de consulter « Suivi des envois ». `pendingReservations` compte
les réservations serveur sans conservation confirmée, anciennes comprises.
Ce compteur ne voit pas les photos qui n’ont jamais quitté IndexedDB.
Rechercher les envois encore sur les téléphones et faire examiner les
réservations résiduelles. Une fois la collecte terminée, relancer
`telecharger` puis vérifier les deux supports sur le nouvel inventaire.
Les photos avec échec de dérivés sont incluses si leur original a été confirmé.
Les anciennes photos de test Google Drive restent hors de cet inventaire.

## 5. Après validation humaine

Consigner le nombre, le volume, la date d’inventaire et le résultat des deux
vérifications, ainsi que l’accord du propriétaire. La fermeture de la galerie
ne met pas fin à la réception. Quand la période de collecte et la revue
des attentes sont terminées, l’opérateur autorisé peut arrêter manuellement
le traitement et le service, en gardant un accès au stockage et à la base
jusqu’au contrôle final. Avant tout retrait des ressources, garder une copie
de l’inventaire, des deux rapports et des informations de reprise.
Les suppressions du bucket, de la base, du conteneur et du registre sont
des opérations distinctes, manuelles, soumises à nouvelle validation.
Aucun script du projet ne supprime les originaux ni les ressources Cloud.
