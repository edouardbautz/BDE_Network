import { spawn, type ChildProcess } from 'node:child_process';
import { resolve } from 'node:path';
import { callAction, locate, readManifest } from '../access/actions-run';
import { SESSION_COOKIE } from '../personas';
import { png } from '../security/uploads';
import { archiveProblems, type ArchiveFacts } from './compare';
import { PASSWORD, sleep, type PrepareOptions, type Stack } from './stack';

/**
 * The server of a BDE as it runs since 1.6.0: a standard Docker, no key in `.env` (the platform made its own, in the `secrets`
 * volume), a logo sent by the owner, and nights that went by, so that `backups/auto` holds the archives the platform made by itself. Those
 * of 1.6.0 carry `secrets.tar`, the keys in clear. `run.ts` plays the update around this; what is here is what such a server adds.
 */

/**
 * In Paris in winter (UTC+1): 01:00, before the hour of the backup; two nights at 03:10; the noon of the update; the night after.
 * Every platform of the suite runs at these moments, whatever the day it is played: the dates of the fixtures are written down (a series that
 * crosses the change of clock needs real ones), and with the clock of the machine their reminders would fall due, then the dates be past.
 */
export const CLOCK = {
  early: '2026-12-20T00:00:00Z',
  firstNight: '2026-12-20T02:10:00Z',
  secondNight: '2026-12-21T02:10:00Z',
  noon: '2026-12-21T11:00:00Z',
  nextNight: '2026-12-22T02:10:00Z',
} as const;

/** The application of the stand-in 42 (e2e/mock-fortytwo.mjs), which knows one person, "alice", of the campus of Nice. */
const MOCK = {
  port: 4252,
  clientId: 'u-s4t2ud-e2e-test-uid',
  clientSecret: 's-s4t2ud-e2e-test-secret',
};

export const MOCK_CLIENT = {
  FORTYTWO_CLIENT_ID: MOCK.clientId,
  FORTYTWO_CLIENT_SECRET: MOCK.clientSecret,
};

/** The application of the override file, with its clock at a moment. */
export function clockAt(project: string, now: string) {
  const clock = resolve(project, 'qa', 'fake-clock.cjs').split('\\').join('/');
  return {
    volumes: [`${clock}:/qa/fake-clock.cjs:ro`],
    environment: {
      BDE_QA_NOW: now,
      NODE_OPTIONS:
        '--require=/qa/fake-clock.cjs --max-old-space-size=384 --max-semi-space-size=32',
    },
  } satisfies PrepareOptions['app'];
}

/** The same, with the stand-in 42 behind the sign-in. */
export function appAt(project: string, now: string): NonNullable<PrepareOptions['app']> {
  const { volumes, environment } = clockAt(project, now);
  return {
    volumes,
    environment: {
      ...environment,
      FORTYTWO_API_URL: `http://host.docker.internal:${MOCK.port}`,
    },
    extraHosts: ['host.docker.internal:host-gateway'],
  };
}

export function startFortyTwo(project: string): ChildProcess {
  return spawn(process.execPath, ['e2e/mock-fortytwo.mjs', String(MOCK.port)], {
    cwd: project,
    stdio: 'ignore',
  });
}

const inApp = (stack: Stack, ...command: string[]) =>
  stack.compose('exec', '-T', 'app', ...command);

/** The keys the platform made for itself, in its volume. */
export function keysOf(stack: Stack): { auth: string; settings: string } {
  return {
    auth: inApp(stack, 'cat', '/secrets/auth_secret').out.trim(),
    settings: inApp(stack, 'cat', '/secrets/settings_key').out.trim(),
  };
}

export function archivesOf(stack: Stack): string[] {
  return inApp(stack, 'ls', '-1', '/auto-backups')
    .out.split(/\r?\n/)
    .filter((name) => /^bde-auto-.*\.tar\.gz$/.test(name))
    .sort();
}

