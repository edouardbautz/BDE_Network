#!/bin/sh
# The pages of a platform that does not start, followed to the letter: each situation is provoked for real, the commands are READ on the
# page and run in the order it gives them, and the platform must come back with its data. The real docker-compose.yml, the real scripts,
# the real image, in a clone of a throwaway repository that has two releases.
#
#   ./e2e/recovery.sh <image> [updates|damage]          (default: bde-network, and both parts; the CI plays them at the same time)
#
# Needs Docker, git and curl. Everything it creates is named `bderec*` or is the image of a release that does not exist (9.9.x), and is removed
# at the end, whatever happens. Run it after touching docker/, scripts/restore.sh or the texts of docker/startup-problems.mjs.
set -eu

export MSYS_NO_PATHCONV=1
IMAGE="${1:-bde-network}"
PART="${2:-all}"
case "$PART" in all | updates | damage) ;; *) echo "unknown part: $PART" >&2; exit 2 ;; esac
PORT="${BDEREC_PORT:-3109}"
RELEASES=ghcr.io/edouardbautz/bde_network
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$(mktemp -d)"
SITE="$DIR/bderec"

ok() { echo "✓ $*"; }
fail() {
  echo "✗ $*" >&2
  docker compose logs --tail 30 app postgres 2>&1 | tail -60 >&2 || true
  exit 1
}
cleanup() {
  cd "$SITE" 2>/dev/null && docker compose down -v --remove-orphans >/dev/null 2>&1 || true
  # the backups belong to the user of the application
  docker run --rm -v "$DIR:/dir" --entrypoint rm --user root "$IMAGE" -rf /dir/bderec/backups >/dev/null 2>&1 || true
  cd "$ROOT"
  for version in 9.9.4 9.9.5 9.9.6 9.9.7 9.9.8; do docker image rm "$RELEASES:$version" >/dev/null 2>&1 || true; done
  rm -rf "$DIR"
}
trap cleanup EXIT INT TERM

# ---- the releases ---------------------------------------------------------------------------------------------------------------------
# 9.9.4  its update fails, and the copy cannot be put back by itself
# 9.9.5  the image of an older stack    9.9.6  the platform that runs    9.9.7  its update fails    9.9.8  its update works
release() { # <version> <lines of Dockerfile>
  {
    echo "FROM $IMAGE"
    echo 'USER root'
    echo "RUN echo $1 >/opt/start/version && echo 9.9.6 >/opt/start/previous-version"
    echo "$2"
    echo 'USER nextjs'
  } | docker build -q -t "$RELEASES:$1" - >/dev/null
}
migration() { echo "RUN mkdir /app/prisma/migrations/$1 && echo '$2' >/app/prisma/migrations/$1/migration.sql"; }
release 9.9.5 "RUN sed -i 's/STACK_VERSION = [0-9]*/STACK_VERSION = 1/' /opt/start/safe-update.mjs"
release 9.9.6 ''
release 9.9.4 "$(migration 20990101000000_fails 'CREATE TABLE half (x int); SELECT 1/0;')
RUN sed -i 's/async restore(/async restore() { throw new Error(\"refused\"); }, async unused(/' /opt/start/database-tools.mjs"
release 9.9.7 "$(migration 20990101000000_fails 'CREATE TABLE half (x int); SELECT 1/0;')"
release 9.9.8 "$(migration 20990101000000_works 'CREATE TABLE whole (x int);')"

mkdir "$DIR/work"
cp -R "$ROOT/docker-compose.yml" "$ROOT/scripts" "$DIR/work/"
mkdir "$DIR/work/backups"
echo keep >"$DIR/work/backups/.gitkeep"
printf 'backups/*\n!backups/.gitkeep\n.env\n*.txt\n' >"$DIR/work/.gitignore"
cd "$DIR/work"
git init -q -b main .
git config user.name e2e
git config user.email e2e@example.invalid
git config core.autocrlf false
published() { # <version>: what `git pull` brings
  sed "s/BDE_VERSION:-[0-9.]*}/BDE_VERSION:-$1}/" docker-compose.yml >"$DIR/compose" && cat "$DIR/compose" >docker-compose.yml
  git add -A
  git commit -q --allow-empty -m "release $1"
  git tag "v$1" 2>/dev/null || true
}
published 9.9.6
# without tags, like a clone made before the release was tagged: the page says to fetch them
git clone -q --no-tags "file://$DIR/work" "$SITE"
cd "$SITE"

