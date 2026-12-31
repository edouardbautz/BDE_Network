#!/bin/sh
# Restaure une sauvegarde faite par scripts/backup.sh (la base de données, et les clés si vous les donnez).
#
# Ne demande que Docker (avec « docker compose ») et les outils Unix habituels :
# pas besoin de Node.js sur le serveur. Sous Windows, lancez-le depuis Git Bash ou WSL.
#
# Usage : ./scripts/restore.sh backups/bde-backup-AAAA-MM-JJ_HH-MM-SS.tar.gz [--secrets backups/bde-secrets-....tar.gz] [--yes]
#         ./scripts/restore.sh --auto [bde-auto-AAAA-MM-JJ_HH-MM-SSZ.tar.gz] [--yes]
#         ./scripts/restore.sh bde-auto-....tar.gz.enc                         (fichier téléchargé depuis Réglages : phrase de passe demandée)
#         ./scripts/restore.sh --pre-update [pre-update_AAAAMMJJTHHMMSSZ_vX.Y.Z.sql.gz] [--yes]
#         ./scripts/restore.sh backups/bde-backup-....tar.gz --no-start        (pour revenir à une version précédente)
#   --auto     restaure une des sauvegardes que la plateforme fait TOUTE SEULE chaque nuit (dossier backups/auto de l'hôte,
#              ou BDE_BACKUP_DIR), la plus récente si vous n'en nommez pas. Elle contient la base et le logo, PAS les clés (elles ne
#              restent jamais en clair sur le serveur). Sur le serveur d'origine, les clés du volume « secrets » sont conservées ;
#              sur un serveur neuf, la plateforme demande de redonner les secrets (clé 42, SMTP, webhooks), et chacun se reconnecte.
#   fichier .enc  une sauvegarde téléchargée depuis la page Réglages est chiffrée avec une phrase de passe que le propriétaire a
#              choisie. Elle est demandée ici (ou lue dans la variable BDE_BACKUP_PASSPHRASE). Ce fichier contient aussi les clés
#              de la plateforme (chiffrées par la phrase de passe) : c'est lui qui restaure TOUT sur un serveur neuf, sans rien
#              ressaisir. Perdue, la phrase de passe ne se retrouve pas : le fichier est alors inutilisable.
#   --pre-update  restaure la copie que la plateforme a faite TOUTE SEULE avant d'appliquer une mise à jour de la
#              base (dossier backups/auto/pre-update ; la plus récente si vous n'en nommez pas). Elle ne contient que la
#              base : les clés du volume « secrets » n'ont pas changé.
#   --secrets  l'archive des clés (volume « secrets ») : INDISPENSABLE sur un autre serveur que l'original,
#              sinon les secrets chiffrés de la base (clé 42, SMTP, webhooks) ne peuvent plus être lus.
#              Sur le serveur d'origine, dont le volume « secrets » est intact, elle n'est pas nécessaire.
#   --yes      ne demande pas de confirmation (pour un script ; à utiliser en connaissance de cause)
#   --no-start laisse l'application ARRÊTÉE à la fin. Pour revenir à une version précédente : le dossier est encore à la
#              version que vous quittez, et son application, relancée aussitôt, appliquerait de nouveau ses migrations à la
#              base que vous venez de remettre, que la version précédente refuserait alors (« la base de données est plus
#              récente »). Restaurez avec --no-start, revenez au code précédent (git checkout), puis la commande qui lance votre
#              plateforme (elle est rappelée à la fin).
#              --pre-update l'implique : une copie d'avant mise à jour ne sert qu'à revenir en arrière.
#
# L'application est relancée avec les fichiers compose qui l'avaient lancée (COMPOSE_FILE, sinon ceux que Docker a inscrits sur son
# conteneur : voir compose-files.sh). Quand on ne peut pas le savoir, elle est laissée arrêtée, la commande à taper est affichée et le
# code de sortie est 3 (les données, elles, sont restaurées).
#
# ATTENTION : cela REMPLACE toutes les données actuelles par celles de la sauvegarde. Une
# sauvegarde de sécurité de l'état actuel est faite juste avant, dans backups/.
set -eu