/** What is left in the folder of the backups by something that did not finish (a work folder, a lock). */
export function leftovers(stack: Stack): string[] {
  return inApp(stack, 'ls', '-1A', '/auto-backups')
    .out.split(/\r?\n/)
    .filter((name) => name.startsWith('.') && name !== '.status.json');
}

/** An archive opened in the application's container: what it really holds, and what its manifest says it holds. */
export function readArchive(stack: Stack, name: string): ArchiveFacts {
  const read = inApp(
    stack,
    'sh',
    '-c',
    `set -e
d=$(mktemp -d)
stat -c 'FILE %a %u %Y' "/auto-backups/$1"
tar -xzf "/auto-backups/$1" -C "$d"
cd "$d"
for f in *; do echo "MEMBER $f $(stat -c %s "$f") $(sha256sum "$f" | cut -d ' ' -f 1)"; done
echo "MANIFEST $(tr -d '\\n' < manifest.json)"
rm -rf "$d"`,
    'sh',
    name,
  );
  if (!read.ok) throw new Error(`${name} cannot be read: ${read.out.slice(-300)}`);
  const members: ArchiveFacts['members'] = {};
  let file = '';
  let manifest = '';
  for (const line of read.out.split(/\r?\n/)) {
    if (line.startsWith('FILE ')) file = line.slice(5);
    if (line.startsWith('MANIFEST ')) manifest = line.slice(9);
    const member = /^MEMBER (\S+) (\d+) ([0-9a-f]{64})$/.exec(line);
    if (member) members[member[1]!] = { bytes: Number(member[2]), sha256: member[3]! };
  }
  return { name, file, members, manifest };
}

/** Whether one of the texts is anywhere in the archive (its files, unpacked). */
export function archiveHolds(stack: Stack, name: string, texts: readonly string[]): boolean {
  const content = inApp(stack, 'tar', '-xzOf', `/auto-backups/${name}`);
  if (!content.ok) throw new Error(`${name} cannot be opened`);
  return texts.some((text) => content.out.includes(text));
}

/** Waits for the platform to do something by itself (the loop looks a minute after the start), at most three minutes. */
export async function eventually<T>(
  look: () => T | undefined | Promise<T | undefined>,
): Promise<T | undefined> {
  const deadline = Date.now() + 3 * 60_000;
  for (;;) {
    const seen = await look();
    if (seen !== undefined || Date.now() > deadline) return seen;
    await sleep(3_000);
  }
}

type Check = (name: string, ok: boolean, detail?: string) => void;

/** Recreates the platform at a night, 03:10, and waits for the archive it makes by itself. */
export async function liveNight(
  stack: Stack,
  prepare: (now: string) => void,
  now: string,
  check: Check,
): Promise<string | undefined> {
  const before = new Set(archivesOf(stack));
  prepare(now);
  const up = stack.up({ build: false });
  const ready = up.ok ? await stack.healthy(300) : null;
  const made = ready
    ? await eventually(() => archivesOf(stack).find((name) => !before.has(name)))
    : undefined;
  check(
    `the night of ${now.slice(0, 10)}: the platform makes its backup by itself`,
    made !== undefined,
    made ?? `${up.out.slice(-200)} ${stack.logs(20).slice(-400)}`,
  );
  return made;
}

/** The owner sends a logo from the Settings page (the server action, over HTTP), and the public address gives it back. */
export async function sendLogo(
  stack: Stack,
  side: number,
): Promise<{ ok: boolean; path: string; detail: string }> {
  const container = stack.compose('ps', '-q', 'app').out.trim();
  const { id, page } = locate(readManifest(container), 'settings.saveLogo');
  const image = png(side);
  const form = new FormData();
  form.append('logo', new File([new Uint8Array(image)], 'logo.png', { type: 'image/png' }));
  const platform = {
    base: stack.base,
    secret: stack.authSecret,
    databaseUrl: stack.databaseUrl,
  };
  const answer = await callAction(platform, 'owner', id, page, [form]);
  const path = await logoPath(stack);
  const served = await logoServed(stack, path, side);
  return {
    ok: answer.status === 200 && /"ok":true/.test(answer.text) && served,
    path,
    detail: `${answer.status} ${path} ${answer.text.slice(-120).replace(/\s+/g, ' ')}`,
  };
}

