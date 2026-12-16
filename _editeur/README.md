# O&G — Atelier graphique local V2

## Démarrer sous Windows 11

1. Télécharger puis extraire **tout le dépôt** de la branche `outil-editeur-visuel`. Conserver le dossier `_editeur` à côté de `index.html`.
2. Installer Python 3.10 ou plus récent avec le lanceur Windows `py` ou l'option d'ajout au PATH. Aucun paquet Python à installer pour l'éditeur.
3. Double-cliquer sur **Lancer_editeur.bat**. Laisser la console ouverte et utiliser Edge ou Chrome récent. Si le navigateur ne s'ouvre pas, saisir http://127.0.0.1:8765/ dans la barre d'adresse. Si le port est occupé, fermer la précédente instance.
4. Attendre « Enregistré en local » avant de fermer. Ctrl+C dans la console arrête le serveur. Sur Linux ou macOS, utiliser `python3 _editeur/serveur.py` depuis la racine.

L'éditeur travaille sur une fenêtre mobile dans un navigateur de bureau. Un écran d'au moins 1200 px de large est conseillé. Le zoom Adapter conserve les dimensions CSS choisies. Pour un contrôle pixel par pixel, passer à 100 % et faire défiler l'espace de travail.

## Reprendre un ancien projet

Conserver le ZIP ou JSON original. **Importer** ouvre directement les deux formats V1 et V2. Dans un ZIP de l’atelier, le fichier projet.json fait foi. Les fichiers CSS ou HTML inclus ne sont jamais exécutés lors de l’import. Une ancienne sauvegarde du même navigateur est également reprise au démarrage.

Un nouveau projet utilise l’accueil issu des PR #33 et #34. La mention **Reprise V1** indique que l’éditeur rétablit les valeurs graphiques de départ de la V1 avant d’appliquer le projet. Un décalage de 15,8 px reste de 15,8 px. Le cœur doré reste en SVG. Une sauvegarde de ce projet en V2 conserve le mode de reprise. Pour travailler depuis le dernier accueil intégré, choisir **Nouveau projet** après avoir exporté ses variantes.

## Créer et organiser des calques

1. Choisir l’écran et la portée. **Toutes les tailles** est le point de départ habituel. Un calque créé dans **Cette taille** est masqué ailleurs, où l’on peut le rendre visible avec **Afficher**.
2. Sous Composer, **＋ Fond** crée une image de la taille de la section, derrière le contenu. **＋ Calque** place une image à l’avant. Choisir un SVG autonome, PNG, JPEG ou WebP. **Filet doré** et **Branche** insèrent des décors prêts à régler. Répéter pour empiler plusieurs visuels.
3. Choisir le calque dans la liste sous Composer, notamment s’il est caché ou en arrière-plan. Les premiers éléments sont au premier plan. Renommer dans l’inspecteur. Glisser le cadre pour déplacer le visuel, le carré pour le redimensionner ou le rond pour le faire pivoter. Maj conserve les proportions du cadre. Définir largeur et hauteur en % pour suivre la section ou en px pour une dimension fixe.
4. **Contenir** garde l’image entière, **Couvrir** remplit le cadre avec un éventuel recadrage, **Étirer** force les dimensions, **Proportions · sans agrandir** limite l’agrandissement et **Taille originale** conserve les dimensions intrinsèques. Le contenu d’un SVG peut aussi imposer ses propres proportions.
5. Le curseur d’opacité va de 0 à 100 %. **Derrière** place au plan −2, **Devant** au plan 1. **Reculer** et **Avancer** modifient le plan d’une unité. À plan identique, la dernière image dans l’ordre de création est au-dessus. Utiliser **Interagir** pour vérifier les boutons, même avec un décor par-dessus. Un visuel opaque peut dissimuler un bouton sans bloquer son clic.
6. **Dupliquer** conserve tous les réglages et crée un identifiant distinct. Déplacer ensuite la copie. Le nom, le verrouillage, la duplication et la suppression concernent le calque entier. Les autres réglages graphiques et la visibilité respectent la portée. **Verrouiller** évite les déplacements accidentels. Sélectionner la ligne marquée d’un cadenas pour déverrouiller. Seuls les calques ajoutés peuvent être supprimés. **Réinitialiser** rétablit les dimensions et le plan de départ ou enlève l’exception de taille.

## Remplacer le monogramme

Cliquer sur O ou G, ou choisir **monogram** dans Calques. Si l’esperluette est sélectionnée, cliquer sur **Parent**. Utiliser **Remplacer par une image**, puis choisir le SVG transparent. Le texte reste dans le HTML et réserve sa place. L’image est centrée sans déformation. **Restaurer le composant** réaffiche le contenu et conserve les autres réglages. Pour une restauration limitée à une taille, vérifier la portée. Sur un bouton, le libellé accessible et l’action restent en place. Le champ Ressource ordinaire change seulement l’image ou le fond.

## Polices et aperçus

Sélectionner un texte puis ouvrir **Polices et aperçus**. Saisir une phrase de contrôle et vérifier les accents. Importer une police TTF, OTF, WOFF ou WOFF2 puis choisir **Utiliser**. Chaque fichier différent reçoit une famille CSS unique. Pour changer de graisse, importer la variante correspondante. Le même fichier importé deux fois ne crée pas de doublon.

- **Embarquée**, en vert, désigne CMU Serif, Great Vibes ou une police ajoutée au projet.
- **Système**, en ocre, dépend du poste. Un autre appareil peut substituer une police différente. Pour vérifier une famille supplémentaire, saisir son nom exact puis quitter le champ.
- **Indisponible**, en rouge, indique que le navigateur ne peut pas charger cette famille locale. Les protections de confidentialité peuvent aussi limiter la détection. La disponibilité d’une famille ne garantit pas la présence de chaque glyphe.

Les polices importées restent dans le projet et dans chaque export, même si elles ne sont plus appliquées. Vérifier leurs licences avant transmission. Aucun accès à un catalogue distant. Le gestionnaire ne copie pas les polices système.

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

Un seul projet courant est enregistré dans IndexedDB du profil, à cette adresse précise. Éviter les onglets concurrents. Vider les données du navigateur efface cette copie. **Projet JSON** produit une sauvegarde portable. **Importer** ouvre directement le JSON ou le ZIP. Enregistrer plusieurs variantes sous des noms distincts avant Nouveau projet.

**Exporter le ZIP** réunit projet, différences, instructions HTML, CSS, polices importées et ressources utilisées. Limite de 128 Mio pour la requête ZIP et pour le JSON décompressé. Le stockage navigateur possède son propre quota. Les planches sont incluses dans le JSON, vérifier leur confidentialité avant partage. Le serveur lit uniquement les fichiers autorisés et construit l'archive en mémoire. Aucun bouton d'application au front. Fournir l'archive à Codex avec la révision du dépôt pour une intégration séparée.

Voir [format](FORMAT.md) et [recette](RECETTE.md).
