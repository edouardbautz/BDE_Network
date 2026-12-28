// @vitest-environment node
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A disk with no room left: the system makes a file and refuses what is put in it, so the file stays there, empty. (The same on a real disk
 * that is really full, against the real image: qa/backup/full-disk.ts.)
 */
const disk = vi.hoisted(() => ({ full: (_name: string): boolean => false }));

vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>();
  const noSpace = () =>
    Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });
  return {
    ...real,
    writeFile: async (path: string, ...rest: [string]) => {
      if (!disk.full(basename(path))) return real.writeFile(path, ...rest);
      await real.writeFile(path, '');
      throw noSpace();
    },
    open: async (path: string, ...rest: ['wx', number]) => {
      const handle = await real.open(path, ...rest);
      if (disk.full(basename(path))) handle.writeFile = () => Promise.reject(noSpace());
      return handle;
    },
  };
});

import { readOverview } from './list';
import { forgetVolatileState } from './memory';
import { runBackup, type BackupContext } from './run';
import { readStatus } from './status';
import { backupTick, type Notify } from './tick';

const ROOM = 1024 ** 3;
let root: string;
let dir: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'bde-full-disk-'));
  dir = join(root, 'backups');
  mkdirSync(dir);
  // more nights than the rotation keeps: one that runs shows
  for (let day = 10; day < 20; day += 1)
    writeFileSync(join(dir, `bde-auto-202610${day}T010000Z.tar.gz`), 'an archive');
  disk.full = () => false;
  forgetVolatileState();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const context = (now: string, more: Partial<BackupContext> = {}): BackupContext => ({
  dir,
  secretsDir: join(root, 'secrets'),
  uploadsDir: join(root, 'uploads'),
  databaseUrl: 'postgresql://bde:password@postgres:5432/bde_network',
  timeZone: 'Europe/Paris',
  version: '0.0.0',
  env: {},
  exec: async () => ({ code: 1, stdout: '', stderr: 'connection refused' }),
  now: () => new Date(now),
  freeBytes: async () => ROOM,
  ...more,
});

const archives = () => readdirSync(dir).filter((name) => name.startsWith('bde-auto-'));
const leftovers = () =>
  readdirSync(dir).filter((name) => !name.startsWith('bde-auto-') && name !== '.status.json');

describe('a disk with no room left when the hour comes', () => {
  const full = { freeBytes: async () => 0 };
  beforeEach(() => {
    disk.full = () => true;
  });

  it('fails for the room on the disk, and leaves nothing behind: neither a lock, nor half a status', async () => {
    const result = await runBackup(context('2026-10-21T01:10:00Z', full), 'scheduled');
    expect(result).toEqual({ ok: false, code: 'space' });
    expect(leftovers()).toEqual([]);
    expect(archives()).toHaveLength(10);
  });

  it('tells the owners once, spaces the retries, and the Settings page knows', async () => {
    const told: { type: string; reason: string | null }[] = [];
    const notify: Notify = async (type, situation) => {
      told.push({ type, reason: situation.reasonCode });
    };
    await backupTick(context('2026-10-21T01:10:00Z', full), notify);
    expect(told).toEqual([{ type: 'backupFailed', reason: 'space' }]);

    expect(await backupTick(context('2026-10-21T01:15:00Z', full), notify)).toEqual({
      ran: false,
      why: 'retry-later',
    });
    await backupTick(context('2026-10-21T01:41:00Z', full), notify);
    expect(told).toHaveLength(1);

    const overview = await readOverview(dir, new Date('2026-10-21T07:00:00Z'));
    expect(overview.lastFailure).toMatchObject({ code: 'space' });
  });

  it('lets the next backup run as soon as there is room', async () => {
    await runBackup(context('2026-10-21T01:10:00Z', full), 'scheduled');
    disk.full = () => false;
    // (this database refuses the connection: what matters is that the backup is tried, not "another one is running")
    expect(await runBackup(context('2026-10-21T07:00:00Z'), 'manual')).toEqual({
      ok: false,
      code: 'dump',
    });
  });
});

describe('a disk that fills while the backup is made', () => {
  it.each([
    [
      'the dump cannot be written',
      async () => {
        throw Object.assign(new Error('ENOSPC: no space left on device, write'), {
          code: 'ENOSPC',
        });
      },
    ],
    [
      'a program says it',
      async () => ({ code: 2, stdout: '', stderr: 'tar: write error: No space left on device' }),
    ],
  ])('gives the disk as the reason when %s', async (_what, exec) => {
    const result = await runBackup(context('2026-10-21T01:10:00Z', { exec }), 'scheduled');
    expect(result).toEqual({ ok: false, code: 'space' });
    expect(leftovers()).toEqual([]);
    expect(archives()).toHaveLength(10);
    const status = await readStatus(dir, new Date('2026-10-21T01:20:00Z'));
    expect(status.attempts.at(-1)).toMatchObject({ ok: false, code: 'space' });
  });

  it('keeps its own reason for a failure that has nothing to do with the disk', async () => {
    expect(await runBackup(context('2026-10-21T01:10:00Z'), 'scheduled')).toEqual({
      ok: false,
      code: 'dump',
    });
  });
});
