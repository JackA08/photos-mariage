# Photos Mariage O&G

La PWA GitHub Pages utilise par défaut Google Apps Script. Le parcours
Scaleway est disponible localement pour les envois d’originaux,
le traitement des dérivés, la galerie, l’administration et la sauvegarde.
La bascule dépend de la recette fournisseur et mobile. Voir le
[rapport post-audit](docs/RAPPORT-CORRECTIONS-POST-AUDIT.md).

## Développement

Utiliser Node.js 22, PostgreSQL 16 et un stockage S3 de test isolé
pour les envois directs. PostgreSQL 18 est également couvert par la
recette locale. Les variables sont lues dans l’environnement du processus.
Les exemples du dépôt ne contiennent aucun secret de production.

```powershell
Set-Location backend
$env:DATABASE_URL = "postgres://og_test:og_test@127.0.0.1:5432/og_mariage_test"
$env:TEST_DATABASE_URL = $env:DATABASE_URL
$env:DATABASE_SSL = "false"
$env:CORS_ORIGINS = "http://localhost:8000"
npm ci
npm run check
npm test
npm run migrate
npm start
```

Sans les variables S3 du modèle `backend/.env.example`, il est possible de
vérifier le socle API. `GET /healthz` vérifie le processus, `GET /readyz`
la connexion, ainsi que le schéma métier et le témoin privé S3 `health/ready`
si le stockage est configuré.
Les tests PostgreSQL exigent un hôte local et une base dont le nom vaut
`test` ou se termine par `_test`. `npm run migrate` applique les migrations
versionnées sur la base de l’environnement. En production, la validation
du certificat PostgreSQL est obligatoire.

Pour tester le parcours direct, servir le frontend via HTTP en boucle locale,
configurer `og-api-adapter` sur `scaleway` et régler la méta
`og-api-base-url` en conséquence dans une copie de recette. L’entrée
d’administration est `?admin=1`. Le backend accepte les envois indépendamment
de l’ouverture de la galerie. En préproduction, planifier une exécution
récurrente de `node src/process-photos.js --job`. Pour une boucle locale sur
un environnement continuellement actif, utiliser `npm run process:photos -- --watch`.
L’adaptateur `gas` ne traite que les anciennes
entrées JPEG de la file locale.

## Documentation

- [Avancement des lots 2 à 7](docs/AVANCEMENT-LOTS-2-7.md)
- [Rapport final et récupération de la branche locale](docs/RAPPORT-LOTS-2-7.md)
- [Contrat OpenAPI](docs/openapi.json)
- [Intégration et retour arrière Scaleway](docs/INTEGRATION-SCALEWAY.md)
- [Modèle de coût](docs/BUDGET-SCALEWAY.md)
- [Recette locale et protocole mobile](docs/RESULTATS-RECETTE-LOCALE.md)
- [Sauvegarde des originaux](docs/SAUVEGARDE-ORIGINAUX.md)
- [Confidentialité](docs/CONFIDENTIALITE-PHOTOS.md)

La CI exécute les tests et construit l’image. La publication éventuelle est
une action manuelle distincte, décrite dans la procédure d’intégration.
