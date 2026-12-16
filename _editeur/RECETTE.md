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
