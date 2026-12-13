# O&G — Cahier des charges V2.1

## 1. Références officielles

Les seules références visuelles officielles sont :
- `references/01_accueil_galerie_verrouillage.png` : accueil, galerie et galerie verrouillée; cette planche reste inchangée.
- `references/02_ecrans_complementaires.png` : identification, ajout, suivi des envois et administration.

Les maquettes priment sur les descriptions antérieures lorsqu'il y a un écart visuel. Ce sont des planches de référence, jamais des fonds d'écran complets. Ne pas introduire d'autres références visuelles.

## 2. Objectif et architecture

Application web mobile permettant aux invités d'un mariage de prendre, envoyer et consulter des photos.
- Environ 200 invités.
- Volume cible initial : 4 000 photos; volume potentiel : 20 000 photos.
- Application simple, accessible depuis iPhone et Android.
- Objectif budgétaire global : 20 € TTC, tests compris; la disponibilité pendant les 34 heures du mariage est prioritaire. Le coût réel doit être vérifié avant mise en production.
- Date d'ouverture prévue : 01/01/2027 à 08h00, heure française; le serveur détermine l'ouverture effective.

Architecture actuelle :
- Frontend statique hébergé sur GitHub Pages; application PWA.
- Backend historique Google Apps Script, absent de ce dépôt; photos historiques dans Google Drive.
- Stockage temporaire des photos en IndexedDB et identification locale en `localStorage`.

Architecture cible validée :
- Frontend PWA sur GitHub Pages.
- Backend Node.js avec Express sur Scaleway Serverless Containers.
- PostgreSQL Serverless Scaleway pour les métadonnées, les états d'envoi et la configuration de la galerie.
- Object Storage Scaleway privé pour les originaux et leurs deux versions dérivées.
- GitHub Actions pour les tests et la construction d'image; publication d'image et déploiement de production restent des actions distinctes.
- Pas de microservices ni de services payants supplémentaires sans justification et validation.
- Région Paris. Ne modifier aucune ressource Scaleway sans autorisation explicite.

## 3. Écrans et textes de référence

1. **Accueil** — composition de la partie gauche de la planche 01 : grand feuillage suspendu, fond ivoire texturé, ombres de feuilles, monogramme O&G manuscrit doré placé bas, cœur et filets fins, date `31/12/2026`, texte « Partagez vos plus beaux souvenirs », bouton principal bordeaux « Ajouter des photos » et bouton secondaire « Voir la galerie ». Ne pas ajouter de photographie des mariés.
2. **Identification** — première colonne de la planche 02. Conserver la branche supérieure plus longue et la position abaissée de l'ensemble O&G, « Qui êtes-vous ? », explication, champs prénom/nom et bouton « Continuer ». Préserver l'accessibilité au clavier mobile.
3. **Ajout des photos** — deuxième colonne de la planche 02. Le titre exact est « Ajout des photos ». Conserver les choix « Prendre une photo » et « Choisir des photos », l'accès caméra et la sélection multiple.
4. **Suivi des envois** — troisième colonne de la planche 02. Présenter l'état et uniquement les nombres d'envoi, d'attente et d'échec si les données correspondantes sont fiables. Afficher une barre de progression uniquement si elle reflète des données réelles; ne jamais simuler un pourcentage. Ne pas promettre un transfert lorsque l'application est fermée : la reprise se fait lorsque l'application est de nouveau active et connectée, selon le comportement réel.
5. **Galerie** — partie centrale de la planche 01 : titre « Notre galerie », retour, menu à trois points uniquement si une action réelle existe, onglets « Toutes les photos » et « Mes Photos », champ « Rechercher les photos d'un(e) invité(e) », grille à deux colonnes, coins arrondis. Afficher uniquement les photos réelles de l'API; les photos des maquettes sont illustratives. Préserver la recherche, l'affichage plein écran, le téléchargement et le partage.
6. **Galerie verrouillée** — partie droite de la planche 01 : cadenas doré, « La galerie ouvrira bientôt. », séparateur cœur, « Rendez-vous le », date « 01/01/2027 à 8H », puis « pour découvrir toutes les photos du mariage. ». L'ouverture effective reste déterminée côté serveur.
7. **Administration** — quatrième colonne de la planche 02. L'administration historique est protégée par mot de passe; elle permet de consulter l'état de la galerie, de modifier sa date et son heure d'ouverture et de l'ouvrir immédiatement. Préserver ces fonctions lors de la migration; ne pas en inventer d'autres.

