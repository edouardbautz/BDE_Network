// What the container does when it cannot start: tell the problem apart, and say it in the browser.
//
// Pure functions only (no process, no network), used by start.mjs and unit-tested. Plain JavaScript on
// purpose: it runs before the application, in an image that has `node` and nothing else.
//
// Nothing a person typed ever reaches the page: it is made of fixed sentences, a problem kind from a
// closed list, a Prisma error code (P1000...) and the NAMES of the .env variables to check.

/** Exit code of the application when its configuration is unusable (EX_CONFIG): start.mjs reads
 * "report.json" to know which one, instead of restarting the container in a loop. */
export const EXIT_CONFIG = 78;

/** How a platform is started, or started again: with the published image, or with the image built from the folder (src/config/rebuild.ts
 * holds the same two commands for the application; a test keeps them equal). */
export const START_COMMAND = 'docker compose up -d';
export const BUILD_COMMAND =
  'docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build';

/** Whether this container was started with docker-compose.build.yml, which says so itself. `docker compose up -d` would then
 * replace its image by the published one, which can be older than the database. */
export const isLocalBuild = (env) => env.BDE_IMAGE_SOURCE === 'local';

/** Values that must never be printed, in a log or on a page. */
const SECRET_VARIABLES = [
  'AUTH_SECRET',
  'SETTINGS_KEY',
  'FORTYTWO_CLIENT_SECRET',
  'POSTGRES_PASSWORD',
  'DATABASE_URL',
  'SMTP_PASSWORD',
  'DISCORD_WEBHOOK_URL',
  'SLACK_WEBHOOK_URL',
];

/** The text with every secret of the environment, and any database address, replaced by `***`. */
export function redact(text, env) {
  let result = String(text);
  for (const name of SECRET_VARIABLES) {
    const value = env[name];
    if (typeof value !== 'string' || value.length < 4) continue;
    for (const variant of new Set([value, encodeURIComponent(value)])) {
      result = result.split(variant).join('***');
    }
  }
  return result.replace(/postgres(?:ql)?:\/\/\S*/gi, 'postgresql://***');
}

/** The address of the bundled PostgreSQL, from its three settings. Each part is encoded: a password with
 * `@`, `/` or `:` used to cut the address in the wrong place (and Prisma printed bits of it in the logs). */
export function buildDatabaseUrl(env) {
  const { POSTGRES_USER: user, POSTGRES_PASSWORD: password, POSTGRES_DB: database } = env;
  if (!user || !password || !database) return '';
  const encode = encodeURIComponent;
  return `postgresql://${encode(user)}:${encode(password)}@postgres:5432/${encode(database)}?schema=public`;
}

/**
 * Which problem a failed `prisma migrate deploy` is, from what it printed. `retry` is true when waiting
 * can fix it by itself (the database is not there yet).
 */
export function classifyMigrationFailure(output) {
  const code = /\bP\d{4}\b/.exec(output)?.[0] ?? '';
  const text = String(output);

  if (['P1000', 'P1003', 'P1010'].includes(code)) {
    return { kind: 'database-auth', code, retry: true };
  }
  if (
    ['P1001', 'P1002', 'P1008', 'P1017'].includes(code) ||
    /ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EHOSTUNREACH/.test(text)
  ) {
    return { kind: 'database-unreachable', code, retry: true };
  }
  if (
    ['P1012', 'P1013'].includes(code) ||
    /datasource\.url|DATABASE_URL|Connection url is empty/i.test(text)
  ) {
    return { kind: 'database-url', code, retry: false };
  }
  return { kind: 'migration', code, retry: false };
}

/** The report the application leaves when its configuration is unusable, checked field by field. */
export function parseReport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (
    !data ||
    !['env', 'config', 'existing-data', 'settings-missing', 'settings-invalid'].includes(data.kind)
  )
    return null;
  const variables = Array.isArray(data.variables)
    ? data.variables
        .filter((name) => typeof name === 'string' && /^[A-Z][A-Z0-9_]{1,63}$/.test(name))
        .slice(0, 20)
    : [];
  return { kind: data.kind, code: '', retry: false, variables };
}

// ---------------------------------------------------------------------------------------------
// The terminal

const NETWORK_LINE = /^\s*-\s*Network:\s+https?:\/\/0\.0\.0\.0/;
const LOCAL_LINE = /^(\s*-\s*Local:\s+)https?:\/\/\S+\s*$/;

/**
 * A line of the application's own start-up banner, as the terminal should show it. Next.js prints the address
 * the server LISTENS on (`Network: http://0.0.0.0:3000`, which nobody can open) and the port inside the
 * container; the person at the keyboard needs the address of their browser: `http://localhost:<host port>`.
 * Returns null for a line to leave out.
 */
export function terminalLine(line, hostPort) {
  if (NETWORK_LINE.test(line)) return null;
  return line.replace(LOCAL_LINE, `$1http://localhost:${hostPort}`);
}

// ---------------------------------------------------------------------------------------------
// The page

/** How long a page that waits for the database waits before it asks again. */
export const RETRY_SECONDS = 15;

