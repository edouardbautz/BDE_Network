import { randomBytes } from 'node:crypto';
import {
  chmod,
  mkdir,
  readdir,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
  readFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { dumpIsWhole } from './dump';
import {
  DATABASE_FILE,
  MANIFEST_FILE,
  SECRETS_FILE,
  parseManifest,
  sha256OfFile,
  type Manifest,
} from './manifest';
import { parseArchiveName } from './names';
import { withBackupLock, type BackupContext } from './run';

/**
 * Archives made before the audit of v1.6.0 carry `secrets.tar` (the key that seals the settings and the secret of the sessions) in clear,
 * and so does their manifest. Whoever could read the folder of the backups held those keys. This rewrites each of them without the keys,
 * once, when the platform starts: the archive is unpacked in a folder that only the application opens, `secrets.tar` is dropped, the
 * manifest says so, the new archive is packed, **read again** (every file against the manifest, the dump whole) and only then replaces the
 * old one by a rename, so that a name is either the old archive or the new one, never half of either. An archive that cannot be
 * rewritten is left exactly as it was, and said. An archive without the keys is not touched, so running it again does nothing.
 *
 * Nothing else is removed: the history stays. What an archive loses is the restore on a server with nothing without typing the secrets
 * again (a file downloaded from the Settings page carries the keys, under its passphrase).
 */
export type StripOutcome = 'stripped' | 'clean' | 'failed';

export interface StripResult {
  stripped: string[];
  failed: string[];
  /** True when the lock was taken by a backup: nothing was done, try again later. */
  busy: boolean;
}

type Context = Pick<BackupContext, 'dir' | 'exec' | 'now' | 'log'>;

const tmpId = () => randomBytes(4).toString('hex');

async function files(folder: string): Promise<string[]> {
  return (await readdir(folder)).sort();
}

/** The rewrite of one archive. Throws when anything is not as expected: the caller leaves the original alone. */
async function rewrite(context: Context, name: string): Promise<StripOutcome> {
  const { dir, exec } = context;
  const listing = await exec('tar', ['-tzf', name], { cwd: dir });
  if (listing.code !== 0) throw new Error('the archive cannot be read');
  const entries = listing.stdout.split(/\r?\n/).filter(Boolean);
  if (!entries.includes(SECRETS_FILE)) return 'clean';

  const work = `.work-strip-${tmpId()}`;
  try {
    await mkdir(join(dir, work, 'files'), { recursive: true, mode: 0o700 });
    const opened = await exec('tar', ['-xzf', name, '-C', `${work}/files`], { cwd: dir });
    if (opened.code !== 0) throw new Error('the archive cannot be opened');

    const folder = join(dir, work, 'files');
    await rm(join(folder, SECRETS_FILE), { force: true });
    const manifest = parseManifest(await readFile(join(folder, MANIFEST_FILE), 'utf8'));
    const others = { ...manifest.files };
    delete others[SECRETS_FILE];
    const clean: Manifest = { ...manifest, secrets: false, files: others };
    await writeFile(join(folder, MANIFEST_FILE), `${JSON.stringify(clean, null, 2)}\n`);

    const members = await files(folder);
    const packed = `${work}/archive.tar.gz`;
    const made = await exec('tar', ['-czf', packed, '-C', `${work}/files`, ...members], {
      cwd: dir,
    });
    if (made.code !== 0) throw new Error('the new archive cannot be made');
    await chmod(join(dir, packed), 0o600);

    // read again, as the nightly check does for a new backup
    await mkdir(join(dir, work, 'check'), { recursive: true, mode: 0o700 });
    const again = await exec('tar', ['-xzf', packed, '-C', `${work}/check`], { cwd: dir });
    if (again.code !== 0) throw new Error('the new archive cannot be opened again');
    const check = join(dir, work, 'check');
    const read = parseManifest(await readFile(join(check, MANIFEST_FILE), 'utf8'));
    const expected = [...Object.keys(read.files), MANIFEST_FILE].sort();
    if (JSON.stringify(await files(check)) !== JSON.stringify(expected)) {
      throw new Error('the new archive does not hold what its manifest lists');
    }
    if (read.secrets || SECRETS_FILE in read.files)
      throw new Error('the manifest still lists the keys');
    for (const [file, entry] of Object.entries(read.files)) {
      if (
        (await stat(join(check, file))).size !== entry.bytes ||
        (await sha256OfFile(join(check, file))) !== entry.sha256
      ) {
        throw new Error(`${file} does not match the manifest`);
      }
    }
    if (!(await dumpIsWhole(join(check, DATABASE_FILE)).catch(() => false))) {
      throw new Error('the dump is not whole');
    }

    // The date of the file is the one of the backup, not of the rewrite (the rotation reads the name, a person reads the date).
    const before = await stat(join(dir, name));
    await utimes(join(dir, packed), before.atime, before.mtime);
    await rename(join(dir, packed), join(dir, name));
    return 'stripped';
  } finally {
    await rm(join(dir, work), { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Rewrites every archive of the folder that still holds the keys. Under the lock of the backups (none runs meanwhile, and the rotation
 * cannot remove a file under our hands); when a backup holds it, `busy` is answered and the next tick tries again.
 */
export async function stripKeysFromKeptArchives(context: Context): Promise<StripResult> {
  const names = (await readdir(context.dir).catch(() => [] as string[])).filter((name) =>
    parseArchiveName(name),
  );
  const result: StripResult = { stripped: [], failed: [], busy: false };
  if (names.length === 0) return result;

  const locked = await withBackupLock(context, async () => {
    for (const name of names.sort()) {
      try {
        if ((await rewrite(context, name)) === 'stripped') result.stripped.push(name);
      } catch (error) {
        result.failed.push(name);
        context.log?.(
          `Sauvegarde ${name} : les clés n'ont pas pu en être retirées, l'archive est laissée telle quelle (${error instanceof Error ? error.message : String(error)}).`,
        );
      }
    }
  }).catch(() => null);
  if (!locked || !locked.ran) result.busy = true;
  return result;
}