export MSYS_NO_PATHCONV=1
umask 077

usage() {
  echo "Usage : ./scripts/restore.sh backups/bde-backup-AAAA-MM-JJ_HH-MM-SS.tar.gz [--secrets backups/bde-secrets-....tar.gz] [--no-start] [--yes]"
  echo "        ./scripts/restore.sh --auto [bde-auto-....tar.gz] [--yes]"
  echo "        ./scripts/restore.sh bde-auto-....tar.gz.enc [--yes]     (fichier téléchargé : phrase de passe demandée)"
  echo "        ./scripts/restore.sh --pre-update [pre-update_....sql.gz] [--yes]"
}

FILE=""
SECRETS_FILE=""
ASSUME_YES=0
NO_START=0
PRE_UPDATE=0
PRE_UPDATE_NAME=
AUTO=0
AUTO_NAME=
while [ $# -gt 0 ]; do
  case "$1" in
    --yes)
      ASSUME_YES=1
      shift
      ;;
    --no-start)
      NO_START=1
      shift
      ;;
    --pre-update)
      PRE_UPDATE=1
      shift
      # Un nom de copie peut suivre ; sinon, la plus récente.
      case "${1:-}" in
        pre-update_*.sql.gz)
          PRE_UPDATE_NAME="$1"
          shift
          ;;
      esac
      ;;
    --auto)
      AUTO=1
      shift
      # Un nom de sauvegarde peut suivre ; sinon, la plus récente.
      case "${1:-}" in
        bde-auto-*.tar.gz)
          AUTO_NAME="$1"
          shift
          ;;
      esac
      ;;
    --secrets)
      if [ $# -lt 2 ]; then
        echo "--secrets demande le fichier des clés (bde-secrets-....tar.gz)." >&2
        exit 2
      fi
      SECRETS_FILE="$2"
      shift 2
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    -*)
      echo "Option inconnue : $1" >&2
      usage >&2
      exit 2
      ;;
    *)
      if [ -n "$FILE" ]; then
        echo "Un seul fichier de sauvegarde à la fois." >&2
        usage >&2
        exit 2
      fi
      FILE="$1"
      shift
      ;;
  esac
done

# A copy made before an update is for going back to the version before it: the application of this folder, started on it, would
# apply its migrations again at once.
[ "$PRE_UPDATE" -eq 1 ] && NO_START=1

if { [ "$PRE_UPDATE" -eq 1 ] || [ "$AUTO" -eq 1 ]; } && [ -n "$FILE" ]; then
  echo "--pre-update, --auto et un fichier de sauvegarde ne vont pas ensemble : choisissez l'un ou l'autre." >&2
  exit 2
fi
if [ "$PRE_UPDATE" -eq 1 ] && [ "$AUTO" -eq 1 ]; then
  echo "--pre-update et --auto ne vont pas ensemble : choisissez l'un ou l'autre." >&2
  exit 2
fi

if [ "$PRE_UPDATE" -eq 0 ] && [ "$AUTO" -eq 0 ] && [ -z "$FILE" ]; then
  echo "Indiquez la sauvegarde à restaurer." >&2
  usage >&2
  echo "" >&2
  echo "Sauvegardes disponibles :" >&2
  cd "$(dirname "$0")/.."
  # shellcheck disable=SC2012
  ls -1t backups/bde-backup-*.tar.gz 2>/dev/null | head -n 10 >&2 || true
  echo "(Les sauvegardes automatiques : ./scripts/restore.sh --auto)" >&2
  exit 2
fi

