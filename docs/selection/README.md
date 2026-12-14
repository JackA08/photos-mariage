# Enregistrement multiple des originaux O&G

## Contrôles locaux

Base `main` à `9f0abcd`. Depuis la racine du dépôt, avec Node et les dépendances du projet, puis Python Playwright et Chromium installé dans /usr/bin/chromium, exécuter

```sh
(cd backend && npm run check)
node --test backend/test/{frontend,service-worker,api-client}.test.js
python scripts/test-selection.py
git diff --check
```

Les 20 tests Node ciblés et le contrôle de syntaxe passent. Installation séparée sur serveur HTTP local sous Chromium, 25 ressources dans le cache photos-mariage-v2-selection-photos, HTML et JS actualisés, ancien cache O&G supprimé, cache tiers intact. Le test du service worker vérifie l’exclusion des URL de stockage externes. Les originaux sont lus avec no-store.

### Captures sous Chromium 156

Miniatures de démonstration issues du décor local. À chaque format, contrôle de largeur et vérification que la pagination reste entièrement au-dessus du bouton fixe en fin de défilement.

| Écran | Galerie | Sélection | Préparation |
| --- | --- | --- | --- |
| 320 × 568 | [Voir](320-galerie.png) | [Voir](320-selection.png) | [Voir](320-progression.png) |
| 390 × 844 | [Voir](390-galerie.png) | [Voir](390-selection.png) | [Voir](390-progression.png) |
| 430 × 932 | [Voir](430-galerie.png) | [Voir](430-selection.png) | [Voir](430-progression.png) |
| 1280 × 800 | [Voir](1280-galerie.png) | [Voir](1280-selection.png) | [Voir](1280-progression.png) |

### Résultats du scénario Playwright

Tous les scénarios ci-dessous passent avec API et stockage simulés. Les profils iOS et Android utilisent Chromium avec identification et interfaces de partage simulées. Les jeux JPEG et HEIC utilisent des octets de test avec noms, extensions et types MIME correspondants. Aucun décodage HEIC ni accès à une photothèque physique.

- Lots de 1, 5, 10 et 20, refus du 21e, désélection, annulation et conservation entre pages, recherche et Mes Photos.
- 100 000 000 octets acceptés, 100 000 001 refusés sans perte des choix, flux sans en-tête de taille.
- Second clic iOS, partage mixte, annulation sans secours, partage incompatible, double demande de préparation.
- Android avec blocage silencieux après le premier fichier et reprise ciblée. Ordinateur avec cinq demandes successives. Cinq téléchargements Chromium réels sur données locales, noms accentués, extensions et contenu binaire identiques.
- Coupure sur le deuxième fichier, reprise sans recharger le premier, URL expirée avec réponse 403 puis nouvelle signature, photo inaccessible, verrouillage entre deux fichiers et pendant une lecture lente.
- Annulation du transfert et révocation des URL blob vérifiées avec délai accéléré. Les références aux fichiers sont effacées à la fermeture. Le ramasse-miettes et la consommation maximale sur téléphone restent à mesurer.
- Aperçu et enregistrement individuel, retrait avec reçu IndexedDB local et restauration via interface administrateur simulée. La base et le stockage réels n’ont pas été sollicités.

## Limites et coûts possibles

Les seuils O&G sont de 20 photos et 100 Mo décimaux. L’API ne fournit pas la taille en amont. Une lecture à la fois, contrôle de Content-Length si disponible puis contrôle du flux. Le dépassement peut donc consommer du trafic. La création de Blob et File peut occuper davantage de mémoire que la taille des originaux. Les fichiers restent disponibles pour la reprise jusqu’à fermeture ou expiration après trois minutes sans progression. Les URL de téléchargement sont révoquées après 30 secondes.

Chaque original nécessite une autorisation, renouvelée une fois sur 401/403 du stockage. Le lot est revalidé avant remise. Pendant une opération, une vérification toutes les cinq secondes porte sur le fichier courant puis à tour de rôle sur les fichiers prêts. Ces appels ajoutent de la latence et du trafic. Une révocation entre deux contrôles peut échapper au navigateur. Les transferts déjà remis au système restent hors de son contrôle.

Le navigateur peut bloquer des téléchargements sans erreur observable. Vérifier les fichiers reçus avant une reprise manuelle ou un partage de tout le lot, qui pourrait créer des doublons. Le système peut renommer les homonymes. Le partage natif ne confirme ni la destination ni l’enregistrement effectif.

## Recette physique à effectuer après autorisation

1. Sur iPhone Safari puis PWA, et Android Chrome puis PWA, noter modèle, versions et réseau. Actualiser et contrôler le bouton Sélectionner. Utiliser des originaux connus, JPEG seuls, HEIC seuls puis mixtes. Vérifier l’aperçu individuel avant la sélection.
2. Sélectionner 1, 5, 10 puis 20 photos sur plusieurs pages. Passer par Mes Photos, rechercher, désélectionner, annuler. Vérifier la dernière rangée, la pagination et le refus du 21e.
3. Sur iPhone, vérifier la progression puis toucher Enregistrer les X photos. Annuler une première fois et vérifier l’absence de téléchargement. Recommencer et choisir l’enregistrement des images si disponible. Contrôler le nombre et les informations dans Photos. Si incompatible, tester la reprise individuelle. Refaire sur iPad si disponible.
4. Sur Android, autoriser puis bloquer les téléchargements multiples lors de deux essais séparés. Contrôler Téléchargements et reprendre uniquement les absents. Essayer aussi le partage si proposé. Comparer noms, tailles et empreintes des fichiers récupérés aux références lorsque accessibles.
5. Tester un lot au-delà de 100 Mo, le fractionner, couper le réseau en cours de préparation puis réessayer. Annuler en cours de lecture. Sur environnement de recette autorisé uniquement, vérifier retrait, restauration et verrouillage en cours de lot. Consigner tout blocage, doublon ou fermeture de la PWA.
