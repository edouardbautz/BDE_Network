🇫🇷 Français · [🇬🇧 English](../en/upgrading.md)

# Mettre à jour vers une nouvelle version

Mettre à jour tient en trois gestes : **sauvegarder**, **récupérer le nouveau code**, **relancer**. Relancer, c'est
`docker compose up -d` : Docker télécharge l'image de la nouvelle version, que `docker-compose.yml` nomme. Les
migrations de la base de données s'appliquent toutes seules au démarrage, après une copie que la plateforme fait.
Comptez dix minutes, dont quelques-unes d'attente pendant le téléchargement.

Ce guide a été essayé pour de vrai, en passant d'une plateforme de la **version 1.0.0** (réglages dans `.env` et
`bde.config.yml`) à la version suivante, avec des membres, des rôles et des événements, puis en revenant en arrière.

Les propriétaires sont prévenus quand une nouvelle version est publiée, par un bandeau à l'accueil et sur la
page Réglages, avec les deux commandes (voir [Nouvelles versions](configuration.md#nouvelles-versions)).

## Avant de commencer

1. **Lisez le [CHANGELOG](../../CHANGELOG.md)** : il dit ce qui change et ce qu'il faut savoir.
2. **Notez la version actuelle**, pour pouvoir y revenir (elle est aussi en bas de la page **Réglages**) :

   ```text
   git describe --tags --always
   ```

3. **Faites une sauvegarde** :

   ```text
   ./scripts/backup.sh
   ```

   Sous Windows, lancez-la depuis Git Bash ou WSL (voir [Sauvegardes](deployment.md#sauvegardes-et-restauration)).
   Copiez les fichiers de `backups/` hors du serveur.

   > Une plateforme de la version 1.0.0 n'a qu'**une** archive (la base). Les clés de la plateforme sont alors dans
   > son fichier `.env`, que la sauvegarde ne contient pas : **copiez aussi `.env` et `bde.config.yml`** à un endroit
   > sûr. Après la mise à jour, une nouvelle sauvegarde contiendra tout (voir plus bas).

## 1. Récupérer le nouveau code

**Vous avez cloné le projet sans le modifier :**

```text
git pull
```

**Vous avez forké le projet** (vos propres commits) : ajoutez une fois le dépôt d'origine, puis fusionnez-le dans votre
branche.

```text
git remote add upstream https://github.com/edouardbautz/BDE_Network.git   # une seule fois
git fetch upstream
git merge upstream/main
```

La fusion se passe sans conflit dans la plupart des cas. Si `bde.config.yml` est en conflit, gardez votre version : les
réglages sont dans la base de données, ce fichier ne sert plus qu'à l'import du premier démarrage. Si vous avez modifié
le **code** de la plateforme, vous construisez aussi votre propre image : [Construire l'image
vous-même](deployment.md#construire-limage-vous-même), et utilisez cette commande à la place de celle ci-dessous.

## 2. Relancer

```text
docker compose up -d
```

(Vous construisez l'image vous-même ? Utilisez [votre commande](deployment.md#construire-limage-vous-même) à la place :
celle-ci démarrerait l'image publiée.)

Docker télécharge l'image de la nouvelle version (une ou deux minutes), puis remplace le conteneur. Au démarrage, la
plateforme fait une copie de la base s'il y a des migrations à appliquer (voir [Copie automatique avant une mise à
jour](deployment.md#copie-automatique-avant-une-mise-à-jour)), les applique, et répond.

## 3. Vérifier

1. **Les conteneurs sont en bonne santé** : `docker compose ps` doit afficher `healthy` pour `app` et `postgres`.
2. **Le journal est propre** : `docker compose logs app` doit contenir `All migrations have been successfully
applied` (ou `No pending migrations to apply`), puis `Ready`.
3. **Le site répond** : `curl http://127.0.0.1:3000/api/health` affiche `{"status":"ok"}` (changez le port si vous
   avez réglé `APP_PORT`).
4. **Tout est là** : ouvrez la plateforme, connectez-vous, regardez les membres, les rôles et les événements.
5. **Les réglages se lisent** : en tant que propriétaire, **Réglages** doit dire « Plateforme installée le… ».

Si la page affiche une erreur 503 au lieu de la plateforme, elle dit ce qui ne va pas : voir
[Problèmes fréquents](troubleshooting.md#le-site-affiche-une-page-derreur-au-lieu-de-la-plateforme).

Enfin, **faites une nouvelle sauvegarde** : elle contient maintenant la base **et** les clés.

## Depuis la 1.6.x

La version 1.7.0 change ce que l'on voit, pas ce que vous avez : vos données, vos réglages et les sessions restent tels quels. Comptez **dix
minutes**, dont moins d'une minute sans plateforme (davantage sur un serveur lent). Choisissez un moment où personne ne crée d'événement.

1. Faites une sauvegarde, et copiez les fichiers de `backups/` hors du serveur :

   ```text
   ./scripts/backup.sh
   ```

2. Récupérez la nouvelle version :

   ```text
   git pull
   ```

3. Démarrez-la. La plateforme copie sa base toute seule avant de la modifier :

   ```text
   docker compose up -d
   ```

`BDE_VERSION` est écrit dans votre `.env` ? Mettez `1.7.0`, ou retirez la ligne. Vous construisez l'image vous-même ? Utilisez
[votre commande](deployment.md#construire-limage-vous-même) à la place de la dernière.

**Ce que vous verrez ensuite :**

- **Le tutoriel invite chacun une fois**, à l'accueil : quelques étapes, environ deux minutes, uniquement des données inventées. « Plus tard » le
  range dans le menu de sa photo.
- **Le menu a quatre entrées** : Accueil, Événements, Membres, Réglages. Les demandes à valider et l'intra sont des onglets d'Événements, les rôles un
  onglet de Membres, l'historique et les notifications des lignes de Réglages. Aucune adresse n'a changé.
- **Réglages est une liste** : une ligne par sujet, avec ce qui est réglé aujourd'hui. Une barre en bas dit ce qui n'est pas encore enregistré.
- **La page Notifications est nouvelle.** Vous aviez personnalisé des messages ? Ils sont repris tout seuls, ce qu'ils disent ne change pas, et un
  bandeau vert « Vos réglages ont été repris » dit une fois ce qu'ils sont devenus.
- **Le logo voyage avec les messages.** Il s'affiche dans les cartes Discord et les e-mails même quand votre plateforme n'est accessible que depuis
  l'école. L'image ronde à côté du nom de l'expéditeur sur Discord est maintenant celle du webhook : choisissez-la dans Discord
  ([comment](notifications.md#le-logo-de-lexpéditeur)). Les messages Slack portent le nom du BDE seul.
- **Un identifiant donné deux fois.** Un identifiant Discord ou Slack appartient maintenant à un seul membre. Si deux membres avaient déjà donné le
  même, personne n'est bloqué : Réglages montre aux propriétaires de qui il s'agit, jusqu'à ce que l'un des deux le corrige dans **Mon profil**.
- **Votre staff demande les événements par son propre formulaire ?** (Airtable, Google Forms…) La plateforme peut maintenant l'ouvrir déjà rempli. Rien ne
  change tant qu'un propriétaire ne l'active pas : dans **Réglages → Événements**, avec **Publier les événements sur l'intra 42** activé, choisissez
  **Par son propre formulaire** et donnez son adresse ([comment](configuration.md#le-formulaire-du-staff)). Les événements qui attendaient encore le staff
  sont alors à envoyer.

**Ce qu'un propriétaire vérifie juste après**, en cinq minutes :

1. **Réglages** : la phrase du haut dit « Tout fonctionne », et la version en bas est la 1.7.0.
2. **Réglages → Sauvegardes** : cliquez sur **Sauvegarder maintenant**. La date change et la sauvegarde est vérifiée.
3. **Réglages → Notifications** : vos canaux sont reliés, l'aperçu ressemble à vos messages ; envoyez-vous un test. Il ne
   mentionne que vous et dit qui le message mentionnera en vrai.
4. **Réglages**, encore : pas d'alerte « Des membres ont donné le même identifiant ». S'il y en a une, écrivez aux personnes nommées.
5. **Événements** et **Membres** : tout est là. Demandez à un membre de se connecter.

Quelque chose ne va pas ? [Revenir en arrière](#revenir-en-arrière) ramène la 1.6.x avec vos messages tels que vous les aviez écrits. Ce qui a été
saisi depuis la mise à jour est perdu : décidez-le le jour même.

## Si votre plateforme date d'avant l'installateur

C'est le cas d'une plateforme installée avec `.env` et `bde.config.yml` (version 1.0.0). Au **premier démarrage**
après la mise à jour :

- les migrations ajoutent la table des réglages ;
- `bde.config.yml` et `.env` sont **copiés dans la base de données**, les secrets chiffrés (le journal le dit :
  « Les réglages de bde.config.yml et de .env ont été copiés dans la base de données ») ;
- le volume Docker `secrets` est créé : il reprend le mot de passe de la base et la clé de session de votre
  `.env`, donc **les sessions restent valables** et la base reste accessible ;
- la page **Réglages** devient utilisable.

À partir de là, **la base fait foi** : modifier `.env` ou `bde.config.yml` ne change plus rien. Gardez-en une copie
jusqu'à avoir vérifié que tout marche, puis changez les réglages dans **Réglages**.

**Construisez l'image une fois, sur place.** L'image publiée contient le modèle, pas votre `bde.config.yml` : votre
fichier n'entre dans une image que quand elle est construite depuis votre dossier. Pour le premier démarrage après la
mise à jour, lancez :

```text
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

Sans cela, la plateforme démarre, trouve une base qui a des comptes mais aucun réglage enregistré, et n'ouvre pas
l'installateur (il remplacerait vos réglages) : sa page dit « Des données existent, mais aucun réglage n'est
enregistré ». Rien n'est perdu, lancez la commande ci-dessus. Quand le journal dit que les réglages ont été copiés,
vous mettez à jour comme tout le monde : `git pull`, puis `docker compose up -d`.

Si les fichiers étaient incomplets (par exemple le login `votre-login-42` encore dans les propriétaires), la
plateforme continue de lire les fichiers et la page Réglages reste en lecture seule. Corrigez les fichiers, puis
relancez la même commande. Voir [Configuration](configuration.md#où-sont-les-réglages).

## Si la mise à jour elle-même échoue

Avant de modifier la base de données, la plateforme en fait une copie, toute seule (voir
[Copie automatique avant une mise à jour](deployment.md#copie-automatique-avant-une-mise-à-jour)). Si une étape de la
mise à jour échoue, la plateforme **remet cette copie en place**, vérifie que la base est exactement comme avant,
reste arrêtée, et le dit sur sa page. Vos données sont intactes, **il n'y a rien à restaurer**. La page donne les commandes, dans
l'ordre :

1. `docker compose logs app > erreur.txt` garde le détail du problème. À faire en premier : relancer efface ce journal.
2. `git fetch --tags`
3. `git checkout v<version précédente>` : la page dit laquelle.
4. `docker compose up -d` : la plateforme revient, sur la version précédente.
5. [Signalez le problème](https://github.com/edouardbautz/BDE_Network/issues), avec le contenu de `erreur.txt` (la page est publique : retirez-en les noms
   et les codes).

Quand une version corrigée est annoncée : `git switch main`, puis `git pull`, puis `docker compose up -d`.

## Revenir en arrière

La nouvelle version démarre, mais elle vous pose problème ? Revenez à la précédente. Une commande à la fois, dans l'ordre :

1. Récupérez la liste des versions :

   ```text
   git fetch --tags
   ```

2. Revenez à la version d'avant, celle que vous aviez notée (par exemple `v1.6.2`). Vous ne l'aviez pas notée ? C'est la deuxième version
   écrite dans le fichier `CHANGELOG.md` du dossier, juste sous celle que vous quittez.

   ```text
   git checkout <la version d'avant>
   ```

3. Relancez. L'image est retéléchargée si elle n'est plus sur la machine :

   ```text
   docker compose up -d
   ```

**La plateforme répond ?** C'est fini, et rien n'est perdu : la mise à jour n'avait pas modifié la base.

**Elle dit « La base de données est plus récente que cette version » ?** La mise à jour avait modifié la base : il faut remettre la copie que la
plateforme avait faite juste avant. **Ce qui a été saisi depuis la mise à jour est perdu.**

1. Remettez la copie. Le script vous demande de taper `RESTAURER`, et garde d'abord une copie de l'état actuel :

   ```text
   ./scripts/restore.sh --pre-update
   ```

2. Relancez :

   ```text
   docker compose up -d
   ```

Il n'y a pas de copie (« Aucune copie »), et vous aviez fait une sauvegarde vous-même ? À la place de la première de ces deux étapes :
`./scripts/restore.sh backups/<le fichier bde-backup de ce jour-là> --no-start`. Sans aucune des deux, reprenez la version récente :
elle seule peut lire cette base.

Pour reprendre plus tard la dernière version : `git switch main`, puis `git pull`, puis `docker compose up -d`.

Les versions antérieures à la 1.1.0 n'ont pas été publiées comme images : pour revenir à la 1.0.0, restaurez d'abord votre sauvegarde (avec `--no-start`),
puis [construisez l'image vous-même](deployment.md#construire-limage-vous-même).

## Vos notifications déjà personnalisées

La page **Notifications** a changé : un BDE choisit maintenant un **style**, commun à tous ses messages. Si vous aviez modifié des messages,
la mise à jour les range toute seule au premier démarrage, **sans changer ce qui est envoyé**, et la page dit une fois ce qui a été repris (voir
[Si vous aviez déjà personnalisé vos messages](notifications.md#si-vous-aviez-déjà-personnalisé-vos-messages)). Il n'y a rien à faire. Revenir à la
version précédente remet vos messages tels que vous les aviez écrits.

## Historique : le droit sur les événements se divise en deux

Le droit « Gérer les événements » est devenu deux droits : **Proposer des événements** et **Valider les événements**
(voir [Rôles et droits](roles.md#les-droits-disponibles)). La mise à jour convertit les rôles toute seule, et personne
ne perd rien : valider inclut tout ce que gérer permettait.

| Avant                                                        | Après                                                                                                   |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Un rôle avec le droit de **gérer les événements**            | le même rôle, avec **Valider les événements** (qui inclut **Proposer des événements** et « Consulter ») |
| Un rôle avec seulement **Consulter**, ou **Tous les droits** | inchangé                                                                                                |

Les rôles convertis sont listés dans une entrée de l'historique (`role.migrate`), avec leurs droits d'avant. La mise
à jour fait d'abord sa copie de sécurité, comme toute mise à jour qui modifie la base.

## Historique : des rôles fixes aux rôles personnalisés (0.x → 1.0)

Les versions 0.x avaient les rôles fixes Administrateur et Membre, et des droits accordés membre par membre. La
migration vers la version 1.0 les convertit toute seule.

| Avant                                                 | Après                                                                                                             |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Propriétaire, en attente                              | inchangés                                                                                                         |
| Administrateur                                        | le rôle **Admin** (tous les droits)                                                                               |
| Membre                                                | le rôle **Membre** (consulter les événements)                                                                     |
| Membre avec un droit de module (gérer les événements) | un rôle « Membre + Événements » créé pour l'occasion. Les membres qui avaient les mêmes droits partagent ce rôle. |

Rien n'est perdu : l'ancien rôle de chaque compte et ses droits sont conservés dans une entrée de l'historique.
