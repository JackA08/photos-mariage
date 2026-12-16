# Contrat de projet O&G v1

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

## Intégration par Codex

Reproduire d'abord la cascade proposée après style.css sur la base indiquée, puis reporter les textes. Vérifier les quatre dimensions et les tailles intermédiaires. Examiner les limites flex/grid, les masques, la taille cliquable, la visibilité au clavier et les collisions avant de généraliser une règle. Les sélecteurs de rang de galerie ciblent des emplacements de démo. Ne pas remplacer des photos d'invités par ces exemples. Les règles !important facilitent la prévisualisation et doivent être revues pour une intégration maintenable.

Pour ajouter un écran, déclarer son identifiant de section dans le menu scene, initialiser son état local dans demo.js et compléter la recette. Le serveur filtre les scripts de l'index et ne sert que les fichiers explicitement admis. Garder cette liste fermée et ne pas inclure le client API ni le service worker.
