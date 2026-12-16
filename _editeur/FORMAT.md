# Projet graphique O&G V2

## Contenu et base de travail

Un JSON autonome et un ZIP représentent le même projet. Dans le ZIP, `projet.json` à la racine est la source de vérité. Les fichiers `integration.html`, `propositions.css` et `differences.txt` sont produits depuis les champs dérivés `html`, `css` et `diff`. À l’import, l’éditeur reconstruit ces champs. Les images et polices sont présentes en base64 dans le JSON et en octets originaux à côté du CSS dans le ZIP. Les références ne servent qu’à la comparaison.

Exemple minimal réimportable sans ressources externes, avec un ajustement de taille.

```json
{
  "version": 2,
  "base": "576ea99",
  "legacy": false,
  "view": {"scene":"accueil","size":"390x844","mode":"off","opacity":"50","scope":"all"},
  "rules": {
    "all": {"#accueil > #accueil-title":{"opacity":"0.85","y":6}},
    "390x844": {"#accueil > #accueil-title":{"y":2}}
  },
  "assets": {}, "references": {}, "layers": [], "fonts": []
}
```

La base correspond au front après #33 et #34. La branche de l’outil reste indépendante. Le serveur lit l’index et le CSS du dépôt et substitue en mémoire le bloc d’accueil de `accueil.css` et le fragment `coeur.html` lorsque les corrections sont absentes. Lors d’une future synchronisation, vérifier ces deux fragments, les décalages de départ et les sélecteurs sur la nouvelle base.

## Calques et règles

Chaque entrée de `layers` possède les champs suivants.

| Champ | Sens |
| --- | --- |
| id | Identifiant stable og- suivi d’un UUID. La duplication en crée un nouveau. |
| screen | Identifiant de la section HTML cible. |
| name, locked | Nom libre et booléen de verrouillage dans l’éditeur. |
| asset | Nom du fichier initial dans assets, par exemple image-2.svg. |
| initial | x et y numériques, width, height, object-fit et z-index CSS, éventuellement hidden. Valeurs utilisées pour réinitialiser ce calque. |

Les propriétés courantes sont dans `rules`, sous la clé `#accueil > #og-…` par exemple. Fusionner all puis la paire exacte largeur × hauteur. Le tableau layers détermine l’ordre dans le DOM à plan égal. Un plan plus élevé passe devant. La visibilité hidden est un booléen, opacity une chaîne de 0 à 1. La création limitée à une taille utilise hidden vrai en commun et faux à cette taille. L’image de fond est un calque à 100 % de largeur et de hauteur au plan −2. Les modes d’ajustement sont les valeurs CSS contain, cover, fill, scale-down et none.

Une règle `replacement` pointe sur une image de assets. La règle CSS masque visuellement les caractères et les enfants du composant en conservant la boîte, la sémantique et le gestionnaire d’action. La valeur null restaure le composant, y compris dans une exception de taille. Le champ `image` conserve le comportement de la V1.

## Polices

Chaque entrée de `fonts` contient name (fichier d’origine), family (alias OG- suivi des 20 premiers chiffres hexadécimaux du SHA-256), file (nom font- avec le même identifiant et l’extension) et data (URL data de type font/ttf, font/otf, font/woff ou font/woff2 en base64). Chaque fichier est une famille indépendante. Les règles font-family référencent ces alias. Les déclarations @font-face sont générées avec le format CSS approprié et une URL relative au CSS. Les fichiers embarqués du front sont déjà déclarés dans style.css. Les polices système restent des références locales sans fichier joint.

## Procédure pour Codex

1. Vérifier la révision, les noms de ressources, les droits de diffusion et la présence du cœur SVG. Utiliser uniquement les fichiers d’un projet de confiance.
2. Pour chaque section, ajouter à la fin les balises indiquées dans integration.html. Si l’identifiant existe déjà, mettre à jour ce calque sur place. Conserver l’ordre, les identifiants, les attributs décoratifs et pointer-events: none.
3. Charger propositions.css après style.css. Conserver les chemins relatifs des images et polices. Les translations et rotations sont des valeurs finales. Ne pas les additionner aux règles existantes.
4. Reporter les champs text comme indiqué ci-dessous. Sur l’accueil, conserver le SVG pour le cœur (y compris les variantes Unicode). Si le texte historique de l’ornement est volontairement différent, masquer le SVG et conserver ce texte en nœud texte. Conserver les exceptions de contenu par dimension. Ne pas recopier une chaîne arbitraire en HTML.
5. Contrôler les quatre tailles, les positions intermédiaires, les boutons et le défilement. Les modifications de cache, publication ou intégration au dépôt public sont des étapes indépendantes.

