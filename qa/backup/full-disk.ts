import { spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { callAction, locate, readManifest } from '../access/actions-run';
import type { Platform } from '../access/http';
import { tableCell } from '../markdown';
import { cookieHeaderFor, persona } from '../personas';
import { docker, waitUntil } from '../resilience/docker';
import { Report } from '../security/core';

/**
 * The disk of the backups is full on the night of a backup: the real image, a real PostgreSQL, and a folder of the backups on a small disk
 * of its own that is really filled (a write fails with "no space left on device"). Two nights:
 *
 *   - `full`: not one byte is left when the hour comes;
 *   - `during`: there is enough room at the start by the platform's own count, and the disk fills while the database is written down.
 *
 * Each time: the platform keeps serving and writing, nothing half made stays, not one good archive goes (one more night kept than the
 * rotation wants, so that a rotation that runs shows), the owners are told on Discord with the right reason, the Settings page says it too,
 * and what it advises works: room is made, "Back up now" is pressed, and the backup is there.
 *
 *   tsx qa/backup/full-disk.ts [--image bde-network:local] [--report report.json]
 */
const AREA = 'full disk';
const NAME = 'qa-disk';
const APP = `${NAME}-app`;
const DATABASE = `${NAME}-postgres`;
const HOOK = `${NAME}-hook`;
const KEEPER = `${NAME}-keeper`;
const VOLUMES = {
  backups: `${NAME}-backups`,
  secrets: `${NAME}-secrets`,
  uploads: `${NAME}-uploads`,
};
const PORT = 3190;
const DATABASE_PORT = 5493;
const DISK_MIB = 90;
const SECRET = 'qa-disk-secret-never-used-anywhere-else-0123456789abcdef';
const REASON = 'pas assez de place sur le disque';

const platform: Platform = {
  base: `http://127.0.0.1:${PORT}`,
  secret: SECRET,
  databaseUrl: `postgresql://bde:qa-password@127.0.0.1:${DATABASE_PORT}/bde_network`,
};

const CONFIG = `bde:
  name: 'BDE QA'
  campus: 'Paris'
  timezone: 'Europe/Paris'
  defaultLocale: 'fr'
  accentColor: '#0f766e'
  logoPath: '/logo.svg'
auth:
  owners: ['qa-owner']
  allowedCampuses: []
modules:
  enabled: [events]
events:
  categories:
    - { key: 'soiree', label: 'Soirée', color: '#db2777' }
    - { key: 'sport', label: 'Sport', color: '#16a34a' }
  reminderHour: 18
notifications:
  backupFailed: [discord]
  backupStale: [discord]
updates:
  check: false
`;

/** A Discord that answers, and writes down what it is sent. */
const HOOK_SCRIPT = `
const https = require('https');
const fs = require('fs');
https.createServer({ key: fs.readFileSync('/hook/key.pem'), cert: fs.readFileSync('/hook/cert.pem') }, (request, response) => {
  let body = '';
  request.on('data', (part) => (body += part));
  request.on('end', () => { console.log('message ' + body.replace(/\\n/g, ' ')); response.writeHead(204); response.end(); });
}).listen(8443, () => console.log('listening'));
`;

const argument = (name: string) => {
  const at = process.argv.indexOf(name);
  return at === -1 ? undefined : process.argv[at + 1];
};
const image = argument('--image') ?? 'bde-network:local';

function must(...args: string[]): string {
  const { ok, out } = docker(...args);
  if (!ok) throw new Error(`docker ${args.slice(0, 3).join(' ')}: ${out.slice(-400)}`);
  return out;
}
/** On the small disk, as root. */
const onDisk = (script: string) => docker('exec', KEEPER, 'sh', '-c', `cd /disk && ${script}`).out;
const sql = (query: string) =>
  must('exec', DATABASE, 'psql', '-U', 'bde', '-d', 'bde_network', '-tAc', query);

function clean(): void {
  docker('rm', '-f', APP, DATABASE, HOOK, KEEPER);
  docker('volume', 'rm', '-f', ...Object.values(VOLUMES));
  docker('network', 'rm', NAME);
}

function start(work: string): void {
  must('network', 'create', NAME);
  // A disk of a known size. It lives as long as a container holds it, which is what the keeper is for.
  must('volume', 'create', '--driver', 'local', '--opt', 'type=tmpfs', '--opt', 'device=tmpfs',
    '--opt', `o=size=${DISK_MIB}m,uid=1001,gid=1001,mode=755`, VOLUMES.backups); // prettier-ignore
  must(
    'run',
    '-d',
    '--name',
    KEEPER,
    '-v',
    `${VOLUMES.backups}:/disk`,
    'postgres:17-alpine',
    'sleep',
    '7200',
  );
  must('run', '-d', '--name', DATABASE, '--network', NAME, '-e', 'POSTGRES_USER=bde',
    '-e', 'POSTGRES_PASSWORD=qa-password', '-e', 'POSTGRES_DB=bde_network',
    '-p', `127.0.0.1:${DATABASE_PORT}:5432`, 'postgres:17-alpine'); // prettier-ignore

  const made = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', `/CN=${HOOK}`,
    '-keyout', 'key.pem', '-out', 'cert.pem'], { cwd: work, encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } }); // prettier-ignore
  if (made.status !== 0) throw new Error(`openssl is needed on this machine: ${made.stderr}`);
  writeFileSync(join(work, 'hook.js'), HOOK_SCRIPT);
  writeFileSync(join(work, 'bde.config.yml'), CONFIG);
  chmodSync(join(work, 'bde.config.yml'), 0o644);
  must(
    'create',
    '--name',
    HOOK,
    '--network',
    NAME,
    '--entrypoint',
    'node',
    '--user',
    '0',
    image,
    '/hook/hook.js',
  );
  must('cp', `${work}/.`, `${HOOK}:/hook`);
  must('start', HOOK);
}

