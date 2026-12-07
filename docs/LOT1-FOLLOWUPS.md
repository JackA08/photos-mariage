# Écarts connus et lots de résolution

Ce suivi distingue les comportements existants qui ne sont pas corrigés dans le
LOT 1 des capacités volontairement différées. La compression actuelle et le
fonctionnement métier de la file IndexedDB restent inchangés dans ce lot.

| Constat | Risque restant | Lot prévu |
| --- | --- | --- |
| C1 — L'original sélectionné est réencodé côté navigateur et n'est pas conservé intact. | Perte de qualité, des métadonnées et de la capacité à retrouver le fichier original. | LOT 2 |
| M1 — Le frontend supprime actuellement un lot local après un accusé global, sans confirmation durable individuelle. | Une réponse partielle ou non durable pourrait entraîner une perte de photos. | LOT 2 |
| Reprise automatique et migration IndexedDB. | Les envois en attente ne sont pas repris selon le contrat cible avec identifiants idempotents et confirmation durable. | LOT 2 |
| M4 — La galerie actuelle charge la liste sans pagination et demande chaque photo séparément. | Charge excessive à 4 000–20 000 photos; chargement progressif absent. | LOT 3 |
| M6 — Les écrans, textes et la grille actuels ne correspondent pas encore aux références validées. | Non-conformité visuelle et textuelle; ne pas modifier dans le LOT 1. | Lots fonctionnels concernés |
| Traitement des images haute résolution et production des dérivés. | Formats HEIC/HEIF, 48 MP, poids jusqu'à 50 Mo, mémoire et temps de traitement restent à valider. | LOT 3 |
| Administration protégée. | L'API ne contient pas encore les routes ni l'interface d'administration. | LOT 4 |

Ce document décrit l’état à la fin du LOT 1. L’implémentation, les contrôles
locaux et les validations restantes figurent dans
[AVANCEMENT-LOTS-2-7.md](AVANCEMENT-LOTS-2-7.md) et dans le contrat
[OpenAPI](openapi.json).