# Chemin relatif donné depuis le dossier où l'on se trouve, avant de se placer à la racine du projet.
case "$FILE" in
  "" | /*) ;;
  *) FILE="$(pwd)/$FILE" ;;
esac

case "$SECRETS_FILE" in
  "" | /*) ;;
  *) SECRETS_FILE="$(pwd)/$SECRETS_FILE" ;;
esac

cd "$(dirname "$0")/.."

if [ "$PRE_UPDATE" -eq 0 ] && [ "$AUTO" -eq 0 ] && [ ! -f "$FILE" ]; then
  echo "Fichier introuvable : $FILE" >&2
  exit 1
fi

if [ -n "$FILE" ] && [ ! -r "$FILE" ]; then
  echo "Vous n'avez pas le droit de lire ce fichier : $FILE" >&2
  case "$(basename "$FILE")" in
    bde-auto-*.tar.gz)
      echo "C'est une sauvegarde de la nuit, réservée à la plateforme. Lancez plutôt :" >&2
      echo "  ./scripts/restore.sh --auto $(basename "$FILE")" >&2
      ;;
  esac
  exit 1
fi

if [ -n "$SECRETS_FILE" ]; then
  if [ ! -f "$SECRETS_FILE" ]; then
    echo "Fichier des clés introuvable : $SECRETS_FILE" >&2
    exit 1
  fi
  if ! tar -tzf "$SECRETS_FILE" 2>/dev/null | grep -qx "settings_key"; then
    echo "« $SECRETS_FILE » n'est pas une archive de clés de BDE_Network (settings_key absent) :" >&2
    echo "elle doit avoir été créée par scripts/backup.sh (bde-secrets-....tar.gz)." >&2
    exit 1
  fi
fi

if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
  echo "Docker (avec la commande « docker compose ») est introuvable : installez-le d'abord." >&2
  exit 1
fi

# Les fichiers compose de cette plateforme, avant la première commande qui s'en sert (voir compose-files.sh).
. ./scripts/compose-files.sh

# L'application, quand la restauration s'arrête en route : la base est comme avant, le conteneur qu'on a arrêté aussi. Sans savoir
# avec quels fichiers il a été créé, on relance celui-là, tel quel : rien n'est deviné.
restart_after_failure() {
  echo "Relance de l'application..." >&2
  if [ "$COMPOSE_KNOWN" -eq 1 ]; then
    docker compose up -d app >/dev/null 2>&1 || true
  elif ! docker compose start app >/dev/null 2>&1; then
    echo "L'application n'a pas pu être relancée. Tapez la commande qui a lancé cette plateforme :" >&2
    compose_choices >&2
  fi
}

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT INT TERM

# Tout ce qui suit lit la sauvegarde avec l'image de la plateforme. Sans elle, chaque lecture échouerait en accusant autre chose (une
# archive abîmée, un dossier vide, une phrase de passe) : on s'assure d'abord qu'elle est là et qu'elle démarre.
echo "Préparation de l'image de la plateforme (téléchargée si elle n'est pas sur cette machine)..."
if ! docker compose run --rm --no-deps -T --entrypoint true app >"$WORK/image.log" 2>&1 </dev/null; then
  IMAGES="$(docker compose config --images 2>/dev/null | sort -u | tr '\n' ' ' | sed 's/ $//' || true)"
  echo "" >&2
  if grep -Eiq 'pull|resolve reference|registry|manifest unknown|no such host|no such image|lookup|timeout|connection refused|unreachable' "$WORK/image.log"; then
    echo "L'image de la plateforme n'est pas sur cette machine et n'a pas pu être téléchargée." >&2
    IMAGE_MISSING=1
  else
    echo "Docker n'a pas pu démarrer l'image de la plateforme." >&2
    IMAGE_MISSING=0
  fi
  echo "Votre sauvegarde n'est pas en cause, et rien n'a été modifié." >&2
  echo "" >&2
  echo "Réponse de Docker :" >&2
  tail -n 3 "$WORK/image.log" | sed 's/^/  /' >&2
  echo "" >&2
  echo "Que faire :" >&2
  if [ "$IMAGE_MISSING" -eq 1 ]; then
    echo "  1. Vérifiez la connexion à Internet de cette machine, puis lancez : docker compose pull" >&2
    echo "  2. Quand cette commande réussit, relancez la même restauration." >&2
    echo "Cette machine n'a pas Internet ? Sur une autre qui l'a (et le même type de processeur) :" >&2
    for image in $IMAGES; do echo "      docker pull $image" >&2; done
    echo "      docker save -o bde-images.tar $IMAGES" >&2
    echo "  Copiez bde-images.tar ici, lancez « docker load -i bde-images.tar », puis relancez la même restauration." >&2
    if [ "$COMPOSE_KNOWN" -eq 0 ]; then
      echo "Cette plateforme est construite depuis ce dossier (docker-compose.build.yml) ? Elle n'utilise pas l'image publiée. Lancez :" >&2
      echo "      export COMPOSE_FILE=docker-compose.yml:docker-compose.build.yml" >&2
      echo "      docker compose build" >&2
      echo "  puis, dans le même terminal, relancez la même restauration." >&2
    fi
  else
    echo "  1. Vérifiez que Docker fonctionne : docker info" >&2
    echo "  2. Corrigez ce que dit la réponse de Docker ci-dessus, puis relancez la même restauration." >&2
  fi
  exit 1
fi

if [ "$PRE_UPDATE" -eq 1 ]; then
  # Les copies d'avant mise à jour sont dans le dossier des sauvegardes (backups/auto/pre-update/) ; celles que l'ancien
  # volume « backups » (versions d'avant la pile 4) contient encore, et que la plateforme n'a pas encore reprises, sont lues
  # aussi. On lit avec un conteneur éphémère de l'application (les mêmes montages qu'elle, sans en deviner les noms).
  AVAILABLE="$(docker compose run --rm --no-deps -T --entrypoint ls app -1 /auto-backups/pre-update /legacy-backups 2>/dev/null | grep '^pre-update_.*\.sql\.gz$' | sort -u || true)"
  if [ -z "$AVAILABLE" ]; then
    echo "Aucune copie d'avant mise à jour dans le dossier des sauvegardes (backups/auto/pre-update)." >&2
    echo "(Elles sont faites quand la plateforme applique une mise à jour de la base ; sinon, utilisez une sauvegarde de scripts/backup.sh.)" >&2
    exit 1
  fi
  if [ -z "$PRE_UPDATE_NAME" ]; then
    PRE_UPDATE_NAME="$(printf '%s\n' "$AVAILABLE" | tail -n 1)"
  elif ! printf '%s\n' "$AVAILABLE" | grep -qx "$PRE_UPDATE_NAME"; then
    echo "Copie introuvable : $PRE_UPDATE_NAME. Disponibles :" >&2
    printf '%s\n' "$AVAILABLE" >&2
    exit 1
  fi
  FILE="$PRE_UPDATE_NAME"
  docker compose run --rm --no-deps -T --entrypoint sh app -c 'cat "/auto-backups/pre-update/$1" 2>/dev/null || cat "/legacy-backups/$1"' sh "$PRE_UPDATE_NAME" >"$WORK/pre-update.sql.gz"
  gzip -dc "$WORK/pre-update.sql.gz" >"$WORK/database.sql"
  if ! tail -n 5 "$WORK/database.sql" | grep -q "PostgreSQL database dump complete"; then
    echo "La copie « $PRE_UPDATE_NAME » est incomplète : restauration annulée, rien n'a été modifié." >&2
    exit 1
  fi
else
  ARCHIVE="$FILE"
  if [ "$AUTO" -eq 1 ]; then
    # Les sauvegardes automatiques sont dans le dossier de l'hôte monté sur /auto-backups, lisible par l'application seulement :
    # on les lit avec un conteneur éphémère (le même dossier qu'elle, sans en deviner le chemin, rootless compris).
    AVAILABLE="$(docker compose run --rm --no-deps -T --entrypoint ls app -1 /auto-backups 2>/dev/null | grep '^bde-auto-.*\.tar\.gz$' | sort || true)"
    if [ -z "$AVAILABLE" ]; then
      echo "Aucune sauvegarde automatique dans le dossier des sauvegardes (backups/auto, ou BDE_BACKUP_DIR)." >&2
      echo "(Pour un fichier téléchargé depuis Réglages, donnez son chemin.)" >&2
      exit 1
    fi
    if [ -z "$AUTO_NAME" ]; then
      AUTO_NAME="$(printf '%s\n' "$AVAILABLE" | tail -n 1)"
    elif ! printf '%s\n' "$AVAILABLE" | grep -qx "$AUTO_NAME"; then
      echo "Sauvegarde introuvable : $AUTO_NAME. Disponibles :" >&2
      printf '%s\n' "$AVAILABLE" >&2
      exit 1
    fi
    # Une archive que l'application n'a pas écrite n'est pas restaurée : quand le dossier est ouvert à tous (le repli « chmod 1777 »
    # d'un système de fichiers qui refuse le changement de propriétaire), un utilisateur de la machine peut y déposer un fichier à lui,
    # que cette restauration (qui remplace la base et peut remplacer les clés) prendrait pour une sauvegarde.
    OWNERS="$(docker compose run --rm --no-deps -T --entrypoint sh app -c ': BDE_OWNER_CHECK; id -u; stat -c %u "/auto-backups/$1"' sh "$AUTO_NAME" 2>/dev/null || true)"
    APP_UID="$(printf '%s\n' "$OWNERS" | sed -n 1p)"
    FILE_UID="$(printf '%s\n' "$OWNERS" | sed -n 2p)"
    if [ -z "$APP_UID" ] || [ "$FILE_UID" != "$APP_UID" ]; then
      echo "« $AUTO_NAME » n'appartient pas à l'utilisateur de l'application (propriétaire : ${FILE_UID:-inconnu}, attendu : ${APP_UID:-inconnu})." >&2
      echo "Seule une archive écrite par la plateforme est restaurée par --auto. Rien n'a été modifié." >&2
      echo "(Une archive que vous avez vous-même copiée dans ce dossier : donnez son chemin à la place de --auto.)" >&2
      exit 1
    fi
    FILE="$AUTO_NAME"
    ARCHIVE="$WORK/archive.tar.gz"
    docker compose run --rm --no-deps -T --entrypoint cat app "/auto-backups/$AUTO_NAME" >"$ARCHIVE"
  fi
  case "$FILE" in
    *.enc)
      # Chiffrée par la page Réglages : OpenSSL standard (AES-256-CBC, PBKDF2-SHA256, 600 000 itérations), déchiffrée dans
      # l'image de l'application, qui a openssl : le serveur n'a besoin que de Docker.
      if [ -z "${BDE_BACKUP_PASSPHRASE:-}" ]; then
        if [ ! -t 0 ]; then
          echo "Ce fichier est chiffré : donnez la phrase de passe dans BDE_BACKUP_PASSPHRASE, ou relancez dans un terminal." >&2
          exit 1
        fi
        printf "Phrase de passe du fichier (rien ne s'affiche pendant la saisie) : "
        stty -echo 2>/dev/null || true
        read -r BDE_BACKUP_PASSPHRASE || true
        stty echo 2>/dev/null || true
        echo ""
      fi
      export BDE_BACKUP_PASSPHRASE
      if ! docker compose run --rm --no-deps -T -e BDE_BACKUP_PASSPHRASE --entrypoint sh app -c 'openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -pass env:BDE_BACKUP_PASSPHRASE' <"$ARCHIVE" >"$WORK/decrypted.tar.gz" 2>"$WORK/decrypt.log"; then
        echo "Le fichier n'a pas pu être déchiffré : phrase de passe incorrecte, ou fichier abîmé. Rien n'a été modifié." >&2
        exit 1
      fi
      unset BDE_BACKUP_PASSPHRASE
      ARCHIVE="$WORK/decrypted.tar.gz"
      ;;
  esac
  if ! tar -tzf "$ARCHIVE" 2>/dev/null | grep -qx "database.sql"; then
    echo "« $FILE » n'est pas une sauvegarde de BDE_Network (database.sql absent) :" >&2
    echo "elle doit avoir été créée par scripts/backup.sh ou par la plateforme (sauvegardes automatiques)." >&2
    echo "(Un fichier .enc demande la bonne phrase de passe : une mauvaise donne parfois un contenu illisible.)" >&2
    exit 1
  fi
  # Le manifeste (manifest.json) dit ce que l'archive contient et la somme SHA-256 de chaque fichier : on le relit AVANT de toucher à
  # quoi que ce soit. Une archive de la plateforme (bde-auto-…) doit en avoir un ; celles de backup.sh n'en ont pas.
  BDE_CHECK_JS='const fs=require("fs"),c=require("crypto"),p=require("path");
const d=process.argv[1];
let m;
try{m=JSON.parse(fs.readFileSync(p.join(d,"manifest.json"),"utf8"));}catch(e){process.exit(3);}
const files=m&&m.files;
if(!files||typeof files!=="object"){console.log("le manifeste est illisible");process.exit(4);}
for(const n of fs.readdirSync(d)){
  if(n!=="manifest.json"&&!Object.prototype.hasOwnProperty.call(files,n)){console.log(n+" : absent du manifeste");process.exit(4);}
}
for(const n of Object.keys(files)){
  const e=files[n];
  if(n.includes("/")||n.startsWith(".")){console.log(n+" : nom refusé");process.exit(4);}
  let b;
  try{b=fs.readFileSync(p.join(d,n));}catch(x){console.log(n+" : absent de l archive");process.exit(4);}
  if(b.length!==e.bytes||c.createHash("sha256").update(b).digest("hex")!==e.sha256){console.log(n+" : ne correspond pas au manifeste");process.exit(4);}
}'
  export BDE_CHECK_JS
  MANIFEST_STATUS=0
  docker compose run --rm --no-deps -T -e BDE_CHECK_JS --entrypoint sh app -c 'd=$(mktemp -d); tar -xzf - -C "$d" || exit 5; node -e "$BDE_CHECK_JS" "$d"; c=$?; rm -rf "$d"; exit $c' <"$ARCHIVE" >"$WORK/manifest.log" 2>&1 || MANIFEST_STATUS=$?
  unset BDE_CHECK_JS
  case "$MANIFEST_STATUS" in
    0) ;;
    3)
      case "$(basename "$FILE")" in
        bde-auto-*)
          echo "« $FILE » n'a pas de manifeste (manifest.json) : ce n'est pas une archive faite par la plateforme. Rien n'a été modifié." >&2
          exit 1
          ;;
      esac
      ;;
    *)
      cat "$WORK/manifest.log" >&2
      echo "« $FILE » ne correspond pas à son manifeste : l'archive est abîmée ou a été modifiée. Rien n'a été modifié." >&2
      exit 1
      ;;
  esac
fi

echo ""
echo "Vous allez RESTAURER : $FILE"
if [ "$PRE_UPDATE" -eq 1 ]; then
  echo "  (copie du $(printf '%s' "$FILE" | sed 's/^pre-update_\(....\)\(..\)\(..\)T\(..\)\(..\).*/\3\/\2\/\1 à \4:\5, heure UTC/'). Si ce n'est pas le jour de la mise à jour que vous annulez,"
  echo "  arrêtez ici : cette mise à jour n'avait pas modifié la base, il n'y a rien à restaurer.)"