# ---- what the operator sees and does --------------------------------------------------------------------------------------------------
health() { curl -s -m 5 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/health" 2>/dev/null || true; }
page() { curl -s -m 5 "http://127.0.0.1:$PORT/?lang=fr" | sed "s/&#39;/'/g"; }
title() { page | sed -n 's/.*<h1>\(.*\)<\/h1>.*/\1/p'; }
answers() { # [seconds]
  i=0
  while [ "$i" -lt "${1:-60}" ]; do
    [ "$(health)" = 200 ] && return 0
    i=$((i + 1))
    sleep 1
  done
  return 1
}
shows() { # <title>
  i=0
  while [ "$i" -lt 60 ]; do
    [ "$(title)" = "$1" ] && return 0
    i=$((i + 1))
    sleep 1
  done
  fail "expected « $1 », the page says « $(title) », health $(health)"
}
sql() { docker compose exec -T postgres psql -U bde -d bde_network -tA -c "$1"; }
settings_in_env() { printf 'APP_PORT=%s\n' "$PORT" >.env; }
without_line() { grep -v "^$1=" .env >"$DIR/env" || true; cat "$DIR/env" >.env; }
make_room() { :; } # what `docker image prune -a` does for the situation; the command itself would empty the machine this runs on

# Reads the commands of the page, in its order, and runs each. Stops when the platform answers.
follow() { # <what>
  page | sed 's/<li>/\
<li>/g' | grep '^<li>' | sed 's/<\/ol>.*//' >"$DIR/steps"
  [ -s "$DIR/steps" ] || fail "$1: no step on the page"
  while IFS= read -r step <&3; do
    case "$step" in
      *'<code>.env</code>'*'<code>BDE_VERSION</code>'*) without_line BDE_VERSION ;;
      *'<code>.env</code>'*'<code>BDE_SKIP_BACKUP</code>'*) without_line BDE_SKIP_BACKUP ;;
    esac
    printf '%s\n' "$step" | sed 's/<code>/\
<code>/g' | sed -n 's/^<code>\([^<]*\)<\/code>.*/\1/p' | sed 's/&gt;/>/g' >"$DIR/commands"
    while IFS= read -r command <&4; do
      case "$command" in
        'docker image prune -a') make_room ;;
        'docker compose pull') echo "    $command (not run: the releases of this test are nowhere to download)" ;;
        ./scripts/*.sh* | docker\ compose\ * | git\ *)
          echo "    $command"
          run="$command"
          case "$command" in ./scripts/restore.sh*) run="$command --yes" ;; esac
          sh -c "$run" </dev/null >"$DIR/out" 2>&1 || {
            tail -5 "$DIR/out" >&2
            fail "$1: « $command » failed"
          }
          case "$command" in
            *--no-start | *--pre-update) ;;
            'docker compose up'* | ./scripts/restore.sh*) if answers 25; then ok "$1"; return 0; fi ;;
          esac
          ;;
      esac
    done 4<"$DIR/commands"
  done 3<"$DIR/steps"
  fail "$1: every step was followed, and the page says « $(title) »"
}
data_is_there() { [ "$(sql "SELECT count(*) FROM \"Role\" WHERE name = '$1'")" = 1 ] || fail "the data ($1) is not there"; }
role() { sql "INSERT INTO \"Role\" (id, name, permissions, \"allPermissions\", \"isDefault\", \"updatedAt\") VALUES ('$1', '$1', ARRAY[]::text[], false, false, now())" >/dev/null; }
runs() { [ "$(docker compose exec -T app cat /opt/start/version)" = "$1" ] || fail "the version that runs is not $1"; }
get() { # <version>: what `git pull` brings once that release is out
  (cd "$DIR/work" && published "$1")
  git switch -q main
  git pull -q --no-tags
}
update_to() { get "$1" && docker compose up -d >/dev/null 2>&1; }

# ---- 0. a platform like any other -----------------------------------------------------------------------------------------------------
sed 's/votre-login-42/rec-owner/' "$ROOT/bde.config.yml" >"$DIR/filled.yml"
chmod 644 "$DIR/filled.yml"
printf 'services:\n  app:\n    volumes: ["%s:/app/bde.config.yml:ro"]\n' "$DIR/filled.yml" >"$DIR/first.yml"
settings_in_env
printf 'APP_URL=http://localhost:%s\nFORTYTWO_CLIENT_ID=rec-uid\nFORTYTWO_CLIENT_SECRET=rec-secret-value\n' "$PORT" >>.env
docker compose -f docker-compose.yml -f "$DIR/first.yml" up -d >/dev/null 2>&1
answers 90 || fail "the platform is not installed"
settings_in_env
docker compose up -d >/dev/null 2>&1
answers || fail "the platform does not start"
role before-the-backup
# the parts that go back to it wait for the nightly backup
if [ "$PART" != updates ]; then
  i=0
  until docker compose exec -T app sh -c 'ls /auto-backups' | grep -q '^bde-auto-.*\.tar\.gz$'; do
    i=$((i + 1))
    [ "$i" -lt 120 ] || fail "no automatic backup"
    sleep 1
  done
fi
role after-the-backup
ok "a platform is installed"

if [ "$PART" != damage ]; then

# ---- 1. the database is stopped -------------------------------------------------------------------------------------------------------
docker compose stop postgres >/dev/null 2>&1
docker compose restart app >/dev/null 2>&1
shows 'La base de données ne répond pas'
follow "a database that was stopped"
data_is_there after-the-backup

# ---- 2. the copy before an update cannot be made, then there is room again --------------------------------------------------------------
# a file where the folder of the copies goes: it is refused, like on a full disk
docker compose exec -T app sh -c 'rm -rf /auto-backups/pre-update; echo x >/auto-backups/pre-update'
make_room() { docker compose exec -T app rm -f /auto-backups/pre-update; }
update_to 9.9.8
shows 'La copie de sécurité avant mise à jour a échoué'
follow "a copy that could not be made"
runs 9.9.8
data_is_there after-the-backup
make_room() { :; }

# ---- 3. an older version is started on that database, on purpose ------------------------------------------------------------------------
git fetch -q --tags
git checkout -q v9.9.6
docker compose up -d >/dev/null 2>&1
shows 'La base de données est plus récente que cette version'
# the first steps of that page are for other causes: the one of who went back on purpose is run here
page | grep -F '<code>./scripts/restore.sh --pre-update</code>), puis relancez : <code>docker compose up -d</code>' >/dev/null ||
  fail "the page does not say to start again after the restore"
sh ./scripts/restore.sh --pre-update --yes >"$DIR/out" 2>&1 || fail "restore.sh --pre-update"
docker compose up -d >/dev/null 2>&1
answers || fail "the previous version does not start on the copy"
runs 9.9.6
data_is_there after-the-backup
ok "a version that was left on purpose"

# ---- 4. an update fails: its page leads back to the version before, with everything -------------------------------------------------------
git tag -d v9.9.6 >/dev/null
update_to 9.9.7
shows 'La mise à jour a échoué : votre base a été remise comme avant'
follow "an update that fails"
runs 9.9.6
data_is_there after-the-backup
grep P3018 erreur.txt >/dev/null || fail "erreur.txt does not hold the error"

# ---- 4b. the same, and the copy cannot be put back automatically ---------------------------------------------------------------------------
update_to 9.9.4
shows "La mise à jour a échoué et la base n'a pas pu être remise comme avant"
follow "an update that fails, and cannot be undone by itself"
runs 9.9.6
data_is_there after-the-backup

fi
if [ "$PART" != updates ]; then

# ---- 5. an update cut in the middle (its copy was made): the copy is put back, and the update ends --------------------------------------------
update_to 9.9.7
shows 'La mise à jour a échoué : votre base a été remise comme avant'
unfinished() { sql "INSERT INTO _prisma_migrations (id, checksum, migration_name, started_at) VALUES ('cut', 'x', '20990101000000_works', now())" >/dev/null; }
unfinished
update_to 9.9.8
shows 'Une mise à jour précédente de la base est restée inachevée'
follow "an update that was cut short"
runs 9.9.8
data_is_there after-the-backup

# ---- 6. the same with no copy of its own: an older copy is not proposed, it would take the data back months ---------------------------------
docker compose exec -T app sh -c 'cd /auto-backups/pre-update && for f in *; do mv "$f" "pre-update_20260101T000000Z_v${f##*_v}"; done'
sql "DELETE FROM _prisma_migrations WHERE migration_name = '20990101000000_works'" >/dev/null
unfinished
echo 'BDE_SKIP_BACKUP=1' >>.env
docker compose up -d >/dev/null 2>&1
shows 'Une mise à jour précédente de la base est restée inachevée'
! page | grep 'pre-update' >/dev/null || fail "the page proposes the copy of another update"
follow "an update that was cut short, without a copy"
runs 9.9.6
data_is_there before-the-backup
! grep SKIP .env >/dev/null || fail "the page did not say to remove BDE_SKIP_BACKUP"

# ---- 7. an old image held back by a line of .env ----------------------------------------------------------------------------------------
echo 'BDE_VERSION=9.9.5' >>.env
docker compose up -d >/dev/null 2>&1
shows "L'image est plus ancienne que docker-compose.yml"
follow "an old image held back by .env"
runs 9.9.6

# ---- 8. the settings are damaged, then the password of the database is empty --------------------------------------------------------------
sql "UPDATE \"PlatformSettings\" SET config = '{}'" >/dev/null
docker compose restart app >/dev/null 2>&1
shows 'Les réglages enregistrés sont abîmés'
follow "settings that were damaged"
docker compose exec -T app sh -c ': >/secrets/postgres_password'
docker compose restart app >/dev/null 2>&1
shows "L'adresse de la base de données est invalide"
follow "an address of the database that cannot be made"
data_is_there before-the-backup

fi

echo ""
echo "Every page was followed as it is written, and the platform came back."
