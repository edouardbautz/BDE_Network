# shellcheck shell=sh disable=SC2034
# Lu par restore.sh et backup.sh (« . ./scripts/compose-files.sh »), depuis la racine du projet ; ne se lance pas seul.
#
# Avec quels fichiers compose cette plateforme a-t-elle été lancée ? « docker compose » sans rien démarre l'image PUBLIÉE ; une plateforme
# construite avec docker-compose.build.yml ne doit jamais être relancée ainsi (l'image publiée, plus ancienne, refuserait sa base).
#
#   1. COMPOSE_FILE (l'environnement, ou .env) : l'opérateur l'a dit, « docker compose » le suit tout seul.
#   2. sinon, le conteneur de l'application, même arrêté : Docker a inscrit dessus les fichiers qui l'ont créé.
#   3. sinon, on ne sait pas : COMPOSE_KNOWN=0, et l'application n'est pas relancée au hasard.
#
# Seul le conteneur de l'application compte : celui de la base est le même dans les deux cas, et restore.sh peut l'avoir créé lui-même.
# Résultat : COMPOSE_KNOWN (0 ou 1) et COMPOSE_START (la commande qui lance cette plateforme) ; COMPOSE_FILE est exporté dans le cas 2.

COMPOSE_PUBLISHED="docker compose up -d"
COMPOSE_BUILT="docker compose -f docker-compose.yml -f docker-compose.build.yml up --build -d"
COMPOSE_KNOWN=0
COMPOSE_START=""

# Les fichiers inscrits sur le conteneur sont-ils ceux de ce dossier, et toujours là ? $1 : le dossier, $2 : les fichiers (séparés par « , »).
compose_use_files() {
  # Un autre dossier du même nom (une autre copie du projet), ou un chemin d'un autre système (Windows et WSL) : on ne sait pas.
  [ -n "$1" ] && [ -n "$2" ] || return 1
  [ "$(cd "$1" 2>/dev/null && pwd -P)" = "$(pwd -P)" ] || return 1
  compose_args=""
  compose_build=""
  compose_plain=1
  compose_rest="$2,"
  while [ -n "$compose_rest" ]; do
    compose_file="${compose_rest%%,*}"
    compose_rest="${compose_rest#*,}"
    [ -f "$compose_file" ] || return 1
    # Un fichier de ce dossier s'écrit par son seul nom (les chemins de Docker sous Windows ont des « \ »).
    compose_name="${compose_file##*[/\\]}"
    if [ "$compose_file" = "$1/$compose_name" ] || [ "$compose_file" = "$1\\$compose_name" ]; then
      compose_file="$compose_name"
    fi
    case "$compose_file" in
      docker-compose.yml | docker-compose.override.yml) ;; # ceux que « docker compose » lit sans qu'on les nomme
      docker-compose.build.yml)
        compose_plain=0
        compose_build=" --build"
        ;;
      *) compose_plain=0 ;;
    esac
    case "$compose_file" in
      *[!A-Za-z0-9._/-]*) compose_args="$compose_args -f '$compose_file'" ;;
      *) compose_args="$compose_args -f $compose_file" ;;
    esac
  done
  if [ "$compose_plain" -eq 1 ]; then
    COMPOSE_START="$COMPOSE_PUBLISHED"
  else
    COMPOSE_START="docker compose$compose_args up$compose_build -d"
  fi
  # Le séparateur de Docker sur le conteneur est « , » : le garder évite « : » (les lecteurs de Windows) et « ; ».
  export COMPOSE_FILE="$2"
  export COMPOSE_PATH_SEPARATOR=","
}

if [ -n "${COMPOSE_FILE:-}" ] || grep -Eq "^[[:space:]]*(export[[:space:]]+)?COMPOSE_FILE[[:space:]]*=[[:space:]]*[\"']?[^[:space:]\"'#]" .env 2>/dev/null; then
  COMPOSE_KNOWN=1
  COMPOSE_START="$COMPOSE_PUBLISHED"
  case "${COMPOSE_FILE:-$(grep -E '^[[:space:]]*(export[[:space:]]+)?COMPOSE_FILE' .env)}" in
    *docker-compose.build.yml*) COMPOSE_START="docker compose up --build -d" ;;
  esac
else
  for compose_id in $(docker compose ps -a -q app 2>/dev/null || true); do
    compose_labels="$(docker inspect --format '{{index .Config.Labels "com.docker.compose.oneoff"}}
{{index .Config.Labels "com.docker.compose.project.working_dir"}}
{{index .Config.Labels "com.docker.compose.project.config_files"}}' "$compose_id" 2>/dev/null || true)"
    # Un conteneur éphémère (« docker compose run ») ne dit rien de la plateforme.
    [ "$(printf '%s\n' "$compose_labels" | sed -n 1p)" = "True" ] && continue
    if compose_use_files "$(printf '%s\n' "$compose_labels" | sed -n 2p)" "$(printf '%s\n' "$compose_labels" | sed -n 3p)"; then
      COMPOSE_KNOWN=1
    fi
    break
  done
fi

# Les deux façons de lancer la plateforme, quand on ne peut pas savoir laquelle est la bonne.
compose_choices() {
  echo "  • image publiée (l'installation normale) :"
  echo "      $COMPOSE_PUBLISHED"
  echo "  • image construite depuis ce dossier (docker-compose.build.yml) :"
  echo "      $COMPOSE_BUILT"
}