## 4. Fonctionnalités à préserver

- Saisie du prénom et du nom, conservés localement.
- Prise de photos avec la caméra et sélection multiple depuis la photothèque.
- Original : fichier fourni par le smartphone au navigateur, conservé intact, sans modification ni réencodage.
- Version de consultation plein écran : JPEG, dimension maximale 2 000 pixels, qualité 0,82.
- Miniature : WebP, dimension maximale 480 pixels.
- Dérivés générés côté serveur et débarrassés des métadonnées personnelles.
- Formats cibles : JPEG, PNG, WebP et HEIC/HEIF; leur compatibilité réelle doit être vérifiée par des tests.
- Hypothèses : 4 Mo par original en nominal, 8 Mo en pessimiste; limite individuelle provisoire de 50 Mo; prise en charge minimale visée de 48 MP.
- Conservation des photos en attente hors connexion dans IndexedDB.
- Identifiant unique et idempotent par photo; confirmation durable et individuelle par le serveur avant suppression de l'original local.
- Envoi direct vers Object Storage par autorisation temporaire; une ancienne autorisation ne doit pas écraser un original déjà validé.
- Reprise des envois après interruption, au retour en ligne ou à la réouverture de l'application; ne pas promettre un transfert navigateur lorsque l'application est fermée.
- Concurrence initiale limitée à trois envois simultanés par appareil, configurable; un seul traitement d'image global au départ.
- Les tâches des dérivés sont persistantes et reprenables après redémarrage. Une saturation ne doit jamais provoquer la perte silencieuse d'un original.
- Suivi des envois et des photos en attente, sans état fictif.
- Galerie « Toutes les photos » et « Mes Photos », recherche par invité et photos réelles.
- Photos triées de la plus récente à la plus ancienne; pagination et chargement progressif des miniatures. L'original n'est chargé qu'à la demande.
- Affichage plein écran, téléchargement et partage sur mobile.
- Les invités peuvent envoyer avant l'ouverture. Le serveur protège la liste et la récupération individuelle des photos jusqu'à l'ouverture.
- Administration protégée par mot de passe : consultation de l'état, modification de la date et de l'heure, ouverture immédiate.
- Les anciennes photos de test Google Drive restent dans le service historique et ne font pas partie de la migration. Après l’événement, récupérer les originaux Scaleway et vérifier le nombre, le volume et les empreintes des fichiers sur deux supports indépendants avant toute suppression manuelle.

## 5. Design et ressources

Direction artistique « Épure & naturel » : ivoire/crème, bordeaux profond, or chaud, feuillages olive/sapin et touches terracotta/prune. Typographies souhaitées : Beautiful pour le monogramme O&G et CMU Serif pour les textes.

- Les feuillages inférieurs sont réservés aux écrans de la planche 01.
- Aucun feuillage inférieur sur les quatre écrans de la planche 02.
- Les détourages PNG expérimentaux de feuillages ont été supprimés car ils contenaient des fragments d'interface; ne pas les réutiliser.
- Les fichiers `assets/propositions/` sont des propositions graphiques non validées et ne doivent pas être intégrés à l'application sans approbation.
- Les pictogrammes autonomes sont rangés dans `assets/icone-*.svg`; leur style doit être approuvé avant utilisation.
- Les planches ne sont pas des assets à embarquer en fond. Ne pas y conserver cadres de téléphone, textes ou fragments d'interface.
- Les fichiers de polices et leurs licences ne sont pas fournis. Ne pas télécharger ou intégrer de police sans provenance et droits d'usage vérifiés.
- Soumettre les écarts visuels aux maquettes à validation.

## 6. Migration et limites techniques

- La migration Scaleway est autorisée sur `develop-v2.1`, par lots validés; cette autorisation ne vaut pas autorisation de commit, push, déploiement ou modification de l'infrastructure.
- Les limites définitives de poids, de pixels, de concurrence, de mémoire et de coût seront validées par des tests représentatifs, notamment à 48 MP et jusqu'à 50 Mo.
- Les capacités envisagées de 250 mVCPU et 512 Mo RAM ne sont pas présumées suffisantes. Mesurer mémoire, durée, redémarrages et débit avant tout ajustement; aucun changement d'infrastructure sans validation.
- L'original doit être confirmé durable dans Object Storage et PostgreSQL avant suppression de sa copie locale. Les traitements de dérivés sont persistants, reprenables et indépendants de la mémoire ou du disque du conteneur.
- Les URLs signées sont temporaires, limitées à un objet et ne doivent pas permettre l'écrasement d'un original validé. Le bucket reste privé.
- Les limites et la saturation ne doivent jamais supprimer ou abandonner silencieusement des photos.
- Les secrets résident dans une configuration sécurisée d'exécution ou dans les secrets GitHub appropriés; aucun secret ni credential dans le code ou l'image.
- La CI peut tester et construire une image; aucune publication vers un registre ni aucun déploiement ne sont implicites dans un lot qui ne les autorise pas explicitement.