/** What each problem says. `localSteps` replace `steps` for an image built from the folder; without them, the steps are the same with
 * the command that builds in the place of `docker compose up -d` (see `problemSteps`). `withoutCopy`: when no copy was made before the
 * update. Each step is one command to run, in the order to run it; e2e/recovery.sh runs them as they are written. */
const HELP = 'https://github.com/edouardbautz/BDE_Network/issues';

/**
 * Going back to the version before, one command at a time. The log is kept FIRST: starting again makes a new container, and the log of
 * the old one goes with it. `{previous}` is the release before this image (see the Dockerfile).
 */
const KEEP_LOG = {
  fr: 'Gardez le détail du problème : `docker compose logs app > erreur.txt`. À faire en premier : relancer efface ce journal.',
  en: 'Keep the details of the problem: `docker compose logs app > error.txt`. Do it first: starting again erases this log.',
};
const REPORT = {
  fr: `Signalez le problème sur ${HELP}, avec le contenu du fichier \`erreur.txt\` (la page est publique : retirez-en les noms et les codes).`,
  en: `Report the problem on ${HELP}, with what the file \`error.txt\` holds (that page is public: remove names and codes from it).`,
};
const GO_BACK = {
  fr: [
    'Dans le même dossier : `git fetch --tags`.',
    'Revenez à la version précédente : `git checkout v{previous}`.',
    'Relancez : `docker compose up -d`. La plateforme revient, sur la version précédente.',
    REPORT.fr,
    'Quand une version corrigée est annoncée : `git switch main`, puis `git pull`, puis `docker compose up -d`.',
  ],
  en: [
    'In the same folder: `git fetch --tags`.',
    'Go back to the previous version: `git checkout v{previous}`.',
    'Start again: `docker compose up -d`. The platform comes back, on the previous version.',
    REPORT.en,
    'When a corrected version is announced: `git switch main`, then `git pull`, then `docker compose up -d`.',
  ],
};
/** No copy was made just before: the last nightly backup is the most recent state that can be trusted. */
const FROM_NIGHTLY = {
  fr: [
    KEEP_LOG.fr,
    'Si `.env` contient une ligne `BDE_SKIP_BACKUP`, retirez-la : la prochaine mise à jour gardera une copie.',
    'Remettez la dernière sauvegarde de la nuit : `./scripts/restore.sh --auto --no-start`. Ce qui a été fait depuis cette nuit est perdu.',
    ...GO_BACK.fr,
  ],
  en: [
    KEEP_LOG.en,
    'If `.env` has a `BDE_SKIP_BACKUP` line, remove it: the next update will keep a copy.',
    'Put back the last nightly backup: `./scripts/restore.sh --auto --no-start`. What was done since last night is lost.',
    ...GO_BACK.en,
  ],
};

