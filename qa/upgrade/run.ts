import { appendFileSync, existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Client } from 'pg';
import { checkInvariants, describeViolations } from '../invariants';
import { tableCell } from '../markdown';
import { forgeSessionCookie, SESSION_COOKIE } from '../personas';
import { Report } from '../security/core';
import {
  diffBoxes,
  diffCounts,
  diffFeeds,
  diffRoles,
  parseFeed,
  rewriteProblems,
  sameCounts,
  tickedBoxes,
  type ArchiveFacts,
  type FeedEvent,
  type RoleFacts,
} from './compare';
import { COUNTED_TABLES, fixtureSql, OCCURRENCE_TABLES, OLD } from './fixture';
import { CURRENT, fixtureSqlCurrent } from './fixture-proposals';
import {
  conversionOf,
  EXPECTED,
  OLD_TEMPLATES,
  REMINDER_SUBJECT,
  sameJson,
  templatesAs,
  templatesOf,
  writeTemplates,
} from './fixture-templates';
import {
  appAt,
  archiveHolds,
  archivesOf,
  CLOCK,
  clockAt,
  eventually,
  keysOf,
  leftovers,
  liveNight,
  logoPath,
  logoServed,
  logsAreClean,
  MOCK_CLIENT,
  problemsOf,
  readArchive,
  sendLogo,
  signInWithFortyTwo,
  startFortyTwo,
} from './server';
import {
  answersOf,
  FORM,
  readSending,
  SENT_EVENTS,
  STAFF_FORM_CONFIG,
  writeSentEvents,
} from './fixture-staff-form';
import { NOTIFICATION_BOXES, run, SECRETS_ALERT, Stack } from './stack';
import { backupFileName } from '../../docker/safe-update.mjs';
import { addWorktree, removeWorktree } from '../worktree.mjs';

/**
 * Updates, played the way the guide of upgrading says an operator does them: a platform of an old version with data in it, the
 * folder moved to the version under test, `docker compose up -d`, a check; then a backup and its restore, and the way back to
 * the old version with the copy the platform made by itself. What the old version says about its own data (its calendar feeds,
 * its roles, the rows of its tables) is the reference the new one is held to: no date moved, no right lost, nothing missing.
 *
 *   tsx qa/upgrade/run.ts --from 1.0.0|1.1.0|1.2.0|1.3.0|1.4.0|1.5.0|1.6.0|1.6.1|1.6.2|1.7.0 [--report report.json]
 *
 * A version that has no tag yet is played from `QA_UPGRADE_REF`, the commit its release is made of: its image is then built from its folder.
 *
 * The image of the version under test is built before (`docker build -t bde-network:local .`, the name of
 * `docker-compose.build.yml`); the old ones come from their tag (1.0.0 was never published: it is built from its folder, as its
 * compose file says) or from the registry. The folder is a worktree of this repository, thrown away at the end.
 */

const flag = (name: string): string | undefined => {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
};

const VERSIONS = [
  '1.0.0',
  '1.1.0',
  '1.2.0',
  '1.3.0',
  '1.4.0',
  '1.5.0',
  '1.6.0',
  '1.6.1',
  '1.6.2',
  '1.7.0',
] as const;

/**
 * From 1.3.0 on the schema has the proposal circuit and the repeat rules: the old version holds the data of `fixture-proposals.ts`
 * and there is no conversion of the roles to check; only the notification templates' tables are new. Before, the data is that of
 * `fixture.ts`. A version is updated with migrations to apply, and the platform then makes its copy of the database first, or with none (1.6.0
 * to 1.6.1), and it makes no copy: the way back is then the operator's own backup.
 */
const holdsProposals = (from: (typeof VERSIONS)[number]) =>
  VERSIONS.indexOf(from) >= VERSIONS.indexOf('1.3.0');

/**
 * From 1.6.0 on the platform backs itself up every night: the old version is a server that has lived (`server.ts`): its own keys, a logo,
 * nights that went by, everybody's Discord and Slack ids (1.6.0 already asks them).
 */
const hasNights = (from: (typeof VERSIONS)[number]) =>
  VERSIONS.indexOf(from) >= VERSIONS.indexOf('1.6.0');

/** 1.6.0 wrote the keys of the platform in its archives; 1.6.1 no longer does, and the update has nothing to take out of them. */
const archivesHoldKeys = (from: (typeof VERSIONS)[number]) => from === '1.6.0';

/** The BDE that comes from 1.6.1 or 1.6.2 (the same but for two corrections) had customised its notifications (`fixture-templates.ts`): the update makes a style of what they repeat. */
const hasTemplates = (from: (typeof VERSIONS)[number]) => from === '1.6.1' || from === '1.6.2';

/** The BDE that comes from 1.7.0 sends its events by the form of its staff (`fixture-staff-form.ts`): the update makes fields and answers of it. */
const hasStaffForm = (from: (typeof VERSIONS)[number]) =>
  VERSIONS.indexOf(from) >= VERSIONS.indexOf('1.7.0');

interface Facts {
  counts: Record<string, number>;
  roles: RoleFacts[];
  users: string[];
  events: string[];
  migrations: number;
}

async function readFacts(db: Client): Promise<Facts> {
  const present = new Set(
    (
      await db.query(
        `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`,
      )
    ).rows.map((row) => String(row.table_name)),
  );
  const counts: Record<string, number> = {};
  for (const table of [...COUNTED_TABLES, ...OCCURRENCE_TABLES]) {
    if (!present.has(table)) continue;
    counts[table] = Number(
      (await db.query(`SELECT count(*)::int AS n FROM "${table}"`)).rows[0]?.n,
    );
  }
  const roles = (
    await db.query(`SELECT "name", "permissions" FROM "Role" ORDER BY "name"`)
  ).rows.map((row) => ({ name: String(row.name), permissions: row.permissions as string[] }));
  const users = (
    await db.query(
      `SELECT u."login" || '|' || u."status"::text || '|' || coalesce(r."name", '') AS v FROM "User" u LEFT JOIN "Role" r ON r."id" = u."roleId" ORDER BY 1`,
    )
  ).rows.map((row) => String(row.v));
  const events = (
    await db.query(
      `SELECT "title" || '|' || "status"::text || '|' || to_char("startsAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI') AS v FROM "Event" ORDER BY 1`,
    )
  ).rows.map((row) => String(row.v));
  const migrations = Number(
    (
      await db.query(
        `SELECT count(*)::int AS n FROM "_prisma_migrations" WHERE "finished_at" IS NOT NULL AND "rolled_back_at" IS NULL`,
      )
    ).rows[0]?.n,
  );
  return { counts, roles, users, events, migrations };
}

