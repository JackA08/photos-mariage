# O&G — Rapport de conformité de la refonte frontend

La branche `codex/refonte-frontend-v2.1` part de `main` à `c44e028`. La comparaison avec `develop-v2.1` à `04995f0` portait sur les métadonnées API et la version du cache. Le frontend garde l’adaptateur `scaleway` et l’URL Scaleway de `main`. Les changements sous `backend/` concernent les tests et leurs serveurs simulés. [Planche accueil et galerie](../references/01_accueil_galerie_verrouillage.png) · [Planche des écrans complémentaires](../references/02_ecrans_complementaires.png)

## Comparaison écran par écran

Les captures principales sont à **390 × 844 px** en portrait. Chaque écran a aussi une capture à **320 × 568 px**. Les images de mariage visibles dans la galerie sont quatre exemples synthétiques fournis au serveur de test. L’application affiche les miniatures renvoyées par son API.

| Écran | Éléments repris et vérifiés | Écarts et validation du propriétaire | Captures |
| --- | --- | --- | --- |
| Accueil | Feuillage suspendu, monogramme, filet à cœur, date, titre sur trois lignes et deux actions dans l’ordre de la planche. La branche occupe le haut de l’écran et les actions remontent sur les écrans courts. | Le dessin des feuilles, les ombres et l’angle des filets dorés sont approchés. Valider le décor reconstitué et le monogramme provisoire. | [390 px](captures-refonte/01-accueil.png) · [320 px](captures-refonte/320x568/01-accueil.png) |
| Identification | Monogramme compact, titre, consigne, deux champs empilés avec autocomplétion et bouton de continuation. L’identité reste disponible après rechargement. | Le tracé du monogramme diffère de la planche. Valider le même choix typographique que pour l’accueil. | [390 px](captures-refonte/02-identification.png) · [320 px](captures-refonte/320x568/02-identification.png) · [Hauteur réduite](captures-refonte/02-identification-hauteur-reduite.png) |
| Ajout des photos | Titre exact, retour, deux cartes aux icônes dorées, accès caméra et photothèque multiple. Les messages occupent une zone sous les commandes. | Le bouton « Suivi des envois » complète les deux cartes de la planche. Son emplacement garde les sources de photos ensemble. | [390 px](captures-refonte/03-ajout.png) · [320 px](captures-refonte/320x568/03-ajout.png) |
| Suivi des envois | Icône cerclée, connexion, compteurs de réussite, d’attente et d’échec, couleurs distinctes, notice. La barre et le pourcentage reflètent les octets mesurés pendant un transfert. | La capture au repos montre les compteurs à zéro. La variante montre un transfert synthétique pendant l’attente de la réponse du serveur, avec son pourcentage réel. | [390 px](captures-refonte/04-suivi.png) · [320 px](captures-refonte/320x568/04-suivi.png) · [Transfert en cours](captures-refonte/04-suivi-en-cours.png) |
| Galerie verrouillée | Cadenas cerclé, annonce, date dorée et branche basse à droite. Le texte validé s’affiche pour l’ouverture du 1er janvier 2027 à 08h00, heure de Paris. Le verrouillage manuel affiche son propre message. | Le feuillage et les filets sont reconstitués, comme sur l’accueil. | [390 px](captures-refonte/05-galerie-verrouillee.png) · [320 px](captures-refonte/320x568/05-galerie-verrouillee.png) |
| Galerie | En-tête compact, deux filtres, recherche et grille à deux colonnes. Chargement, pagination, aperçu plein écran, téléchargement de l’original, fermeture au clavier et retour du focus vérifiés. | Grille régulière pour la lecture et la navigation au clavier. La planche décale légèrement certaines rangées. L’action « Actualiser » reste dans la pagination. | [390 px](captures-refonte/06-galerie.png) · [320 px](captures-refonte/320x568/06-galerie.png) · [Mes Photos](captures-refonte/06-galerie-mes-photos.png) |
| Administration | Titre, cadenas, champ de date, ouverture immédiate et panneau d’état. Connexion, enregistrement de date, verrouillage, retour à la programmation automatique et déconnexion vérifiés. | Les commandes d’enregistrement, de verrouillage et de déconnexion complètent la planche. Le champ natif suit la langue du navigateur, avec une date explicite en heure de Paris sous le champ. | [390 px](captures-refonte/07-administration.png) · [320 px](captures-refonte/320x568/07-administration.png) |