const PROBLEMS = {
  env: {
    icon: 'alert',
    fr: {
      title: 'Un réglage du fichier .env est à corriger',
      description:
        "La plateforme ne peut pas démarrer : au moins une valeur du fichier .env est manquante ou invalide. Aucune donnée n'est perdue.",
      steps: [
        'Ouvrez le fichier `.env` dans le dossier du projet et corrigez les réglages indiqués ci-dessous.',
        'Relancez la plateforme : `docker compose up -d`.',
        'Le détail de chaque réglage est donné par `docker compose logs app`.',
      ],
    },
    en: {
      title: 'A setting in the .env file needs fixing',
      description:
        'The platform cannot start: at least one value in the .env file is missing or invalid. No data is lost.',
      steps: [
        'Open the `.env` file in the project folder and fix the settings listed below.',
        'Start the platform again: `docker compose up -d`.',
        'Each setting is explained by `docker compose logs app`.',
      ],
    },
  },
  config: {
    icon: 'alert',
    fr: {
      title: 'Le fichier bde.config.yml est à corriger',
      description:
        "La plateforme ne peut pas démarrer : le fichier bde.config.yml est absent, vide ou invalide. Aucune donnée n'est perdue.",
      steps: [
        'Corrigez le fichier `bde.config.yml` dans le dossier du projet.',
        'Reconstruisez et relancez : `docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build`.',
        'La ligne à corriger est donnée par `docker compose logs app`.',
      ],
    },
    en: {
      title: 'The bde.config.yml file needs fixing',
      description:
        'The platform cannot start: the bde.config.yml file is missing, empty or invalid. No data is lost.',
      steps: [
        'Fix the `bde.config.yml` file in the project folder.',
        'Rebuild and start again: `docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build`.',
        'The line to fix is given by `docker compose logs app`.',
      ],
    },
  },
  'database-auth': {
    icon: 'database',
    fr: {
      title: 'La base de données refuse la connexion',
      description:
        "La plateforme n'a plus le bon mot de passe pour ouvrir sa base de données. Vos données sont intactes, et vous n'avez aucun mot de passe à retrouver : la base reprend celui de la plateforme quand on la relance.",
      steps: [
        'Dans le dossier du projet, relancez la base et la plateforme : `docker compose up -d --force-recreate`. Attendez une minute, puis rechargez cette page.',
        "Si cette page revient, ouvrez le fichier `.env` du même dossier. S'il contient `POSTGRES_USER` ou `POSTGRES_DB`, remettez les valeurs du jour de l'installation (ou retirez ces lignes si vous les avez ajoutées depuis), puis refaites l'étape 1.",
        "Si la base n'est pas celle de la plateforme (vous donnez vous-même `DATABASE_URL`), corrigez le mot de passe dans cette adresse.",
      ],
    },
    en: {
      title: 'The database refuses the connection',
      description:
        'The platform no longer has the right password to open its database. Your data is intact, and there is no password for you to find: the database takes the one of the platform when it is started again.',
      steps: [
        'In the project folder, start the database and the platform again: `docker compose up -d --force-recreate`. Wait a minute, then reload this page.',
        'If this page comes back, open the `.env` file of the same folder. If it holds `POSTGRES_USER` or `POSTGRES_DB`, put back the values of the day of the installation (or remove these lines if you added them since), then do step 1 again.',
        'If the database is not the one of the platform (you give `DATABASE_URL` yourself), correct the password in that address.',
      ],
    },
  },
  'settings-missing': {
    icon: 'alert',
    fr: {
      title: 'Des codes de la plateforme sont à redonner',
      description:
        "La plateforme garde sous clé les codes qui la relient aux autres services (42, e-mail, Discord, Slack), et cette clé n'est plus là : elle a été supprimée avec le volume « secrets », ou la sauvegarde restaurée ne la contient pas. Vos membres et vos événements sont intacts.",
      steps: [
        "Retrouvez les codes demandés plus bas : la clé secrète de 42 (`FORTYTWO_CLIENT_SECRET`) est sur la page de votre application, dans l'intra 42 ; un lien Discord ou Slack se copie depuis les réglages du salon ; le mot de passe e-mail vient de votre fournisseur.",
        "Dans le dossier du projet, ouvrez le fichier `.env` (créez-le s'il n'existe pas). Ajoutez une ligne par code, par exemple `FORTYTWO_CLIENT_SECRET=votre-clé`, puis la ligne `BDE_REIMPORT=settings`.",
        'Lancez `docker compose up -d`. La plateforme revient, et chacun se reconnecte.',
        "Retirez les lignes ajoutées et lancez de nouveau `docker compose up -d`. Dans Réglages, vérifiez l'e-mail et les salons, puis téléchargez une nouvelle sauvegarde.",
        'Autre possibilité, sans rien ressaisir : si vous avez une sauvegarde téléchargée depuis Réglages (son nom finit par `.enc`) et sa phrase de passe, `./scripts/restore.sh le-fichier.enc` remet tout comme le jour de ce fichier. Ce qui a été fait depuis est perdu. Une sauvegarde de nuit, elle, ne contient pas la clé.',
      ],
    },
    en: {
      title: 'The platform needs some of its codes again',
      description:
        'The platform keeps the codes that link it to other services (42, email, Discord, Slack) under lock, and the key is gone: it was deleted with the "secrets" volume, or the backup that was restored does not hold it. Your members and your events are intact.',
      steps: [
        'Find the codes listed below: the secret of 42 (`FORTYTWO_CLIENT_SECRET`) is on the page of your application, on the 42 intra; a Discord or Slack link is copied from the settings of the channel; the email password comes from your provider.',
        'In the project folder, open the `.env` file (create it if it does not exist). Add one line for each code, for example `FORTYTWO_CLIENT_SECRET=your-secret`, then the line `BDE_REIMPORT=settings`.',
        'Run `docker compose up -d`. The platform comes back, and everybody signs in again.',
        'Remove the lines you added and run `docker compose up -d` again. In Settings, check the email and the channels, then download a new backup.',
        'Another way, with nothing to type again: if you have a backup downloaded from Settings (its name ends with `.enc`) and its passphrase, `./scripts/restore.sh the-file.enc` puts everything back as it was on the day of that file. What was done since is lost. A nightly backup does not hold the key.',
      ],
    },
  },
  'settings-invalid': {
    icon: 'alert',
    fr: {
      title: 'Les réglages enregistrés sont abîmés',
      description:
        'La plateforme ne peut pas lire ses réglages dans sa base de données. Vos sauvegardes, elles, sont intactes.',
      steps: [
        'Remettez la dernière sauvegarde de la nuit : `./scripts/restore.sh --auto`. La plateforme redémarre toute seule. Ce qui a été fait depuis cette nuit est perdu.',
        'Si cette page revient, prenez une sauvegarde plus ancienne : `ls backups/auto` les liste (la date est dans le nom), puis `./scripts/restore.sh --auto` suivi du nom choisi.',
        `Signalez le problème à ${HELP}.`,
      ],
    },
    en: {
      title: 'The saved settings are damaged',
      description:
        'The platform cannot read its settings in its database. Your backups are intact.',
      steps: [
        'Put back the last nightly backup: `./scripts/restore.sh --auto`. The platform starts again by itself. What was done since last night is lost.',
        'If this page comes back, take an older backup: `ls backups/auto` lists them (the date is in the name), then `./scripts/restore.sh --auto` followed by the name you chose.',
        `Report the problem to ${HELP}.`,
      ],
    },
  },
  'database-unreachable': {
    icon: 'database',
    fr: {
      title: 'La base de données ne répond pas',
      description:
        "La plateforme attend sa base de données. Après un redémarrage du serveur, c'est normal pendant une minute. Cette page se rafraîchit toute seule et la plateforme repart dès que la base répond. Vos données ne sont pas perdues.",
      steps: [
        'Attendez une minute. Si cette page reste, lancez dans le dossier du projet : `docker compose up -d`. Cela démarre la base si elle était arrêtée.',
        'Si la commande répond une erreur, le disque du serveur est peut-être plein. Libérez de la place : `docker image prune -a` supprime les anciennes versions téléchargées, jamais vos données. Puis relancez : `docker compose up -d`.',
        `Toujours rien ? Envoyez les dernières lignes de \`docker compose logs postgres\` à ${HELP}.`,
      ],
    },
    en: {
      title: 'The database is not answering',
      description:
        'The platform is waiting for its database. After a server restart this is normal for about a minute. This page refreshes by itself and the platform starts as soon as the database answers. Your data is not lost.',
      steps: [
        'Wait a minute. If this page stays, run in the project folder: `docker compose up -d`. It starts the database if it was stopped.',
        "If the command answers an error, the server's disk may be full. Make room: `docker image prune -a` deletes the old versions that were downloaded, never your data. Then start again: `docker compose up -d`.",
        `Still nothing? Send the last lines of \`docker compose logs postgres\` to ${HELP}.`,
      ],
    },
  },
  'database-url': {
    icon: 'database',
    fr: {
      title: "L'adresse de la base de données est invalide",
      description:
        "La plateforme ne sait pas se connecter à sa base : l'adresse de la base est absente ou mal écrite. Vos données sont intactes.",
      steps: [
        'Dans le dossier du projet, relancez tout : `docker compose up -d --force-recreate`. La plateforme refait elle-même cette adresse.',
        "Si vous donnez vous-même `DATABASE_URL` (une base qui n'est pas celle de la plateforme), corrigez-la, puis refaites l'étape 1.",
        "Si cette page revient, l'image est peut-être trop ancienne : `docker compose pull`, puis `docker compose up -d`.",
      ],
      localSteps: [
        'Dans le dossier du projet, reconstruisez et relancez tout : `docker compose up -d --force-recreate`. La plateforme refait elle-même cette adresse.',
        "Si vous donnez vous-même `DATABASE_URL` (une base qui n'est pas celle de la plateforme), corrigez-la, puis refaites l'étape 1.",
      ],
    },
    en: {
      title: 'The database address is invalid',
      description:
        'The platform does not know how to reach its database: the address of the database is missing or badly written. Your data is intact.',
      steps: [
        'In the project folder, start everything again: `docker compose up -d --force-recreate`. The platform makes this address by itself.',
        'If you give `DATABASE_URL` yourself (a database that is not the one of the platform), correct it, then do step 1 again.',
        'If this page comes back, the image may be too old: `docker compose pull`, then `docker compose up -d`.',
      ],
      localSteps: [
        'In the project folder, build and start everything again: `docker compose up -d --force-recreate`. The platform makes this address by itself.',
        'If you give `DATABASE_URL` yourself (a database that is not the one of the platform), correct it, then do step 1 again.',
      ],
    },
  },
  'stack-old-compose': {
    icon: 'alert',
    fr: {
      title: "docker-compose.yml est plus ancien que l'image",
      description:
        "L'image de la plateforme attend un docker-compose.yml plus récent que celui du dossier. Aucune donnée n'est touchée.",
      steps: [
        "Dans le dossier du projet, récupérez les fichiers récents : `git pull`. Si git répond que vous n'êtes sur aucune branche, lancez d'abord `git switch main`.",
        'Relancez : `docker compose up -d`.',
        'Si vous avez modifié `docker-compose.yml` vous-même, reportez vos changements dans la nouvelle version (guide de mise à jour).',
      ],
    },
    en: {
      title: 'docker-compose.yml is older than the image',
      description:
        "The platform's image expects a newer docker-compose.yml than the one in the folder. No data is touched.",
      steps: [
        'In the project folder, take the recent files: `git pull`. If git says you are not on a branch, run `git switch main` first.',
        'Start again: `docker compose up -d`.',
        'If you edited `docker-compose.yml` yourself, carry your changes over to the new version (upgrading guide).',
      ],
    },
  },
  'stack-old-image': {
    icon: 'alert',
    fr: {
      title: "L'image est plus ancienne que docker-compose.yml",
      description:
        "Le docker-compose.yml du dossier est plus récent que l'image qui tourne : l'ancienne image est restée en place (typiquement une image construite sur place, qu'un `git pull` ne remplace pas). Aucune donnée n'est touchée.",
      steps: [
        "Ouvrez le fichier `.env` du dossier du projet. S'il contient une ligne `BDE_VERSION`, retirez-la : elle retient l'ancienne version.",
        "Téléchargez l'image de ce dossier : `docker compose pull`.",
        'Relancez : `docker compose up -d`.',
        "Si vous construisez l'image vous-même, lancez à la place : `docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build`.",
      ],
      localSteps: ["Reconstruisez l'image depuis ce dossier : `docker compose up -d`."],
    },
    en: {
      title: 'The image is older than docker-compose.yml',
      description:
        'The docker-compose.yml in the folder is newer than the image that is running: the old image stayed in place (typically an image built on the spot, which a `git pull` does not replace). No data is touched.',
      steps: [
        'Open the `.env` file of the project folder. If it has a `BDE_VERSION` line, remove it: it holds the old version back.',
        'Download the image of this folder: `docker compose pull`.',
        'Start again: `docker compose up -d`.',
        'If you build the image yourself, run this instead: `docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build`.',
      ],
      localSteps: ['Build the image again from this folder: `docker compose up -d`.'],
    },
  },
  'database-newer': {
    icon: 'database',
    fr: {
      title: 'La base de données est plus récente que cette version',
      description:
        "La base contient des mises à jour que cette version de la plateforme ne connaît pas : une version plus récente l'a utilisée. La plateforme reste arrêtée plutôt que de risquer d'abîmer vos données, qui sont intactes.",
      steps: [
        `Cause probable : vous aviez construit la plateforme depuis ce dossier (avec \`docker-compose.build.yml\`), et \`docker compose up\` vient de démarrer à sa place l'image publiée, plus ancienne. Relancez-la avec la commande du départ : \`${BUILD_COMMAND}\`.`,
        "Si vous n'avez jamais construit l'image vous-même : reprenez la version récente (`git switch main`, puis `git pull`, puis `docker compose up -d`). Si `.env` contient une ligne `BDE_VERSION`, retirez-la d'abord.",
        "Si vous êtes revenu volontairement à une ancienne version : remettez la copie faite avant la mise à jour (`./scripts/restore.sh --pre-update`), puis relancez : `docker compose up -d`. S'il n'y a pas de copie, seule la version récente peut lire cette base.",
        'Ne supprimez pas le volume de la base.',
      ],
      localSteps: [
        "Cause probable : le code de ce dossier est plus ancien que celui de la dernière fois. Reprenez le code récent (`git pull`, ou `git switch` vers la branche utilisée alors), puis reconstruisez l'image : `docker compose up -d`.",
        "Si vous êtes revenu volontairement à une ancienne version : remettez la copie faite avant la mise à jour (`./scripts/restore.sh --pre-update`), puis relancez : `docker compose up -d`. S'il n'y a pas de copie, seule la version récente peut lire cette base.",
        'Ne supprimez pas le volume de la base.',
      ],
    },
    en: {
      title: 'The database is newer than this version',
      description:
        'The database holds updates that this version of the platform does not know: a newer version has used it. The platform stays stopped rather than risk damaging your data, which is intact.',
      steps: [
        `Likely cause: you had built the platform from this folder (with \`docker-compose.build.yml\`), and \`docker compose up\` has just started the published image in its place, which is older. Start it again with the command you used at first: \`${BUILD_COMMAND}\`.`,
        'If you never built the image yourself: take the recent version again (`git switch main`, then `git pull`, then `docker compose up -d`). If `.env` has a `BDE_VERSION` line, remove it first.',
        'If you went back to an older version on purpose: put back the copy made before the update (`./scripts/restore.sh --pre-update`), then start again: `docker compose up -d`. If there is no copy, only the recent version can read this database.',
        'Do not delete the database volume.',
      ],
      localSteps: [
        'Likely cause: the code of this folder is older than the code used last time. Take the recent code again (`git pull`, or `git switch` to the branch used then), then build the image again: `docker compose up -d`.',
        'If you went back to an older version on purpose: put back the copy made before the update (`./scripts/restore.sh --pre-update`), then start again: `docker compose up -d`. If there is no copy, only the recent version can read this database.',
        'Do not delete the database volume.',
      ],
    },
  },
  'migration-stuck': {
    icon: 'database',
    fr: {
      title: 'Une mise à jour précédente de la base est restée inachevée',
      description:
        "Une mise à jour de la base de données a échoué auparavant et l'a laissée dans un état que la plateforme refuse de reprendre à l'aveugle.",
      steps: [
        KEEP_LOG.fr,
        'Remettez la copie faite juste avant : `./scripts/restore.sh --pre-update`.',
        'Relancez : `docker compose up -d`. Une mise à jour qui avait été coupée (une panne de courant, par exemple) se termine alors normalement.',
        'Si une autre page apparaît, suivez-la : elle dit comment revenir à la version précédente.',
      ],
      withoutCopy: FROM_NIGHTLY.fr,
    },
    en: {
      title: 'An earlier update of the database was left unfinished',
      description:
        'An update of the database failed earlier and left it in a state the platform refuses to carry on from blindly.',
      steps: [
        KEEP_LOG.en,
        'Put back the copy made just before: `./scripts/restore.sh --pre-update`.',
        'Start again: `docker compose up -d`. An update that was cut short (a power cut, for example) then ends normally.',
        'If another page appears, follow it: it says how to go back to the previous version.',
      ],
      withoutCopy: FROM_NIGHTLY.en,
    },
  },
  'migration-restored': {
    icon: 'database',
    fr: {
      title: 'La mise à jour a échoué : votre base a été remise comme avant',
      description:
        "Une étape de la mise à jour de la base de données a échoué. La plateforme a remis la base dans l'état exact où elle était juste avant, à partir de la copie indiquée ci-dessous, et reste arrêtée. Vos données sont intactes.",
      steps: [KEEP_LOG.fr, ...GO_BACK.fr],
    },
    en: {
      title: 'The update failed: your database was put back as it was',
      description:
        'A step of the database update failed. The platform put the database back in the exact state it was in just before, from the copy shown below, and stays stopped. Your data is intact.',
      steps: [KEEP_LOG.en, ...GO_BACK.en],
    },
  },
  'migration-restore-failed': {
    icon: 'alert',
    fr: {
      title: "La mise à jour a échoué et la base n'a pas pu être remise comme avant",
      description:
        "Une étape de la mise à jour a échoué, puis la remise en état automatique a échoué à son tour. La copie d'avant la mise à jour est conservée : rien n'est perdu. Suivez les étapes dans l'ordre, sans relancer la plateforme avant.",
      steps: [
        KEEP_LOG.fr,
        'Remettez la copie : `./scripts/restore.sh --pre-update`.',
        ...GO_BACK.fr,
      ],
    },
    en: {
      title: 'The update failed and the database could not be put back as it was',
      description:
        'A step of the update failed, then the automatic put-back failed in turn. The copy made before the update is kept: nothing is lost. Follow the steps in order, without starting the platform before.',
      steps: [
        KEEP_LOG.en,
        'Put the copy back: `./scripts/restore.sh --pre-update`.',
        ...GO_BACK.en,
      ],
    },
  },
  'backup-failed': {
    icon: 'database',
    fr: {
      title: 'La copie de sécurité avant mise à jour a échoué',
      description:
        "Par prudence, la mise à jour de la base de données n'a pas été appliquée : la plateforme reste arrêtée et n'a rien modifié.",
      steps: [
        'Le plus souvent, le disque du serveur est plein. Libérez de la place : `docker image prune -a` supprime les anciennes versions téléchargées, jamais vos données.',
        'Relancez : `docker compose up -d --force-recreate`. La copie est refaite, puis la mise à jour.',
        'Si cette page revient, la raison est dans les dernières lignes de `docker compose logs app`.',
        'En dernier recours, sans la copie (à vos risques) : faites une sauvegarde (`./scripts/backup.sh`), ajoutez la ligne `BDE_SKIP_BACKUP=1` dans `.env`, lancez `docker compose up -d`, puis retirez cette ligne.',
      ],
    },
    en: {
      title: 'The safety copy before the update failed',
      description:
        'To be safe, the database update was not applied: the platform stays stopped and has changed nothing.',
      steps: [
        "Most often, the server's disk is full. Make room: `docker image prune -a` deletes the old versions that were downloaded, never your data.",
        'Start again: `docker compose up -d --force-recreate`. The copy is made again, then the update.',
        'If this page comes back, the reason is in the last lines of `docker compose logs app`.',
        'As a last resort, without the copy (at your own risk): make a backup (`./scripts/backup.sh`), add the line `BDE_SKIP_BACKUP=1` to `.env`, run `docker compose up -d`, then remove that line.',
      ],
    },
  },
  'existing-data': {
    icon: 'alert',
    fr: {
      title: "Des données existent, mais aucun réglage n'est enregistré",
      description:
        "La base contient déjà des comptes, mais ni réglages enregistrés ni fichier de configuration complet n'ont été trouvés (typiquement une plateforme installée avant l'installateur, démarrée avec l'image publiée, qui ne contient pas votre bde.config.yml). L'installateur n'est pas ouvert : il remplacerait vos réglages. Aucune donnée n'est touchée.",
      steps: [
        "Si vous aviez installé la plateforme depuis le navigateur, remettez la dernière sauvegarde de la nuit : `./scripts/restore.sh --auto`. C'est tout.",
        "Sinon, elle date d'avant l'installateur : placez votre `bde.config.yml` et votre `.env` d'origine dans le dossier du projet.",
        "Construisez l'image sur place : `docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build` : ils sont alors importés dans la base, une seule fois.",
        "Voir « Si votre plateforme date d'avant l'installateur » dans le guide de mise à jour.",
      ],
    },
    en: {
      title: 'Data exists, but no settings are saved',
      description:
        'The database already holds accounts, but neither saved settings nor a complete configuration file were found (typically a platform installed before the installer, started with the published image, which does not contain your bde.config.yml). The installer is not opened: it would replace your settings. No data is touched.',
      steps: [
        'If you had installed the platform from the browser, put back the last nightly backup: `./scripts/restore.sh --auto`. That is all.',
        'Otherwise it predates the installer: put your original `bde.config.yml` and `.env` in the project folder.',
        'Build the image on the spot: `docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build`: they are then imported into the database, once.',
        'See "If your platform predates the installer" in the upgrading guide.',
      ],
    },
  },
  migration: {
    icon: 'database',
    fr: {
      title: 'La mise à jour de la base de données a échoué',
      description:
        "La plateforme n'a pas pu préparer sa base de données. Elle reste arrêtée plutôt que de travailler sur une base dans un état incertain.",
      steps: FROM_NIGHTLY.fr,
    },
    en: {
      title: 'The database update failed',
      description:
        'The platform could not prepare its database. It stays stopped rather than working on a database in an uncertain state.',
      steps: FROM_NIGHTLY.en,
    },
  },
};

