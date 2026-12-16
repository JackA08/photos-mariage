# Recette V2 — 16 décembre 2026

Chromium 156 sous Linux, Playwright Python, Pillow. PR #32 sur la branche outil-editeur-visuel. La référence d’intégration est le commit 576ea99 de main, après les PR #33 et #34. Les deux scripts se terminent avec le code 0.

## Résultats

| Essai | Résultat observé |
| --- | --- |
| Ancien OG.zip et son projet.json | Import des deux formats, règles et référence identiques. À 390 × 844, 0 pixel au-delà de 5/255 par rapport au nouvel accueil. Pas de cumul des décalages. Conversion V1 vers JSON V2 vérifiée. |
| Ancienne ressource | Un projet V1 avec SVG en base64 réapplique la ressource et la restitue à l’export. |
| Cœur iPhone | SVG présent à la reprise. Couleur de remplissage calculée rgb(171, 116, 51) sur le front simulé aux quatre tailles. |
| Monogramme | Remplacement par un SVG transparent, boîte inchangée, restauration, annulation et restauration limitée à une taille. |
| Décors | Insertion puis suppression du filet doré et de la branche. Création limitée à 390 × 844, masquée à 430 × 932. Fond étiré, opacité 12 %, placé au premier plan et verrouillé au-dessus des commandes. |
| Manipulations | Renommage, déplacement à la souris de 16 et 12 px, largeur de 160 à 182 px, rotation, opacité 37 %, verrouillage, déverrouillage, duplication avec identifiant distinct, masquage, affichage, passage derrière, suppression, annulation et rétablissement. |
| Responsive | Pour le calque libre, X à 55 px sur 390 × 844 et 46 px sur 360 × 800. |
| Polices | Import et décodage TTF, OTF, WOFF et WOFF2. Trois statuts affichés. Utilisation et chargement de l’alias importé TTF sur le titre. Dans le ZIP, les octets des quatre fichiers sont identiques aux originaux. |
| Persistance | Fermeture de l’onglet puis réouverture dans le même profil. Égalité du projet exporté complet, identifiants inclus. Même contrôle après Nouveau projet et import du ZIP V2. Dans les deux cas, 0 pixel au-delà de 5/255. |
| Isolation | Aucune erreur JavaScript ou requête extérieure enregistrée. Aucune opération sur la plateforme distante. |

## Intégration simulée

Le test lit le véritable index de 576ea99 et compare le CSS servi à la feuille de cette révision. Il retire les scripts réseau et le manifeste dans le navigateur, ajoute les balises du ZIP à la fin de l’accueil puis charge la feuille exportée et les fichiers extraits en mémoire. Les captures sont comparées après chargement des polices. Un pixel est compté si un canal diffère de plus de 5 sur 255. Seuil de réussite inférieur à 100 pixels.

| Fenêtre | Pixels comptés | Contrôles de clic |
| --- | ---: | --- |
| 360 × 800 | 0 | Deux boutons accessibles |
| 390 × 844 | 0 | Deux boutons accessibles |
| 393 × 852 | 0 | Deux boutons accessibles |
| 430 × 932 | 0 | Deux boutons accessibles |

Contrôle d’actionnabilité Playwright sur les deux boutons côté intégration statique, puis véritable clic local vers la galerie et retour dans l’éditeur pour chaque taille.

La suite historique recette.py passe également sur l’accueil et les deux galeries. Comparaison au HTML synchronisé sans scripts, 0 pixel au-delà du seuil au départ. Après rechargement et après réimport, 5 pixels dans chaque cas. La comparaison stricte du premier rechargement avait relevé 300 pixels différents, principalement de très faibles écarts de composition. La même tolérance de 5 niveaux que pour le contrôle initial s’applique désormais aux trois comparaisons. La réinitialisation intermédiaire modifie 4 354 pixels au-delà du seuil.

## Rejouer

Depuis _editeur, avec le port 8765 libre, Chromium sur le PATH et les paquets Python playwright et pillow. Le deuxième script doit avoir accès à l’objet Git 576ea99. Pour un clone superficiel, récupérer cette révision avant la recette.

```sh
python -B recette.py
python -B recette_v2.py /chemin/OG.zip /chemin/variante.otf /chemin/variante.woff /chemin/variante.woff2
```

Le test fournit lui-même le TTF du dépôt. Les autres fichiers de recette étaient C059-BdIta.otf, Roboto Latin 100 WOFF et OpenAI Sans Regular WOFF2 du poste. Aucun n’est ajouté au dépôt. Sans arguments, le script utilise un projet V1 minimal et une seule police TTF. L’archive OG.zip testée est celle du premier essai, SHA-256 `87c97a2a7e405fb49d77f5b703286cc24b51df04da27449b0cb5052652e1cd96`.

Les essais portent sur un navigateur de bureau. Ni le lanceur Windows 11 conservé, ni Safari sur appareil réel, ni les conditions de quota IndexedDB ou les fichiers corrompus de grande taille n’ont été validés sur cette V2. La validation iPhone du §250 concerne le front publié précédemment. Aucun transfert, déploiement ou test sur les données du mariage.

---

# Recette locale du 16 décembre 2026

Base main 4279f88, Linux, Chromium sans interface, Playwright Python avec Pillow pour comparer les captures. Depuis _editeur, port 8765 libre, exécuter `python -B recette.py` avec Chromium sur le PATH et les paquets playwright et pillow. Ces dépendances servent uniquement au test.

| Contrôle | Constat |
| --- | --- |
| Accueil 390 × 844 à 100 % face à index.html sans scripts ni manifeste | 17 pixels sur 329 160 avec un écart supérieur à 5/255 sur au moins un canal, seuil inférieur à 100 pixels |
| Déplacement du titre de 20 × 10 px puis poignée de taille | Déplacement horizontal à moins de 1 px de la consigne et hauteur augmentée de plus de 20 px. Annuler, rétablir, rotation saisie, texte et exception de taille exercés |
| Ressources | Contenu CSS remplacé en PNG, JPEG, WebP et SVG. SVG retrouvé octet pour octet dans le ZIP |
| Référence | Chargement SVG, bascule superposition, côte à côte puis front seul |
| Rechargement puis réinitialisation et réimport du JSON extrait du ZIP | 25 pixels différents au rechargement, 4 379 après réinitialisation, 11 après réimport, seuil de restitution inférieur à 100 pixels sans tolérance par canal |
| Accueil et deux galeries | 360 × 800, 390 × 844, 393 × 852 et 430 × 932 sans débordement horizontal du document. Largeur libre de 412 px vérifiée sur l'accueil |
| Galerie | Décodage de miniature, 24 cartes puis 12 avec Mes Photos, ouverture et fermeture de l'aperçu et recherche Lou |
| Isolation | Aucune requête hors origine locale observée dans le contexte de l'éditeur, aucune erreur JavaScript. Les scripts de production hors galerie ne sont pas chargés |

La comparaison pixel par pixel de départ couvre l'accueil uniquement. Le rendu peut varier avec les polices système et la composition graphique. L'émulation dimensionnelle ne reproduit pas les encoches ni les barres des téléphones. Aucun essai Windows 11, appareil physique, Safari, transfert réel, service distant ou déploiement. À vérifier sur Windows avant usage prolongé, notamment l'association du lanceur Python, les boîtes de fichiers et le rendu avec la mise à l'échelle système.
