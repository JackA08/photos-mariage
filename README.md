# Photos Mariage O&G

La PWA GitHub Pages reste reliée au backend historique Google Apps Script tant
que la migration Scaleway n'est pas implémentée et explicitement validée.

## Socle backend

Le socle Express se trouve dans `backend/`. Il fournit la configuration, les
endpoints de santé, les migrations PostgreSQL versionnées et les tests. Les
routes photo/galerie et administration ne font pas partie de ce lot.

Le contrat OpenAPI est dans `docs/openapi.json`. Chaque opération identifie si
elle est implémentée ou seulement spécifiée. `api-client.js` isole l'accès API :
Google Apps Script reste l'adaptateur sélectionné par défaut; les adaptateurs
mock et Scaleway sont disponibles pour les tests et la préparation de la
migration. L'adaptateur Scaleway ne réalise pas encore les envois directs :
ceux-ci dépendent de la migration de la file prévue au LOT 2.

Prérequis locaux : Node.js 22 et PostgreSQL.

```powershell
Set-Location backend
$env:DATABASE_URL = "postgres://og_test:og_test@127.0.0.1:5432/og_mariage_test"
$env:TEST_DATABASE_URL = $env:DATABASE_URL
$env:DATABASE_SSL = "false"
$env:CORS_ORIGINS = "http://localhost:8000"
npm ci
npm test
npm run migrate
npm start
```

Le backend lit les variables de l'environnement du processus; il ne charge pas
automatiquement un fichier `.env`.
`DATABASE_SSL` est obligatoire en production et la vérification des certificats
est activée. Les paramètres SSL dans `DATABASE_URL` sont rejetés afin qu'ils ne
puissent pas remplacer ces options.

Les tests PostgreSQL ne se connectent qu'à un hôte local et à une base nommée
`test` ou terminant par `_test`. Sans `TEST_DATABASE_URL`, ce test d'intégration
est ignoré. Il crée un schéma temporaire isolé puis le supprime; ne configurez
jamais cette variable avec une base Scaleway ou une base contenant des données
à conserver.

`npm run migrate` modifie le schéma de la base configurée. Lancer cette commande
uniquement sur une base locale ou de test dédiée. Le serveur ne lance pas les
migrations au démarrage.

- `GET /healthz` vérifie que le processus répond.
- `GET /readyz` vérifie la connexion PostgreSQL.
- Configuration et credentials sont fournis par variables d'environnement;
  aucun secret n'est versionné.

Le workflow GitHub Actions exécute les tests et construit l'image conteneur. Il
ne publie pas l'image dans un registre et ne déploie pas l'application.

Les écarts fonctionnels conservés pour les lots suivants sont recensés dans
`docs/LOT1-FOLLOWUPS.md`.