## 7. Contraintes de développement et validation

- La mission des lots 2 à 7 est réalisée sur la branche locale `codex/lots-2-7`, issue de `develop-v2.1` au commit `ff586c2`. L’intégration dans `develop-v2.1` est une étape humaine séparée.
- Analyser `index.html`, `manifest.json`, `service-worker.js` et `.github/copilot-instructions.md` avant toute modification.
- Préserver GitHub Pages et les fonctionnalités existantes pendant la migration; ne pas modifier Google Apps Script depuis ce dépôt.
- Préserver les fonctionnalités déjà opérationnelles et ne modifier que le périmètre validé.
- Respecter les petits écrans, le clavier mobile, les zones de sécurité iOS et les orientations; maintenir contraste, libellés accessibles, focus clavier et réduction de mouvement.
- Signaler les impacts et dépendances; tester les changements lorsque c'est possible. Ne jamais annoncer un test réussi s'il n'a pas été exécuté.
- Prévoir des contrôles visuels sur iPhone et Android et des tests fonctionnels reproductibles.
- Ne jamais exposer de secrets ni supprimer de données ou de fichiers sans validation.
- Aucun commit, push, merge ou déploiement sans autorisation explicite.

## 8. Collaboration

Analyser l’existant, signaler les impacts et dépendances, traiter uniquement les lots autorisés, exécuter les vérifications possibles et résumer les fichiers modifiés. Préserver la branche `main` et l’application Google Apps Script jusqu’à la validation humaine de la migration.

## 9. État de la migration

Les lots 2 à 7 sont décrits dans [le suivi](docs/AVANCEMENT-LOTS-2-7.md).
Les tests locaux de conservation et de reprise sont distincts des validations
sur Scaleway et sur appareils physiques. L’activation de l’adaptateur
Scaleway exige notamment la vérification des tailles signées, de la recette
HEIC réelle, du dimensionnement, du graphisme et de la sauvegarde finale.

## 10. Protection des photos, sauvegarde et ouverture de la galerie — arbitrages du 13/12/2026

### 10.1. Principes et périmètre

- La sauvegarde secondaire des **originaux** doit être indépendante du stockage principal, automatisée et hébergée sur Scaleway sans ordinateur personnel allumé. Architecture **cible à développer et à tester**, non encore déployée : second bucket privé Object Storage en région Paris, Serverless Job de sauvegarde avec identité IAM distincte et permissions minimales.
- L'API publique et le worker de dérivés ne doivent disposer d'aucun accès au bucket de sauvegarde. Étudier et tester Object Lock en mode Compliance avec versionnement, copie S3 vers S3, empreinte SHA-256, taille et identifiant de version. **La durée de rétention de 30 jours reste proposée et non validée** ; aucun Object Lock irréversible ne doit être activé sans accord explicite.
- Budget global inchangé : **20 € TTC tests inclus**. Surcoût envisagé de 3 à 5 € TTC pour la sauvegarde, non garanti. Vérifier promotion de stockage, coûts réels des opérations/transferts/Jobs/Secret Manager et impact sur PostgreSQL avant déploiement.
- Sauvegarde progressive tout au long du 31/12/2026, reprise idempotente et automatique après erreur, poursuite après l'ouverture et jusqu'à la fin des envois. Fréquence cible : toutes les cinq minutes pendant la fenêtre active, sous réserve de recette et maîtrise des chevauchements.

### 10.2. Calendrier d'ouverture et publication — décision validée

Toutes les heures ci-dessous sont dans le fuseau **Europe/Paris**.

