# O&G — Reprendre une conversation ChatGPT sans perdre le contexte

**Dernière consolidation : 13 décembre 2026**  
**Ce document est un point d'entrée ; le détail opérationnel est dans [ETAT_PROJET.md](ETAT_PROJET.md).**

## 1. Message à coller dans une nouvelle conversation

> Je reprends le projet O&G « photos-mariage ». Tu as accès à GitHub. Consulte **d'abord** ces documents sur la branche `docs/og-reprise-20261213` du dépôt `JackA08/photos-mariage` :
>
> 1. https://github.com/JackA08/photos-mariage/blob/docs/og-reprise-20261213/docs/REPRISE_CHATGPT.md
> 2. https://github.com/JackA08/photos-mariage/blob/docs/og-reprise-20261213/docs/ETAT_PROJET.md
>
> Consulte ensuite le cahier des charges actualisé de la PR #23 : https://github.com/JackA08/photos-mariage/blob/feature/22-protection-galerie/CAHIER_DES_CHARGES.md (section 10). Vérifie sur GitHub l'état **actuel** des PR #23 et #24, leurs derniers commits et le code pertinent avant de me proposer quoi que ce soit.
>
> Rappelle-moi en quelques lignes : ce qui fonctionne **réellement**, ce qui est **en cours/non déployé**, nos décisions sur l'ouverture de la galerie à 8 h et 9 h, l'état de la sauvegarde, le CRON du worker et les trois prochaines étapes. Ne confonds pas tests locaux et mise en production. **Aucune modification de code, aucune fusion, aucun déploiement, aucune intervention Scaleway et aucune suppression sans mon accord explicite.** Nous reprendrons ensuite là où nous étions.

## 2. Lectures obligatoires et priorité des informations

1. **État courant confirmé** par des tests récents et par les outils GitHub/Scaleway, lorsque leur consultation est possible.
2. **Décisions fonctionnelles validées** dans `CAHIER_DES_CHARGES.md`, notamment **section 10 sur la branche `feature/22-protection-galerie`**.
3. **État de suivi** dans `docs/ETAT_PROJET.md`.
4. Code et discussions PR #23 et PR #24 ; vérifier la date des commits et l'état de fusion.
5. Les anciennes conversations et anciens rapports locaux servent de contexte, mais ne remplacent pas la vérification des informations actuelles.

En cas d'incohérence, **signaler la contradiction** avant toute action. Une mention « prévu », « développé sur une branche », « testé localement », « déployé », « validé sur téléphone » ou « confirmé par Scaleway » n'a pas la même signification.

## 3. Principes non négociables pour l'assistant

- L'utilisateur **n'est pas développeur**. Proposer des procédures courtes, **une étape à la fois**, et expliquer simplement les notions techniques.
- **Ne jamais coder, merger, déployer, changer Scaleway ni supprimer quoi que ce soit sans autorisation explicite pour l'action concernée.** Des analyses et recommandations ne constituent pas une autorisation d'exécution.
- Signaler les incertitudes plutôt que deviner, notamment sur les coûts ou les autorisations techniques.
- Respecter le budget cible **20 € TTC tests inclus**, sans le présenter comme garanti.
- **Ne pas réouvrir une décision validée sans motif technique nouveau** et clairement expliqué.
- Ne pas réclamer des secrets ou clés dans le chat. Ne jamais les stocker dans GitHub.
- Les travaux « O&G mariage » restent distincts des autres projets de l'utilisateur.
- Préserver les fonctions d'envoi et de reprise hors ligne qui ont été testées sur appareils physiques.
- Lors d'un changement d'état important, proposer la mise à jour des fichiers de passation sur GitHub, mais demander l'autorisation avant toute écriture si elle n'a pas été donnée.

## 4. Faits essentiels de passation

### Calendrier et galerie

