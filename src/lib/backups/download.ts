import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { createEncryptStream, downloadName, passphraseProblem } from './encrypt';
import { realExec, type Exec } from './exec';
import { readKeys, writeKeyFiles } from './keys';
import { MANIFEST_FILE, SECRETS_FILE, parseManifest, sha256OfFile } from './manifest';
import { parseArchiveName } from './names';

/**
 * A backup leaving the server: the file of the folder, encrypted with a passphrase the owner chose just now. The passphrase is never
 * stored, logged or sent back; lost, the downloaded file cannot be opened by anybody (the page says so before it is asked).
 *
 * **It carries the keys of the platform** (`secrets.tar`: the key that seals the settings, the one that signs the sessions), which the
 * backups kept on the server do not hold. They are added here and travel under the passphrase only, so that this one file restores
 * everything on a server with nothing, with no secret to type again. `keys` says where they are; without it the file goes as it is.
 */
export type DownloadRefusal = 'badName' | 'missing' | 'tooShort' | 'tooLong' | 'unreadable';

export type Download =
  | { ok: true; filename: string; stream: ReadableStream<Uint8Array>; withKeys: boolean }
  | { ok: false; refusal: DownloadRefusal };

export interface KeysSource {
  secretsDir: string;
  env: Record<string, string | undefined>;
  exec?: Exec;
}

/**
 * The archive with the keys in it, made in a work folder of the backups folder (taken for a leftover and cleaned by the rotation if the
 * server dies meanwhile). Null when there is nothing to add: the archive already has them (an older one) or the platform has no key.
 */
async function withKeysAdded(
  dir: string,
  name: string,
  source: KeysSource,
): Promise<{ path: string; cleanup: () => Promise<void> } | null> {
  const exec = source.exec ?? realExec;
  const work = `.work-dl-${randomBytes(4).toString('hex')}`;
  const cleanup = () =>
    rm(join(dir, work), { recursive: true, force: true }).catch(() => undefined);
  try {
    const keys = await readKeys(source.secretsDir, source.env);
    if (Object.keys(keys).length === 0) return null;
    await mkdir(join(dir, work, 'files'), { recursive: true, mode: 0o700 });
    const opened = await exec('tar', ['-xzf', name, '-C', `${work}/files`], { cwd: dir });
    if (opened.code !== 0) throw new Error('the archive cannot be opened');
    const files = join(dir, work, 'files');
    const manifest = parseManifest(await readFile(join(files, MANIFEST_FILE), 'utf8'));
    if (manifest.files[SECRETS_FILE]) {
      await cleanup();
      return null;
    }
    const written = await writeKeyFiles(keys, join(dir, work, 'keys'));
    const made = await exec('tar', ['-cf', `files/${SECRETS_FILE}`, '-C', 'keys', ...written], {
      cwd: join(dir, work),
    });
    if (made.code !== 0) throw new Error('the keys cannot be archived');
    manifest.files[SECRETS_FILE] = {
      bytes: (await stat(join(files, SECRETS_FILE))).size,
      sha256: await sha256OfFile(join(files, SECRETS_FILE)),
    };
    manifest.secrets = true;
    await writeFile(join(files, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
    const out = `${work}/out.tar.gz`;
    const packed = await exec(
      'tar',
      ['-czf', 'out.tar.gz', '-C', 'files', ...Object.keys(manifest.files), MANIFEST_FILE],
      { cwd: join(dir, work) },
    );
    if (packed.code !== 0) throw new Error('the archive cannot be made');
    return { path: join(dir, out), cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

export async function openDownload(options: {
  dir: string;
  name: unknown;
  passphrase: unknown;
  keys?: KeysSource;
}): Promise<Download> {
  const { dir, name, passphrase } = options;
  // The name comes from the request: only a name of our own making (a date in a fixed pattern) can reach the folder.
  if (typeof name !== 'string' || !parseArchiveName(name)) return { ok: false, refusal: 'badName' };
  if (typeof passphrase !== 'string') return { ok: false, refusal: 'tooShort' };
  const problem = passphraseProblem(passphrase);
  if (problem) return { ok: false, refusal: problem };

  const path = join(dir, name);
  const isFile = await stat(path).then(
    (info) => info.isFile(),
    () => false,
  );
  if (!isFile) return { ok: false, refusal: 'missing' };

  let sent = { path, cleanup: async () => undefined as void };
  let withKeys = false;
  if (options.keys) {
    try {
      const added = await withKeysAdded(dir, name, options.keys);
      if (added) {
        sent = added;
        withKeys = true;
      }
    } catch {
      return { ok: false, refusal: 'unreadable' };
    }
  }

  const encrypt = await createEncryptStream(passphrase);
  const source = createReadStream(sent.path);
  source.on('error', (error) => encrypt.destroy(error));
  encrypt.on('close', () => void sent.cleanup());
  source.pipe(encrypt);
  return {
    ok: true,
    filename: downloadName(name),
    stream: Readable.toWeb(encrypt) as ReadableStream<Uint8Array>,
    withKeys,
  };
}