/** The platform, with its clock at `now` (the loop looks at its backups a minute after the start). */
async function startPlatform(work: string, now: string): Promise<void> {
  docker('rm', '-f', APP);
  must('run', '-d', '--name', APP, '--network', NAME, '-p', `127.0.0.1:${PORT}:3000`,
    '-v', `${VOLUMES.backups}:/auto-backups`, '-v', `${VOLUMES.secrets}:/secrets`, '-v', `${VOLUMES.uploads}:/uploads`,
    '-v', `${join(work, 'bde.config.yml')}:/app/bde.config.yml:ro`,
    '-v', `${resolve('qa/fake-clock.cjs')}:/qa/fake-clock.cjs:ro`,
    '-e', `BDE_QA_NOW=${now}`, '-e', 'NODE_OPTIONS=--require=/qa/fake-clock.cjs --max-old-space-size=384',
    '-e', 'HOME=/tmp', '--security-opt', 'no-new-privileges:true', '--cap-drop', 'ALL', '--read-only',
    '--tmpfs', '/tmp:size=64m,mode=1777', '--tmpfs', '/app/.next/cache:size=64m,uid=1001,gid=1001,mode=0755',
    '-e', `DATABASE_URL=postgresql://bde:qa-password@${DATABASE}:5432/bde_network?schema=public`,
    '-e', `AUTH_SECRET=${SECRET}`, '-e', `APP_URL=http://localhost:${PORT}`,
    '-e', 'FORTYTWO_CLIENT_ID=qa', '-e', 'FORTYTWO_CLIENT_SECRET=qa', '-e', 'FORTYTWO_API_URL=http://127.0.0.1:9',
    '-e', 'RELEASES_API_URL=http://127.0.0.1:9', '-e', 'NODE_TLS_REJECT_UNAUTHORIZED=0',
    '-e', `DISCORD_WEBHOOK_URL=https://${HOOK}:8443/hook`, image); // prettier-ignore
  const up = await waitUntil(async () => (await fetch(`${platform.base}/api/health`)).ok, {
    seconds: 120,
  });
  if (up === null) throw new Error(docker('logs', APP).out.slice(-1500));
}

