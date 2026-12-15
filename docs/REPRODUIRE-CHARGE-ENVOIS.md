# Refaire le test d’envoi chez soi

Le banc démarre l’API du projet et un simulateur de stockage dans le même processus Node.js. Tous les échanges utilisent `127.0.0.1`. Il fabrique ses JPEG et utilise un HEIC synthétique fourni et écrit ses résultats dans un fichier JSON. Il n’utilise aucun compte Scaleway. Le PostgreSQL de test utilise le compte jetable `og_load` et la base `og_load_test`.

Compter jusqu’à dix minutes par palier et prévoir **6 Go libres** dans le dossier temporaire jusqu’à 50 invités, **12 Go** pour 100 et **22 Go** pour 200. Fermer les applications gourmandes pendant les mesures. Les résultats décrivent la machine qui exécute le test.

## Windows, sans Docker

1. Télécharger le ZIP de la branche GitHub à tester avec **Code → Download ZIP**, puis l’extraire. Installer [Node.js 22](https://nodejs.org/fr/download) et [PostgreSQL 16](https://www.postgresql.org/download/windows/), avec les outils en ligne de commande. Le serveur créé ci-dessous sera un second serveur provisoire, sur le port 55436.
2. Ouvrir le dossier extrait dans l’Explorateur, saisir `powershell` dans la barre d’adresse, puis valider. Installer les dépendances du projet.

   ```powershell
   npm.cmd --prefix backend ci
   ```

3. Copier ce bloc dans la même fenêtre. Adapter seulement le chemin `$pg` si PostgreSQL a été installé ailleurs. Le bloc lance 5, 10, 25 puis 50 invités. Il s’arrête si un palier échoue. Il arrête aussi le serveur temporaire à la fin.

   ```powershell
   $pg = "C:\Program Files\PostgreSQL\16\bin"
   $tag = Get-Date -Format "yyyyMMdd-HHmmss"
   $run = Join-Path $env:TEMP "og-charge-$tag"
   $results = Join-Path (Get-Location) "resultats-charge-$tag"
   New-Item -ItemType Directory -Path $run, $results | Out-Null
   $cluster = Join-Path $run "postgres"
   $passwordFile = Join-Path $run "mot-de-passe-test.txt"
   $oldDatabase = $env:LOAD_TEST_DATABASE_URL
   $oldWork = $env:LOAD_TEST_WORK_DIR
   $started = $false

   try {
     Set-Content -Path $passwordFile -Value "og_load" -Encoding ASCII
     & "$pg\initdb.exe" -D $cluster -U og_load --encoding=UTF8 --locale=C --auth=scram-sha-256 --pwfile=$passwordFile
     if ($LASTEXITCODE -ne 0) { throw "Initialisation PostgreSQL impossible." }
     Remove-Item $passwordFile

     & "$pg\pg_ctl.exe" -D $cluster -o "-h 127.0.0.1 -p 55436" -l "$run\postgresql.log" -w start
     if ($LASTEXITCODE -ne 0) { throw "Démarrage impossible. Vérifier si le port 55436 est libre." }
     $started = $true

     $bootstrap = "postgres://og_load:og_load@127.0.0.1:55436/postgres"
     & "$pg\psql.exe" $bootstrap -v ON_ERROR_STOP=1 -c "CREATE DATABASE og_load_test"
     if ($LASTEXITCODE -ne 0) { throw "Création de la base de test impossible." }

     $env:LOAD_TEST_DATABASE_URL = "postgres://og_load:og_load@127.0.0.1:55436/og_load_test"
     $env:LOAD_TEST_WORK_DIR = $run
     foreach ($guests in 5, 10, 25, 50) {
       $output = Join-Path $results "charge-$guests.json"
       node.exe backend/test-support/upload-load.cjs --guests $guests --output $output
       if ($LASTEXITCODE -ne 0) { throw "Palier $guests interrompu. Lire le rapport dans $results." }
     }
   } finally {
     $env:LOAD_TEST_DATABASE_URL = $oldDatabase
     $env:LOAD_TEST_WORK_DIR = $oldWork
     if ($started) {
       & "$pg\pg_ctl.exe" -D $cluster -m fast -w stop
       if ($LASTEXITCODE -eq 0) { Remove-Item -LiteralPath $run -Recurse }
     } elseif (Test-Path $passwordFile) {
       Remove-Item -LiteralPath $passwordFile
     }
     Write-Host "Rapports : $results"
   }
   ```

Ouvrir les rapports dans le Bloc-notes. `success: true` indique un palier validé. `counts.secured` donne les originaux confirmés, `counts.ready` les photos traitées dans l’échantillon du worker, `counts.storedAfterWorker` les originaux sécurisés restant à traiter et `counts.verifiedOriginals` les originaux relus et contrôlés. Les durées JSON sont en millisecondes. `upload.photosPerMinute` donne le débit d’envoi du palier.

## Linux ou CI, avec Docker pour PostgreSQL

Depuis la racine du dépôt, avec Node 22 et assez d’espace temporaire, exécuter ce bloc sur une machine isolée. `LOAD_TEST_WORK_DIR` permet de choisir un disque de travail existant. Le seul conteneur lancé contient PostgreSQL.

```bash
npm --prefix backend ci
docker run --rm -d --name og-load-postgres -p 127.0.0.1:55436:5432 \
  -e POSTGRES_USER=og_load -e POSTGRES_PASSWORD=og_load -e POSTGRES_DB=og_load_test postgres:16
(
  trap 'docker stop og-load-postgres >/dev/null' EXIT
  for attempt in {1..20}; do
    if docker exec og-load-postgres pg_isready -U og_load -d og_load_test >/dev/null; then break; fi
    sleep 1
  done
  docker exec og-load-postgres pg_isready -U og_load -d og_load_test || exit 1
  export LOAD_TEST_DATABASE_URL=postgres://og_load:og_load@127.0.0.1:55436/og_load_test
  mkdir -p resultats-charge
  for guests in 5 10 25 50; do
    node backend/test-support/upload-load.cjs --guests "$guests" \
      --output "resultats-charge/charge-$guests.json" || exit 1
  done
)
```

Pour relancer un palier, choisir `--guests 5`, `10`, `25`, `50`, `100` ou `200` et un nouveau `--output`. L’option `--worker-sample` accepte 4 à 30, avec 12 par défaut. Tous les originaux et leurs versions secondaires sont audités, quelle que soit la taille de l’échantillon. L’exécution refuse d’écraser un rapport existant. En cas d’arrêt forcé du processus, le nettoyage du dossier `og-load-…` ou du schéma `og_load_…` peut rester à faire. La suppression du serveur et de son répertoire provisoire élimine cette base de test.

## Limites du banc

Un invité envoie un seul JPEG ou HEIC à la fois, avec dix originaux par invité. Le palier maximal est de 2 000 photos et dix minutes. Le banc refuse de démarrer faute d’espace pour les deux stocks. **Ctrl+C** ou le fichier indiqué par `--stop-file` arrête le lancement et les reprises. Le banc contrôle l’espace libre, les octets admis et les tailles de fichiers, qui restent sous 10 Mo. Après 20 tentatives, une photo en échec arrête le palier. Le banc s’interrompt aussi après 65 secondes sans nouvelle preuve ou si le taux d’erreurs inattendues dépasse `--error-rate` (0,10 par défaut) dans la fenêtre des 20 à 40 dernières requêtes. Les réponses 429 de régulation sont comptées et traitées avec un délai de reprise. Les deux incidents injectés dans chaque palier sont tracés séparément. Tout palier qui s’arrête renvoie un code d’erreur.

La passerelle locale vérifie le contrat d’écriture conditionnelle et stocke les octets. La validation cryptographique des signatures S3, le réseau mobile et les délais Scaleway relèvent d’essais distincts.

Pour une recette ultérieure sur Scaleway avec accord explicite, suivre la procédure séparée. [Protocole](RECETTE-CHARGE-SCALEWAY.md)