fi
echo ""
echo "  • La base de données actuelle sera REMPLACÉE par celle de la sauvegarde."
echo "  • Tout ce qui a été fait depuis cette sauvegarde sera perdu (sauf dans la copie de sécurité)."
if [ "$NO_START" -eq 1 ]; then
  echo "  • L'application sera arrêtée, et LAISSÉE ARRÊTÉE (retour à une version précédente : voir la fin)."
elif [ "$COMPOSE_KNOWN" -eq 1 ]; then
  echo "  • L'application sera arrêtée pendant l'opération, puis relancée comme elle l'était ($COMPOSE_START)."
else
  echo "  • L'application sera arrêtée, et LAISSÉE ARRÊTÉE : impossible de savoir comment cette plateforme a été lancée (image publiée ou"
  echo "    construite depuis ce dossier). La commande à taper sera donnée à la fin."
fi
echo "  • Une copie de sécurité de l'état actuel est faite juste avant, dans backups/."
if [ -n "$SECRETS_FILE" ]; then
  echo "  • Les clés du volume « secrets » (session, chiffrement des secrets) seront REMPLACÉES par celles de :"
  echo "    $SECRETS_FILE"
elif [ "$PRE_UPDATE" -eq 0 ] && tar -tzf "$ARCHIVE" 2>/dev/null | grep -qx "secrets.tar"; then
  echo "  • Les clés du volume « secrets » (session, chiffrement des secrets) seront REMPLACÉES par celles de la sauvegarde."