1. **31/12/2026, pendant les envois :** les originaux sont conservés dans le bucket principal, traités pour leurs dérivés et copiés progressivement dans le bucket secondaire ; contrôler et reprendre les sauvegardes manquantes.
2. **01/01/2027 à 07 h 00 :** contrôle de complétude, identification des originaux sans sauvegarde vérifiée et nouvelles tentatives automatiques. Cette vérification ne remplace pas les copies progressives antérieures.
3. **01/01/2027 à 08 h 00 :** **ouvrir la galerie à l'heure prévue, même si certaines sauvegardes secondaires sont incomplètes ou si le Job de sauvegarde est en échec.** Publier les photos qui sont à la fois `ready` (dérivés disponibles) **et** dont la sauvegarde indépendante est vérifiée. Masquer temporairement les photos `ready` non sauvegardées.
4. **01/01/2027 à 09 h 00 :** **lever la condition de sauvegarde secondaire pour la publication** : toute photo `ready` peut apparaître, même si sa seconde copie n'a pas été vérifiée. Les photos qui ne sont pas encore `ready` restent invisibles jusqu'à la fin de leur traitement. Continuer les tentatives de sauvegarde des originaux non protégés, sans date limite de visibilité.
5. Les photos reçues après 08 h suivent la même règle de publication : sauvegarde vérifiée requise avant 09 h, puis statut `ready` suffisant après 09 h.
6. Un incident de sauvegarde **ne doit jamais reverrouiller globalement la galerie après 08 h** ; les photos déjà publiées restent consultables, sous réserve des exigences habituelles de sécurité et d'existence des fichiers. Les erreurs sont tracées et signalées à l'administration ; aucune sauvegarde ne doit être déclarée « vérifiée » sans preuve réelle.
7. Le contrôle de publication doit être décidé côté serveur, indépendamment de l'horloge du téléphone, et cohérent entre la liste, la recherche, « Mes Photos », les URL signées et la consultation directe. Préserver la protection des contenus avant 08 h.
8. Le contrôle de sauvegarde à 07 h et la bascule horaire à 08 h et 09 h doivent fonctionner **sans clic administrateur**. Si les changements de date d'ouverture ou l'ouverture anticipée par l'administrateur sont conservés, spécifier et tester explicitement l'interaction avec le délai de sauvegarde ; ne pas affaiblir silencieusement les droits d'accès.

**Compromis de risque accepté :** à partir de 09 h, une photo publiée peut ne disposer que de son original dans le bucket principal. Si cet original est perdu avant la sauvegarde secondaire, une récupération peut être impossible. Ce compromis est retenu pour éviter qu'un incident de sauvegarde prive durablement les invités de leurs photos.

### 10.3. Retrait et restauration — décision validée

- **Seul le navigateur qui détient le reçu d'envoi d'une photo peut la retirer de la galerie** ; l'identité nom/prénom seule ne suffit pas. Conserver le mécanisme de preuve par reçu et sa vérification serveur de la PR #23.
- Le retrait est **logique** : la photo disparaît des listes, recherches et consultations publiques ; il ne détruit ni l'original ni sa sauvegarde secondaire. Un autre invité ne peut pas retirer une photo simplement parce qu'elle lui déplaît.
- L'administrateur peut restaurer la visibilité d'une photo retirée. Cette restauration ne doit pas rendre visible une photo dont l'original est indisponible ni contourner les règles de publication applicables.
- Une restauration technique d'un original manquant à partir de sa sauvegarde protégée ne doit pas republier automatiquement une photo qui avait été retirée logiquement.

### 10.4. Critères d'acceptation avant mise en production

- Tester sur Scaleway réel la connectivité PostgreSQL Serverless depuis un Serverless Job, les permissions IAM/bucket (y compris les refus d'accès de l'API publique), Object Lock, la restitution d'une version précise, les reprises idempotentes, les chevauchements et les coûts.
- Simuler au minimum : origine présente sans copie secondaire à 07 h ; reprise réussie à 07 h ; copie encore en échec à 08 h (galerie ouverte, photo masquée) ; même photo toujours non copiée à 09 h (photo publiée si `ready`) ; succès de copie après 09 h ; photos reçues après 08 h ; worker de dérivés en retard ; retrait/restauration ; sauvegarde définitivement défaillante et alerte administrateur.
- Aucune perte d'original, aucune modification du parcours d'upload existant, aucune ouverture avant l'heure prévue hors action administrateur autorisée, aucune régression des fonctionnalités publiques.
- **Aucun déploiement, fusion de PR, modification d'infrastructure ni activation d'une politique irréversible sans validation explicite.**
