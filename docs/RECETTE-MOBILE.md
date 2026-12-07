# Recette iPhone et Android

Exécuter sur un iPhone réel (Safari et PWA installée) et un Android réel
(Chrome et PWA installée), sur des versions identifiées. Utiliser un
frontend de recette et des images synthétiques ou autorisées. Relever
modèle, OS, navigateur, version de la PWA, type et débit du réseau, heure
et résultat de chaque contrôle.

1. Ouvrir le lien depuis le QR code. Vérifier la lisibilité et le retour
   sur les écrans. Activer le clavier virtuel sur les deux champs,
   alterner portrait/paysage et vérifier les zones de sécurité.
2. Prendre une photo et en choisir plusieurs depuis la photothèque.
   Inclure JPEG, PNG, WebP et un vrai HEIC de l’iPhone avec HDR,
   orientation, photo principale et miniature intégrée. Inclure un
   original de 12, 24 et 48 MP, et des fichiers proches de 50 Mio.
3. Couper le Wi-Fi et les données pendant un PUT, laisser les photos
   s’accumuler et fermer complètement la PWA. La rouvrir d’abord hors
   ligne, puis sur réseau lent. Vérifier la présence de la file, les
   tentatives espacées et l’exactitude des compteurs. Refaire en laissant
   le navigateur suspendu, puis avec deux onglets. Contrôler que les
   originaux ne quittent le téléphone qu’après la preuve d’intégrité.
4. Mettre à jour un appareil avec une ancienne file JPEG, vérifier son
   étiquette puis sa reprise. Faire l’essai sur un appareil de recette
   à faible espace libre. Vérifier que le message de quota n’affirme
   pas qu’une photo qui n’a pas été enregistrée est protégée.
5. Avec un administrateur, programmer un horaire d’hiver et d’été
   (Paris), constater le refus d’un accès hors session ou expiré, ouvrir
   et reverrouiller. Confirmer l’indisponibilité des nouveaux liens
   après reverrouillage et le terme des liens délivrés auparavant.
6. Sur téléphone, tester galerie prolongée, recherche, « Mes Photos »,
   aperçu, téléchargement et partage natif. Confirmer l’extension,
   la taille et la SHA-256 du fichier téléchargé. Vérifier que les
   métadonnées d’orientation et de localisation de l’original sont
   inchangées et que les dérivés ont la bonne orientation sans GPS.
7. Comparer les compositions et le rendu des polices aux maquettes
   officielles. Noter les écarts et valider sur iPhone et Android avant
   l’ouverture aux invités.

Pour chaque appareil, noter la version de Safari ou de Chrome, le modèle et
la révision de l’API. Refaire la reconnexion après un PUT réussi dont la
réponse s’est perdue. Un 412 doit conduire à la vérification du fichier
déjà présent, puis à la conservation du Blob tant que la SHA-256
n’est pas confirmée. Faire un essai d’expiration d’autorisation, un essai
près de 50 Mio et un test avec une vraie photo HEIC de 48 Mpx. Relancer
en PWA installée après suspension prolongée et vérifier la reprise.
Les scénarios Chromium du dépôt ne couvrent ni WebKit sur iOS ni la
gestion de la photothèque native.