elif [ "$PRE_UPDATE" -eq 0 ]; then
  echo "  • Cette sauvegarde ne contient pas les clés : celles du volume « secrets » sont conservées."
fi
echo ""

if [ "$ASSUME_YES" -ne 1 ]; then
  if [ ! -t 0 ]; then
    echo "Confirmation impossible hors d'un terminal : relancez dans un terminal, ou ajoutez --yes." >&2
    exit 1
  fi
  printf "Pour confirmer, tapez RESTAURER puis Entrée (tout autre texte annule) : "
  read -r ANSWER
  if [ "$ANSWER" != "RESTAURER" ]; then
    echo "Annulé : rien n'a été modifié."
    exit 1
  fi
fi

echo ""
echo "1/5 Copie de sécurité de l'état actuel..."
docker compose up -d --wait postgres >/dev/null
if ! BACKUP_LABEL="-avant-restauration" ./scripts/backup.sh; then
  echo "La copie de sécurité a échoué : restauration annulée, rien n'a été modifié." >&2
  exit 1
fi

if [ "$PRE_UPDATE" -eq 0 ]; then
  tar -xzf "$ARCHIVE" -C "$WORK"
fi

echo ""
echo "2/5 Arrêt de l'application..."
docker compose stop app >/dev/null 2>&1 || true