const archives = () =>
  onDisk('ls -1').split('\n').filter((name) => /^bde-auto-.*\.tar\.gz$/.test(name)).sort(); // prettier-ignore
/** What is in the folder and is neither an archive nor the status file. */
const leftovers = () =>
  onDisk('ls -A1').split('\n').filter((name) => name && name !== '.status.json' && name !== 'filler' && !/^bde-auto-.*\.tar\.gz$/.test(name)); // prettier-ignore
const messages = () =>
  docker('logs', HOOK).out.split('\n').filter((line) => line.startsWith('message ')); // prettier-ignore
const logs = () => docker('logs', APP).out;

async function settingsPage(query = ''): Promise<string> {
  const cookie = (await cookieHeaderFor(persona('owner'), SECRET)) ?? '';
  const response = await fetch(`${platform.base}/fr/settings?section=backups${query}`, {
    headers: { cookie },
  });
  // The words are also in the catalog the page carries, in its scripts: only what is drawn counts.
  const { document } = new JSDOM(await response.text()).window;
  document.querySelectorAll('script').forEach((script) => script.remove());
  return (document.body.textContent ?? '').replace(/\s+/g, ' ');
}

async function backUpNow(): Promise<string> {
  const { id, page } = locate(readManifest(APP), 'settings.runBackupNow');
  return (await callAction(platform, 'owner', id, page, [])).text;
}

async function night(
  report: Report,
  work: string,
  options: { label: string; now: string; fill: () => void },
): Promise<void> {
  const { label } = options;
  const check = (what: string, ok: boolean, detail = '') =>
    report.check(AREA, `${label}: ${what}`, ok, detail);
  const before = archives();
  const told = messages().length;
  await startPlatform(work, options.now);
  options.fill();

  const tried = await waitUntil(
    async () => /Sauvegarde (échouée|impossible|bde-auto)/.test(logs()),
    { seconds: 150 },
  );
  const said = logs().split('\n').filter((line) => /Sauvegarde (échouée|impossible|bde-auto)/.test(line)); // prettier-ignore
  check(
    'the backup is tried, and fails',
    tried !== null && !/faite/.test(said.join()),
    said.join(' | ').slice(0, 300),
  );
  check(
    'its reason is the room on the disk',
    /\(space\)/.test(said.join()),
    said.join(' | ').slice(0, 300),
  );
  await waitUntil(async () => messages().length > told, { seconds: 20 });

  check(
    'nothing half made stays, the lock included',
    leftovers().length === 0,
    onDisk('ls -lA').slice(0, 600),
  );
  check(
    'every archive that was there is still there',
    archives().join() === before.join(),
    `${before.length} before, ${archives().length} after`,
  );

  const message = messages().slice(told);
  check('the owners are told once', message.length === 1, `${message.length} message(s)`);
  check(
    'the message gives the reason',
    message.join().includes(REASON),
    message.join().slice(0, 500),
  );

  const health = await fetch(`${platform.base}/api/health`);
  check('the platform is healthy', health.status === 200, String(health.status));
  const cookie = (await cookieHeaderFor(persona('member'), SECRET)) ?? '';
  const calendar = await fetch(`${platform.base}/fr/events`, { headers: { cookie } });
  check(
    'a member reads the events',
    calendar.status === 200 && (await calendar.text()).includes('</html>'),
  );
  const role = new FormData();
  role.append('name', `Rôle ${label}`);
  role.append('description', '');
  role.append('permissions', 'members.manage');
  const create = locate(readManifest(APP), 'roles.createRole');
  const written = await callAction(platform, 'owner', create.id, create.page, [{}, role]);
  check(
    'an owner still writes',
    sql(`SELECT count(*) FROM "Role" WHERE name = 'Rôle ${label}'`) === '1',
    written.text.slice(0, 200),
  );

  const page = await settingsPage();
  check(
    'the Settings page says that the backup failed, and why',
    page.includes(REASON),
    page.slice(0, 1200),
  );

  // What the page advises, followed: room is made, then "Back up now".
  onDisk('rm -f filler');
  if (label === 'during') sql('DROP TABLE qa_ballast');
  const answer = await backUpNow();
  check(
    'once room is made, "Back up now" makes the backup at once',
    /backup=made/.test(answer),
    answer.slice(0, 200),
  );
  check(
    'and it is there',
    archives().some((name) => !before.includes(name)),
    archives().at(-1) ?? 'none',
  );
  const after = await settingsPage();
  check('and the page no longer speaks of a failure', !after.includes(REASON));
}

