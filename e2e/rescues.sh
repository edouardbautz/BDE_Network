#!/bin/sh
# The rescues of the guides, done as they are written: the lines to add to .env and the commands are READ in docs/fr, and what they promise
# must happen. The real docker-compose.yml, the real scripts and the real image, in a folder and a Docker project of their own.
#
#   ./e2e/rescues.sh <image>          (default: bde-network)
#
# Needs Docker and curl. Everything it creates is named `bderescue-*` and removed at the end, whatever happens.
set -eu

export MSYS_NO_PATHCONV=1
IMAGE="${1:-bde-network}"
PORT="${BDERESCUE_PORT:-3110}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GUIDE="$ROOT/docs/fr/troubleshooting.md"
DIR="$(mktemp -d)"

ok() { echo "✓ $*"; }
fail() {
  echo "✗ $*" >&2
  docker compose logs --tail 40 app 2>&1 | tail -40 >&2 || true
  exit 1
}
as_root() { docker run --rm -v "$DIR:/dir" --entrypoint sh --user root "$IMAGE" -c "$1"; }
cleanup() {
  cd "$DIR" 2>/dev/null && docker compose down -v --remove-orphans >/dev/null 2>&1 || true
  as_root 'rm -rf /dir/backups' >/dev/null 2>&1 || true
  cd "$ROOT" && rm -rf "$DIR"
}
trap cleanup EXIT INT TERM

cp "$ROOT/docker-compose.yml" "$DIR/"
cp -R "$ROOT/scripts" "$DIR/scripts"
mkdir "$DIR/backups"
sed 's/votre-login-42/mistyped/' "$ROOT/bde.config.yml" >"$DIR/filled.yml"
chmod 644 "$DIR/filled.yml"
printf 'services:\n  app:\n    image: %s\n    volumes: ["./filled.yml:/app/bde.config.yml:ro"]\n' "$IMAGE" >"$DIR/image.yml"
cat >"$DIR/base.env" <<ENV
COMPOSE_PROJECT_NAME=bderescue
COMPOSE_FILE=docker-compose.yml:image.yml
COMPOSE_PATH_SEPARATOR=:
APP_PORT=$PORT
ENV
cd "$DIR"