## Reprise V1

L’import V1 accepte le JSON d’origine, son ZIP et la sauvegarde IndexedDB. Il conserve règles, textes, ressources et planches. La propriété legacy vraie, conservée à chaque réexport V2, active un bloc CSS qui annule les seules valeurs graphiques ajoutées par #33 avant application des réglages V1. Le cœur SVG de #34 reste en place. Ne pas appliquer une seconde fois les anciennes propositions CSS. Les calques et polices ajoutés ensuite utilisent le format V2 normal.

## Contrat de projet O&G v1

`projet.json` est un objet JSON UTF-8. Exemple minimal réimportable pour une modification du titre.

```json
{
  "version": 1,
  "base": "4279f88",
  "view": {"scene":"accueil","size":"390x844","mode":"off","opacity":"50","scope":"all"},
  "rules": {
    "all": {"#accueil > #accueil-title":{"font-size":"28px","y":6,"text":"Partagez\nensemble\nvos souvenirs"}},
    "390x844": {"#accueil > #accueil-title":{"y":2,"rotate":-3}}
  },
  "assets": {},
  "references": {}
}
```

- **base** identifie le front de référence, ici 4279f8802835871947213d4fe79c72dc6aaf9b10. Si le HTML évolue, revalider les sélecteurs et adapter la version avant réutilisation.
- **view** conserve l'écran (accueil, galerie ou galerieVerrouillee), les dimensions CSS, le mode off/side/over, l'opacité en pourcentage et la portée all/size. Le zoom de travail, la sélection, le défilement, les filtres de démo et l'historique ne font pas partie du rendu exporté.
- **rules** associe à chaque portée une table de sélecteurs CSS ancrés à la section avec identifiants, rangs nth-child et éventuellement ::before ou ::after. Fusionner propriété par propriété all puis la taille exacte. Ne pas additionner les deux décalages. Les champs absents héritent du front ou des règles communes.
- **x, y** sont des nombres en pixels CSS relatifs au flux, **rotate** en degrés. Utiliser les propriétés individuelles translate et rotate pour garder le transform existant. **relative** vrai ajoute position relative pour rendre le z-index opérant. Les autres propriétés de présentation reprennent les noms et valeurs CSS sous forme de chaînes.
- **text** remplace les nœuds texte directs non blancs dans l'ordre, une ligne par nœud, sans interprétation HTML. Garder les enfants, notamment br, span et img. Pour un input, modifier le placeholder. Prévoir le changement de contenu à la taille exacte si nécessaire. Le CSS seul ne restitue pas les textes.
- **image** désigne une clé de **assets**, de forme image-1.svg, image-2.jpeg, etc. Les valeurs sont des URL data en base64. Les octets sont aussi à la racine du ZIP. Pour img, l'aperçu utilise content et object-fit. Pour les fonds, utiliser contain, centré sans répétition. **references** associe chaque identifiant d'écran à une URL data de comparaison indépendante des ressources à intégrer.
- **css** et **diff** sont dérivés à l'export, ignorés à l'import et reproduits dans propositions.css et differences.txt. Les chemins des images sont relatifs au CSS. Le récapitulatif liste les remplacements par rapport à la base, y compris les décalages explicites à zéro.

### Points de vigilance hérités de la V1

Reproduire d'abord la cascade proposée après style.css sur la base indiquée, puis reporter les textes. Vérifier les quatre dimensions et les tailles intermédiaires. Examiner les limites flex/grid, les masques, la taille cliquable, la visibilité au clavier et les collisions avant de généraliser une règle. Les sélecteurs de rang de galerie ciblent des emplacements de démo. Ne pas remplacer des photos d'invités par ces exemples. Les règles !important facilitent la prévisualisation et doivent être revues pour une intégration maintenable.

Pour ajouter un écran, déclarer son identifiant de section dans le menu scene, initialiser son état local dans demo.js et compléter la recette. Le serveur filtre les scripts de l'index et ne sert que les fichiers explicitement admis. Garder cette liste fermée et ne pas inclure le client API ni le service worker.
