// @vitest-environment node
import { createHash } from 'node:crypto';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { realExec } from './exec';
import { stripKeysFromKeptArchives } from './strip-keys';

/**
 * The archives made before the keys were taken out of the ones kept on the server (audit of v1.6.0): each is rewritten once, without
 * `secrets.tar`, with a real `tar` and real files.
 */
const FOOTER = '--\n-- PostgreSQL database dump complete\n--\n';
const SESSION_SECRET = 'the-session-secret-0123456789abcdef0123456789';
const NAME = 'bde-auto-2026-09-14_02-00-04Z.tar.gz';

let root: string;
let dir: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'bde-strip-test-'));
  dir = join(root, 'backups');
  mkdirSync(dir);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const sha = (text: string | Buffer) => createHash('sha256').update(text).digest('hex');

/** An archive as the version before made it: the keys in `secrets.tar`, listed in the manifest. */
async function oldArchive(name = NAME, options: { dump?: string; withKeys?: boolean } = {}) {
  const work = join(root, `old-${name}`);
  mkdirSync(join(work, 'keys'), { recursive: true });
  writeFileSync(join(work, 'keys', 'auth_secret'), SESSION_SECRET);
  writeFileSync(join(work, 'keys', 'settings_key'), 'c2V0dGluZ3Mta2V5LXRlc3Q=');
  await realExec('tar', ['-cf', 'secrets.tar', '-C', 'keys', 'auth_secret', 'settings_key'], {
    cwd: work,
  });
  const dump = options.dump ?? `CREATE TABLE "User" ();\n${FOOTER}`;
  writeFileSync(join(work, 'database.sql'), dump);
  writeFileSync(join(work, 'info.txt'), 'Sauvegarde BDE_Network (automatique)\n');
  const withKeys = options.withKeys ?? true;
  const names = ['database.sql', 'info.txt', ...(withKeys ? ['secrets.tar'] : [])];
  const entry = (file: string) => {
    const bytes = readFileSync(join(work, file));
    return [file, { bytes: bytes.length, sha256: sha(bytes) }] as const;
  };
  writeFileSync(
    join(work, 'manifest.json'),
    `${JSON.stringify(
      {
        format: 1,
        createdAt: '2026-09-14T02:00:04.000Z',
        version: '1.5.0',
        timeZone: 'Europe/Paris',
        secrets: withKeys,
        logo: false,
        files: Object.fromEntries(names.map(entry)),
      },
      null,
      2,
    )}\n`,
  );
  await realExec('tar', ['-czf', name, '-C', `../old-${name}`, ...names, 'manifest.json'], {
    cwd: dir,
  });
  chmodSync(join(dir, name), 0o600);
}

const context = (over: object = {}) => ({
  dir,
  exec: realExec,
  now: () => new Date('2026-12-22T10:00:00Z'),
  log: () => undefined,
  ...over,
});

const list = async (name = NAME) =>
  (await realExec('tar', ['-tzf', name], { cwd: dir })).stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .sort();

/** The text of every file of an archive, unpacked, as one string. */
async function everything(name = NAME) {
  const out = join(root, `out-${name}`);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  await realExec('tar', ['-xzf', `backups/${name}`, '-C', `out-${name}`], { cwd: root });
  const read = async (folder: string): Promise<string> =>
    (
      await Promise.all(
        readdirSync(folder, { withFileTypes: true }).map(async (entry) => {
          const path = join(folder, entry.name);
          if (entry.isDirectory()) return read(path);
          const bytes = readFileSync(path);
          // secrets.tar is a tar: its members are in the clear inside
          return `${bytes.toString('latin1')}`;
        }),
      )
    ).join('\n');
  return read(out);
}