if [ -n "$SECRETS_FILE" ]; then
  echo "3/5 Restauration des clés (volume « secrets »)..."
  if ! gzip -dc "$SECRETS_FILE" | docker compose run --rm --no-deps -T --entrypoint tar app -xf - -C /secrets >"$WORK/secrets.log" 2>&1; then
    cat "$WORK/secrets.log" >&2
    echo "" >&2
    echo "Les clés n'ont pas pu être restaurées : rien n'a été modifié." >&2
    restart_after_failure
    exit 1
  fi
elif [ -f "$WORK/secrets.tar" ]; then
  # Une sauvegarde automatique porte ses clés : une seule archive suffit, même sur un serveur sans rien.
  echo "3/5 Restauration des clés de la sauvegarde (volume « secrets »)..."
  if ! docker compose run --rm --no-deps -T --entrypoint tar app -xf - -C /secrets <"$WORK/secrets.tar" >"$WORK/secrets.log" 2>&1; then
    cat "$WORK/secrets.log" >&2
    echo "" >&2
    echo "Les clés n'ont pas pu être restaurées : rien n'a été modifié." >&2
    restart_after_failure
    exit 1
  fi
else
  echo "3/5 Clés (volume « secrets ») : conservées telles quelles (la sauvegarde n'en contient pas)."
