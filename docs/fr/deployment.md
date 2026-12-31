🇫🇷 Français · [🇬🇧 English](../en/deployment.md)

# Déploiement

Chaque BDE héberge sa propre plateforme, comme il le souhaite. Ce guide décrit un déploiement type sur un serveur
(VPS) avec Docker Compose et un proxy HTTPS. Adaptez-le à votre infrastructure.

Le serveur n'a besoin que de **Docker** (avec la commande `docker compose`) et de **Git**. Node.js n'est nécessaire
nulle part : ni pour lancer la plateforme, ni pour les sauvegardes.

## Prérequis

- Un serveur (VPS ou machine dédiée) avec Docker et Docker Compose installés.
- Un nom de domaine qui pointe vers ce serveur (voir [Sans proxy HTTPS](#sans-proxy-https) si vous n'en avez pas).
- Un compte sur l'intra 42 pour créer l'application OAuth. L'installateur vous guide, mais l'URL de redirection doit
  pointer vers votre domaine final : `https://votre-domaine.example/api/auth/callback/42-school`. La page
  d'installation vous la donne toute prête, à l'étape de l'adresse.

## Quelle taille de serveur

Un petit serveur suffit. Mesuré avec la charge de 20 personnes en même temps (le bureau et le staff d'un BDE) sur une machine limitée à
**1 CPU et 1 Go pour la plateforme** (l'application limitée à 768 Mo, la base à 256 Mo) : aucune requête n'a échoué, l'application n'a
jamais dépassé 431 Mo ni la base 70 Mo.

|            | Minimum                                                                                      | Confortable                                                |
| ---------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Processeur | 1 CPU                                                                                        | 2 CPU                                                      |
| Mémoire    | 1 Go pour tout le serveur                                                                    | 2 Go                                                       |
| Disque     | 5 Go (l'image pèse environ 250 Mo ; les données d'un BDE, 10 Mo après deux années scolaires) | 10 Go, pour garder les copies faites avant une mise à jour |

Au repos l'application utilise environ 105 Mo et la base 40 Mo. La plateforme redémarre en moins de 2 secondes : un redémarrage du
conteneur ne se remarque pas. Un BDE n'a pas besoin de plus ; une école qui héberge plusieurs plateformes sur une machine additionne les
chiffres. Si votre serveur a moins de 768 Mo à donner à l'application, ne l'y installez pas : Node.js doit garder son tas sous 384 Mo
(l'image fixe `NODE_OPTIONS` ; sans cela le processus laissait son tas dépasser 1 Go sous la même charge sur une grosse machine).
Un serveur plus grand peut lever la limite en fixant `NODE_OPTIONS` pour le service `app` dans `docker-compose.yml`.

## 1. Préparer le serveur

```text
git clone https://github.com/edouardbautz/BDE_Network.git
cd BDE_Network
```

Clonez votre fork si vous en avez un. C'est tout : **aucun fichier à créer ni à remplir**. La plateforme fabrique
elle-même ses clés (volume Docker `secrets`) et se configure dans le navigateur. Un `.env` n'est utile que pour deux
réglages de Docker : `APP_BIND` et `APP_PORT`.

Installez d'abord le reverse proxy HTTPS ([section 3](#3-reverse-proxy-https)) : ainsi vous ouvrirez
l'installateur sur l'adresse définitive. Sans proxy, passez par un tunnel SSH (voir ci-dessous).

## 2. Lancer l'application et l'installer

```text
docker compose up
```

**Sans `-d` la première fois** : le terminal reste ouvert et la plateforme y écrit, dans un encadré, l'adresse et
le **code d'installation** (aussi dans `docker compose logs app`). La première fois, Docker télécharge l'image de la plateforme
(une ou deux minutes).

Ouvrez l'adresse du site dans un navigateur, entrez le code, et suivez les huit étapes (voir
[Installation](installation.md)). Si le serveur n'a pas encore de proxy, ouvrez un tunnel depuis votre
ordinateur, puis allez sur `http://localhost:3000` :

```text
ssh -L 3000:localhost:3000 utilisateur@votre-serveur
```

À l'étape de l'adresse, indiquez quand même l'adresse **publique** (`https://votre-domaine.example`), pas
`localhost`. La page vous avertit que ce n'est pas l'adresse de votre navigateur : ici, c'est normal, continuez.
Mais **la connexion avec 42 ne marchera qu'à l'adresse publique** : une fois la plateforme installée, ouvrez-la par
là. Quand la page « Plateforme installée » s'affiche, faites **Ctrl+C** dans le terminal, puis :

```text
docker compose up -d
docker compose ps
```

La plateforme tourne alors en arrière-plan et redémarre toute seule avec le serveur. La page d'installation
a disparu pour de bon : les réglages se modifient ensuite depuis **Réglages** (propriétaires).

Au démarrage, l'application vérifie sa configuration, puis la base de données. Si quelque chose
ne va pas (valeur manquante ou invalide, mot de passe de la base refusé, base qui ne répond pas, mise à jour
de la base qui échoue), le conteneur **ne tourne pas en boucle** : il reste en vie et affiche, à l'adresse
du site, une **page qui explique le problème et quoi faire** (en français ou en anglais selon le navigateur,
sans jamais montrer de secret). `docker compose ps` montre alors `app` en « unhealthy ». Le détail complet
se lit avec :

```text
docker compose logs app
```

Corrigez la cause, puis `docker compose up -d`. Les cas les plus courants sont dans
[Problèmes fréquents](troubleshooting.md#le-site-affiche-une-page-derreur-au-lieu-de-la-plateforme). Pour remplacer
les réglages enregistrés par le contenu de fichiers (déploiement piloté par fichiers), voir
[Configuration](configuration.md#remplacer-les-réglages-par-les-fichiers).

Par défaut, l'application n'est accessible **que depuis le serveur lui-même** (`127.0.0.1`,
port 3000, modifiable avec `APP_PORT`) : c'est le reverse proxy ci-dessous qui l'expose au public,
en HTTPS. Personne ne peut donc se connecter à l'application en HTTP clair en passant devant le
proxy. **La base de données n'a aucun port publié** : seule l'application, dans le même réseau
Docker, peut lui parler. Pour y jeter un œil depuis le serveur :
`docker compose exec postgres psql -U bde bde_network` (ce sont les valeurs par défaut).

**La plateforme n'est pas l'administrateur de sa base.** Elle se connecte avec un rôle ordinaire, `bde_app`, qui possède
les données de la plateforme et rien d'autre : il ne peut ni lire les fichiers du serveur de base de données, ni y lancer un programme,
ni créer un compte. `bde`, l'administrateur, ne sert qu'à Docker Compose (un petit service, `database-role`, prépare le rôle à chaque
démarrage) et aux scripts de sauvegarde et de restauration, et la plateforme ne peut pas lire son mot de passe.

## 3. Reverse proxy HTTPS

Placez un reverse proxy devant le port `3000` pour gérer le TLS. Deux options courantes :

### Caddy (certificats automatiques, configuration minimale)

```text
# /etc/caddy/Caddyfile
votre-domaine.example {
    reverse_proxy localhost:3000
}
```

```text
sudo systemctl reload caddy
```

Caddy obtient et renouvelle automatiquement un certificat Let's Encrypt.

### Nginx + Certbot

```text
# /etc/nginx/sites-available/bde-network
server {
    listen 80;
    server_name votre-domaine.example;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```text
sudo ln -s /etc/nginx/sites-available/bde-network /etc/nginx/sites-enabled/
sudo certbot --nginx -d votre-domaine.example
```

L'en-tête `X-Forwarded-Proto` est important : c'est lui qui indique à l'application que la
connexion est en HTTPS (cookies sécurisés, en-tête `Strict-Transport-Security`).

**L'application ne limite pas le nombre de requêtes** (seul le code de l'installateur est protégé contre les essais). La
connexion passe par 42 : il n'y a pas de mot de passe à deviner, mais rien n'empêche quelqu'un d'inonder le site. Si cela
vous importe, limitez le débit dans le proxy (nginx a `limit_req` pour cela). Ce que l'application accepte sous charge fait
partie de ses [contrôles de qualité](quality.md#ce-qui-nest-pas-couvert).

## Sans proxy HTTPS

**Le plus simple reste d'installer Caddy** : trois lignes de configuration et un nom de domaine
suffisent, même pour un petit BDE. Si vous n'avez pas de domaine, un service de tunnel (par exemple
Cloudflare Tunnel ou Tailscale) peut fournir une adresse HTTPS sans rien ouvrir sur le serveur.

Si vous choisissez malgré tout de faire tourner l'application **sans HTTPS**, comprenez ce que cela
implique : les connexions ne sont pas chiffrées, donc la session des membres (et ce qu'ils voient)
peut être interceptée par n'importe qui sur le même réseau. Réservez ce mode à :

- un essai sur votre propre machine ;
- un réseau privé de confiance (le réseau local du BDE), **jamais Internet**.

Pour cela, dans `.env` :

```text
APP_BIND=0.0.0.0
```

puis `docker compose up -d`, et donnez `http://adresse-ou-ip-du-serveur:3000` comme adresse de la plateforme
(à l'installation, ou dans **Réglages**). L'URL de redirection de l'application OAuth 42 doit alors être
`http://adresse-ou-ip-du-serveur:3000/api/auth/callback/42-school`. Rien d'autre ne change :
l'application fonctionne en HTTP (elle n'impose pas HTTPS aux navigateurs).

> ⚠️ Sur un serveur public, `APP_BIND=0.0.0.0` ouvre le port 3000 à tout Internet, en clair.
> Si c'est le cas, fermez-le avec le pare-feu du serveur, ou installez le proxy HTTPS. Au démarrage,
> l'application affiche un avertissement si l'adresse de la plateforme est une adresse `http://` publique.

## Surveiller l'application

```text
docker compose ps                       # l'état doit être « healthy »
curl http://127.0.0.1:3000/api/health    # {"status":"ok"}
docker compose logs --tail 50 app
```

`/api/health` répond `503` quand la base de données est injoignable, et `docker compose ps`
affiche alors « unhealthy ». Pendant ce temps, les visiteurs voient une page « Service
momentanément indisponible » qui les ramène toute seule à la plateforme dès que la base répond de
nouveau : ils n'ont rien à faire, et aucune donnée n'est perdue. Pour trouver la cause :
`docker compose logs postgres`.

### Ce que le conteneur de l'application a le droit de faire

`docker-compose.yml` lance l'application avec le moins de droits possible : elle ne peut pas gagner de privilège
(`no-new-privileges`), n'a aucune capacité de root, et son image est en lecture seule. Elle n'écrit que dans ses volumes (les
clés, le logo, le dossier des sauvegardes) et dans deux dossiers de travail qui disparaissent avec le conteneur. Vous n'avez rien
à faire. Si vous ajoutez un programme à vous dans ce conteneur (un `docker-compose.override.yml` qui le fait écrire ailleurs),
l'écriture sera refusée : donnez-lui un volume, ou retirez `read_only` dans votre override et dites-nous pourquoi.

## Rappels du module Événements

Si le module Événements est activé, le conteneur `app` doit **tourner en continu** : c'est lui
qui envoie les rappels de la veille (une boucle interne, aucun cron à configurer). S'il est
arrêté à l'heure du rappel, celui-ci part au redémarrage tant que l'événement n'a pas commencé.
Renseignez l'adresse de la plateforme (installateur ou **Réglages**) pour que les notifications contiennent un
lien. Détails : [Événements](events.md#comment-fonctionne-le-rappel-de-la-veille).

## Mettre à jour

Deux commandes, une fois la sauvegarde faite : `git pull`, puis `docker compose up -d` (ou, pour une image que vous
construisez, [la commande qui la construit](#construire-limage-vous-même)). Docker télécharge l'image de
la nouvelle version, et la plateforme fait sa propre copie de la base avant de la modifier. Le pas à pas complet, avec
la vérification et le retour arrière, est dans [Mettre à jour](upgrading.md).

### Quelle version tourne

`docker-compose.yml` nomme l'image d'**une version précise** (`ghcr.io/edouardbautz/bde_network:1.6.2`), jamais
« latest » : ce qui tourne est ce pour quoi le dossier a été écrit, et revenir à une ancienne version du dossier
revient à son image. La version s'affiche aussi en bas de la page **Réglages**. Les versions sont listées sur la
[page des versions](https://github.com/edouardbautz/BDE_Network/releases) du projet.

Pour rester sur une version pendant que vous récupérez des fichiers plus récents avec `git pull`, ou pour en essayer
une autre, écrivez `BDE_VERSION=1.6.2` dans `.env`. Retirez la ligne pour suivre de nouveau le dossier. L'image est
téléchargée depuis `ghcr.io` (le registre de GitHub) : le serveur doit avoir le droit de l'atteindre.

### Construire l'image vous-même

L'image publiée est la voie normale. La construire depuis le dossier concerne les contributeurs, un fork dont vous
avez modifié le code, et une plateforme pilotée par des fichiers (`bde.config.yml` et `.env`, avant l'installateur) qui
n'a pas encore été copiée dans sa base : seule une construction met votre `bde.config.yml` dans l'image. Le fichier
supplémentaire `docker-compose.build.yml` le fait :

```text
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

L'image met quelques minutes à se construire, et s'appelle `bde-network:local` : elle ne peut jamais être prise pour
une image publiée. Pour ne pas retaper les deux fichiers à chaque commande, écrivez ces deux lignes dans `.env` :

```text
COMPOSE_FILE=docker-compose.yml:docker-compose.build.yml
COMPOSE_PATH_SEPARATOR=:
```

Ensuite `docker compose up -d --build` suffit. (`scripts/backup.sh` et `scripts/restore.sh` n'ont pas besoin de ces lignes : ils
retrouvent tout seuls les fichiers qui ont lancé la plateforme, voir [Restaurer](#restaurer).)

**Lancez toujours cette plateforme avec cette commande.** Sans ces deux lignes, `docker compose up -d` démarre
l'image publiée à la place de la vôtre. Elle est souvent plus ancienne que votre code : elle refuse alors la base (« La base de
données est plus récente que cette version »). Rien n'est perdu : relancez la commande qui construit. La plateforme sait
comment elle a été lancée : ses pages (la fin de l'installation, l'annonce d'une nouvelle version, la page d'un problème de
démarrage) donnent la bonne commande.

## Sauvegardes et restauration

La plateforme se sauvegarde aussi **toute seule chaque nuit**, hors des volumes de Docker : voir
[Sauvegardes automatiques](backups.md). Ce qui suit est la sauvegarde que vous faites vous-même, pour une copie que
vous déplacez ou gardez.

Une sauvegarde est faite de **deux archives**, créées ensemble par `scripts/backup.sh` :

| Archive                                          | Contenu                                                                                                    |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `backups/bde-backup-AAAA-MM-JJ_HH-MM-SS.tar.gz`  | **La base de données** : membres, événements, rôles, réglages. Le logo envoyé depuis Réglages y est aussi. |
| `backups/bde-secrets-AAAA-MM-JJ_HH-MM-SS.tar.gz` | **Les clés du volume `secrets`** : la clé des sessions et la clé qui chiffre les secrets de la plateforme. |

> **Sauvegardez le volume `secrets`, c'est indispensable.** Les secrets de la plateforme (clé de
> l'application 42, mot de passe SMTP, adresses de webhooks) sont enregistrés **chiffrés** dans la base
> de données ; la clé qui les déchiffre n'est que dans le volume `secrets`. Si vous restaurez la base sur un
> autre serveur sans cette clé, ces secrets ne sont plus lisibles : il faut les ressaisir. C'est
> volontaire (une fuite de la seule base ne les donne pas), mais cela veut dire que **l'archive des clés
> compte autant que celle de la base**. Gardez les deux fichiers, mais **à deux endroits différents** : leur
> réunion donne accès à tout.
>
> Ne lancez jamais `docker compose down -v` : l'option `-v` **supprime les volumes**, donc la base de
> données ET les clés.

Cela se fait avec Docker seul, sans Node.js (sous Windows, depuis Git Bash ou WSL).

```text
./scripts/backup.sh                 # une sauvegarde (deux archives)
./scripts/backup.sh --keep 14       # ... en ne gardant que les 14 plus récentes de chaque
```

**Sous Windows**, ces scripts sont écrits en `sh` : ils se lancent depuis **Git Bash** (installé avec
[Git pour Windows](https://git-scm.com/download/win)) ou depuis **WSL** (Ubuntu), avec Docker
Desktop démarré. Ni PowerShell ni l'Invite de commandes ne les exécutent directement.

```text
# Git Bash : clic droit dans le dossier du projet → « Open Git Bash here », puis
./scripts/backup.sh

# PowerShell, sans ouvrir Git Bash :
& "C:\Program Files\Git\bin\bash.exe" ./scripts/backup.sh

# WSL (dans le dossier du projet, vu de WSL sous /mnt/c/...) :
wsl ./scripts/backup.sh
```

`restore.sh` s'utilise de la même façon. Sous Windows, les archives héritent des droits du dossier
(la protection « lisible par vous seul » ne s'applique pas sur un disque NTFS) : gardez le dossier
`backups/` dans un endroit privé. Testé avec Git Bash et avec WSL (Ubuntu) ; sous macOS et Linux,
rien de particulier.

Pour la planifier tous les jours à 3 h du matin (sous Linux ou macOS) :

```text
# crontab -e
0 3 * * * cd /chemin/vers/BDE_Network && ./scripts/backup.sh --keep 14 >> backups/backup.log 2>&1
```

**Copiez les sauvegardes hors du serveur** (`scp`, `rsync`, `rclone`...) : une sauvegarde qui reste
sur le serveur ne le protège pas d'une panne du serveur. L'archive de la base contient des données
personnelles (membres, e-mails) : elle n'est lisible que par son propriétaire, gardez-la ainsi.
Un `.env`, s'il existe, n'est pas sauvegardé : il n'est plus nécessaire une fois la plateforme installée
(voir [Configuration](configuration.md)).

### Copie automatique avant une mise à jour

Quand une nouvelle version doit modifier la base de données (une « migration »), la plateforme en fait **une copie
toute seule, d'abord**, avant d'appliquer quoi que ce soit. La copie est gardée dans `backups/auto/pre-update/` (le dossier des sauvegardes, sur le serveur, que `docker compose down -v` ne touche pas), sous
le nom `pre-update_<date>_v<version>.sql.gz`.

- **Conservation** : les 5 plus récentes sont gardées, toute copie de plus de 90 jours est supprimée, et la plus
  récente n'est jamais supprimée. Rien n'est fait quand une mise à jour ne change rien à la base : un simple
  redémarrage ne fait pas de copie.
- **Elle ne contient que la base de données.** Les clés du volume `secrets` ne changent pas lors d'une mise à jour. Elle
  ne **remplace pas** les sauvegardes planifiées ci-dessus, que vous copiez hors du serveur.
- **Si une migration échoue**, la plateforme remet cette copie en place **toute seule**, vérifie que la base est
  exactement comme avant (mêmes migrations, mêmes tables), reste arrêtée, et sa page le dit, avec le nom de la copie.
  Vos données sont intactes ; revenez à la version précédente ([Mise à jour](upgrading.md#revenir-en-arrière)).
- **Pour en restaurer une à la main** : `./scripts/restore.sh --pre-update` (la plus récente, ou nommez-en une :
  `./scripts/restore.sh --pre-update pre-update_20261015T101530Z_v1.1.0.sql.gz`). Pour les lister :
  `ls backups/auto/pre-update` (les fichiers appartiennent à la plateforme : avec un Docker rootless, `docker compose run --rm --no-deps --entrypoint ls app -1 /auto-backups/pre-update`).
- **Si la copie ne peut pas être faite** (un disque plein, par exemple), la mise à jour n'est **pas appliquée** et la
  page le dit. Libérez de l'espace, puis `docker compose up -d --force-recreate`. Pour appliquer la mise à jour sans copie, en connaissant
  le risque (faites d'abord `./scripts/backup.sh`), ajoutez `BDE_SKIP_BACKUP=1` dans `.env`, lancez
  `docker compose up -d`, puis retirez cette ligne.

### Restaurer

Sur **le même serveur** (le volume `secrets` est intact) :

```text
./scripts/restore.sh backups/bde-backup-2026-10-05_03-00-01.tar.gz
```

Sur **un autre serveur**, ou si le volume `secrets` a été perdu, donnez aussi l'archive des clés :

```text
./scripts/restore.sh backups/bde-backup-2026-10-05_03-00-01.tar.gz --secrets backups/bde-secrets-2026-10-05_03-00-01.tar.gz
```

La restauration **remplace toutes les données actuelles** par celles de la sauvegarde. Le script
vous l'explique et vous demande de taper `RESTAURER` pour confirmer ; tout autre texte annule sans
rien modifier. Juste avant, il fait une copie de sécurité de l'état actuel
(`backups/bde-backup-…-avant-restauration.tar.gz`), arrête l'application, restaure, puis la
relance. Si la restauration de la base échoue, la base reste exactement comme avant.
(`--yes` supprime la question, pour un script ; à n'utiliser qu'en connaissance de cause. `--no-start` laisse
l'application arrêtée : c'est ce qu'il faut pour revenir à une version précédente, voir
[Revenir en arrière](upgrading.md#revenir-en-arrière) ; `--pre-update` le fait toujours.)

**La plateforme est relancée comme elle avait été lancée** : l'image publiée, ou celle construite depuis le dossier. Le script suit
`COMPOSE_FILE` s'il est défini (dans `.env` ou dans l'environnement) ; sinon, il lit les fichiers que Docker a inscrits sur le conteneur de
l'application, en marche ou arrêté. Quand il n'y a rien à lire (après `docker compose down`, ou depuis une autre copie du dossier), il
**ne devine pas** : vos données sont restaurées, l'application reste arrêtée, et le script donne la commande à taper dans chaque cas (son
code de sortie est alors 3). Tapez celle qui a servi à installer la plateforme.
L'image publiée (le cas courant) :

```text
docker compose up -d
```

**Ou** celle que vous construisez depuis le dossier :

```text
docker compose -f docker-compose.yml -f docker-compose.build.yml up --build -d
```

**Sur un nouveau serveur** : installez Docker, clonez le dépôt, lancez `docker compose up -d`
(aucun `.env` n'est nécessaire), copiez les deux archives dans `backups/`, puis restaurez avec `--secrets`
comme ci-dessus. Si vous n'avez plus l'archive des clés, vos données reviennent quand même et la
plateforme affiche une page qui demande les secrets : voir [Le volume `secrets` est perdu](troubleshooting.md#le-volume-secrets-est-perdu).

## Un problème ?

Voir [Problèmes fréquents](troubleshooting.md). Pour les commandes de développement, voir le
[guide contributeur](contributing.md), et pour la référence de chaque réglage, [Configuration](configuration.md).