async function main(): Promise<void> {
  const report = new Report();
  const work = mkdtempSync(join(tmpdir(), 'qa-disk-'));
  clean();
  try {
    start(work);
    await waitUntil(
      async () => docker('exec', DATABASE, 'pg_isready', '-U', 'bde', '-d', 'bde_network').ok,
      { seconds: 60 },
    );
    await startPlatform(work, '2026-10-20T00:30:00Z');
    const loaded = spawnSync(process.execPath, [resolve('node_modules/tsx/dist/cli.mjs'), 'qa/cli.ts', 'load', '--database', platform.databaseUrl, '--members', '40', '--events-per-year', '40'], { encoding: 'utf8' }); // prettier-ignore
    if (loaded.status !== 0) throw new Error(loaded.stderr);
    // This platform posts on Discord: everybody has given their id.
    sql(
      `UPDATE "User" SET "discordUserId" = '3482910475632' || lpad((abs(hashtext(id)) % 100000)::text, 5, '0')`,
    );

    const first = await backUpNow();
    report.check(
      AREA,
      'with room, a backup is made',
      /backup=made/.test(first),
      first.slice(0, 200),
    );
    // Ten nights in a row behind it: more than the seven days the rotation keeps, so that a rotation shows.
    const made = archives()[0];
    if (made)
      for (let day = 10; day < 20; day += 1) {
        onDisk(`cp -p ${made} bde-auto-202610${day}T010000Z.tar.gz`);
      }

    await night(report, work, {
      label: 'full',
      now: '2026-10-21T01:10:00Z',
      fill: () =>
        void onDisk(
          'dd if=/dev/zero of=filler bs=4k 2>/dev/null; dd if=/dev/zero of=filler bs=1 count=4096 oflag=append conv=notrunc 2>/dev/null; true',
        ),
    });
    await night(report, work, {
      label: 'during',
      now: '2026-10-22T01:10:00Z',
      // 60 MiB are left, more than the 50 the platform asks for; the database is 100 MiB of text that does not compress.
      fill: () => {
        onDisk(
          `dd if=/dev/zero of=filler bs=1M count=$(( $(df -m . | awk 'NR==2 {print $4}') - 60 )) 2>/dev/null`,
        );
        sql(
          `CREATE TABLE qa_ballast AS SELECT string_agg(md5(random()::text), '') AS words FROM generate_series(1, 3200000) AS n GROUP BY n % 100`,
        );
      },
    });
  } catch (error) {
    report.check(
      AREA,
      'the scenario runs to its end',
      false,
      error instanceof Error ? error.message.slice(0, 600) : String(error),
    );
  } finally {
    if (!process.argv.includes('--keep')) clean();
  }

  const failed = report.checks.filter((check) => !check.ok);
  for (const check of report.checks)
    console.log(`${check.ok ? '✓' : '✗'} ${check.name}${check.ok ? '' : `\n    ${check.detail}`}`);
  console.log(
    `${report.checks.length - failed.length} of ${report.checks.length} checks as expected`,
  );
  const target = argument('--report');
  if (target) writeFileSync(target, JSON.stringify(report.checks, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Full disk\n\n| | Check | Seen |\n| --- | --- | --- |\n${report.checks
      .map((check) => `| ${check.ok ? '✅' : '❌'} | ${tableCell(check.name)} | ${tableCell(check.detail)} |`).join('\n')}\n`); // prettier-ignore
  }
  process.exitCode = failed.length > 0 ? 1 : 0;
}

void main();
