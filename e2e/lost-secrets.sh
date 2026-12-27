#!/bin/sh
# The `secrets` volume of a platform is lost, and what the page says to do is done, word for word: the platform must come back with its
# data. The real docker-compose.yml, the real scripts and the real image, in a folder and a Docker project of their own.
#
#   ./e2e/lost-secrets.sh <image>          (default: bde-network)
#
# Needs Docker and curl. Everything it creates is named `bdelost-*` and removed at the end, whatever happens. The CI runs it after building the
# image; run it by hand after touching docker-compose.yml (the services `secrets` and `postgres`), docker/ or scripts/restore.sh.
set -eu

export MSYS_NO_PATHCONV=1
IMAGE="${1:-bde-network}"
PORT="${BDELOST_PORT:-3108}"
PROJECT=bdelost
CLIENT_SECRET=bdelost-42-secret-value
PASSPHRASE='a passphrase of the owner'
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$(mktemp -d)"

ok() { echo "✓ $*"; }
fail() {
  echo "✗ $*" >&2
  docker compose logs --tail 40 app postgres 2>&1 | tail -80 >&2 || true
  exit 1
}
cleanup() {
  cd "$DIR" 2>/dev/null && docker compose down -v --remove-orphans >/dev/null 2>&1 || true
  # the backups belong to the user of the application
  docker run --rm -v "$DIR:/dir" --entrypoint rm --user root "$IMAGE" -rf /dir/backups >/dev/null 2>&1 || true
  cd "$ROOT" && rm -rf "$DIR"
}

cp "$ROOT/docker-compose.yml" "$DIR/"
cp -R "$ROOT/scripts" "$DIR/scripts"
mkdir "$DIR/backups" # as in a clone: made by Docker, it would belong to root and scripts/backup.sh could not write in it
sed 's/votre-login-42/lost-owner/' "$ROOT/bde.config.yml" >"$DIR/filled.yml"
chmod 644 "$DIR/filled.yml"
cat >"$DIR/image.yml" <<YML
services:
  app:
    image: $IMAGE
    volumes:
      - ./filled.yml:/app/bde.config.yml:ro
YML
cat >"$DIR/base.env" <<ENV
COMPOSE_PROJECT_NAME=$PROJECT
COMPOSE_FILE=docker-compose.yml:image.yml
COMPOSE_PATH_SEPARATOR=:
APP_PORT=$PORT
APP_URL=http://localhost:$PORT
ENV
cd "$DIR"
cp base.env .env
trap cleanup EXIT INT TERM
docker compose down -v --remove-orphans >/dev/null 2>&1 || true

start() { docker compose up -d "$@" >"$DIR/up.log" 2>&1 || { cat "$DIR/up.log" >&2; fail "docker compose up -d $*"; }; }
page() { curl -s -H "Accept-Language: ${1:-fr}" "http://127.0.0.1:$PORT/" | sed "s/&#39;/'/g"; }
sql() { docker compose exec -T postgres psql -U bde -d bde_network -tA -c "$1"; }
stored() { docker compose exec -T app cat "/secrets/$1"; }