const RELEASE = /^\d+\.\d+\.\d+$/;

/** The title of a problem, for the logs. */
export function problemTitle(kind, lang) {
  const text = PROBLEMS[kind] ?? PROBLEMS.migration;
  return (text[lang] ?? text.fr).title;
}

/** What to do about a problem, with the command that starts THIS platform again: `docker compose up -d`, or the one that builds. */
export function problemSteps(kind, lang, local = false, { previous = '', backup = '' } = {}) {
  const text = PROBLEMS[kind] ?? PROBLEMS.migration;
  const copy = text[lang] ?? text.fr;
  const steps = (local && copy.localSteps) || (!backup && copy.withoutCopy) || copy.steps;
  const release = RELEASE.test(previous) ? previous : 'X.Y.Z';
  return steps.map((step) => {
    const said = step.replaceAll('{previous}', release);
    if (!local) return said;
    return said
      .replaceAll(`\`${START_COMMAND}\``, `\`${BUILD_COMMAND}\``)
      .replaceAll(`\`${START_COMMAND} --force-recreate\``, `\`${BUILD_COMMAND} --force-recreate\``);
  });
}

const LABELS = {
  fr: {
    operator: 'Pour la personne qui gère le serveur',
    visitor:
      "Si ce n'est pas vous, prévenez-la : la plateforme sera de nouveau disponible dès que ce sera corrigé.",
    variables: 'Réglages à vérifier',
    code: "Code d'erreur",
    backup: 'Copie de sécurité',
    migrations: 'Migrations concernées',
    version: 'Version de la plateforme',
    waiting: 'Nouvelle tentative automatique dans quelques secondes.',
    switchTo: 'English',
    switchLang: 'en',
  },
  en: {
    operator: 'For the person who runs the server',
    visitor:
      'If that is not you, let them know: the platform will be available again as soon as this is fixed.',
    variables: 'Settings to check',
    code: 'Error code',
    backup: 'Safety copy',
    migrations: 'Migrations involved',
    version: 'Platform version',
    waiting: 'Trying again automatically in a few seconds.',
    switchTo: 'Français',
    switchLang: 'fr',
  },
};