/** The calendar links of the fixture: a member, those who hold drafts and proposals in theirs, and the BDE's. */
const feedPaths = (proposals: boolean): Record<string, string> =>
  proposals
    ? {
        member: `/api/calendar/${CURRENT.tokens.member}`,
        proposer: `/api/calendar/${CURRENT.tokens.proposer}`,
        validator: `/api/calendar/${CURRENT.tokens.validator}`,
        bde: `/api/calendar/bde/${CURRENT.tokens.bde}`,
      }
    : {
        member: `/api/calendar/${OLD.tokens.member}`,
        treasurer: `/api/calendar/${OLD.tokens.treasurer}`,
        bde: `/api/calendar/bde/${OLD.tokens.bde}`,
      };

type Feeds = Record<string, FeedEvent[]>;

async function readFeeds(stack: Stack, paths: Record<string, string>): Promise<Feeds> {
  const result: Feeds = {};
  for (const [name, path] of Object.entries(paths)) {
    const response = await fetch(`${stack.base}${path}`, { signal: AbortSignal.timeout(30_000) });
    result[name] = response.status === 200 ? parseFeed(await response.text()) : [];
  }
  return result;
}

/**
 * The page that says "not found", once Next.js has started to stream a page: it marks itself (no-index and the fallback marker);
 * the words "Page not found" are in the payload of every page and say nothing.
 */
const isNotFound = (body: string): boolean =>
  /name="robots" content="noindex/.test(body) && /NEXT_HTTP_ERROR_FALLBACK/.test(body);

/**
 * A page that shows nothing to the person who asked: not found, or sent elsewhere (a redirect Next.js has started to stream answers 200 and
 * says it in a meta tag, `qa/access/http.ts`).
 */
const isDenied = (answer: { status: number; location: string | null; body: string }): boolean =>
  answer.status === 404 ||
  answer.location !== null ||
  isNotFound(answer.body) ||
  /<meta id="__next-page-redirect"/.test(answer.body);

/** A page as a signed-in person (a cookie signed with the platform's own secret, kept through the update) asks for it. */
async function page(stack: Stack, path: string, login?: string) {
  const cookie = login
    ? `${SESSION_COOKIE}=${await forgeSessionCookie(login, stack.authSecret)}`
    : null;
  const response = await fetch(`${stack.base}${path}`, {
    redirect: 'manual',
    headers: cookie ? { cookie } : {},
    signal: AbortSignal.timeout(30_000),
  });
  return {
    status: response.status,
    location: response.headers.get('location'),
    body: await response.text(),
  };
}

/** Everybody gave their Discord and Slack ids, as the members do one by one: each their own (an id given twice is refused, and told to the owners). */
const giveIds = (db: Client) =>
  db.query(
    `UPDATE "User" SET "discordUserId" = '3482910475' || lpad((hashtext("id") & 67108863)::text, 8, '0'), "slackUserId" = 'U04' || upper(left(md5("id"), 8))`,
  );

