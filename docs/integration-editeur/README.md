# Recette de l’accueil O&G — 16 décembre 2026

**Résultat** — aux quatre dimensions, aucun pixel ne dépasse 5 niveaux d’écart sur 255 sur un canal RVB. L’écart maximal mesuré est de 3 niveaux. Les captures comparent à gauche le projet réellement réimporté dans l’éditeur et à droite le front de cette branche. Il ne s’agit pas d’une comparaison avec la planche de référence incluse dans le projet.

| Capture PNG | Pixels comparés | Pixels au-delà de 5/255 | Écart maximal R, V, B |
| --- | ---: | ---: | --- |
| [360 × 800](360x800.png) | 288 000 | 0 | 2, 3, 3 |
| [390 × 844](390x844.png) | 329 160 | 0 | 2, 3, 3 |
| [393 × 852](393x852.png) | 334 836 | 0 | 2, 3, 3 |
| [430 × 932](430x932.png) | 400 760 | 0 | 2, 3, 3 |

Le contrôle visuel confirme l’alignement du feuillage, du monogramme, du cœur, de la date, des trois lignes du titre et des deux boutons. Pas de débordement horizontal. Les deux boutons sont visibles dans la fenêtre et mesurent au moins 44 px de haut.

## Lecture du projet

- OG.zip, SHA-256 `87c97a2a7e405fb49d77f5b703286cc24b51df04da27449b0cb5052652e1cd96`. Projet v1, base 4279f88 identique à main. CSS et résumé identiques aux champs css et diff du JSON. L’archive reste hors du dépôt.
- Vue enregistrée à 393 × 852, côte à côte, opacité mémorisée de 27 %. Une planche de référence, aucune ressource de remplacement. Douze sélecteurs dans rules.all, aucun ajustement par taille. Les champs text redonnent exactement « ♥ » et « 31/12/2026 ». Aucun changement de libellé nécessaire.
- Dans style.css, sélecteurs de l’accueil par classe, sans positionnement absolu ajouté. Décalages, dimensions du décor supérieur, polices, espacements, couleurs et icône repris de l’export. La largeur de 280 px des actions reste plafonnée à l’espace disponible sur très petit écran. Le bouton galerie avait déjà un corps de 17 px, le décor inférieur un plan de −1 et les marges droites concernées étaient nulles.
- L’esperluette reste un span en ligne. Chromium n’applique donc visuellement ni la rotation de 98,79° ni les dimensions de boîte demandées sur ce span. Le passer en inline-block aurait changé la composition observée dans l’éditeur. De même, la couleur de bordure du décor ne crée aucun trait à elle seule.

## Polices réellement utilisées

Inventaire des fichiers du dépôt, des familles système et contrôle des glyphes via Chromium DevTools (CSS.getPlatformFontsForNode) à 393 × 852 après chargement des polices.

| Élément | Rendu observé |
| --- | --- |
| O et G | Great Vibes, fichier local GreatVibes-Regular.ttf |
| Esperluette, date et titre | Liberation Serif, substitution système de Chillax |
| Cœur | Liberation Serif pour ce glyphe |
| Bouton d’ajout | CMU Serif, fichier local cmunrm.ttf |

Chillax et Beautiful sont absentes du dépôt, de l’archive et du poste Linux de test. La liste CSS « Chillax, light » désigne deux familles. La seconde est également absente. La graisse demandée reste 400. Les listes de l’éditeur sont conservées pour que les installations locales soient reconnues. Aucun téléchargement de police. La concordance est vérifiée dans le même environnement. Sur un autre appareil les substitutions peuvent changer le dessin ou les retours à la ligne. Une reproduction indépendante du poste demanderait les fichiers de polices et les droits d’intégration correspondants.

## Fonctionnalités et périmètre

À chaque taille, clic sur Voir la galerie avec réponse verrouillée puis ouverte, retour à l’accueil dans les deux cas, clic sur Ajouter des photos et affichage de l’identification. Aucun échec JavaScript ni requête extérieure observée. Le test redirige l’URL d’API en mémoire vers une origine locale, intercepte les réponses et bloque le service worker. Aucun changement de HTML, JavaScript applicatif, galerie, backend, service worker ou infrastructure. La suite locale `node --test scripts/test-reset.cjs` passe aussi.

Les essais portent sur Chromium 156.0.8078.79 sous Linux, fenêtres CSS à échelle 1. Pas de test sur téléphone physique, Safari, cache PWA existant ou transfert réel. Le cache hors ligne n’est pas renouvelé pour cette expérience. Aucune fusion ni publication du site.

## Reproduire

Disposer de Git, Chromium, Python avec Playwright et Pillow, et de DejaVu Sans pour les légendes. Depuis la racine de la branche, avec le port 8765 libre et le fichier OG.zip original, utiliser un dossier de référence distinct pour éviter que l’éditeur lise le CSS modifié.

```sh
git fetch origin outil-editeur-visuel
git worktree add --detach ../og-reference 8641e96
python -B scripts/test-integration-editeur.py /chemin/OG.zip ../og-reference/_editeur
```

Le script importe projet.json, vérifie les règles, masque la planche et sélectionne Interagir à 100 %. Il compare les pixels avant ajout des légendes, réécrit les quatre PNG et échoue au moindre pixel dépassant la tolérance. Les captures du front utilisent le HTML et les scripts réels avec données de galerie fictives.
