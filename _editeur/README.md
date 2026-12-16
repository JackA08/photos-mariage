# O&G — Atelier graphique local

## Démarrer sous Windows 11

1. Télécharger puis extraire **tout le dépôt** de la branche `outil-editeur-visuel`. Conserver le dossier `_editeur` à côté de `index.html`.
2. Installer Python 3.10 ou plus récent avec le lanceur Windows `py` ou l'option d'ajout au PATH. Aucun paquet Python à installer pour l'éditeur.
3. Double-cliquer sur **Lancer_editeur.bat**. Laisser la console ouverte et utiliser Edge ou Chrome récent. Si le navigateur ne s'ouvre pas, saisir http://127.0.0.1:8765/ dans la barre d'adresse. Si le port est occupé, fermer la précédente instance.
4. Attendre « Enregistré en local » avant de fermer. Ctrl+C dans la console arrête le serveur. Sur Linux ou macOS, utiliser `python3 _editeur/serveur.py` depuis la racine.

L'éditeur travaille sur une fenêtre mobile dans un navigateur de bureau. Un écran d'au moins 1200 px de large est conseillé. Le zoom Adapter conserve les dimensions CSS choisies. Pour un contrôle pixel par pixel, passer à 100 % et faire défiler l'espace de travail.

## Ajuster une composition

- Choisir Accueil, Galerie ouverte ou Galerie verrouillée. Pour un format libre, saisir les deux dimensions (240 à 2400 px de large, 240 à 3000 px de haut).
- Charger une planche par écran. Utiliser une image recadrée sur un seul écran au bon rapport largeur/hauteur. La planche remplit la fenêtre entière et reste fixe pendant le défilement. En mode côte à côte, le front est à gauche. En superposition, régler l'opacité puis activer les axes si nécessaire.
- Commencer avec **Toutes les tailles**. Dans Modifier, cliquer sur un élément ou un calque. Parent remonte d'un niveau, utile pour passer d'une icône à son bouton. Les décors botaniques se règlent via Calques et les champs numériques.
- Glisser l'élément, le carré inférieur pour la taille et la poignée ronde pour la rotation. Maj conserve les proportions pendant le redimensionnement, automatiquement pour les images. Pour centrer dans la fenêtre visible, utiliser Centrer X ou Y. Les décalages en pixels s'ajoutent à la position responsive. Plan correspond au z-index dans le contexte d'empilement courant.
- Modifier le texte en conservant une ligne par fragment du HTML (sauts de ligne du titre, lettres du monogramme). Valider en quittant le champ. Les champs CSS acceptent des unités comme %, rem et px. Les longueurs numériques seules et l'interligne numérique sont en pixels. Choisir CMU Serif ou Great Vibes pour retrouver les polices embarquées. Les autres polices dépendent du poste. Pour un fond transparent, saisir par exemple #fff8f0 dans le champ Fond.
- Ressource charge un PNG, JPEG, WebP ou SVG autonome de confiance. Sur une image cela remplace le visuel, ailleurs le fond. Pour une vignette, la règle suit son rang dans la grille, indépendamment du filtre.
- Vérifier les autres formats. **Cette taille** applique une exception à la paire exacte largeur × hauteur. Cette exception reste prioritaire même en revenant aux réglages communs. Réinitialiser efface les réglages de l'élément dans la portée choisie. Ctrl+Z et Ctrl+Y hors champ ou les boutons permettent de revenir sur les dernières opérations (80 par session).
- **Interagir** permet de tester les zones de clic, le retour, le défilement, la recherche (Lou ou Camille), Mes Photos et l'aperçu. Les 24 entrées reprennent huit vues de la planche du dépôt. L'ajout est désactivé. Identité, transferts, administration, sauvegardes distantes et autres parcours hors des trois écrans ne sont pas simulés.

## Conserver et transmettre

Un seul projet courant est enregistré dans IndexedDB du profil, à cette adresse précise. Éviter les onglets concurrents. Vider les données du navigateur efface cette copie. **Projet JSON** produit une sauvegarde portable. **Importer** ouvre ce JSON, y compris après extraction du ZIP. Enregistrer plusieurs variantes sous des noms distincts avant Nouveau projet.

**Exporter le ZIP** réunit projet, différences, CSS et ressources utilisées. Limite de 128 Mio de JSON pour le ZIP. Les planches sont incluses dans le JSON, vérifier leur confidentialité avant partage. Le serveur lit uniquement les fichiers autorisés et construit l'archive en mémoire. Aucun bouton d'application au front. Fournir l'archive à Codex avec la révision du dépôt pour une intégration séparée.

Voir [format](FORMAT.md) et [recette](RECETTE.md).