health() { curl -s -m 5 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/health" 2>/dev/null || true; }
answers() {
  i=0
  until [ "$(health)" = 200 ]; do
    i=$((i + 1))
    [ "$i" -lt 90 ] || fail "$1: the platform does not answer"
    sleep 1
  done
}
sql() { docker compose exec -T postgres psql -U bde -d bde_network -tA -c "$1"; }
settings() { sql "SELECT $1 FROM \"PlatformSettings\""; }

# Does what a section of the guide says: its lines in .env (with the values of this BDE), its command, then the lines taken out again.
rescue() { # <heading of the section> <sed that puts the values of this BDE>
  awk -v title="### $1" '$0 == title {on = 1; next} on && /^##/ {exit} on' "$GUIDE" >section
  sed -n 's/^ *\([A-Z][A-Z0-9_]*=.*\)$/\1/p' section | sed "$2" >lines
  grep BDE_REIMPORT lines >/dev/null || fail "« $1 »: no line for .env in the guide"
  command="$(grep -o 'Lancez `[^`]*`' section | head -1 | sed 's/Lancez `\(.*\)`/\1/')"
  [ -n "$command" ] || fail "« $1 »: no command in the guide"
  cat base.env lines >.env
  sh -c "$command" >/dev/null 2>&1 || fail "« $command » failed"
  answers "$1"
}
lines_taken_out() {
  cp base.env .env
  sh -c "$command" >/dev/null 2>&1
  answers "without the lines"
}

{ cat base.env; printf 'APP_URL=http://localhost:9\nFORTYTWO_CLIENT_ID=rescue-uid\nFORTYTWO_CLIENT_SECRET=expired\n'; } >.env
docker compose up -d >/dev/null 2>&1
answers "a first start"
name="$(settings "config->'bde'->>'name'")"
sql "INSERT INTO \"User\" (id, login, \"fullName\", email, campus, status, \"updatedAt\") VALUES ('u1', 'realowner', 'Real Owner', 'real@example.invalid', 'Paris', 'PENDING', now())" >/dev/null

rescue 'Je me connecte mais je suis « en attente » alors que je devrais être propriétaire' 's/votre-login-42/realowner/'
[ "$(sql "SELECT status FROM \"User\" WHERE login = 'realowner'")" = OWNER ] || fail "the owner that was added is still « $(sql "SELECT status FROM \"User\" WHERE login = 'realowner'") »"
lines_taken_out
[ "$(sql "SELECT status FROM \"User\" WHERE login = 'realowner'")" = OWNER ] || fail "the owner is lost once the lines are out"
[ "$(settings "config->'bde'->>'name'")" = "$name" ] && [ "$(settings "environment->>'APP_URL'")" = 'http://localhost:9' ] || fail "another setting changed"
ok "the only owner was mistyped"

rescue 'La connexion avec 42 échoue (invalid_grant, redirection URI, adresse 0.0.0.0)' "s#localhost:3000#localhost:$PORT#"
docker compose logs app | grep 'Adresse du site' >/dev/null || fail "the log does not confirm the address, as the guide says"
lines_taken_out
[ "$(settings "environment->>'APP_URL'")" = "http://localhost:$PORT" ] || fail "the address did not change"
ok "a wrong public address"

before="$(settings secrets)"
rescue '« Connexion avec 42 momentanément impossible » sur la page de connexion' 's/la-nouvelle-clé/renewed-key/'
docker compose logs app | grep 'reprises dans les réglages : FORTYTWO_CLIENT_SECRET' >/dev/null || fail "the log does not confirm the key, as the guide says"
[ "$(settings secrets)" != "$before" ] || fail "the key did not change"
lines_taken_out
ok "a key of 42 that expired"

# the folder of the backups: what the table of the guide says for each case
folder_step() { grep -F "$1" "$ROOT/docs/fr/backups.md" | grep -o '`docker compose up[^`]*`' | head -1 | tr -d '`'; }
usable() { docker compose exec -T app sh -c 'touch /auto-backups/.check && rm /auto-backups/.check' >/dev/null 2>&1; }
as_root 'rm -rf /dir/backups/auto'
! usable || fail "the folder is still there"
sh -c "$(folder_step "| le dossier **n'existe pas**")" >/dev/null 2>&1
answers "the folder of the backups"
usable || fail "a deleted folder of the backups: still unusable after what the guide says"
docker compose stop app >/dev/null 2>&1
as_root 'rm -rf /dir/backups/auto && echo x >/dir/backups/auto && rm /dir/backups/auto'
sh -c "$(folder_step '| **ce n'"'"'est pas un dossier**')" >/dev/null 2>&1
answers "the folder of the backups"
usable || fail "a file in the place of the folder of the backups: still unusable after what the guide says"
ok "the folder of the backups"

# a nightly backup named by its path: the message gives the command that works
i=0
until name="$(docker compose exec -T app sh -c 'ls /auto-backups' | grep '^bde-auto-.*\.tar\.gz$' | head -1)" && [ -n "$name" ]; do
  i=$((i + 1))
  [ "$i" -lt 120 ] || fail "no automatic backup"
  sleep 1
done
# (root, and the machines of GitHub, whose user has the number of the platform's, may read it: scripts/restore.test.ts holds the message there)
if [ ! -r "backups/auto/$name" ]; then
  ! sh ./scripts/restore.sh "backups/auto/$name" --yes >out 2>&1 || fail "a file of the platform was read by somebody else"
  command="$(sed -n 's/^  \(\.\/scripts\/restore\.sh .*\)$/\1/p' out)"
  [ -n "$command" ] || fail "restore.sh does not say what to run: $(cat out)"
  sh -c "sh $command --yes" >out 2>&1 || fail "« $command » failed: $(tail -3 out)"
  answers "the restore"
  ok "a nightly backup given by its path"
else
  echo "- a nightly backup given by its path: not played, this user may read it"
fi

echo ""
echo "Every rescue of the guides was done as it is written, and works."