fi

echo "4/5 Restauration de la base de données..."
# Une seule transaction : si quelque chose échoue, la base reste exactement comme avant.
# La base est REMPLACÉE, pas complétée : la sauvegarde ne supprime que ce qu'elle contient, et une table ajoutée
# par une version plus récente (on restaure une sauvegarde faite avant une mise à jour) resterait, puis ferait
# échouer la migration suivante (« relation already exists »). On repart donc d'un schéma vide.
if ! { printf 'DROP SCHEMA public CASCADE;\nCREATE SCHEMA public;\n'; cat "$WORK/database.sql"; } | docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 --single-transaction -q -o /dev/null'; then
  echo "" >&2
  echo "La restauration de la base a échoué : la base n'a PAS été modifiée." >&2
  restart_after_failure
  exit 1
fi

# Restaurée par l'administrateur de PostgreSQL, la base lui appartient : elle est rendue au rôle de l'application (bde_app), qui ne
# pourrait pas l'ouvrir sans cela. « docker compose up » le refait de toute façon ; ici, un « docker compose start » suffit aussi.
docker compose run --rm --no-deps -T database-role || true

# Les sauvegardes faites avant le retrait de l'ancien stockage de fichiers contiennent aussi un
# uploads.tar. Il est ignoré : le logo, lui, est dans logo.tar (voir backup.sh).
if [ -f "$WORK/uploads.tar" ]; then
  echo "    (Cette sauvegarde contient un ancien dossier de fichiers envoyés, que l'application n'utilise plus : ignoré.)"
