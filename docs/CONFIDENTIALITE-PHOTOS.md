# Confidentialité des photos

L’application conserve le fichier que le téléphone fournit au navigateur. Les
métadonnées d’origine, y compris d’éventuelles coordonnées GPS, peuvent être
présentes dans le fichier téléchargé après ouverture de la galerie. Le texte suivant est proposé aux invités pour validation avant la bascule.

> Les aperçus et les miniatures ne contiennent pas les métadonnées de votre
> fichier. Lorsque la galerie est ouverte, les invités peuvent télécharger
> l’original, qui peut contenir des informations comme le lieu de prise de vue.
> Si vous souhaitez les retirer, faites-le sur une copie avant de la partager.

Le prénom et le nom servent à identifier et rechercher les contributions. Deux
personnes qui déclarent les mêmes noms voient les mêmes résultats sous « Mes
Photos ». Le filtre ne constitue pas un compte ni une preuve d’identité.

Les objets restent privés. Après reverrouillage, l’API cesse de délivrer des
liens. Un lien délivré auparavant peut fonctionner jusqu’à son expiration
(cinq minutes au maximum). Les fichiers déjà téléchargés restent sur les
appareils qui les ont reçus.

Le test post-audit lit le pointeur GPS dans une photo JPEG synthétique
avant traitement et vérifie l’absence d’EXIF, d’IPTC et de XMP dans le JPEG
d’aperçu et le WebP. Vérifier également l’orientation et les métadonnées
sur des originaux autorisés provenant des appareils cibles. Le texte
court suivant convient à une invitation ou à une FAQ sans modifier l’interface.

> Les aperçus et les miniatures ne contiennent pas de données de localisation.
> Les originaux téléchargeables peuvent conserver les métadonnées de la photo,
> notamment son lieu de prise de vue.
