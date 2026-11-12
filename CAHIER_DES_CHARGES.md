# O&G — Cahier des charges frontend V2.1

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
- Objectif d'hébergement gratuit, avec un plafond de 10 € et des garde-fous.
- Date d'ouverture prévue : 01/01/2027 à 08h00, heure française; le serveur détermine l'ouverture effective.

Architecture à préserver :
- Frontend statique hébergé sur GitHub Pages; application PWA.
- Backend Google Apps Script, absent de ce dépôt.
- Stockage temporaire des photos en IndexedDB et identification locale en `localStorage`.
- Ne pas supposer que le backend est modifiable depuis VS Code; ne pas lancer de migration Scaleway sans validation.

## 3. Écrans et textes de référence

1. **Accueil** — composition de la partie gauche de la planche 01 : grand feuillage suspendu, fond ivoire texturé, ombres de feuilles, monogramme O&G manuscrit doré placé bas, cœur et filets fins, date `31/12/2026`, texte « Partagez vos plus beaux souvenirs », bouton principal bordeaux « Ajouter des photos » et bouton secondaire « Voir la galerie ». Ne pas ajouter de photographie des mariés.
2. **Identification** — première colonne de la planche 02. Conserver la branche supérieure plus longue et la position abaissée de l'ensemble O&G, « Qui êtes-vous ? », explication, champs prénom/nom et bouton « Continuer ». Préserver l'accessibilité au clavier mobile.
3. **Ajout des photos** — deuxième colonne de la planche 02. Le titre exact est « Ajout des photos ». Conserver les choix « Prendre une photo » et « Choisir des photos », l'accès caméra et la sélection multiple.
4. **Suivi des envois** — troisième colonne de la planche 02. Présenter l'état et uniquement les nombres d'envoi, d'attente et d'échec si les données correspondantes sont fiables. Afficher une barre de progression uniquement si elle reflète des données réelles; ne jamais simuler un pourcentage. Ne pas promettre un transfert lorsque l'application est fermée : la reprise se fait lorsque l'application est de nouveau active et connectée, selon le comportement réel.
5. **Galerie** — partie centrale de la planche 01 : titre « Notre galerie », retour, menu à trois points uniquement si une action réelle existe, onglets « Toutes les photos » et « Mes Photos », champ « Rechercher les photos d'un(e) invité(e) », grille à deux colonnes, coins arrondis. Afficher uniquement les photos réelles de l'API; les photos des maquettes sont illustratives. Préserver la recherche, l'affichage plein écran, le téléchargement et le partage.
6. **Galerie verrouillée** — partie droite de la planche 01 : cadenas doré, « La galerie ouvrira bientôt. », séparateur cœur, « Rendez-vous le », date « 01/01/2027 à 8H », puis « pour découvrir toutes les photos du mariage. ». L'ouverture effective reste déterminée côté serveur.
7. **Administration** — quatrième colonne de la planche 02. Préserver l'administration existante côté Apps Script si elle existe. Le code de cette administration n'est pas présent dans le dépôt : ne créer ni interface ni API d'administration sans avoir vérifié son fonctionnement réel. Ne pas simuler de contrôle, de statut ou d'action.

## 4. Fonctionnalités à préserver

- Saisie du prénom et du nom, conservés localement.
- Prise de photos avec la caméra et sélection multiple depuis la photothèque.
- Compression des images.
- Conservation des photos en attente hors connexion dans IndexedDB.
- Reprise des envois quand l'application est active et que la connexion est disponible.
- Suivi des envois et des photos en attente, sans état fictif.
- Galerie « Toutes les photos » et « Mes Photos », recherche par invité et photos réelles.
- Affichage plein écran, téléchargement et partage sur mobile.
- Verrouillage de la galerie jusqu'à son ouverture décidée par le serveur.
- Administration existante côté Apps Script, sans présumer de son interface ni inventer d'API.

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

## 6. Contraintes de développement et validation

- Travailler uniquement sur `develop-v2.1`.
- Analyser `index.html`, `manifest.json`, `service-worker.js` et `.github/copilot-instructions.md` avant toute modification.
- Préserver GitHub Pages et Google Apps Script; ne pas modifier le backend, les endpoints, les clés de stockage ni le protocole d'envoi pendant la phase graphique.
- Préserver les fonctionnalités déjà opérationnelles et ne modifier que le périmètre validé.
- Respecter les petits écrans, le clavier mobile, les zones de sécurité iOS et les orientations; maintenir contraste, libellés accessibles, focus clavier et réduction de mouvement.
- Signaler les impacts et dépendances; tester les changements lorsque c'est possible. Ne jamais annoncer un test réussi s'il n'a pas été exécuté.
- Prévoir des contrôles visuels sur iPhone et Android et des tests fonctionnels reproductibles.
- Ne jamais exposer de secrets ni supprimer de données ou de fichiers sans validation.
- Aucun commit, push, merge ou déploiement sans autorisation explicite.