- **Mariage :** 31/12/2026.
- **Galerie :** ouverture le **01/01/2027 à 08:00 Europe/Paris** même en cas d'échec du service de sauvegarde.
- Entre **08:00 et 09:00**, seules les photos **`ready` dont la sauvegarde secondaire a été vérifiée** deviennent visibles.
- À **09:00**, toutes les photos **`ready`** deviennent visibles, même non sauvegardées secondairement ; les tentatives de sauvegarde continuent.
- Un incident de sauvegarde ne doit pas refermer globalement la galerie après ouverture.
- Seul le **navigateur détenteur du reçu d'envoi** peut retirer logiquement sa photo ; restauration administrateur possible.

### Architecture et worker

- PWA sur **GitHub Pages** ; API **Scaleway Serverless Containers** ; PostgreSQL **Scaleway Serverless SQL** ; photos dans **Scaleway Object Storage** ; worker de dérivés **Scaleway Serverless Jobs**.
- **Worker existant `og-mariage-photo-worker` :** testé manuellement puis automatiquement le 13/12/2026 ; 60 photos ont été traitées en **1 min 18 s** lors de l'essai manuel.
- **CRON laissé en mode mensuel : `0 3 1 * *`**, fuseau Europe/Paris. **Le 30/12/2026 à 18:00**, le changer en **`*/5 * * * *`** puis vérifier le passage des photos `stored` → `ready`.
- **Rappel ChatGPT du 30/12 à 18:00 déjà confirmé** ; ne pas créer un doublon sans demande.
- Ce worker **n'est pas** le futur Job de sauvegarde, qui sera distinct et doit encore être développé, testé et autorisé.

### PR et sauvegarde

- [PR #23](https://github.com/JackA08/photos-mariage/pull/23), branche `feature/22-protection-galerie` : code de retrait/restauration et ancienne architecture de sauvegarde Linux. Codex a proposé de remplacer la sauvegarde Linux par **deuxième bucket privé Scaleway + Job dédié + IAM séparé + Object Lock (sous conditions)**. Un prompt de modification de la PR a été préparé et fourni ; **ne pas considérer son exécution comme acquise**.
- Object Lock Compliance et **durée de rétention de 30 jours restent à arbitrer** ; ne pas activer un verrou irréversible.
- [PR #24](https://github.com/JackA08/photos-mariage/pull/24) : tests de charge locaux 10/25/50 invités, **non représentatifs d'un test réel à 200 invités simultanés sur Scaleway**.
- Les deux PR étaient **ouvertes/non fusionnées au relevé du 13/12/2026** ; revérifier dans la nouvelle conversation.
- Les promotions de stockage, coûts de transfert et coût total des sauvegardes **ne sont pas encore confirmés**.

### État du CDC et des documents

- **CDC `main` :** https://github.com/JackA08/photos-mariage/blob/main/CAHIER_DES_CHARGES.md
- **CDC §10 actualisé, pour PR #23 :** https://github.com/JackA08/photos-mariage/blob/feature/22-protection-galerie/CAHIER_DES_CHARGES.md
- **État détaillé :** [ETAT_PROJET.md](ETAT_PROJET.md)
- **Ce document et ETAT_PROJET sont sur la branche documentaire dédiée `docs/og-reprise-20261213`.** Il ne faut pas présumer qu'ils sont déjà présents sur `main`.

## 5. Comment garder ce système fiable dans la durée

Après chaque décision significative, test sur téléphone, conclusion Codex, fusion, mise en production ou modification Scaleway :

1. Vérifier les faits avec la source la plus récente accessible.
2. Actualiser `docs/ETAT_PROJET.md` : date, preuves, changements, risques et prochaines actions.
3. Mettre à jour ce document **si** le message de reprise, les liens, les consignes ou les faits essentiels ont changé.
4. Si les documents sont déplacés/fusionnés vers `main`, mettre à jour les URL de ce fichier et du message modèle.
5. Ne pas compter exclusivement sur la mémoire ChatGPT : **la reprise est fondée sur les documents GitHub**.

**Aucune garantie de synchronisation automatique :** ces documents ne se mettent pas à jour seuls. Une nouvelle conversation doit relire GitHub et vérifier les changements intervenus depuis leur dernière consolidation.