const ICONS = {
  alert:
    '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  database:
    '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
};

/** The tokens of src/app/globals.css (a test keeps them equal), so that this page looks like the app. */
export const PAGE_STYLE = `
:root{color-scheme:light dark;--bg:#eceef1;--surface:#ffffff;--surface-2:#f2f3f5;--ink:#14161a;--muted:#5a606a;--danger:#b42318;--shadow-1:0 1px 2px rgba(16, 24, 40, 0.05), 0 8px 24px -14px rgba(16, 24, 40, 0.14);--radius-2xl:24px}
@media (prefers-color-scheme:dark){:root{--bg:#0e1012;--surface:#181b1f;--surface-2:#22262b;--ink:#eceef1;--muted:#9aa1ab;--danger:#ff8a7a;--shadow-1:0 0 0 1px rgba(255, 255, 255, 0.05)}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:1.5rem;background:var(--bg);color:var(--ink);font-family:system-ui,sans-serif;font-weight:500;line-height:1.5;-webkit-font-smoothing:antialiased}
main{width:100%;max-width:32rem;background:var(--surface);box-shadow:var(--shadow-1);border-radius:var(--radius-2xl);padding:1.5rem}
.icon{display:flex;width:2.5rem;height:2.5rem;margin:0 auto .75rem;align-items:center;justify-content:center;border-radius:9999px;background:var(--surface-2);color:var(--muted)}
.icon.alert{color:var(--danger)}
h1{margin:0;text-align:center;font-size:1.25rem;font-weight:800;letter-spacing:-.02em;line-height:1.2}
.lead{margin:.5rem 0 0;text-align:center;font-size:.875rem;color:var(--muted)}
h2{margin:1.5rem 0 .5rem;font-size:.875rem;font-weight:700}
ol{margin:0;padding-left:1.25rem;font-size:.875rem}
li{margin:.25rem 0}
code{padding:.1rem .45rem;border-radius:.5rem;background:var(--surface-2);font-family:ui-monospace,monospace;font-size:.8125rem}
.meta{margin:.75rem 0 0;font-size:.875rem}
.small{margin:1rem 0 0;font-size:.75rem;color:var(--muted)}
.wait{margin:1rem 0 0;text-align:center;font-size:.875rem;color:var(--muted)}
a{color:var(--muted);text-underline-offset:4px}
a:hover,a:focus-visible{color:var(--ink)}
a:focus-visible{outline:3px solid var(--ink);outline-offset:2px;border-radius:.5rem}
footer{margin-top:1rem;text-align:center;font-size:.75rem}
`.trim();

