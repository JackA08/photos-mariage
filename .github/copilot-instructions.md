# Projet O&G — Application photo de mariage

## 1. Objectif
Application web mobile permettant aux invités d'un mariage de prendre, envoyer et consulter des photos.
- Environ 200 invités.
- Volume cible initial : 4 000 photos.
- Volume potentiel : 20 000 photos.
- Application simple, accessible depuis iPhone et Android.
- Objectif budgétaire global : 20 € TTC, tests compris; la disponibilité pendant les 34 heures du mariage est prioritaire.

## 2. Architecture actuelle
- Frontend : GitHub Pages.
- Backend historique : Google Apps Script, absent de ce dépôt; photos historiques dans Google Drive.
- Application PWA.
- Fichiers principaux : index.html, manifest.json, service-worker.js.
- Stockage temporaire : IndexedDB.
- Identification locale : localStorage.
- Architecture cible validée : Node.js/Express sur Scaleway Serverless Containers, PostgreSQL Serverless et Object Storage privé.
- GitHub Actions sert aux tests et à la construction d'image; pas de déploiement implicite.
- Région Paris. Ne pas modifier Google Apps Script depuis ce dépôt ni les ressources Scaleway sans autorisation.

## 3. Fonctionnalités à préserver
- Saisie du prénom et du nom.
- Prise de photos avec la caméra.
- Sélection multiple depuis la photothèque.
- Original smartphone conservé sans modification ni réencodage.
- Version de consultation JPEG (dimension maximale 2 000 px, qualité 0,82) et miniature WebP (dimension maximale 480 px), générées côté serveur sans métadonnées personnelles.
- Formats cibles JPEG, PNG, WebP et HEIC/HEIF; compatibilité vérifiée par des tests.
- Hypothèses : 4 Mo nominal, 8 Mo pessimiste, 50 Mo maximum provisoire et au moins 48 MP visés.
- Conservation des photos en attente hors connexion.
- Identifiant idempotent par photo et confirmation durable individuelle avant suppression de l'original local.
- Envoi direct par URL temporaire privée, trois envois simultanés par appareil au départ; un traitement d'image global.
- Reprise des envois et traitements après interruption/redémarrage; aucune perte silencieuse à la saturation.
- Galerie « Toutes les photos » et « Mes photos ».
- Recherche des photos par invité.
- Tri récent vers ancien, pagination et chargement progressif des miniatures; original chargé à la demande.
- Affichage des photos en plein écran.
- Téléchargement et partage sur mobile.
- Upload autorisé avant l'ouverture; verrouillage serveur sur la liste et la récupération individuelle.
- Administration protégée par mot de passe : état de galerie, modification date/heure, ouverture immédiate.

## 4. Règles fonctionnelles
- Date d'ouverture par défaut : 01/01/2027 à 08h00, fuseau Europe/Paris.
- Le serveur détermine l'ouverture effective de la galerie.
- Texte de la galerie verrouillée : « La galerie ouvrira bientôt. », « Rendez-vous le », « 01/01/2027 à 8H », « pour découvrir toutes les photos du mariage. ».
- Champ de recherche : « Rechercher les photos d'un(e) invité(e) ».
- Ne pas modifier les textes validés sans demande explicite.

## 5. Design
Direction artistique : « Épure & naturel ».
- Références visuelles officielles uniquement : references/01_accueil_galerie_verrouillage.png et references/02_ecrans_complementaires.png.
- Aucun feuillage inférieur sur les quatre écrans de la planche 02; les feuillages inférieurs sont réservés aux écrans de la planche 01.
- Le titre de l'écran d'ajout est « Ajout des photos »; le bouton d'accueil reste « Ajouter des photos ».
- Interface sobre, élégante et adaptée au mobile.
- Typographie du monogramme O&G : Beautiful.
- Typographie des textes : CMU Serif.
- Palette : ivoire, crème, rouge profond, vert sapin/olive, doré chaud, terracotta/prune.
- Ne pas introduire de photographie des mariés dans l'accueil.
- Préserver le design existant sauf demande explicite.

## 6. Limites techniques
- Les limites définitives de poids, pixels, concurrence et mémoire sont décidées par tests; 250 mVCPU/512 Mo ne sont pas présumés suffisants.
- Les originaux sont stockés d'abord durablement; le traitement persistant des dérivés est indépendant et reprenable après redémarrage.
- Aucun secret dans le code source, l'image Docker, le frontend ou les logs.
- Les 20 € TTC sont un objectif; établir le coût réel avant production, sans compromettre la disponibilité convenue.

## 7. Règles de développement
- Lire le code existant avant toute modification.
- Préserver les fonctionnalités déjà opérationnelles.
- Ne modifier que ce qui est demandé.
- Ne jamais réduire ou réencoder silencieusement un original.
- Expliquer les changements proposés.
- Signaler les risques et les dépendances.
- Tester les changements lorsque c'est possible.
- Ne jamais annoncer qu'un test a réussi s'il n'a pas été exécuté.
- Demander confirmation avant une modification structurante.
- Ne jamais supprimer de données ou de fichiers sans validation.
- Ne jamais exposer de secrets, clés ou mots de passe.
- Ne jamais effectuer de commit, push ou déploiement sans autorisation explicite.

## 8. Méthode de collaboration
L'utilisateur définit les besoins fonctionnels avec ChatGPT.
Copilot intervient comme agent de développement dans VS Code.
Pour chaque demande :
1. Analyser l'existant.
2. Proposer les modifications nécessaires.
3. Signaler les impacts.
4. Réaliser uniquement les changements autorisés.
5. Vérifier les résultats.
6. Résumer les fichiers modifiés.

Ne pas effectuer de commit ou de push.