export const logoPath = (stack: Stack): Promise<string> =>
  stack.database(async (db) =>
    String(
      (await db.query(`SELECT config->'bde'->>'logoPath' AS path FROM "PlatformSettings"`)).rows[0]
        ?.path,
    ),
  );

/** The logo at its public address is, byte for byte, the image of that size that was sent. */
export async function logoServed(stack: Stack, path: string, side: number): Promise<boolean> {
  if (!path.startsWith('/api/logo?v=')) return false;
  const response = await fetch(`${stack.base}${path}`, { signal: AbortSignal.timeout(30_000) });
  const bytes = Buffer.from(await response.arrayBuffer());
  return response.status === 200 && bytes.equals(png(side));
}

/**
 * A whole sign-in with 42, as a browser goes through it, without one: the form of Auth.js, the authorization of the stand-in, the way
 * back with the code, the session. `host.docker.internal` is the name the container knows this machine by; here it is `127.0.0.1`.
 */
export async function signInWithFortyTwo(
  stack: Stack,
): Promise<{ ok: boolean; cookie: string; detail: string }> {
  const jar = new Map<string, string>();
  const trail: string[] = [];
  const ask = async (address: string, init: RequestInit = {}) => {
    const url = new URL(address, `http://localhost:${stack.port}`);
    const ours = url.port === String(stack.port);
    if (ours || url.hostname === 'host.docker.internal') url.hostname = '127.0.0.1';
    const response = await fetch(url, {
      ...init,
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
      headers: {
        ...(init.headers as Record<string, string> | undefined),
        ...(ours
          ? {
              host: `localhost:${stack.port}`,
              cookie: [...jar].map(([name, value]) => `${name}=${value}`).join('; '),
            }
          : {}),
      },
    });
    if (ours) {
      for (const line of response.headers.getSetCookie()) {
        const [pair = ''] = line.split(';');
        const at = pair.indexOf('=');
        jar.set(pair.slice(0, at), pair.slice(at + 1));
      }
    }
    trail.push(`${response.status} ${url.pathname}`);
    return response;
  };

  const { csrfToken } = (await (await ask('/api/auth/csrf')).json()) as { csrfToken: string };
  let next = await ask('/api/auth/signin/42-school', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      csrfToken,
      callbackUrl: `http://localhost:${stack.port}/fr/dashboard`,
    }).toString(),
  });
  // The authorization of the stand-in, then the way back to the platform with the code: two redirections.
  for (let hop = 0; hop < 2; hop += 1) {
    const location = next.headers.get('location');
    if (!location) break;
    next = await ask(location);
  }
  const value = jar.get(SESSION_COOKIE) ?? '';
  const refused = /auth-error|error=/.test(next.headers.get('location') ?? '');
  return {
    ok: value !== '' && !refused,
    cookie: `${SESSION_COOKIE}=${value}`,
    detail: `${trail.join(' → ')} → ${next.headers.get('location') ?? '(nowhere)'}`,
  };
}

/** The logs of the application say no key and no password. */
export function logsAreClean(stack: Stack, secrets: readonly string[]): boolean {
  const logs = stack.logs(500);
  return ![PASSWORD, ...secrets].some((secret) => secret !== '' && logs.includes(secret));
}

/** Every archive of the folder against its own manifest, for the detail of a check. */
export function problemsOf(facts: readonly ArchiveFacts[]): string[] {
  return facts.flatMap((archive) =>
    archiveProblems(archive).map((problem) => `${archive.name}: ${problem}`),
  );
}