const escapeHtml = (text) =>
  String(text).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

/** A sentence with `code` spans, escaped. */
const inline = (text) =>
  escapeHtml(text).replace(/`([^`]+)`/g, (_, code) => `<code>${code}</code>`);

/** "fr" or "en": `?lang=` first, then the browser's preference, French by default. */
export function pickLanguage(url, acceptLanguage) {
  // What leaves this function is one of two constants, never a piece of the request (it ends up in the markup of the page).
  const asked = /[?&]lang=(fr|en)\b/.exec(url ?? '')?.[1];
  if (asked === 'en') return 'en';
  if (asked === 'fr') return 'fr';
  const header = String(acceptLanguage ?? '').toLowerCase();
  const fr = header.indexOf('fr');
  const en = header.indexOf('en');
  return en !== -1 && (fr === -1 || en < fr) ? 'en' : 'fr';
}

const BACKUP_FILE = /^pre-update_\d{8}T\d{6}Z_v[0-9A-Za-z.+-]{1,40}\.sql\.gz$/;
const MIGRATION_NAME = /^[0-9]{14}_[A-Za-z0-9_]{1,80}$/;
const VERSION = /^[0-9A-Za-z.+-]{1,40}$/;

/** The page for a problem: `{ kind, code, variables }`, in `lang`. `retry` makes it ask again by itself; `local` is `isLocalBuild`. */
export function renderProblemPage(problem, lang, retry, local = false) {
  const text = PROBLEMS[problem.kind] ?? PROBLEMS.migration;
  const copy = text[lang] ?? text.fr;
  const labels = LABELS[lang] ?? LABELS.fr;
  const variables = (problem.variables ?? []).filter((name) => /^[A-Z][A-Z0-9_]{1,63}$/.test(name));
  const code = /^P\d{4}$/.test(problem.code ?? '') ? problem.code : '';

  const refresh = retry ? `<meta http-equiv="refresh" content="${RETRY_SECONDS}">` : '';
  const variablesBlock =
    variables.length > 0
      ? `<p class="meta"><strong>${escapeHtml(labels.variables)}</strong> : ${variables
          .map((name) => `<code>${escapeHtml(name)}</code>`)
          .join(', ')}</p>`
      : '';
  const codeBlock = code
    ? `<p class="meta"><strong>${escapeHtml(labels.code)}</strong> : <code>${code}</code></p>`
    : '';
  // Only what looks like what the supervisor writes goes on the page: a file name of ours, migration names, a version.
  const backup = BACKUP_FILE.test(problem.backup ?? '') ? problem.backup : '';
  const migrations = (problem.migrations ?? [])
    .filter((name) => MIGRATION_NAME.test(name))
    .slice(0, 5);
  const version = VERSION.test(problem.version ?? '') ? problem.version : '';
  const facts = [
    backup &&
      `<p class="meta"><strong>${escapeHtml(labels.backup)}</strong> : <code>${escapeHtml(backup)}</code></p>`,
    migrations.length > 0 &&
      `<p class="meta"><strong>${escapeHtml(labels.migrations)}</strong> : ${migrations.map((name) => `<code>${escapeHtml(name)}</code>`).join(', ')}</p>`,
    version &&
      `<p class="meta"><strong>${escapeHtml(labels.version)}</strong> : <code>${escapeHtml(version)}</code></p>`,
  ]
    .filter(Boolean)
    .join('\n');

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
${refresh}
<title>${escapeHtml(copy.title)}</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<main>
<div class="icon ${text.icon === 'alert' ? 'alert' : ''}"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[text.icon]}</svg></div>
<h1>${inline(copy.title)}</h1>
<p class="lead">${inline(copy.description)}</p>
<h2>${escapeHtml(labels.operator)}</h2>
<ol>${problemSteps(problem.kind, lang, local, { previous: problem.previous, backup })
    .map((step) => `<li>${inline(step)}</li>`)
    .join('')}</ol>
${variablesBlock}
${facts}
${codeBlock}
<p class="small">${escapeHtml(labels.visitor)}</p>
${retry ? `<p class="wait" role="status">${escapeHtml(labels.waiting)}</p>` : ''}
<footer><a href="?lang=${labels.switchLang}" lang="${labels.switchLang}">${escapeHtml(labels.switchTo)}</a></footer>
</main>
</body>
</html>
`;
}
