# Rapport des essais locaux du 14 décembre 2026

Base examinée sur main au commit `9f0abcd480c4b889d8ce162eae48e16bd1a11fcc`. Environnement Linux, CPython 3.12.14, interface Tk sur écran virtuel, images générées et stockage simulé en mémoire. Aucun accès aux photos réelles, à Scaleway ou à une base distante.

## Résultats

**17 tests automatisés réussis, aucune erreur.** Pour les reproduire sans contacter S3, utiliser l’environnement installé par le lanceur. Dans une invite de commandes ouverte dans le dossier de l’outil, exécuter :

```bat
"%LOCALAPPDATA%\OG-Originaux\python-1\Scripts\python.exe" -m unittest -v test_export
```

| Vérification | Résultat observé |
|---|---|
| Classement, noms, extensions et retrait | JPEG, PNG, WebP, HEIC et HEIF reconnus par signature malgré un faux nom source. Les photos marquées retirées sont copiées. |
| Accents, caractères interdits, nom réservé, casse, homonymes | Dossiers distincts après nettoyage ou ajout d’un groupe. Nom ressemblant à une formule neutralisé dans le rapport. |
| Interruption et reprise | Arrêt pendant le second objet. Fichier temporaire retiré. Seul l’objet incomplet est redemandé. |
| Présence locale et collision | Une copie correcte est relue sans GET. Une copie corrompue de même taille et un fichier personnel sont préservés, nouvelle copie numérotée. |
| Récupération secondaire | Objet absent avec clé .repair et original corrompu de même taille récupérés. Test SDK simulant NoSuchKey puis lecture de la version précise, zéros initiaux conservés. |
| Refus de récupération non sûre | Mauvaise version dans la réponse, mauvais contenu secondaire, référence non vérifiée, clé, bucket, version, taille ou empreinte incohérents. Aucun faux succès. |
| Objets sans fiche | Classement et rapport séparés, SHA local sans référence signalé. Empreinte de clé fausse refusée. |
| Contrôle d’inventaire | CSV mal formé ou dupliqué refusé. Pagination S3 testée sur deux pages avec Botocore Stubber. |
| Capacité | Espace insuffisant et simulation de 20 000 × 8 Mo pour 160 Go disponibles avant réserve. Aucun GET émis. |

## Contrôles complémentaires

- **PostgreSQL local** via PGlite avec les neuf migrations 001 à 009 du dépôt. Le SELECT a renvoyé les deux photos fictives, dont une retirée avec version de secours à 16 chiffres et une sans sauvegarde.
- **Écran Tkinter** avec simulation du client. Lancement par le bouton de la fenêtre, production du rapport et relance. Quatre images 32 × 32 générées par Pillow et pillow-heif (JPEG, PNG, WebP et HEIC) ont été comparées octet par octet. Quatre lectures au premier passage, zéro au second. Le cas HEIF générique utilise un en-tête synthétique.
- **Volume en nombre** sur disque temporaire. 20 000 petits fichiers JPEG répartis entre 200 invités, 20 000 récupérés puis 20 000 revérifiés sans nouveau GET, aucune erreur. Ce contrôle ne mesure ni les délais réseau ni le débit d’un disque Windows pour 80 à 160 Go.
- **Installation** des sept dépendances verrouillées par empreinte dans un environnement Python vierge à partir des paquets résolus pour Windows x64 et Python 3.12, tous des paquets Python portables.

## Limites de validation

La machine de test ne fournit ni Windows 11 ni de compte Scaleway autorisé. Le double-clic CMD, le chiffrement Windows DPAPI, les droits IAM, la réponse VersionId de Scaleway et l’export interactif DBeaver restent à valider sur le poste cible. Le seul test de SQL utilise des données fictives. Aucun test de production n’a été exécuté. Les contrôles de contenu comparent les octets à la référence et ne garantissent pas qu’une image déjà défectueuse avant son envoi soit décodable.