fi

# Le logo envoyé depuis la page Réglages : remplacé par celui de la sauvegarde. Un échec n'arrête pas la
# restauration (la base est déjà restaurée) : le logo se renvoie depuis Réglages.
if [ -f "$WORK/logo.tar" ]; then
  echo "    Restauration du logo (volume « uploads »)..."
  if ! docker compose run --rm --no-deps -T --entrypoint sh app -c 'rm -f /uploads/logo-* && tar -xf - -C /uploads' <"$WORK/logo.tar" >"$WORK/logo.log" 2>&1; then
    cat "$WORK/logo.log" >&2
    echo "    Le logo n'a pas pu être restauré : renvoyez-le depuis la page Réglages." >&2
  fi
fi

if [ "$NO_START" -eq 1 ]; then
  echo "5/5 Application laissée arrêtée."
  echo ""
  echo "Restauration terminée. La suite :"
  if [ "$PRE_UPDATE" -eq 1 ]; then
    echo "  • si une page vous a amené ici, continuez à son étape suivante ;"
  fi
  echo "  • pour revenir à la version précédente : git checkout <la version>, puis la commande ci-dessous (docs/fr/upgrading.md, « Revenir en arrière ») ;"
  echo "  • pour réessayer la mise à jour : la commande ci-dessous, tout de suite (elle s'applique de nouveau)."
  echo ""
  if [ "$COMPOSE_KNOWN" -eq 1 ]; then
    echo "      $COMPOSE_START"
  else
    compose_choices
  fi
elif [ "$COMPOSE_KNOWN" -eq 0 ]; then
  echo "5/5 Application laissée arrêtée : impossible de savoir comment cette plateforme a été lancée."
  echo ""
  echo "Restauration terminée : les données sont en place. Il reste à lancer l'application, avec la commande qui a servi à l'installer :"
  compose_choices
  echo "(L'image publiée est souvent plus ancienne que celle construite depuis ce dossier : elle refuserait alors la base. Rien ne"
  echo "serait perdu : il suffirait de taper l'autre commande.)"
else
  echo "5/5 Relance de l'application..."
  docker compose up -d app >/dev/null

  echo ""
  echo "Restauration terminée. L'application redémarre (les migrations éventuelles s'appliquent toutes seules)."
  echo "Vérifiez avec : docker compose logs --tail 20 app"
fi
if [ "$PRE_UPDATE" -eq 0 ] && [ -z "$SECRETS_FILE" ] && [ ! -f "$WORK/secrets.tar" ]; then
  echo ""
  echo "Rappel : cette sauvegarde ne contient pas les clés (la plateforme n'en laisse jamais en clair sur le serveur)."
  echo "Sur le serveur d'origine, les clés du volume « secrets » n'ont pas changé : tout est lisible."
  echo "Sur un AUTRE serveur, ou si ce volume a été perdu, les secrets chiffrés de la base (clé 42, SMTP, webhooks) ne sont pas"
  echo "lisibles : la plateforme affiche une page qui dit lesquels remettre dans .env et comment ; chacun doit aussi se reconnecter."
  echo "Pour tout restaurer sans rien ressaisir : téléchargez régulièrement une sauvegarde depuis Réglages (elle porte les clés,"
  echo "chiffrées par votre phrase de passe), ou donnez --secrets <archive des clés> (scripts/backup.sh)."
fi
# La restauration est faite, mais la plateforme ne tourne pas : un script qui appelle celui-ci doit le voir.
if [ "$NO_START" -eq 0 ] && [ "$COMPOSE_KNOWN" -eq 0 ]; then
  exit 3
fi