Les barres système des téléphones restent du ressort de l’appareil. Les zones sûres CSS tiennent compte des encoches. La hauteur réduite et le défilement natif gardent le formulaire utilisable lorsque le clavier prend de la place.

## Ressources et licences

- **CMU Serif** est intégrée localement avec le fichier original `cmunrm.ttf` fourni par Debian dans `fonts-cmu 0.7.0-5`. La police est sous SIL Open Font License 1.1. [Paquet source](https://packages.debian.org/source/sid/fonts-cmu) · [Notice livrée](../assets/identite/CMU-OFL.txt)
- **Beautiful** reste à fournir avec une licence d’intégration web. Le monogramme utilise provisoirement **Great Vibes**, sous SIL Open Font License 1.1. `style.css` place déjà Beautiful en tête. Après réception du fichier et de sa licence, ajouter une famille `@font-face` nommée `Beautiful` et référencer son fichier dans le cache PWA. [Great Vibes chez Google Fonts](https://github.com/google/fonts/tree/1179807583d55291a13604e30b6affd988d08bb4/ofl/greatvibes) · [Licence livrée](../assets/identite/GreatVibes-OFL.txt)
- **Décor**. Les icônes de l’interface sont celles du dépôt. Les deux feuillages de `botanique.webp` sont des reconstitutions réalisées avec ImageGen d’après la première planche. Les filets et le fond ivoire sont composés en CSS. Les illustrations originales séparées des planches restent à fournir pour reproduire exactement leur dessin. [Feuillages intégrés](../assets/identite/botanique.webp)

## Vérifications

| Vérification | Résultat |
| --- | --- |
| Syntaxe JavaScript et suite du dépôt | `npm run check` réussi. 42 tests sur 42 avec PostgreSQL 16 local, y compris les migrations et le retour à l’ouverture programmée après verrouillage. PostgreSQL 18 reste à vérifier. L’environnement a manqué de place pour installer les images de test. |
| Chromium avec Playwright | Parcours validé en portrait à 320 × 568, 390 × 844 et 430 × 932 px, et sur ordinateur à 1280 × 800 px. Contrôles de débordement horizontal, de zones sûres simulées, de chargement des polices et des décors depuis le cache PWA. |
| Formulaire et navigation clavier | Activation au clavier et transfert de focus entre écrans, champ d’identification et bouton utilisables à 390 × 420 px, ouverture et fermeture de l’aperçu au clavier. La hauteur réduite simule l’espace pris par un clavier. |
| Envoi et reprise | Sélection multiple, migration d’une ancienne file IndexedDB, rechargement hors ligne, progression mesurée, reprise après coupure et trois transferts concurrents validés sur serveurs locaux. Le test de compatibilité Apps Script s’exécute uniquement sur son serveur simulé. |
| Accessibilité | Aucune violation détectée par axe-core sur les sept écrans à 390 px. Contrôle complété par des vérifications manuelles du focus, des libellés, des couleurs du texte et du contour des commandes. Le contrôle automatisé laisse des contrastes sur fonds composés à vérifier visuellement. |
| Appareils physiques | iPhone Safari et Android Chrome restent à vérifier, notamment le clavier natif, les encoches et la capture photo. L’installation de WebKit Playwright a été bloquée par un HTTP 403 de l’environnement. |

Les essais d’administration ont utilisé une date de test sur une API locale et la suite PostgreSQL a utilisé une base jetable. La programmation de production n’a reçu aucune modification.

## Safari en navigation privée

Le premier essai en navigation normale, signalé dans le cahier de mission, a réussi. Safari en navigation privée a signalé `Error preparing Blob/File data to be stored in object store` lors de l’écriture de certains fichiers `Blob/File` dans IndexedDB. La refonte conserve la logique de stockage. Cette anomalie reste à reproduire sur un iPhone en navigation privée.

## Reproduire les captures

Depuis la racine, avec Node 22, les dépendances de `backend`, Chromium et `playwright-core` disponibles, exécuter `node backend/test-support/chromium-gallery.cjs /chemin/vers/captures`. Pour utiliser une planche de quatre images de test, ajouter `/chemin/vers/planche.png` après le dossier de captures. Sans planche, le serveur local utilise des aplats de couleur. Pour le transfert, exécuter `node backend/test-support/chromium-uploads.cjs /chemin/vers/suivi.png`. La variable `CHROMIUM` permet d’indiquer le chemin de l’exécutable si nécessaire.