export async function playUpgrade(from: (typeof VERSIONS)[number], report: Report): Promise<void> {
  const area = `upgrade from ${from}`;
  const check = (name: string, ok: boolean, detail = '') => report.check(area, name, ok, detail);
  const index = VERSIONS.indexOf(from);
  const proposals = holdsProposals(from);
  const paths = feedPaths(proposals);
  const sha = process.env.QA_UPGRADE_SHA ?? run('git', ['rev-parse', 'HEAD']).out;
  const dir = mkdtempSync(join(tmpdir(), `qa-upgrade-${from}-`));
  const project = run('git', ['rev-parse', '--show-toplevel']).out;
  const released = run('git', ['rev-parse', '--verify', '--quiet', `refs/tags/v${from}`], {
    cwd: project,
  }).ok;
  const ref = released ? `v${from}` : (process.env.QA_UPGRADE_REF ?? `v${from}`);
  const image = released ? undefined : `bde-network:upgrade-${from}`;
  try {
    addWorktree(project, dir, ref);
  } catch (error) {
    check(`the folder of version ${from} could be checked out`, false, String(error).slice(0, 300));
    return;
  }
  const stack = new Stack(dir, `qaupg${index}`, 3200 + index, 55440 + index);
  const nights = hasNights(from);
  const templated = hasTemplates(from);
  const staffForm = hasStaffForm(from);
  if (staffForm) stack.moreOfEvents = STAFF_FORM_CONFIG;
  const fortyTwo = nights ? startFortyTwo(project) : null;
  /** The folder at the old version or at the one under test, the platform's clock at a moment. */
  const prepareOld = (now: string = CLOCK.noon) =>
    stack.prepare({
      mountsConfig: from !== '1.0.0',
      build: false,
      image,
      app: nights ? appAt(project, now) : clockAt(project, now),
    });
  const prepareNew = (now: string = CLOCK.noon) =>
    stack.prepare({
      mountsConfig: true,
      build: true,
      app: nights ? appAt(project, now) : clockAt(project, now),
    });

  try {
    // ---- 1. the old platform, with its data ------------------------------------------------------------------------------
    stack.writeEnvironment(nights ? { AUTH_SECRET: '', ...MOCK_CLIENT } : {});
    const builds = from === '1.0.0'; // never published: its compose file builds the image from the folder
    prepareOld(CLOCK.early);
    if (image) {
      const built = run('docker', ['build', '-q', '-t', image, '.'], { cwd: dir });
      check(`version ${from} is built from its folder`, built.ok, built.out.slice(-300));
    }
    const started = stack.up({ build: builds });
    check(`version ${from} starts`, started.ok, started.ok ? '' : started.out.slice(-400));
    const oldReady = await stack.healthy(builds ? 600 : 300);
    check(
      `version ${from} answers`,
      oldReady !== null,
      oldReady === null ? stack.logs(30).slice(-600) : `${Math.round(oldReady)} ms`,
    );
    if (oldReady === null) return;

    const hasOccurrences = await stack.database(async (db) => {
      const found = await db.query(`SELECT to_regclass('"EventOccurrence"') AS t`);
      return found.rows[0]?.t !== null;
    });
    await stack.database((db) =>
      db.query(proposals ? fixtureSqlCurrent() : fixtureSql({ occurrences: hasOccurrences })),
    );

    if (templated) await stack.database(writeTemplates);
    if (staffForm) await stack.database(writeSentEvents);

    // ---- 1 bis. a server that has lived: its own keys, a logo, two nights ------------------------------------------------------------
    const oldArchives: ArchiveFacts[] = [];
    let keys = { auth: '', settings: '' };
    let oldLogo = '';
    if (nights) {
      keys = keysOf(stack);
      check(
        'the platform made its own keys, in its volume (nothing in .env)',
        keys.auth.length >= 32 && keys.settings.length >= 32,
        `${keys.auth.length} and ${keys.settings.length} characters`,
      );
      stack.authSecret = keys.auth;
      report.watch('auth secret', keys.auth);
      report.watch('settings key', keys.settings);
      await stack.database(giveIds);
      const sent = await sendLogo(stack, 128);
      check('the owner had sent a logo on the old version', sent.ok, sent.detail);
      oldLogo = sent.path;
      for (const night of [CLOCK.firstNight, CLOCK.secondNight]) {
        const name = await liveNight(stack, prepareOld, night, check);
        if (!name) return;
        oldArchives.push(readArchive(stack, name));
      }
      check(
        archivesHoldKeys(from)
          ? 'the archives of the old version carry the keys of the platform in clear (what the update must take out)'
          : 'the archives of the old version hold no key',
        oldArchives.every(
          (archive) => 'secrets.tar' in archive.members === archivesHoldKeys(from),
        ) && oldArchives.every((archive) => 'logo.tar' in archive.members),
        oldArchives
          .map((archive) => `${archive.name}: ${Object.keys(archive.members).join(' ')}`)
          .join('; '),
      );
    }

    const reminderPage = '/en/notifications?type=eventReminder&scope=email';
    const readsTemplates = async (name: string) => {
      const shown = await page(stack, reminderPage, OLD.owner);
      check(
        name,
        shown.status === 200 && !isDenied(shown) && shown.body.includes(REMINDER_SUBJECT),
        `${shown.status} ${shown.location ?? ''}`,
      );
    };
    /** What the update made of the templates: read once the platform has done it. */
    const converted = async (name: string) => {
      const facts = await eventually(async () => {
        const now = await stack.database(conversionOf);
        return now.status === 'done' ? now : undefined;
      });
      check(
        name,
        facts !== undefined &&
          sameJson(facts.style, EXPECTED.style) &&
          facts.templates === templatesAs(EXPECTED.templates) &&
          facts.history === OLD_TEMPLATES.length &&
          facts.audit === 1,
        JSON.stringify(facts ?? 'the conversion is not done').slice(0, 600),
      );
    };
    if (templated)
      await readsTemplates('the owner reads the messages they changed on the old version');

    /** What whoever sends the events finds on the page of each of them. */
    const sendings = async () => {
      const found: Record<string, unknown> = {};
      for (const { id } of SENT_EVENTS) {
        const shown = await page(stack, `/en/events/${id}`, CURRENT.validator);
        found[id] = readSending(shown.body);
      }
      return found;
    };
    const sendingsBefore = staffForm ? await sendings() : {};
    if (staffForm) {
      const read = Object.values(sendingsBefore) as ReturnType<typeof readSending>[];
      check(
        'the old version reads what was sent, and fills the form of the staff for what is not (the comparisons below mean something)',
        SENT_EVENTS.every(({ shown }, at) => {
          const { shown: said, filled } = read[at]!;
          return said === shown && filled.length === (shown === 'Sent' ? 0 : 1);
        }) && read[0]?.filled[0]?.length === 15,
        JSON.stringify(read).slice(0, 900),
      );
    }
    /** The same events, in the version under test: the answers, and the same pages. */
    const staffFormKept = async (when: string) => {
      const answers = await stack.database((db) =>
        db.query(
          `SELECT "id", "formAnswers" FROM "Event" WHERE "id" LIKE 'upg7-%' OR "intraOrganizerLogin" IS NOT NULL`,
        ),
      );
      const wrong = SENT_EVENTS.filter(
        ({ id, said }) =>
          !sameJson(answers.rows.find((row) => row.id === id)?.formAnswers, answersOf(said)),
      );
      check(
        `${when}: what each event said to the staff is its answers to the form, value for value`,
        wrong.length === 0 && answers.rows.length === SENT_EVENTS.length,
        wrong.map(({ id }) => id).join(', ') || `${answers.rows.length} events`,
      );
      const now = await sendings();
      check(
        `${when}: what was sent is still sent, and the form of the staff opens with the same address for the others`,
        sameJson(now, sendingsBefore),
        sameJson(now, sendingsBefore) ? '' : JSON.stringify(now).slice(0, 900),
      );
    };

    const before = await stack.database(readFacts);
    const feedsBefore = await readFeeds(stack, paths);
    const sizes = Object.entries(feedsBefore)
      .map(([name, feed]) => `${name} ${feed.length}`)
      .join(', ');
    check(
      `the old version gives calendar files with the data in them (the comparison below means something)`,
      (feedsBefore.member?.length ?? 0) >= (proposals ? 25 : 15) &&
        (feedsBefore.bde?.length ?? 0) >= (proposals ? 25 : 15),
      `${sizes} events`,
    );
    if (proposals) {
      const member = feedsBefore.member?.length ?? 0;
      const proposer = feedsBefore.proposer?.length ?? 0;
      const validator = feedsBefore.validator?.length ?? 0;
      check(
        'the old version tells the rights apart in its calendar files: only a validator holds drafts and proposals (a proposer, who only proposes, has the same file as a member)',
        validator > member && proposer === member,
        `validator ${validator}, proposer ${proposer}, member ${member}`,
      );
      const held = await stack.database((db) => checkInvariants(db));
      check(
        'the data of the old version satisfies the invariants of the database (it is what a board could hold)',
        held.length === 0,
        held.length === 0 ? 'none broken' : describeViolations(held),
      );
    }

    // ---- 2. the backup an operator makes before updating ---------------------------------------------------------------------
    stack.ensureBackups();
    const backedUp = stack.script('backup.sh');
    const backupFile = readdirSync(join(dir, 'backups'))
      .filter((name) => name.startsWith('bde-backup-'))
      .sort()
      .pop();
    check(
      'the backup before the update is made',
      backedUp.ok,
      backedUp.ok ? '' : backedUp.out.slice(-300),
    );

    // A copy before an update that the old version left in its volume `backups` (the versions that have one): the update must bring it
    // along, into the folder of the backups, without anybody doing anything.
    // Its date is counted from the platform's clock, which deletes a copy older than 90 days.
    const LEGACY_COPY = backupFileName(new Date(Date.parse(CLOCK.noon) - 30 * 86_400_000), from);
    const legacyVolume = stack.compose('exec', '-T', 'app', 'test', '-d', '/backups').ok;
    if (legacyVolume) {
      const made = stack.compose(
        'exec',
        '-T',
        'app',
        'sh',
        '-c',
        `printf "%s\\n" "-- copy of the old volume" "-- PostgreSQL database dump complete" | gzip > /backups/${LEGACY_COPY}`,
      );
      check(
        'a copy before an update is in the old volume `backups`',
        made.ok,
        made.out.slice(-200),
      );
    }

    // ---- 3. the update: the new code, then docker compose up -d --------------------------------------------------------
    const switched = run('git', ['checkout', '--detach', '-f', sha], { cwd: dir });
    check('the folder is moved to the version under test', switched.ok, switched.out.slice(-300));
    prepareNew();
    const updated = stack.up({ build: false });
    check(
      'docker compose up -d goes through',
      updated.ok,
      updated.ok ? '' : updated.out.slice(-500),
    );
    const newReady = await stack.healthy(300);
    check(
      'the platform answers after the update, within 5 minutes',
      newReady !== null,
      newReady === null ? stack.logs(40).slice(-800) : `${Math.round(newReady)} ms`,
    );
    if (newReady === null) return;

    const after = await stack.database(readFacts);
    const expectedMigrations = stack.migrationsHere();
    check(
      'every migration of the new version is applied',
      after.migrations === expectedMigrations,
      `${before.migrations} before, ${after.migrations} after, ${expectedMigrations} in the folder`,
    );
    const lost = diffCounts(before.counts, after.counts);
    check(
      'no row is lost, none appears by itself',
      lost.length === 0,
      lost.join('; ') || 'every table has its rows',
    );
    const roleProblems = diffRoles(before.roles, after.roles);
    check(
      proposals
        ? 'the roles are the same, right for right (proposing, validating, the shared calendar)'
        : 'the roles are the same, with events.manage converted and nothing else changed',
      roleProblems.length === 0,
      roleProblems.join('; ') || `${after.roles.length} roles`,
    );
    check(
      'the members are the same, with the same status and role',
      JSON.stringify(before.users) === JSON.stringify(after.users),
      JSON.stringify(after.users),
    );
    check(
      'the events are the same (title, status, first date)',
      JSON.stringify(before.events) === JSON.stringify(after.events),
      before.events.filter((event) => !after.events.includes(event)).join('; ') ||
        `${after.events.length} events`,
    );
    const feedsAfter = await readFeeds(stack, paths);
    for (const name of Object.keys(paths)) {
      const problems = diffFeeds(feedsBefore[name] ?? [], feedsAfter[name] ?? []);
      check(
        `the ${name} calendar file says the same thing before and after (every date, hour and cancellation)`,
        problems.length === 0,
        problems.slice(0, 5).join('; ') || `${feedsAfter[name]?.length} events`,
      );
    }
    if (!proposals) {
      const converted = await stack.database((db) =>
        db.query(
          `SELECT count(*)::int AS n FROM "AuditLog" WHERE "id" = 'audit-event-proposals-migration'`,
        ),
      );
      check(
        'the conversion of the roles is written in the audit log',
        Number(converted.rows[0]?.n) === 1,
        `${converted.rows[0]?.n} entry`,
      );
    }
    const violations = await stack.database((db) => checkInvariants(db));
    check(
      'the invariants of the database hold',
      violations.length === 0,
      violations.length === 0 ? 'none broken' : describeViolations(violations),
    );
    const migrates = expectedMigrations > before.migrations;
    const copies = stack.compose('exec', '-T', 'app', 'ls', '/auto-backups/pre-update');
    const copied = copies.out
      .split(/\r?\n/)
      .some((name) => /^pre-update_/.test(name) && name !== LEGACY_COPY);
    check(
      migrates
        ? 'the platform made a copy of the database by itself before applying the migrations'
        : 'there is no migration to apply, so the platform makes no copy of the database',
      copied === migrates,
      copies.out.slice(0, 200) || '(no copy)',
    );
    if (legacyVolume) {
      check(
        'the copy of the old volume `backups` was carried into the folder of the backups (pre-update/), and the old volume still has it',
        copies.out.split(/\r?\n/).includes(LEGACY_COPY) &&
          stack
            .compose('exec', '-T', 'app', 'ls', '/legacy-backups')
            .out.split(/\r?\n/)
            .includes(LEGACY_COPY),
        copies.out.slice(0, 300),
      );
    }
    if (migrates) {
      const onHost = existsSync(join(dir, 'backups', 'auto', 'pre-update'));
      check(
        'the copies are on the host, in backups/auto/pre-update (they survive docker compose down -v)',
        onHost,
        onHost ? '' : 'not there',
      );
    }

    // ---- 3 bis. the archives of the nights before are rewritten without the keys, by the platform itself ------------------------------
    if (nights) {
      const names = oldArchives.map((archive) => archive.name);
      if (archivesHoldKeys(from)) {
        // The loop looks a minute after the start and says it when it is done; nobody did anything.
        const said = await eventually(() =>
          /2 sauvegarde\(s\) gardée\(s\) réécrite\(s\) sans les clés/.test(stack.logs(200))
            ? true
            : undefined,
        );
        check(
          'the platform says it rewrote the two archives without its keys, by itself',
          said === true,
          said ? '' : stack.logs(30).slice(-500),
        );
      }
      check(
        'no archive is lost and none appears',
        archivesOf(stack).join() === names.join(),
        archivesOf(stack).join(', '),
      );
      const rewritten = names.map((name) => readArchive(stack, name));
      const wrong = problemsOf(rewritten);
      check(
        'each archive matches its manifest (size and SHA-256 of every file), and neither lists the keys',
        wrong.length === 0,
        wrong.join('; ') || rewritten.map((a) => Object.keys(a.members).join(' ')).join('; '),
      );
      const changed = rewritten.flatMap((archive, at) =>
        rewriteProblems(oldArchives[at]!, archive).map((problem) => `${archive.name}: ${problem}`),
      );
      check(
        'nothing else of them changed: the same database and logo to the byte, the same rights, owner and date',
        changed.length === 0,
        changed.join('; ') || rewritten.map((archive) => archive.file).join('; '),
      );
      check(
        'neither key is anywhere in them any more',
        !names.some((name) => archiveHolds(stack, name, [keys.auth, keys.settings])),
      );
      check(
        'nothing half made is left in the folder',
        leftovers(stack).length === 0,
        leftovers(stack).join(', '),
      );
      const now = keysOf(stack);
      check(
        'the platform kept its keys, and its logs say none',
        now.auth === keys.auth &&
          now.settings === keys.settings &&
          logsAreClean(stack, [keys.auth, keys.settings]),
      );
      const path = await logoPath(stack);
      check(
        'the logo sent on the old version is still the one shown',
        path === oldLogo && (await logoServed(stack, path, 128)),
        path,
      );
    }

    if (templated) {
      await converted(
        'the templates of before are tidied up: the look they repeated is the style of the BDE, what was written twice is written once, what one channel said stays on it, and the old ones are in the history',
      );
      const said = await page(stack, '/en/notifications', OLD.owner);
      check(
        'the page of the notifications says that the settings were carried over',
        said.body.includes('>Your settings were carried over<'),
        `${said.status}`,
      );
      await readsTemplates('and the page of the reminder still has the subject the BDE wrote');
    }

    if (staffForm) {
      await staffFormKept('after the update');
      const settings = await page(stack, '/en/settings?section=staff', OLD.owner);
      check(
        'the owner finds the form of the staff in the settings, with its address and its fields',
        settings.status === 200 &&
          [...settings.body.matchAll(/value="([^"]*)"/g)].some(([, value]) => value === FORM) &&
          settings.body.includes('Titre affiché'),
        `${settings.status} ${settings.location ?? ''}`,
      );
    }

    // The notification templates came with this update: their tables are there and hold nothing (every notification is still the
    // platform's own, byte for byte: the golden files hold that), the page where they are customised opens for the owner and for
    // the Admin role, and a role that was not given the right is turned away like any other page.
    if (!templated) {
      const tables = await stack.database((db) =>
        db.query(
          `SELECT (SELECT count(*) FROM "NotificationTemplate")::int AS templates, (SELECT count(*) FROM "NotificationTemplateVersion")::int AS versions, (SELECT count(*) FROM "NotificationMention")::int AS mentions`,
        ),
      );
      check(
        'the tables of the notification templates are there and empty: every notification is still the platform’s own',
        Number(tables.rows[0]?.templates) === 0 &&
          Number(tables.rows[0]?.versions) === 0 &&
          Number(tables.rows[0]?.mentions) === 0,
        JSON.stringify(tables.rows[0]),
      );
    }
    // The stack posts on Discord and Slack (see `writeEnvironment`), and from 1.6.0 the platform asks everybody for their id on each platform
    // the BDE posts on. An update must not shut the owner out: they are shown the step to give theirs (the platform answers, with the gate and
    // not a page), and `qa/browsers/mention-ids.spec.ts` plays giving it. The ids are then given to every account, as they would be by the
    // members one by one, so that the checks below see the pages as they are for people who have answered.
    const idsBefore = await stack.database((db) =>
      db.query(
        `SELECT count(*)::int AS ids FROM "User" WHERE "discordUserId" IS NOT NULL OR "slackUserId" IS NOT NULL`,
      ),
    );
    const asked = await page(stack, '/en/dashboard', OLD.owner);
    if (nights) {
      check(
        'the owner gave their ids on the old version: they are not asked again',
        asked.status === 200 &&
          !asked.location &&
          !asked.body.includes('data-mention-ids-gate') &&
          Number(idsBefore.rows[0]?.ids) === after.users.length,
        `${asked.status} ${asked.location ?? ''} ${idsBefore.rows[0]?.ids} accounts with ids`,
      );
    } else {
      check(
        'the owner of a platform that posts on Discord and Slack is asked for their ids, and is not shut out: the platform answers with the step to give them',
        asked.status === 200 && asked.body.includes('data-mention-ids-gate'),
        `${asked.status} ${asked.location ?? ''}`,
      );
      await stack.database(giveIds);
    }

    const customise = await page(stack, '/en/notifications', OLD.owner);
    check(
      'the owner opens the page where the notifications are customised',
      customise.status === 200 &&
        !isNotFound(customise.body) &&
        customise.body.includes('3. Each notification'),
      `${customise.status} ${customise.location ?? ''}`,
    );
    const noCustomise = await page(
      stack,
      '/en/notifications',
      proposals ? CURRENT.proposer : OLD.reader,
    );
    check(
      'a role that was not given the right to customise notifications is turned away',
      isDenied(noCustomise),
      `${noCustomise.status} ${noCustomise.location ?? ''}`,
    );

    // Publishing on the intra came with this update and is off until an owner turns it on: the table of the requests is there and empty,
    // no event has the fields of the intra (the form asks for them only once it is on), nobody gave a Discord or Slack id, and its pages do
    // not exist, even for the owner.
    if (!staffForm) {
      const intra = await stack.database((db) =>
        db.query(
          `SELECT (SELECT count(*) FROM "IntraRequest")::int AS requests, (SELECT count(*) FROM "Event" WHERE "formAnswers" IS NOT NULL OR "intraOrganizerLogin" IS NOT NULL)::int AS events`,
        ),
      );
      check(
        nights
          ? 'the publication on the intra is still off, and nothing turned it on: no request, no event with its fields'
          : 'the publication on the intra came with this update and changes nothing: no request, no event with its fields, nobody gave an id',
        Number(intra.rows[0]?.requests) === 0 &&
          Number(intra.rows[0]?.events) === 0 &&
          (nights || Number(idsBefore.rows[0]?.ids) === 0),
        JSON.stringify({ ...intra.rows[0], ids: idsBefore.rows[0]?.ids }),
      );
      const intraList = await page(stack, '/en/events/intra', OLD.owner);
      check(
        'the pages of the intra do not exist until an owner turns the publication on',
        isNotFound(intraList.body) || intraList.status === 404,
        `${intraList.status} ${intraList.location ?? ''}`,
      );
    }

    const owner = await page(stack, '/en/settings', OLD.owner);
    check(
      'the settings were copied into the database, and the owner reads them',
      owner.status === 200 && /Platform installed on/.test(owner.body),
      `${owner.status}`,
    );
    // What every version before 1.5.0 wrote, one channel per notification, is read as boxes of the table: the same notifications go
    // to the same channels, no other box is ticked, and the owner sees it. (Nothing of it is rewritten by the update.)
    const boxes = diffBoxes(NOTIFICATION_BOXES, tickedBoxes(customise.body));
    check(
      'each notification keeps its channel: the page of the notifications has on the channels that the old configuration named, and no other',
      boxes.length === 0,
      boxes.join('; ') || `${NOTIFICATION_BOXES.length} boxes`,
    );
    const member = await page(stack, '/en/dashboard', proposals ? CURRENT.member : OLD.member);
    check(
      'a member is still signed in with the cookie of before',
      member.status === 200 && !member.location,
      `${member.status} ${member.location ?? ''}`,
    );
    if (proposals) {
      const validator = await page(stack, '/en/events/review', CURRENT.validator);
      check(
        'the validator finds the proposals to validate, the one of a series included',
        validator.status === 200 &&
          !isNotFound(validator.body) &&
          validator.body.includes('Afterwork partenaires') &&
          validator.body.includes('Atelier cuisine du jeudi'),
        `${validator.status}`,
      );
      const proposer = await page(stack, '/en/events/review', CURRENT.proposer);
      check(
        'the one who only proposes still cannot validate',
        isDenied(proposer),
        `${proposer.status} ${proposer.location ?? ''}`,
      );
      const refused = await page(stack, `/en/events/${CURRENT.events.refused}`, CURRENT.proposer);
      check(
        'the author of a refused proposal still reads the comment, whole',
        refused.status === 200 &&
          refused.body.includes('Voyage surprise') &&
          /Le budget n(&#x27;|')est pas voté/.test(refused.body) &&
          refused.body.includes('Merci de proposer une date plus tard'),
        `${refused.status}`,
      );
      const shared = await page(stack, '/en/events/shared-calendar', CURRENT.shared);
      check(
        'the holder of the shared calendar right still manages the link of the BDE',
        shared.status === 200 && !isNotFound(shared.body),
        `${shared.status}`,
      );
      const notShared = await page(stack, '/en/events/shared-calendar', CURRENT.proposer);
      check(
        'the one who only proposes still cannot manage it',
        isDenied(notShared),
        `${notShared.status} ${notShared.location ?? ''}`,
      );
    } else {
      const treasurer = await page(stack, '/en/events/review', OLD.treasurer);
      check(
        'the treasurer, who could manage events, can validate them',
        treasurer.status === 200 && !isNotFound(treasurer.body),
        `${treasurer.status}`,
      );
      const reader = await page(stack, '/en/events/review', OLD.reader);
      check(
        'the reader, who could only view events, still cannot',
        isDenied(reader),
        `${reader.status} ${reader.location ?? ''}`,
      );
    }
    const pending = await page(stack, '/en/dashboard', proposals ? CURRENT.pending : OLD.pending);
    check(
      'the person waiting is still kept on the waiting page',
      /pending/.test(pending.location ?? ''),
      `${pending.status} ${pending.location ?? ''}`,
    );

    // ---- 4. a backup of the new version, and its restore --------------------------------------------------------------
    // A BDE that customised its notifications on the new version: the backup holds it, and so does the restore.
    await stack.database(async (db) => {
      await db.query(
        `INSERT INTO "NotificationMention" ("id","key","platform","kind","label","externalId","createdByLogin") VALUES ('upg-mention','equipe','discord','role','Le Bureau','223456789012345678','qa-owner')`,
      );
      await db.query(
        `INSERT INTO "NotificationTemplate" ("id","type","scope","content","version","basedOnRevision","updatedAt","updatedByLogin") VALUES ('upg-template','eventProposed','discord','{"above":"{@role:equipe} à vos agendas !","title":"{title} · {place}"}'::jsonb,1,1,now(),'qa-owner')`,
      );
      await db.query(
        `INSERT INTO "NotificationTemplateVersion" ("id","type","scope","version","content","basedOnRevision","action","authorLogin") VALUES ('upg-template-v1','eventProposed','discord',1,'{"above":"{@role:equipe} à vos agendas !","title":"{title} · {place}"}'::jsonb,1,'save','qa-owner')`,
      );
    });
    const second = stack.script('backup.sh');
    check(
      'a backup of the new version is made, with the keys',
      second.ok && !/ATTENTION/.test(second.out),
      second.out.slice(-200),
    );
    const archives = readdirSync(join(dir, 'backups'));
    const dump = archives
      .filter((name) => name.startsWith('bde-backup-'))
      .sort()
      .pop();
    const keysFile = archives
      .filter((name) => name.startsWith('bde-secrets-'))
      .sort()
      .pop();
    await stack.database((db) =>
      db.query(
        `INSERT INTO "AuditLog" ("id","actorLogin","action","targetType","targetLabel") VALUES ('upg-after-backup','qa','test.after_backup','Test','written after the backup')`,
      ),
    );
    if (dump && keysFile) {
      const restored = stack.script(
        'restore.sh',
        join('backups', dump),
        '--secrets',
        join('backups', keysFile),
        '--yes',
      );
      check(
        'the restore of the backup goes through',
        restored.ok,
        restored.ok ? '' : restored.out.slice(-400),
      );
      const back = await stack.healthy(180);
      check(
        'the platform answers after the restore',
        back !== null,
        back === null ? stack.logs(30).slice(-500) : `${Math.round(back)} ms`,
      );
      if (back !== null) {
        const restoredFacts = await stack.database(readFacts);
        const problems = sameCounts(after.counts, restoredFacts.counts);
        const extra = await stack.database((db) =>
          db.query(`SELECT count(*)::int AS n FROM "AuditLog" WHERE "id" = 'upg-after-backup'`),
        );
        const kept = await stack.database((db) =>
          db.query(
            `SELECT (SELECT "content"->>'above' FROM "NotificationTemplate" WHERE "id" = 'upg-template') AS above, (SELECT count(*)::int FROM "NotificationTemplateVersion" WHERE "id" = 'upg-template-v1') AS versions, (SELECT "label" FROM "NotificationMention" WHERE "id" = 'upg-mention') AS mention`,
          ),
        );
        check(
          'a template, its version and the person it mentions are in the backup, and come back with the restore',
          kept.rows[0]?.above === '{@role:equipe} à vos agendas !' &&
            Number(kept.rows[0]?.versions) === 1 &&
            kept.rows[0]?.mention === 'Le Bureau',
          JSON.stringify(kept.rows[0]),
        );
        check(
          'the restore puts the database back exactly as it was at the backup',
          problems.length === 0 && Number(extra.rows[0]?.n) === 0,
          problems.join('; ') || 'the row written after the backup is gone',
        );
      }
    } else {
      check(
        'the backup produced a database archive and an archive of the keys',
        false,
        JSON.stringify(archives),
      );
    }

    await stack.database(async (db) => {
      await db.query(`DELETE FROM "NotificationTemplateVersion" WHERE "id" = 'upg-template-v1'`);
      await db.query(`DELETE FROM "NotificationTemplate" WHERE "id" = 'upg-template'`);
      await db.query(`DELETE FROM "NotificationMention" WHERE "id" = 'upg-mention'`);
    });

    // ---- 4 bis. the server goes on living: a sign-in, a new logo, the next night, an old archive put back -------------------------------
    if (nights) {
      const signedIn = await signInWithFortyTwo(stack);
      const account = await stack.database((db) =>
        db.query(`SELECT "status"::text AS status, "campus" FROM "User" WHERE "login" = 'alice'`),
      );
      check(
        'somebody signs in with 42 after the update, and their account is made (waiting for approval)',
        signedIn.ok && account.rows[0]?.status === 'PENDING',
        `${signedIn.detail} ${JSON.stringify(account.rows[0])}`,
      );
      const sent = await sendLogo(stack, 96);
      check(
        'the owner sends a new logo, and it is the one shown',
        sent.ok && sent.path !== oldLogo,
        sent.detail,
      );

      const night = await liveNight(stack, prepareNew, CLOCK.nextNight, check);
      if (night) {
        const made = readArchive(stack, night);
        const wrong = problemsOf([made]);
        check(
          'the backup of the next night holds the database and the new logo, no key, and matches its manifest',
          wrong.length === 0 &&
            'logo.tar' in made.members &&
            !archiveHolds(stack, night, [keys.auth, keys.settings]) &&
            made.members['logo.tar']?.sha256 !== oldArchives[0]?.members['logo.tar']?.sha256,
          wrong.join('; ') || Object.keys(made.members).join(' '),
        );
        const status = JSON.parse(
          stack.compose('exec', '-T', 'app', 'cat', '/auto-backups/.status.json').out,
        ) as { attempts: { ok: boolean; kind: string; level?: string }[] };
        const last = status.attempts.at(-1);
        check(
          'it was read again in a database of its own, and the history of the old version is still there',
          last?.ok === true &&
            last.kind === 'scheduled' &&
            last.level === 'restored' &&
            status.attempts.length === 3,
          JSON.stringify(status.attempts),
        );
        check(
          'the archives of the nights before are still kept',
          oldArchives.every((archive) => archivesOf(stack).includes(archive.name)),
          archivesOf(stack).join(', '),
        );
      }

      const archive = oldArchives[0]!.name;
      const restored = stack.script('restore.sh', '--auto', archive, '--yes');
      const back = restored.ok ? await stack.healthy(180) : null;
      check(
        'an archive of the old version is restored by restore.sh --auto',
        back !== null,
        restored.ok ? '' : restored.out.slice(-500),
      );
      if (back !== null) {
        const facts = await stack.database(readFacts);
        // the start that followed did the conversion again, on the templates of that night: it is one more line of the audit log
        const differences = diffCounts(before.counts, facts.counts, templated ? ['AuditLog'] : []);
        const alice = await stack.database((db) =>
          db.query(`SELECT 1 FROM "User" WHERE "login" = 'alice'`),
        );
        check(
          'the database is the one of that night',
          differences.length === 0 && alice.rows.length === 0,
          differences.join('; ') || JSON.stringify(facts.counts),
        );
        if (templated)
          await converted(
            'the templates in it, written before the style, are tidied up in the same way',
          );
        if (staffForm) await staffFormKept('a night of the old version put back');
        const path = await logoPath(stack);
        check('and so is the logo', path === oldLogo && (await logoServed(stack, path, 128)), path);
        const settings = await page(stack, '/fr/settings', OLD.owner);
        check(
          'on its own server nothing is lost: the owner is still signed in and the saved secrets can still be read',
          settings.status === 200 && !isDenied(settings) && !SECRETS_ALERT.test(settings.body),
          `${settings.status} ${settings.location ?? ''}`,
        );
      }
    }

    // ---- 5. the way back: the copy the platform made, then the old version ------------------------------------------------
    // The platform keeps a copy of its own when it migrates; 1.1.0's cannot be put back by `--pre-update`, and without a migration there is none.
    const fromArchive = from === '1.1.0' || !migrates;
    const rolledBack = fromArchive
      ? stack.script('restore.sh', join('backups', backupFile ?? 'missing'), '--no-start', '--yes')
      : stack.script('restore.sh', '--pre-update', '--yes');
    check(
      fromArchive
        ? 'the backup made before the update is put back, the application left stopped'
        : 'the copy the platform made before the update is put back',
      rolledBack.ok,
      rolledBack.ok ? '' : rolledBack.out.slice(-400),
    );
    const old = await stack.database(readFacts);
    check(
      'the database is at the old version again (same migrations, same rows)',
      old.migrations === before.migrations && sameCounts(before.counts, old.counts).length === 0,
      `${old.migrations} migrations, ${JSON.stringify(old.counts)}`,
    );
    check(
      proposals
        ? 'the roles are the old ones'
        : 'the roles are the old ones, events.manage included',
      JSON.stringify(old.roles) === JSON.stringify(before.roles),
      JSON.stringify(old.roles),
    );

    if (templated) {
      const back = await stack.database(templatesOf);
      check(
        'the messages the BDE had changed are back as they were written, word for word',
        back === templatesAs(OLD_TEMPLATES),
        back.slice(0, 400),
      );
    }

    run('git', ['checkout', '--detach', '-f', ref], { cwd: dir });
    prepareOld();
    const again = stack.up({ build: false });
    check(
      `version ${from} starts again on the restored database`,
      again.ok,
      again.ok ? '' : again.out.slice(-400),
    );
    const againReady = await stack.healthy(300);
    check(
      `version ${from} answers again`,
      againReady !== null,
      againReady === null ? stack.logs(40).slice(-600) : `${Math.round(againReady)} ms`,
    );
    if (againReady !== null) {
      const feedsAgain = await readFeeds(stack, paths);
      for (const name of Object.keys(paths)) {
        const problems = diffFeeds(feedsBefore[name] ?? [], feedsAgain[name] ?? []);
        check(
          `the old version gives the same ${name} calendar file as before the update`,
          problems.length === 0,
          problems.slice(0, 5).join('; ') || `${feedsAgain[name]?.length} events`,
        );
      }
    }

    if (staffForm && againReady !== null) {
      const again = await sendings();
      check(
        `version ${from} fills the form of the staff as it did before the update`,
        sameJson(again, sendingsBefore),
        sameJson(again, sendingsBefore) ? '' : JSON.stringify(again).slice(0, 900),
      );
    }

    if (templated && againReady !== null)
      await readsTemplates(`version ${from} shows them to the owner again`);

    // ---- 6. the old version again, on a server that has lived: its archives, without the keys, are still good for it --------------------
    if (nights && againReady !== null) {
      const settings = await page(stack, '/fr/settings', OLD.owner);
      check(
        `version ${from} still signs the owner in and reads the saved secrets`,
        settings.status === 200 && !isDenied(settings) && !SECRETS_ALERT.test(settings.body),
        `${settings.status} ${settings.location ?? ''}`,
      );
      const restored = stack.script('restore.sh', '--auto', oldArchives[1]!.name, '--yes');
      const back = restored.ok ? await stack.healthy(180) : null;
      const facts = back === null ? null : await stack.database(readFacts);
      check(
        `the restore.sh of version ${from} still restores an archive the new version ${archivesHoldKeys(from) ? 'rewrote' : 'kept'}`,
        facts !== null && sameCounts(before.counts, facts.counts).length === 0,
        restored.ok ? JSON.stringify(facts?.counts) : restored.out.slice(-500),
      );
    }
  } finally {
    fortyTwo?.kill();
    stack.down();
    removeWorktree(project, dir);
  }
}

async function main() {
  const from = flag('from');
  if (!from || !(VERSIONS as readonly string[]).includes(from))
    throw new Error(`--from ${VERSIONS.join('|')}`);
  const report = new Report();
  const started = Date.now();
  await playUpgrade(from as (typeof VERSIONS)[number], report);
  console.log(`${report.checks.length} checks in ${Math.round((Date.now() - started) / 1000)} s`);
  for (const check of report.checks)
    console.log(`${check.ok ? '✓' : '✗'} ${check.name}: ${check.detail}`);

  const path = flag('report');
  if (path) writeFileSync(path, JSON.stringify(report.checks, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      [
        `### Update from ${from}`,
        '',
        '| | check | seen |',
        '|---|---|---|',
        ...report.checks.map(
          (c) =>
            `| ${c.ok ? '✅' : '❌'} | ${tableCell(c.name)} | ${tableCell(c.detail.replace(/\n/g, ' ').slice(0, 400))} |`,
        ),
        '',
      ].join('\n'),
    );
  }
  if (report.failures.length > 0) {
    console.error(report.describeFailures());
    process.exitCode = 1;
  }
}

if (process.argv[1]?.endsWith('run.ts')) {
  main().catch((error: unknown) => {
    console.error(`✗ ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