describe('the archives that still hold the keys', () => {
  it('are rewritten without them: not in the listing, not in the manifest, nowhere in the bytes', async () => {
    await oldArchive();
    expect(await list()).toContain('secrets.tar');
    expect(await everything()).toContain(SESSION_SECRET);

    const result = await stripKeysFromKeptArchives(context());
    expect(result).toEqual({ stripped: [NAME], failed: [], busy: false });

    expect(await list()).toEqual(['database.sql', 'info.txt', 'manifest.json']);
    const text = await everything();
    expect(text).not.toContain(SESSION_SECRET);
    expect(text).not.toContain('c2V0dGluZ3Mta2V5LXRlc3Q=');
    const out = join(root, `out-${NAME}`);
    const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));
    expect(manifest.secrets).toBe(false);
    expect(Object.keys(manifest.files).sort()).toEqual(['database.sql', 'info.txt']);
    // the rest of the backup is what it was
    expect(readFileSync(join(out, 'database.sql'), 'utf8')).toBe(
      `CREATE TABLE "User" ();\n${FOOTER}`,
    );
    expect(manifest.files['database.sql'].sha256).toBe(
      sha(readFileSync(join(out, 'database.sql'))),
    );
    expect(manifest).toMatchObject({ createdAt: '2026-09-14T02:00:04.000Z', version: '1.5.0' });
  });

  it('keep their name, their date and their rights, and leave nothing behind', async () => {
    await oldArchive();
    const moment = new Date('2026-09-14T02:00:04Z');
    utimesSync(join(dir, NAME), moment, moment);
    await stripKeysFromKeptArchives(context());
    expect(readdirSync(dir)).toEqual([NAME]);
    expect(statSync(join(dir, NAME)).mtime.getTime()).toBe(moment.getTime());
    if (process.platform !== 'win32') expect(statSync(join(dir, NAME)).mode & 0o077).toBe(0);
  });

  it('are done once: a second look finds nothing to do and does not touch the files', async () => {
    await oldArchive();
    await stripKeysFromKeptArchives(context());
    const before = readFileSync(join(dir, NAME));
    const again = await stripKeysFromKeptArchives(context());
    expect(again).toEqual({ stripped: [], failed: [], busy: false });
    expect(readFileSync(join(dir, NAME)).equals(before)).toBe(true);
  });

  it('are all rewritten, the ones that have no keys being left as they are', async () => {
    await oldArchive('bde-auto-2026-09-14_02-00-04Z.tar.gz');
    await oldArchive('bde-auto-2026-09-15_02-00-04Z.tar.gz', { withKeys: false });
    await oldArchive('bde-auto-2026-09-16_02-00-04Z.tar.gz');
    const untouched = readFileSync(join(dir, 'bde-auto-2026-09-15_02-00-04Z.tar.gz'));
    const result = await stripKeysFromKeptArchives(context());
    expect(result.stripped).toEqual([
      'bde-auto-2026-09-14_02-00-04Z.tar.gz',
      'bde-auto-2026-09-16_02-00-04Z.tar.gz',
    ]);
    expect(readFileSync(join(dir, 'bde-auto-2026-09-15_02-00-04Z.tar.gz')).equals(untouched)).toBe(
      true,
    );
  });

  it('are left exactly as they were when they cannot be rewritten, and say so', async () => {
    await oldArchive(NAME, { dump: 'CREATE TABLE "User" ();\n-- the dump stops here' });
    const before = readFileSync(join(dir, NAME));
    const lines: string[] = [];
    const result = await stripKeysFromKeptArchives(
      context({ log: (line: string) => lines.push(line) }),
    );
    expect(result).toEqual({ stripped: [], failed: [NAME], busy: false });
    expect(readFileSync(join(dir, NAME)).equals(before)).toBe(true);
    expect(lines.join('\n')).toMatch(/laissée telle quelle/);
    expect(lines.join('\n')).not.toContain(SESSION_SECRET);
    expect(readdirSync(dir)).toEqual([NAME]);
  });

  it('are not touched while a backup holds the lock, and the next look does it', async () => {
    await oldArchive();
    writeFileSync(join(dir, '.lock'), '{}');
    const busy = await stripKeysFromKeptArchives(context());
    expect(busy).toEqual({ stripped: [], failed: [], busy: true });
    expect(await list()).toContain('secrets.tar');
    rmSync(join(dir, '.lock'));
    expect((await stripKeysFromKeptArchives(context())).stripped).toEqual([NAME]);
    expect(readdirSync(dir)).toEqual([NAME]);
  });

  it('say nothing of a folder with no archive, or one that does not exist', async () => {
    expect(await stripKeysFromKeptArchives(context())).toEqual({
      stripped: [],
      failed: [],
      busy: false,
    });
    expect(await stripKeysFromKeptArchives(context({ dir: join(root, 'nowhere') }))).toEqual({
      stripped: [],
      failed: [],
      busy: false,
    });
  });
});
