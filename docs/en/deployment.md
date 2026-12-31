🇬🇧 English · [🇫🇷 Français](../fr/deployment.md)

# Deployment

Each BDE hosts its own platform, however it likes. This guide describes a typical deployment on a server (a VPS)
with Docker Compose and an HTTPS proxy. Adapt it to your infrastructure.

The server only needs **Docker** (with the `docker compose` command) and **Git**. Node.js is needed nowhere: neither
to run the platform, nor for backups.

## Prerequisites

- A server (a VPS or a dedicated machine) with Docker and Docker Compose installed.
- A domain name that points to this server (see [Without an HTTPS proxy](#without-an-https-proxy) if you have none).
- An account on the 42 intra to create the OAuth application. The installer guides you, but the redirect URL must
  point to your final domain: `https://your-domain.example/api/auth/callback/42-school`. The installer gives it to you
  ready to copy, at the address step.

## What size of server

A small server is enough. Measured with the load of 20 people at once (the board and the staff of a BDE) on a machine limited to
**1 CPU and 1 GiB for the platform** (the application limited to 768 MiB, the database to 256 MiB): no request failed, the
application never went over 431 MiB and the database over 70 MiB.

|           | Minimum                                                                                  | Comfortable                                               |
| --------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Processor | 1 CPU                                                                                    | 2 CPUs                                                    |
| Memory    | 1 GiB for the whole server                                                               | 2 GiB                                                     |
| Disk      | 5 GiB (the image weighs about 250 MiB; the data of a BDE, 10 MiB after two school years) | 10 GiB, to keep the copies that are made before an update |

At rest the application uses about 105 MiB and the database 40 MiB. The platform starts again in under 2 seconds, so a restart of the
container is not noticed. A BDE does not need more; a school that hosts several platforms on one machine adds the figures. If your
server has less than 768 MiB to give to the application, do not run it there: Node.js is told to keep its heap under 384 MiB (the
image sets `NODE_OPTIONS`; without it the process let its heap grow to more than 1 GiB under the same load on a large machine).
A bigger server can lift the limit by setting `NODE_OPTIONS` for the `app` service in `docker-compose.yml`.

## 1. Prepare the server

```text
git clone https://github.com/edouardbautz/BDE_Network.git
cd BDE_Network
```

Clone your fork if you have one. That is all: **no file to create or fill in**. The platform makes its own keys
(the Docker `secrets` volume) and is configured in the browser. A `.env` is only useful for two Docker settings:
`APP_BIND` and `APP_PORT`.

Install the HTTPS proxy first ([section 3](#3-https-reverse-proxy)): that way you open the installer at the final
address. Without a proxy, use an SSH tunnel (see below).

## 2. Start the platform and install it

```text
docker compose up
```

**Without `-d` the first time**: the terminal stays open and the platform writes in it, in a box, the address and the
**setup code** (also in `docker compose logs app`). The first time, Docker downloads the platform's image (a minute or two).

Open the site's address in a browser, enter the code, and follow the eight steps (see
[Installation](installation.md)). If the server has no proxy yet, open a tunnel from your computer, then go to
`http://localhost:3000`:

```text
ssh -L 3000:localhost:3000 user@your-server
```

At the address step, enter the **public** address all the same (`https://your-domain.example`), not `localhost`. The
page warns you that it is not the address of your browser: here, that is normal, carry on. But **signing in with 42
will only work at the public address**: once the platform is installed, open it there. When the "Platform installed"
page appears, press **Ctrl+C** in the terminal, then:

```text
docker compose up -d
docker compose ps
```

The platform now runs in the background and restarts by itself with the server. The installer is gone for good:
settings are then changed from **Settings** (owners).

At start, the platform checks its configuration, then its database. If something is wrong (a missing or invalid
value, a refused database password, a database that does not answer, a failing database update), the container
**does not loop**: it stays alive and shows, at the site's address, a **page that explains the problem and what to
do** (in French or English depending on the browser, never showing a secret). `docker compose ps` then shows `app` as
"unhealthy". The full detail is read with:

```text
docker compose logs app
```

Fix the cause, then `docker compose up -d`. The most common cases are in
[Troubleshooting](troubleshooting.md#the-site-shows-an-error-page-instead-of-the-platform). To replace the saved
settings with the content of files (a files-driven deployment), see
[Configuration](configuration.md#replace-the-settings-with-files).

By default, the platform is reachable **only from the server itself** (`127.0.0.1`, port 3000, changeable with
`APP_PORT`): the reverse proxy below is what exposes it to the public, over HTTPS. Nobody can therefore reach the
platform over plain HTTP by going around the proxy. **The database has no published port**: only the platform, in the
same Docker network, can talk to it. To take a look from the server: `docker compose exec postgres psql -U bde
bde_network` (these are the default values).

**The platform is not the administrator of its database.** It connects with an ordinary role, `bde_app`, that owns the
platform's data and nothing else: it cannot read the files of the database server, start a program there or create an
account. `bde`, the administrator, is only used by Docker Compose (a small service, `database-role`, prepares the role at each
start) and by the backup and restore scripts, and the platform cannot read its password.

## 3. HTTPS reverse proxy

Put a reverse proxy in front of port `3000` to handle TLS. Two common options:

### Caddy (automatic certificates, minimal configuration)

```text
# /etc/caddy/Caddyfile
your-domain.example {
    reverse_proxy localhost:3000
}
```

```text
sudo systemctl reload caddy
```

Caddy gets and renews a Let's Encrypt certificate by itself.

### Nginx + Certbot

```text
# /etc/nginx/sites-available/bde-network
server {
    listen 80;
    server_name your-domain.example;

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
sudo certbot --nginx -d your-domain.example
```

The `X-Forwarded-Proto` header matters: it tells the platform that the connection is HTTPS (secure cookies, the
`Strict-Transport-Security` header).

**The platform does not limit the number of requests** (only the installer's code is protected against guesses). Signing in
goes through 42, so there is no password to guess, but nothing stops somebody from flooding the site: if that matters to you,
limit the rate in the proxy (nginx has `limit_req` for that). What the platform accepts under load is part of its
[quality checks](quality.md#what-is-not-covered).

## Without an HTTPS proxy

**The simplest is still to install Caddy**: three lines of configuration and a domain name are enough, even for a
small BDE. If you have no domain, a tunnel service (for example Cloudflare Tunnel or Tailscale) can give you an HTTPS
address without opening anything on the server.

If you still choose to run the platform **without HTTPS**, understand what that means: connections are not
encrypted, so members' session (and what they see) can be intercepted by anyone on the same network. Keep this mode
for:

- a try-out on your own machine;
- a trusted private network (the BDE's local network), **never the Internet**.

For this, in `.env`:

```text
APP_BIND=0.0.0.0
```

then `docker compose up -d`, and give `http://server-address-or-ip:3000` as the address of the platform (at
installation, or in **Settings**). The 42 OAuth application's redirect URL must then be
`http://server-address-or-ip:3000/api/auth/callback/42-school`. Nothing else changes: the platform works over HTTP
(it does not force HTTPS on browsers).

> ⚠️ On a public server, `APP_BIND=0.0.0.0` opens port 3000 to the whole Internet, in clear. If that is the case,
> close it with the server's firewall, or install the HTTPS proxy. At start, the platform shows a warning if the
> address of the platform is a public `http://` address.

## Monitoring

```text
docker compose ps                       # the state must be "healthy"
curl http://127.0.0.1:3000/api/health    # {"status":"ok"}
docker compose logs --tail 50 app
```

`/api/health` answers `503` when the database is unreachable, and `docker compose ps` then shows "unhealthy".
Meanwhile, visitors see a "Service temporarily unavailable" page that brings them back to the platform by itself as
soon as the database answers again: they have nothing to do, and no data is lost. To find the cause:
`docker compose logs postgres`.

### What the application container is allowed to do

`docker-compose.yml` runs the application with as few rights as it needs: it cannot gain a privilege
(`no-new-privileges`), holds no capability of root, and its image is read only. It writes only to its volumes (the keys, the
logo, the backups folder) and to two scratch folders that disappear with the container. You have nothing to do. If you add a
program of your own to this container (a `docker-compose.override.yml` that makes it write elsewhere), it will be refused
the write: give it a volume, or remove `read_only` in your override and tell us why.

## Reminders of the Events module

If the Events module is on, the `app` container must **run continuously**: it is what sends the day-before reminders
(an internal loop, no cron to set up). If it is stopped at the reminder hour, the reminder goes out when it restarts,
as long as the event has not started. Set the address of the platform (installer or **Settings**) so that
notifications contain a link. Details: [Events](events.md#how-the-day-before-reminder-works).

## Upgrading

Two commands, once you have made a backup: `git pull`, then `docker compose up -d` (or, for an image you build
yourself, [the command that builds it](#build-the-image-yourself)). Docker downloads the image of the
new version, and the platform makes its own copy of the database before changing it. The complete step by step, with
the check and the way back, is in [Upgrading](upgrading.md).

### Which version runs

`docker-compose.yml` names the image of **one precise version** (`ghcr.io/edouardbautz/bde_network:1.6.2`), never
"latest": what runs is what the folder was written for, and going back to an older version of the folder goes back to
its image. The version is also shown at the bottom of the **Settings** page. The versions are listed on the project's
[Releases page](https://github.com/edouardbautz/BDE_Network/releases).

To stay on a version while you `git pull` newer files, or to try another one, write `BDE_VERSION=1.6.2` in `.env`.
Remove the line to follow the folder again. The image is downloaded from `ghcr.io` (GitHub's registry): the server must
be allowed to reach it.

### Build the image yourself

The published image is the normal way. Building it from the folder is for contributors, for a fork whose code you
changed, and for a platform driven by files (`bde.config.yml` and `.env`, before the installer) that has not been
copied into its database yet: only a build puts your `bde.config.yml` in the image. The extra file
`docker-compose.build.yml` does it:

```text
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

The image takes a few minutes to build, and is named `bde-network:local`, so that it is never taken for a published
one. To avoid typing both files in every command, write these two lines in `.env`:

```text
COMPOSE_FILE=docker-compose.yml:docker-compose.build.yml
COMPOSE_PATH_SEPARATOR=:
```

Then `docker compose up -d --build` is enough. (`scripts/backup.sh` and `scripts/restore.sh` do not need these lines: they
find the files that started the platform by themselves, see [Restoring](#restoring).)

**Always start this platform with that command.** Without these two lines, `docker compose up -d` starts the
published image instead of yours. It is often older than your code: it then refuses the database ("The database is newer
than this version"). Nothing is lost: run the command that builds again. The platform knows how it was started: its pages (the
end of the installation, the notice of a new version, the page of a start-up problem) give the right command.

## Backups and restore

The platform also backs itself up **every night, by itself**, outside Docker's volumes: see
[Automatic backups](backups.md). What follows is the backup you make yourself, for a copy you move or keep.

A backup is made of **two archives**, created together by `scripts/backup.sh`:

| Archive                                          | Content                                                                                                 |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `backups/bde-backup-YYYY-MM-DD_HH-MM-SS.tar.gz`  | **The database**: members, events, roles, settings. The logo uploaded from Settings is in it too.       |
| `backups/bde-secrets-YYYY-MM-DD_HH-MM-SS.tar.gz` | **The keys of the `secrets` volume**: the session key and the key that encrypts the platform's secrets. |

> **Back up the `secrets` volume, it is essential.** The platform's secrets (the 42 application's key, the SMTP
> password, webhook addresses) are saved **encrypted** in the database; the key that decrypts them is only in the
> `secrets` volume. If you restore the database on another server without that key, those secrets can no longer be
> read: you have to enter them again. This is intended (a leak of the database alone does not give them away), but it
> means that **the keys archive matters as much as the database one**. Keep both files, but **in two different
> places**: together they give access to everything.
>
> Never run `docker compose down -v`: the `-v` option **deletes the volumes**, so the database AND the keys.

This is done with Docker alone, without Node.js (on Windows, from Git Bash or WSL).

```text
./scripts/backup.sh                 # one backup (two archives)
./scripts/backup.sh --keep 14       # ... keeping only the 14 most recent of each
```

**On Windows**, these scripts are written in `sh`: run them from **Git Bash** (installed with
[Git for Windows](https://git-scm.com/download/win)) or from **WSL** (Ubuntu), with Docker Desktop running.
Neither PowerShell nor the Command Prompt runs them directly.

```text
# Git Bash: right-click in the project folder → "Open Git Bash here", then
./scripts/backup.sh

# PowerShell, without opening Git Bash:
& "C:\Program Files\Git\bin\bash.exe" ./scripts/backup.sh

# WSL (in the project folder, seen from WSL under /mnt/c/...):
wsl ./scripts/backup.sh
```

`restore.sh` is used the same way. On Windows, archives inherit the folder's rights (the "readable by you only"
protection does not apply on an NTFS disk): keep the `backups/` folder somewhere private. Tested with Git Bash and
with WSL (Ubuntu); on macOS and Linux, nothing special.

To schedule it every day at 3 am (on Linux or macOS):

```text
# crontab -e
0 3 * * * cd /path/to/BDE_Network && ./scripts/backup.sh --keep 14 >> backups/backup.log 2>&1
```

**Copy backups off the server** (`scp`, `rsync`, `rclone`…): a backup that stays on the server does not protect it
from the server failing. The database archive holds personal data (members, emails): it is only readable by its
owner, keep it that way. A `.env`, if there is one, is not backed up: it is no longer needed once the platform is
installed (see [Configuration](configuration.md)).

### Automatic copy before an update

When a new version has to change the database (a "migration"), the platform makes **a copy of it by itself, first**,
before applying anything. The copy is kept in `backups/auto/pre-update/` (the folder of the backups, on the server, which `docker compose down -v` does not touch), as `pre-update_<date>_v<version>.sql.gz`.

- **Retention**: the 5 most recent are kept, and any older than 90 days is deleted; the most recent one is never
  deleted. Nothing is made when an update changes nothing in the database, so a simple restart makes no copy.
- **It holds the database only.** The keys of the `secrets` volume do not change in an update. It does **not** replace
  the scheduled backups above, which you copy off the server.
- **If a migration fails**, the platform puts that copy back **by itself**, checks that the database is exactly as it was
  (same migrations, same tables), stays stopped, and its page says so, with the name of the copy. Your data is
  intact; go back to the previous version ([Upgrading](upgrading.md#rolling-back)).
- **To restore one by hand**: `./scripts/restore.sh --pre-update` (the most recent, or name one:
  `./scripts/restore.sh --pre-update pre-update_20261015T101530Z_v1.1.0.sql.gz`). To list them:
  `ls backups/auto/pre-update` (the files belong to the platform: with a rootless Docker, `docker compose run --rm --no-deps --entrypoint ls app -1 /auto-backups/pre-update`).
- **If the copy cannot be made** (a full disk, for example), the update is **not applied** and the page says so. Free
  some space, then `docker compose up -d --force-recreate`. To apply the update without a copy, knowing the risk (run
  `./scripts/backup.sh` first), add `BDE_SKIP_BACKUP=1` to `.env`, run `docker compose up -d`, then remove that line.

### Restoring

On **the same server** (the `secrets` volume is intact):

```text
./scripts/restore.sh backups/bde-backup-2026-10-05_03-00-01.tar.gz
```

On **another server**, or if the `secrets` volume was lost, give the keys archive too:

```text
./scripts/restore.sh backups/bde-backup-2026-10-05_03-00-01.tar.gz --secrets backups/bde-secrets-2026-10-05_03-00-01.tar.gz
```

The restore **replaces all current data** with that of the backup. The script explains it and asks you to type
`RESTAURER` to confirm; any other text cancels without changing anything. Just before, it makes a safety copy of the
current state (`backups/bde-backup-…-avant-restauration.tar.gz`), stops the platform, restores, then starts it again.
If the database restore fails, the database stays exactly as before. (`--yes` removes the question, for a script; use
it knowingly. `--no-start` leaves the platform stopped: it is what going back to an earlier version needs, see
[Rolling back](upgrading.md#rolling-back); `--pre-update` always does.)

**The platform is started again the way it was started**: the published image, or the one built from the folder. The script follows
`COMPOSE_FILE` when it is set (in `.env` or in the environment); otherwise it reads the files that Docker wrote on the container of the
application, running or stopped. When there is nothing to read (after `docker compose down`, or from another copy of the folder), it
**does not guess**: your data is restored, the application stays stopped, and the script gives the command to type for each case (its exit code is
then 3). Type the one you installed the platform with. The published image (the usual case):

```text
docker compose up -d
```

**Or** the one you build from the folder:

```text
docker compose -f docker-compose.yml -f docker-compose.build.yml up --build -d
```

**On a new server**: install Docker, clone the repository, run `docker compose up -d` (no `.env` is needed),
copy both archives into `backups/`, then restore with `--secrets` as above. If you no longer have the keys archive,
your data still comes back and the platform shows a page that asks for the secrets: see
[The `secrets` volume is lost](troubleshooting.md#the-secrets-volume-is-lost).

## A problem?

See [Troubleshooting](troubleshooting.md). For development commands, see the [contributor guide](contributing.md),
and for the reference of every setting, [Configuration](configuration.md).
