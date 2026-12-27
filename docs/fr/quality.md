🇫🇷 Français · [🇬🇧 English](../en/quality.md)

# Qualité : ce qui est vérifié, comment, et ce que cela a trouvé

Un BDE confie à cette plateforme ses membres, son calendrier et sa connexion. Cette page dit ce qui est fait pour le mériter :
ce qui est vérifié, à quelle fréquence, ce que les contrôles ont trouvé et, tout aussi important, **ce qu'ils ne couvrent pas**.
Chaque phrase s'appuie sur un test ou un workflow du dépôt ; le détail technique est dans l'
[architecture](../architecture.md#quality-campaign-qa-githubworkflowsqayml) (en anglais).

Elle décrit le projet à la version 1.3.0 (voir le [CHANGELOG](../../CHANGELOG.md), en anglais).

## Ce qui est vérifié, et quand

| Quand                                      | Quoi                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Chaque pull request** (quelques minutes) | Types, lint, mise en forme ; plus de 3 000 tests unitaires, avec une **couverture minimale** qui ne fait que monter (au moins 91 % des instructions pour chaque zone qui décide qui peut faire quoi ou ce qui est écrit dans la base) ; chaque migration sur un vrai PostgreSQL ; la documentation (liens, ancres, jumeaux FR/EN) ; l'image construite, démarrée et mise à jour ; la sécurité statique (plus bas). |
| **Chaque nuit**, et à la demande           | Les suites lourdes ci-dessous, sur l'image réelle, un vrai PostgreSQL et un jeu de données d'environ 300 membres et 600 événements sur deux années scolaires.                                                                                                                                                                                                                                                      |
| **Avant une version**                      | La dernière exécution de nuit sur le commit à étiqueter doit être verte ; le workflow de publication teste l'image qu'il s'apprête à publier, sur les deux architectures, avant de la nommer.                                                                                                                                                                                                                      |

Personne ne se connecte par 42 dans ces tests : le cookie de session de chaque profil est forgé avec le secret de la plateforme,
comme la plateforme l'écrit. Les profils sont neuf : visiteur, compte en attente d'approbation, membre, membre qui propose des
événements, membre qui les valide, membre avec un rôle personnalisé, membre avec le rôle Admin, propriétaire, et un membre retiré
dont le cookie est encore valide.

## Ce que font les suites de nuit

- **Qui peut faire quoi.** Chaque page, chaque route de l'API et chaque action serveur, pour chacun des neuf profils, avec le
  module Événements activé et désactivé. Un refus ne doit rien changer dans la base et ne rien montrer de personne ; ce qui est
  permis doit vraiment passer et écrire ce qu'il faut (une porte qui refuse tout le monde paraîtrait « sûre » sinon). Une nouvelle
  page ou action fait échouer les tests de la pull request qui l'ajoute tant qu'elle n'est pas dans la liste.
- **Attaques.** En-têtes et règles de cache de chaque sorte de réponse ; cookies de session forgés, expirés ou coupés ; une action
  appelée depuis un autre site ; 300 essais de lien de calendrier ; du texte hostile saisi dans chaque champ et relu comme le ferait
  un navigateur ; des conditions SQL (vraies et fausses) et des instructions saisies dans chaque champ de chaque action serveur (la liste est celle des actions de la plateforme, lue dans son code source), qui ne doivent rien changer d'autre ni répondre autrement selon la condition (une alerte d'injection SQL du scan n'est acceptée que là où cela a été joué) ; envois de logo piégés ; déluges de mauvaises requêtes ; et les journaux, fouillés pour tout secret rencontré
  pendant l'exécution. OWASP ZAP analyse la plateforme en marche, connecté comme propriétaire (son scan actif est limité à 25 minutes). À la demande, les attaques sont
  elles-mêmes vérifiées en cassant une protection exprès et en construisant l'image, pour voir qu'elles s'en aperçoivent.
- **Sauvegardes.** Une plateforme lancée avec `docker compose up -d`, l'horloge de la plateforme réglée à trois heures dix du matin : elle
  fait sa sauvegarde toute seule et la relit ; le propriétaire la télécharge avec une phrase de passe ; `docker compose down -v` supprime tous
  les volumes ; sur un serveur neuf, `restore.sh` remet la sauvegarde, puis le fichier téléchargé (une mauvaise phrase de passe ne touche à rien).
  Les mêmes lignes, les mêmes clés, la session d'avant encore ouverte. Puis la base est arrêtée à l'heure de la sauvegarde : l'échec est écrit,
  la sauvegarde précédente est intacte, et la page Réglages dit ce qui a échoué.
- **Navigateurs.** Les parcours de la plateforme (une proposition validée, un refus avec son commentaire, le calendrier, les
  réglages, le clavier) dans **Chromium, Firefox et WebKit** (le moteur de Safari). Un parcours échoue si ses pages lèvent une
  exception, écrivent une erreur dans la console, enfreignent leur propre politique de sécurité du contenu ou reçoivent une erreur
  serveur.
- **Accessibilité.** Chaque page vérifiée selon WCAG 2.2 niveau AA (axe), avec deux profils chacune, dans deux combinaisons
  (anglais, clair, ordinateur ; français, sombre, téléphone) ; et le clavier seul : le lien d'évitement, les menus, le tiroir du
  téléphone, un formulaire qui dit ce qui ne va pas, et un focus visible sur tout ce que Tab atteint.
- **Apparence.** 80 images des pages sont comparées à des images de référence, pour qu'un changement d'apparence que personne n'a
  voulu soit vu.
- **Vitesse et charge.** Lighthouse juge sept pages selon des budgets écrits (poids, requêtes, décalage de mise en page, notes) ;
  20 personnes à la fois parcourent la plateforme avec une limite par page et un contrôle de la mémoire ensuite.
- **Résilience.** La base arrêtée, gelée et tuée en pleine écriture ; l'application arrêtée et tuée en pleine écriture ; un
  webhook qui accepte la connexion et ne répond jamais. La plateforme doit dire qu'elle ne peut pas, vite, revenir seule, garder
  les gens connectés, et ne laisser **aucune écriture à moitié faite**.
- **Mises à jour.** Une plateforme en **1.0.0, 1.1.0, 1.2.0, 1.3.0 ou 1.4.0**, garnie des données d'une ancienne installation
  (rôles, membres, séries d'événements de chaque répétition, une date annulée et une déplacée ; à partir de la 1.3.0, des rôles qui
  proposent, valident et gèrent l'agenda partagé, des séries à règles avancées, des propositions, un refus avec son commentaire), est mise à jour comme le dit le
  [guide de mise à jour](upgrading.md). Ce que l'ancienne version disait de ses propres données (chaque date de ses fichiers de
  calendrier, ses rôles, ses lignes) est ce à quoi la nouvelle est tenue ; puis une sauvegarde, sa restauration, et le retour à
  l'ancienne version.
- **Long terme.** Un an et demi de la boucle de rappels, joué sur une vraie base et comparé à un calcul qui n'utilise pas son
  code : chaque rappel envoyé exactement une fois, à l'heure, aux deux changements d'heure ; et l'année scolaire à chaque
  1er septembre jusqu'en 2032.
- **Une promenade dans l'interface.** Pour chaque profil, sur ordinateur et sur téléphone, chaque lien est suivi et chaque menu et
  dialogue ouvert, à la recherche d'un lien mort, d'une page sans titre, d'une page qui défile en largeur, d'une image qui ne se
  charge pas, d'un menu qui casse la page.
- **Vie privée.** Chaque colonne de la base qui peut contenir une personne est lue dans le schéma et classée : où l'export de ses
  données la trouve, et le fait qu'un compte peut toujours être supprimé. Sur une vraie base avec le jeu de données QA, retirer un
  compte ne doit laisser **aucune adresse e-mail, aucun nom complet, aucune photo ni aucun lien de calendrier personnel nulle part**, et
  le login seulement là où la page de politique de confidentialité de la plateforme (`/privacy`) le dit (le journal d'audit, les
  événements écrits, les responsables) ; les lignes de cet historique sont conservées. Cela tourne à chaque pull request, pas
  seulement la nuit.
- **Les tests des règles sont testés.** Un testeur de mutation change le code des règles qui décident qui peut faire quoi
  (permissions, rôles, circuit de proposition, ce que porte une session, qui devient propriétaire, ce que le logo peut être) un
  opérateur à la fois, et les tests doivent échouer à chaque changement ; le job échoue sous 95 % (97,6 % à la dernière mesure).

Chaque pull request est aussi lue par l'analyse statique : les règles propres au projet (Semgrep : aucun réglage lu en
contournant les réglages, aucun SQL brut construit à partir d'un texte, aucun lien qui évite le routeur de langue…), une recherche de
secrets dans tout l'historique (gitleaks), CodeQL sur le code et sur les workflows, Trivy sur les dépendances, les fichiers et
l'image, et une revue des dépendances qu'elle ajoute. Les actions des workflows sont épinglées à un commit.

## Ce que cela a trouvé

Depuis la version 1.2.0, la campagne a trouvé et corrigé **23 défauts**, chacun dans une pull request à part avec un test qui l'aurait
détecté. Le détail est dans le [CHANGELOG](../../CHANGELOG.md) (rubriques « Fixed » et « Security » des changements non publiés).

| Sorte                  | Nombre | Exemples                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ne marche pas          | 1      | **Le menu de la personne connectée (profil, déconnexion) plantait à l'ouverture**, dans toutes les versions publiées : aucun test ne l'avait jamais ouvert.                                                                                                                                                                                                                                                                                                                                                                                            |
| Exploitation           | 3      | Revenir à la version précédente avec `restore.sh` ne marchait pas dans l'ordre du guide ; une base gelée bloquait chaque page tant qu'elle l'était ; un webhook ou un serveur de mail qui ne répond jamais gardait une connexion des minutes.                                                                                                                                                                                                                                                                                                          |
| Sécurité et vie privée | 10     | L'export de ses propres données pouvait être gardé par un cache, et il oubliait quatre sortes de données que la plateforme détient sur la personne (dates dont elle est responsable, dates annulées, propositions refusées, ce qui a été fait sur son compte) ; la politique stricte du logo était remplacée par celle des pages ; une adresse mal formée ou un `callbackUrl` illisible donnait une erreur serveur ; chaque page enfreignait la politique de sécurité du contenu de la plateforme ; les actions des workflows n'étaient pas épinglées. |
| Accessibilité et usage | 7      | Menus et tableaux inaccessibles ou illisibles au clavier ou avec un lecteur d'écran, texte trop pâle sur les boutons rouges, événements du calendrier trop petits pour être touchés, une liste sans focus visible dans Safari, trois pages sans titre.                                                                                                                                                                                                                                                                                                 |
| Vitesse                | 2      | Le calendrier faisait dessiner d'avance par le serveur la page de chaque événement du mois (110 requêtes, contre 13 à 18 pour les autres pages) ; une longue page sautait sur le côté en finissant de se charger.                                                                                                                                                                                                                                                                                                                                      |

Rien n'est affirmé au-delà. En particulier, **les suites ont cherché sans trouver** : un chemin où un profil pourrait faire ce qu'il
ne doit pas (la matrice d'accès et les attaques), une écriture laissée à moitié faite quand la base ou l'application est tuée, une adresse e-mail, un nom, une photo ou un lien de calendrier laissés par la suppression d'un compte, une
session perdue par une panne, une date, une heure, un droit ou une ligne changés par une mise à jour depuis la 1.0.0, la 1.1.0, la
1.2.0, la 1.3.0 ou la 1.4.0, un rappel envoyé deux fois ou pas du tout sur un an et demi, et un lien mort dans l'interface.

### La revue de sécurité avant la version 1.7.0 (2026-12-24)

Tout ce qui a été ajouté depuis la 1.6.1 a été relu et attaqué : le Markdown complet, les mentions par groupe, les pages Notifications et Réglages, les choix de chaque personne et l'export, le formulaire en étapes et la copie d'un événement. Toutes les suites d'attaques, la matrice d'accès sur les trois variantes (événements actifs, inactifs, et avec la publication sur l'intra) et la suite SQL ont réussi sur `main` ; une nouvelle suite, `creation`, attaque le formulaire, la copie et les choix (22 vérifications). Un scan actif complet de ZAP (chaque règle jusqu'au bout, 38 minutes, puis 30 minutes de la plus lente, les scripts exécutés par le navigateur, coupée là ; celui de la nuit est coupé à 25) n'a levé aucune alerte de niveau moyen ou plus qui ne soit déjà acceptée avec sa raison. Il a d'abord montré un champ du formulaire d'un événement que la suite SQL n'avait pas attaqué : pas un défaut de la plateforme, un trou de la suite, maintenant fermé. Les attaques ont été vérifiées aussi, en cassant une garde et en construisant l'image : les 18 ont été vues. Les corrections de l'audit de la 1.6.0 ont été cassées de nouveau exprès, de 64 façons : un test a échoué à chaque fois.

| Gravité | Ce qui a été trouvé                                                                                                                                                                                                           | Preuve                                                                                                              | Correction                                                                                                                                                                                                 |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Haute   | Un titre suivi de milliers d'espaces dans une description occupait le serveur, pour quiconque peut proposer un événement. **La version 1.6.1 l'a aussi ; la 1.6.2 la corrige.**                                               | 7,9 s pour la page de l'événement sur la vraie image (60 ms sinon), et personne n'avait de réponse pendant ce temps | Le titre est lu en une passe (#209) ; une limite de temps dans les tests, que l'ancien code dépasse                                                                                                        |
| Moyenne | Dans le message qu'un BDE écrit au-dessus d'une carte Discord, le titre ou le lieu d'un événement pouvait faire un lien qui montre une adresse et mène à une autre                                                            | Un événement nommé `[Billetterie](https://ailleurs)` avec un modèle qui contient `{title}`                          | Ce qu'un membre a écrit y est aussi du texte (#210) ; des tests qui échouent sur l'ancien code                                                                                                             |
| Basse   | Dans le même message, deux textes côte à côte, ou un titre nommé « everyone » après un @, reformaient une mention. Discord n'appelle que ceux qu'on lui désigne : cela ne comptait que si le message contenait déjà `{@here}` | `{title}{place}` pour « @every » et « one »                                                                         | Les mots sont lus ensemble avant d'être écrits (#210)                                                                                                                                                      |
| Basse   | Dans une carte, `[Billetterie]` et `(https://ailleurs)` côte à côte faisaient le lien                                                                                                                                         | Chaque texte hostile essayé deux par deux                                                                           | Les deux bouts sont fermés (#210)                                                                                                                                                                          |
| Basse   | L'identifiant Discord ou Slack d'un profil est ce que la personne a écrit : on peut donner celui d'un autre, qui est alors mentionné à sa place                                                                               | Lecture du code : rien ne dit que l'identifiant est le sien, ni que deux comptes n'ont pas le même                  | Un identifiant déjà donné par un autre compte est refusé, et les propriétaires voient ceux qui l'étaient deux fois avant (#217). Un identifiant que personne d'autre n'a donné est toujours cru sur parole |

**Cherché sans être trouvé** : un script, un cadre ou un gestionnaire fait par une description dans l'interface, l'aperçu, un e-mail ou une carte ; un groupe, un rôle ou `@everyone` appelé par un texte de membre ; un message plus long que ce que Discord ou Slack acceptent ; un secret donné à quelqu'un qui n'a que le droit des notifications, ou un droit donné par quelqu'un qui ne l'a pas ; un proposeur qui confirme, ou qui saute une étape côté serveur ; un événement qu'on ne peut pas lire, vu à travers sa copie ; les données de quelqu'un d'autre dans un export.

## Vitesse et ressources : les chiffres

Un BDE héberge souvent la plateforme sur un petit serveur que personne ne surveille. Une campagne d'optimisation part
donc de **mesures**, prises de la même façon avant et après chaque changement, et un changement qui n'apporte pas de gain
mesuré n'est pas fait. `qa/optim` les prend sur l'image de production et le jeu de données de qualité
(`npx tsx qa/optim/measure.ts`) ; le workflow `measures` le fait chaque nuit sur la machine de la CI (4 CPU, 16 Go, plus
grosse qu'un serveur d'école), sur trois jeux de données : deux années scolaires avec 300 membres, un BDE tel qu'il est
(150 comptes) et cinq ans avec 1 500 membres. Les chiffres en octets et en requêtes ne dépendent pas de la machine ; les
durées ne se comparent qu'à d'autres mesures prises sur la même. Les mesures brutes du point de départ sont dans
`qa/optim/baselines/`.

| Ce qui est mesuré                                                       | Avant (2026-10-27)           | Objectif                                | Atteint (2026-10-28)                                                |
| ----------------------------------------------------------------------- | ---------------------------- | --------------------------------------- | ------------------------------------------------------------------- |
| Image Docker                                                            | 318 Mo                       | 250 Mo ou moins                         | 246,7 Mo                                                            |
| Scripts chargés d'emblée : connexion, tableau de bord, un événement     | 211, 217 et 242 Ko           | 200 Ko ou moins                         | 175, 181 et 205 Ko                                                  |
| Plus grand affichage (LCP) sur téléphone, réseau lent : tableau de bord | 4,2 s (un événement : 4,3 s) | 3,5 s ou moins                          | **3,7 s** (un événement : 4,2 s)                                    |
| Requêtes envoyées à la base : tableau de bord, calendrier, événement    | 10, 12 et 10                 | 8 ou moins                              | 2, 4 et 2                                                           |
| Mémoire de l'application sous la charge de 20 personnes                 | 1 105 Mo (103 Mo au repos)   | 450 Mo ou moins, même débit             | 450 Mo (340 à 476 lors des passes précédentes)                      |
| 95 % des réponses sous cette charge                                     | 1,56 s                       | 30 % de moins                           | 0,8 s (**49 % de moins** ; 1,2 à 1,4 s lors des passes précédentes) |
| Redémarrage jusqu'à ce que la plateforme réponde                        | 2,6 s                        | 1,6 s ou moins                          | 1,1 s                                                               |
| Le plus petit serveur qui tient la charge                               | pas essayé                   | 1 CPU et 1 Go, aucune requête en échec  | 1 CPU, 1 Go : aucune requête en échec                               |
| Journaux Docker                                                         | sans limite                  | 30 Mo au plus                           | 30 Mo au plus par service                                           |
| Durée des vérifications d'une pull request                              | 12 à 17 minutes              | 9 minutes ou moins, mêmes vérifications | 5,4 minutes                                                         |

**Étapes faites.** (La première lecture des scripts comptait les polyfills de la balise `nomodule`, environ 39 Ko, qu'aucun navigateur qui compte ne télécharge : les chiffres ci-dessus sont recomptés.) La connexion, le tableau de bord et un événement chargent d'abord 175, 181 et 205 Ko de scripts : Zod, que deux lignes du code des langues amenaient dans toutes les pages, n'y est plus, et le code qui dessine les toasts est chargé une fois la page interactive. Le temps de blocage du tableau de bord sur téléphone passe de 236 à 165 ms et son plus grand affichage de 4,1 à 3,9 s (même machine, cinq passes chacun). Cet affichage est borné par le processeur, qui exécute les scripts quatre fois plus lentement dans ce test : seul moins de script le fait baisser ; 3,5 s demanderait une autre façon de construire les pages, et n'est pas atteint. Les vérifications d'une pull request tournent en jobs parallèles sur une image construite une seule fois (5,4
minutes, mesurées sur la pull request elle-même). Une page lit ses relations avec une jointure et la session avec une seule
requête, ce qui ramène les requêtes du tableau de bord, du calendrier et d'un événement à 2, 4 et 2 ; sur 1 CPU et 1 Go avec la
charge de 20 personnes, la plateforme répond à 7,3 à 7,4 requêtes par seconde au lieu de 6,3 à 6,6, et 95 % des réponses arrivent
en 2,9 à 3,2 s au lieu de 3,3 à 3,8 s. L'image est Alpine plus le binaire de Node.js, et l'outil Prisma est élagué de ce qu'il ne charge jamais (318 → 246 Mo en CI) ; Node.js doit garder son tas sous 384 Mo (1 123 Mo sans, pour le même débit : 12,7 à 14,0 requêtes par seconde avec, 13,9 sans, des exécutions du même runner de CI diffèrent d'autant) ; la commande Prisma n'est pas lancée quand la base est à jour (redémarrage 2,6 → 1,4-1,6 s). Les 30 % sur les réponses sous charge sont atteints dans la dernière mesure (0,8 s contre 1,56 s) et pas dans les deux d'avant (1,2 à 1,4 s) : un runner varie de 10 % d'une fois à l'autre.

Ce que disent les mesures, et qui décide où va l'effort : la base de données n'est pas le goulot (aucune page n'envoie une
requête cinq fois ou plus, aucune n'en envoie plus de 12, et une page passe 0,1 à 7 ms en base même avec cinq ans de
données) ; le processus Node.js l'est, en mémoire et en processeur. Les données grossissent lentement : le journal d'audit
écrit environ 300 octets par ligne et en compte 1 319 après deux années scolaires, et toute la base pèse 10 Mo (12,6 Mo
avec cinq ans et 1 500 membres) ; aucune purge n'est donc prévue. Une base vide pèse déjà 8,2 Mo : les données d'un BDE grossissent donc d'environ 1 Mo par an (cinq ans et 1 500 comptes : 4,4 Mo), et une sauvegarde en fait quelques Mo. Les journaux sont l'autre chose qui grossit sur un serveur que personne ne surveille : Docker les coupe maintenant (trois fichiers de 10 Mo au plus par service), et chaque service a un plafond de mémoire (`APP_MEMORY`, `DB_MEMORY`).

**Les objectifs qui ne sont pas atteints** (en octobre ; les deux premiers l'ont été en décembre, voir plus bas). Le plus grand affichage sur téléphone, réseau lent, est de 3,7 s pour le tableau de bord et de 4,2 s pour un événement, contre 3,5 s : il est borné par le processeur, qui exécute les scripts quatre fois plus lentement dans ce test, donc seul moins de script le fait baisser. Les scripts d'un événement font 205 Ko contre 200. La mémoire sous charge est de 450 Mo, pile sur la ligne. Les réponses sous charge sont 49 % plus rapides dans la dernière mesure de la CI et 10 à 25 % dans les précédentes : une machine partagée varie d'environ 10 % d'une passe à l'autre, donc le workflow `measures` garde les chiffres bruts et les budgets ci-dessous sont posés avec de la marge.

**Ce qui a été regardé et laissé tel quel.** Le code a été fouillé pour du code mort, de la duplication et des dépendances que rien n'utilise : 0,06 % des lignes sont dupliquées, les deux paquets que rien n'utilise (`@eslint/eslintrc`, `cross-env`) retirent deux paquets sur 1 109 du verrou et rien de l'image, et les exports inutilisés sont des types et des aides qui ne coûtent aucun octet à l'exécution. Rien de cela ne donne un gain mesurable : rien n'a été changé. Deux autres idées ont été essayées et abandonnées : précompiler les messages (aucun gain sur le plus grand affichage, et le précompilateur de next-intl est expérimental et échoue sur quatre de nos messages) et ne charger que les messages d'une page (idem, pour 24 Ko).

**Budgets.** Les gains ne restent pas tout seuls. `qa/optim/budgets.json` contient les chiffres qu'un changement ne doit pas dépasser, et le job `budgets` de chaque pull request échoue au-dessus : la taille de l'image (276 Mo de fichiers : la somme de ses couches, donnée plus haut, dépend du Docker qui la mesure et a bougé de 23 Mo un jour sur les runners de la CI, pour la même image) et, pour chaque page, les requêtes envoyées à la base, les scripts chargés d'emblée et son HTML. Une nouvelle page échoue tant qu'elle n'a pas ses chiffres. Chaque nuit, le workflow `measures` y ajoute le serveur : redémarrage (2 s), mémoire au repos (160 Mo), pic de mémoire sous charge (600 Mo) et aucune requête en échec. Dépasser un budget, c'est une pull request qui le relève et dit pourquoi.

### La passe avant la version 1.7.0 (2026-12-24)

Ce qui a été ajouté depuis la 1.6.1 avait alourdi les pages. Les mêmes outils qu'en octobre ont mesuré l'image publiée de la 1.6.1, `main` avant cette passe et `main` après ; un changement sans gain mesuré n'a pas été gardé, et aucun écran n'a changé. Les durées sont celles de la machine de la CI : deux passes, deux passes et trois passes, dont la médiane est donnée.

| Ce qui est mesuré                                                              | 1.6.1                   | `main` avant            | `main` après            |
| ------------------------------------------------------------------------------ | ----------------------- | ----------------------- | ----------------------- |
| Fichiers de l'image                                                            | 269,9 Mo                | 270,5 Mo                | 270,6 Mo                |
| Redémarrage jusqu'à ce que la plateforme réponde                               | 1,60 s                  | 1,66 s                  | 1,68 s                  |
| Mémoire au repos                                                               | 103 Mo                  | 106 Mo                  | 105 Mo                  |
| Pic de mémoire sous la charge de 20 personnes                                  | 464 Mo                  | 488 Mo                  | 490 Mo                  |
| 95 % des réponses sous cette charge                                            | 1,62 s                  | 1,64 s                  | 1,51 s                  |
| Requêtes par seconde sous cette charge (aucune en échec)                       | 12,1                    | 11,5                    | 12,3                    |
| Requêtes à la base : tableau de bord, formulaire, membres, réglages            | 2, 2, 4 et 4            | 3, 3, 5 et 5            | 2, 2, 4 et 4            |
| Scripts : tableau de bord, liste des événements, un événement                  | 239, 236 et 240 Ko      | 240, 237 et 241 Ko      | 191, 188 et 185 Ko      |
| Scripts : formulaire, propositions, notifications, réglages                    | 280, 240, 256 et 290 Ko | 287, 241, 288 et 290 Ko | 239, 188, 242 et 240 Ko |
| HTML : tableau de bord, liste des événements, un événement                     | 46, 67 et 43 Ko         | 48, 71 et 47 Ko         | 14, 37 et 13 Ko         |
| HTML : formulaire, propositions, notifications, réglages                       | 52, 74, 49 et 58 Ko     | 56, 78, 48 et 52 Ko     | 26, 44, 25 et 18 Ko     |
| Plus grand affichage sur téléphone : tableau de bord, calendrier, un événement | 3,98, 3,78 et 4,24 s    | 4,07, 4,04 et 4,36 s    | 2,57, 3,49 et 3,06 s    |
| Plus grand affichage sur téléphone : formulaire, membres, réglages             | 4,56, 4,47 et 4,41 s    | 4,70, 4,51 et 4,72 s    | 4,10, 3,58 et 3,58 s    |
| Temps de blocage sur téléphone : tableau de bord, un événement, formulaire     | 241, 254 et 398 ms      | 259, 246 et 357 ms      | 266, 246 et 354 ms      |
| Vérifications d'une pull request (médiane des jours de cette version)          | 8,6 minutes             | 7,8 minutes             | 8,9 minutes (une passe) |

Les scripts comptés ici sont tous ceux qu'une page nomme (le tableau d'octobre ne comptait que ceux de ses balises, ce qui cachait 32 Ko sur la page des notifications). Trois choses font la différence : chaque page porte ses propres mots au lieu du catalogue entier, les fenêtres et les menus sont chargés une fois la page au repos ou dès que quelqu'un va vers eux, et les compteurs du menu sont lus en une seule requête.

**Des budgets resserrés.** Pour chaque page, les scripts sont maintenant tenus à 3 % au-dessus des chiffres de la dernière colonne, tous les scripts comptés ; le HTML est à 50 Ko au plus pour les propositions (80 avant) et à 70 pour les membres (102 avant), et environ 33 Ko plus bas sur chacune des autres pages ; les requêtes sont revenues à celles de la 1.6.1. Dans le test de Lighthouse, tout ce qu'une page télécharge jusqu'à son repos est tenu à 330 Ko de scripts au lieu de 340, sauf le formulaire d'un événement, qui monte à 350 (341 mesurés, 336 avant : le même code arrive en plus de fichiers).

**Les deux objectifs d'octobre qui avaient été manqués sont atteints** : un événement charge 185 Ko de scripts (200 ou moins), et le plus grand affichage sur téléphone est de 2,6 s pour le tableau de bord et de 3,1 s pour un événement (3,5 ou moins).

**Ce qui n'est pas atteint.** Le formulaire d'un événement (4,1 s), les membres et les réglages (3,6 s) restent au-dessus de 3,5 s ; une des trois passes a donné 3,8 s pour un événement, car une machine partagée varie. React et Next.js font 130 des 185 Ko d'un événement : le reste est petit. Le pic de mémoire est 5 % au-dessus de la 1.6.1 et le redémarrage 0,1 s plus long : les deux sont proches de ce qui sépare deux passes, et cette passe n'y a pas travaillé. Le temps de blocage ne bouge pas. Les vérifications d'une pull request ne sont pas plus courtes qu'en octobre (5,4 minutes) : il y en a davantage.

### Les pages d'erreur, suivies à la lettre (27/12/2026)

Chaque page et chaque message qui dit à un BDE quoi faire quand ça va mal a été provoqué pour de vrai sur une plateforme jetable, puis suivi comme le ferait
quelqu'un qui ne connaît pas le code. La moitié ne menait nulle part.

| Situation                                                                                                                   | Avant                                                                                                                                   | Après                                                                          |
| --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| La base de données est arrêtée                                                                                              | **Impasse.** Deux commandes pour regarder, aucune pour la démarrer.                                                                     | Une commande.                                                                  |
| Disque plein avant une mise à jour                                                                                          | **Impasse.** La place faite, la commande donnée ne changeait rien.                                                                      | 2 commandes, dont une pour faire de la place sans toucher aux données.         |
| Une étape de la mise à jour échoue                                                                                          | « Revenez à la version précédente », sans dire laquelle ni comment ; relancer effaçait le journal à signaler.                           | 4 commandes dans l'ordre, la version est nommée, le journal est gardé d'abord. |
| ... et la base ne peut pas être remise toute seule                                                                          | Une commande, puis plus rien : la plateforme restait arrêtée.                                                                           | 5 commandes jusqu'à une plateforme qui répond.                                 |
| Mise à jour coupée au milieu, avec sa copie                                                                                 | On s'en sortait, mais le script disait le contraire de la page.                                                                         | 3 commandes, la mise à jour se termine.                                        |
| Mise à jour coupée au milieu, sans copie                                                                                    | **Impasse** (« Aucune copie »), ou pire : la copie d'une mise à jour plus ancienne, et des semaines perdues.                            | 5 commandes, depuis la dernière sauvegarde de la nuit.                         |
| Retour volontaire à la version précédente                                                                                   | Restaurait toujours, même quand la mise à jour n'avait pas touché la base : des données perdues pour rien. Sans version notée, impasse. | 3 commandes ; la copie n'est remise que si la page le demande.                 |
| Ancienne image retenue par `BDE_VERSION`                                                                                    | **Impasse.** La même page revenait sans fin.                                                                                            | Une ligne à retirer, 2 commandes.                                              |
| Adresse de la base invalide                                                                                                 | **Faux.** Demandait de retirer un réglage qui n'est pas lu.                                                                             | Une commande.                                                                  |
| Réglages enregistrés abîmés                                                                                                 | **Faux.** Demandait de corriger un fichier qui n'est plus lu.                                                                           | Une page à elle, une commande.                                                 |
| Le seul propriétaire a été mal écrit                                                                                        | Remplaçait **tous** les réglages par ceux des fichiers pour corriger un nom.                                                            | 2 lignes, une commande, rien d'autre ne change.                                |
| Dossier des sauvegardes supprimé, ou un fichier à sa place                                                                  | **Impasse.** Le dossier recréé restait inutilisable.                                                                                    | Une commande.                                                                  |
| `restore.sh` avec le chemin d'une sauvegarde de la nuit                                                                     | « Ce n'est pas une sauvegarde » : il s'agissait d'un droit de lecture.                                                                  | Le message donne la commande qui marche.                                       |
| Mauvaise adresse publique, clé 42 expirée, installateur verrouillé, port déjà pris, volume `secrets` perdu, nouveau serveur | On s'en sortait déjà.                                                                                                                   | Inchangé, et les deux premiers sont maintenant joués par un test.              |

Deux scripts (`e2e/recovery.sh`, `e2e/rescues.sh`) refont presque tout à chaque pull request : ils **lisent les commandes sur la page ou dans le guide**, les lancent, et vérifient que la
plateforme revient avec ses données. Ils échouent sur l'ancien code. **Ce qui n'a pas été joué** : un vrai disque de serveur plein pendant une sauvegarde de la nuit (seulement avant une mise à jour et
pour la base), et la clé 42 redonnée contre le vrai 42 (le test vérifie qu'elle est enregistrée, pas que 42 l'accepte).

### Les vérifications d'une pull request, sous 6 minutes (27/12/2026)

Elles étaient passées de 5,4 minutes en octobre à 7 un jour ordinaire, et à 8 ou 9 un jour lent, à mesure que les tests grandissaient. Seule la plus longue chaîne de jobs compte, et il y en avait deux : tout Windows dans un seul job, et les tests navigateur, qui attendent l'image. Les deux sont maintenant coupées en parts qui tournent en même temps. **Aucune vérification n'a été retirée** : les mêmes commandes tournent, l'image est toujours construite une seule fois et partagée, et un test échoue si une part est oubliée.

| Quoi (du début de l'exécution à la fin du job)                        | Avant (14 exécutions, médiane, maximum) | Après (mesuré sur la pull request)       |
| --------------------------------------------------------------------- | --------------------------------------- | ---------------------------------------- |
| Windows : contrôles statiques, construction et tests                  | 7,0 minutes, 9,3 au plus                | 3,8 minutes, en trois jobs               |
| Linux : contrôles statiques et tests avec les planchers de couverture | 4,5 minutes, 5,4 au plus                | 3,6 minutes, en deux jobs                |
| L'image : construction, puis tests navigateur                         | 6,2 minutes, 6,7 au plus                | 5,4 minutes, six parts au lieu de quatre |
| **L'exécution entière**                                               | **6,9 minutes, 8,4 au plus**            | **5,4 minutes**                          |

(Les deux exécutions sur quatorze qui ont attendu une machine libre ne sont pas comptées dans les deux dernières lignes : elles ont pris 11 minutes.) Il reste la construction de l'image (2 minutes) et la part la plus longue (moins de 3). **C'est le temps d'une exécution seule.** GitHub donne vingt machines à la fois et une exécution en prend jusqu'à dix-neuf : la deuxième exécution de la même pull request, à côté de la campagne complète d'une autre, a pris 6,7 minutes, ses parts navigateur ayant attendu une machine jusqu'à 100 secondes.

**Une limite connue.** La page des membres liste tous les comptes d'un coup, sans pagination : un BDE compte quelques
dizaines de comptes (le bureau et le staff), et la page est faite pour cela. Avec 150 comptes, plus que n'en a un BDE, elle met 109 ms à se construire et pèse 64 Ko de
HTML, avec 7 requêtes et 0,6 ms en base. Avec 1 511 comptes, elle met 628 ms à se
construire et pèse 272 Ko de HTML (89 Ko avec 311 comptes, où le plus grand affichage sur téléphone est déjà de 4,6 s). Au-delà
de quelques centaines de comptes, paginez-la avant de vous y fier.

## Ce qui n'est pas couvert

Être clair là-dessus compte autant que le reste.

- **La plateforme ne limite pas le débit**, sauf sur le code de l'installateur. La connexion passe par 42 (il n'y a pas de mot de
  passe à deviner), mais rien n'empêche quelqu'un d'inonder le site : si cela vous importe, limitez-le dans votre reverse proxy
  ([Déploiement](deployment.md#3-reverse-proxy-https)). Les tests notent ce que la plateforme accepte.
- **42 et les services de messagerie sont remplacés par des doublures.** La connexion par le vrai 42 et la livraison vers un vrai
  Discord, Slack ou serveur de mail ne sont pas testées ; une doublure joue leur rôle, y compris une qui ne répond jamais.
- **Un Docker sans droits root** n'est pas joué contre un vrai démon rootless : le dossier des sauvegardes que l'application ne peut pas écrire
  est joué comme un échec avec sa raison, et la pile démarre quand même ; ce que le démon fait du propriétaire d'un dossier est l'affaire de Docker.
- **Le serveur de mail** est testé contre un serveur silencieux et par des tests unitaires, pas par une plateforme qui envoie de
  vrais mails.
- **Une mise à jour depuis une plateforme installée avec l'installateur web** n'est pas jouée (il faut un navigateur) ; la suite de
  mise à jour part des fichiers de réglages de la 1.0.0 à la 1.4.0, puis les importe. Une mise à jour qui échoue
  en cours de route est couverte par le script de [mise à jour sûre](deployment.md#copie-automatique-avant-une-mise-à-jour), pas
  par cette suite.
- **La charge** est de 20 personnes à la fois, c'est-à-dire un BDE, pas tout l'intranet d'une école.
- **Les contrôles d'apparence et d'accessibilité** tournent dans Chromium (le clavier et les parcours tournent dans les trois
  moteurs) ; un lecteur d'écran ne fait pas partie des tests : axe trouve une partie de ce qui ne va pas, une personne trouve le
  reste.
- **Les formulaires sont regardés, pas remplis** par la promenade dans l'interface ; les parcours et la matrice d'accès les soumettent.

Si vous trouvez quelque chose que ces contrôles ont manqué, signalez-le (voir [Sécurité](../../SECURITY.md) pour une faille, une
issue sinon) : un défaut trouvé, c'est un test écrit.

## Le lancer vous-même

Avec Docker et Node, depuis le dossier du projet (voir aussi le [guide du contributeur](contributing.md#la-campagne-qualité)) :

```text
docker build -t bde-network .
sh qa/platform.sh up
eval "$(sh qa/platform.sh env)"
npx tsx qa/smoke.ts                 # est-elle en marche, les profils diffèrent-ils, la base tient-elle ses invariants
npx tsx qa/access/run.ts --variant events-enabled   # qui peut ouvrir quoi
npx tsx qa/security/run.ts          # les attaques
sh qa/platform.sh down
```

Les autres suites ont leurs propres commandes, écrites avec chacune dans l'architecture. Les lourdes sont faites pour l'exécution de
nuit : les chiffres qui comptent sont ceux de la CI, pas ceux d'un ordinateur.