# The platform must answer, and the reason is given when it shows a page instead.
answers() { # <what>
  i=0
  while [ "$i" -lt 90 ]; do
    code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/health" 2>/dev/null || true)"
    [ "$code" = 200 ] && { ok "$1"; return 0; }
    i=$((i + 1))
    sleep 1
  done
  fail "$1: the page says « $(page | sed -n 's/.*<h1>\(.*\)<\/h1>.*/\1/p') »"
}
# The platform must show the page that has this title, in French.
shows() { # <title> <what>
  i=0
  title=
  while [ "$i" -lt 60 ]; do
    title="$(page | sed -n 's/.*<h1>\(.*\)<\/h1>.*/\1/p')"
    [ "$title" = "$1" ] && { ok "$2"; return 0; }
    i=$((i + 1))
    sleep 1
  done
  fail "$2: expected « $1 », the page says « $title »"
}
page_gives() { page "$1" | grep -F "$2" >/dev/null || fail "the page ($1) does not give: $2"; }
data_is_there() { [ "$(sql "SELECT count(*) FROM \"Role\" WHERE name = '$1'")" = 1 ] || fail "the data ($1) is not there"; ok "the data is there ($1)"; }
role() { sql "INSERT INTO \"Role\" (id, name, permissions, \"allPermissions\", \"isDefault\", \"updatedAt\") VALUES ('$1', '$1', ARRAY[]::text[], false, false, now())" >/dev/null; }

lose_secrets() { # <stop command...>: `down`, or `kill` for a server that was cut
  docker compose "$@" >/dev/null 2>&1
  docker compose rm -sf >/dev/null 2>&1
  docker volume rm "${PROJECT}_secrets" >/dev/null
}

# What the page of the missing codes asks for, in its order.
follow_the_page() {
  page_gives fr 'FORTYTWO_CLIENT_SECRET'
  page_gives fr 'BDE_REIMPORT=settings'
  page_gives en 'BDE_REIMPORT=settings'
  page_gives fr 'docker compose up -d'
  ! page | grep "$CLIENT_SECRET" >/dev/null || fail "a secret is on the page"
  printf 'FORTYTWO_CLIENT_SECRET=%s\nBDE_REIMPORT=settings\n' "$CLIENT_SECRET" >>.env
  start
  answers "the platform is back once the lines of the page are in .env"
  cp base.env .env
  start
  answers "it still starts once those lines are removed"
  ! docker compose logs app | grep -q 'ne peuvent pas être déchiffrés' || fail "the settings are still sealed with the lost key"
}

# ---- 1. a platform like any other: a password nobody chose, the settings in the database, nothing secret in .env ------------------------
printf 'FORTYTWO_CLIENT_ID=lost-uid\nFORTYTWO_CLIENT_SECRET=%s\n' "$CLIENT_SECRET" >>.env
start
answers "a platform is installed"
cp base.env .env
start
answers "it runs without any secret in .env"
role before-the-backup
FIRST_KEY="$(stored settings_key)"
FIRST_SESSION="$(stored auth_secret)"
FIRST_PASSWORD="$(stored postgres_password)"

# The platform makes its backup of the day by itself about a minute after it started.
i=0
while [ "$i" -lt 180 ]; do
  ARCHIVE="$(docker compose exec -T app sh -c 'ls /auto-backups | grep "^bde-auto-.*\.tar\.gz$" | tail -n 1' || true)"
  [ -n "$ARCHIVE" ] && break
  i=$((i + 1))
  sleep 1
done
[ -n "$ARCHIVE" ] || fail "no automatic backup after three minutes"
ok "the platform made its backup ($ARCHIVE)"
# The file an owner downloads: the same archive with the keys, encrypted by a passphrase (src/lib/backups/download.ts).
docker compose exec -T -e PASSPHRASE="$PASSPHRASE" -e ARCHIVE="$ARCHIVE" app sh -c '
  set -e
  d=$(mktemp -d); cd "$d"
  tar -xzf "/auto-backups/$ARCHIVE"
  tar -cf secrets.tar -C /secrets auth_secret settings_key
  node -e "
    const fs = require(\"fs\"), m = JSON.parse(fs.readFileSync(\"manifest.json\", \"utf8\")), b = fs.readFileSync(\"secrets.tar\");
    m.secrets = true;
    m.files[\"secrets.tar\"] = { bytes: b.length, sha256: require(\"crypto\").createHash(\"sha256\").update(b).digest(\"hex\") };
    fs.writeFileSync(\"manifest.json\", JSON.stringify(m));"
  tar -czf - * | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -salt -pass env:PASSPHRASE
  cd /; rm -rf "$d"' >"$DIR/$ARCHIVE.enc"
role after-the-backup

# ---- 2. the volume is lost: the page, followed word for word, and nothing done since the backup is lost ---------------------------------
lose_secrets down
start
shows 'Des codes de la plateforme sont à redonner' "the database opens by itself, and the page asks for what only the BDE has"
[ "$(stored postgres_password)" != "$FIRST_PASSWORD" ] || fail "the password is the old one: the volume was not lost"
follow_the_page
data_is_there after-the-backup
! docker compose logs postgres | grep -qF "$(stored postgres_password)" || fail "the password is in the log of the database"

# ---- 3. lost again on a server that was cut, and the downloaded file: nothing to type ---------------------------------------------------
lose_secrets kill
BDE_BACKUP_PASSPHRASE="$PASSPHRASE" sh ./scripts/restore.sh "$ARCHIVE.enc" --yes >"$DIR/restore.log" 2>&1 || { cat "$DIR/restore.log" >&2; fail "restore.sh with the downloaded file"; }
answers "the downloaded file brings everything back, with nothing to type"
[ "$(stored settings_key)" = "$FIRST_KEY" ] && [ "$(stored auth_secret)" = "$FIRST_SESSION" ] || fail "the keys are not those of the file"
data_is_there before-the-backup

# ---- 4. lost again, and a nightly backup, which holds no key: the same page, the same way out ------------------------------------------
lose_secrets down
sh ./scripts/restore.sh --auto "$ARCHIVE" --yes >"$DIR/restore.log" 2>&1 || { cat "$DIR/restore.log" >&2; fail "restore.sh --auto"; }
shows 'Des codes de la plateforme sont à redonner' "a nightly backup is restored, and the page asks for the codes it does not hold"
follow_the_page
data_is_there before-the-backup

# ---- 5. a password written in .env afterwards changes nothing, and the page of the refused database is right --------------------------
echo 'POSTGRES_PASSWORD=something-typed-later' >>.env
start --force-recreate
answers "a password typed in .env afterwards does not lock the platform out"
cp base.env .env
echo 'POSTGRES_USER=somebody' >>.env
start --force-recreate
shows 'La base de données refuse la connexion' "another user name in .env is explained"
page_gives fr 'docker compose up -d --force-recreate'
page_gives fr 'POSTGRES_USER'
cp base.env .env
start --force-recreate
answers "the steps of that page bring the platform back"
data_is_there before-the-backup

echo ""
echo "A platform that lost its secrets volume comes back by doing what its page says."
