// @vitest-environment node
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDownload } from './download';
import { createDecryptStream } from './encrypt';
import { realExec } from './exec';
import { archiveName } from './names';

let dir: string;
const PASS = 'a passphrase of the owner';
const name = archiveName(new Date('2026-10-26T02:00:00Z'));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'bde-download-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

async function readAll(stream: ReadableStream<Uint8Array>, passphrase?: string): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const source = Readable.fromWeb(stream as import('node:stream/web').ReadableStream<Uint8Array>);
  const sink = async function (all: AsyncIterable<Buffer>) {
    for await (const chunk of all) chunks.push(chunk);
  };
  if (passphrase) await pipeline(source, createDecryptStream(passphrase), sink);
  else await pipeline(source, sink);
  return Buffer.concat(chunks);
}

describe('taking a backup away', () => {
  it('gives the file encrypted, under its name plus .enc, and what comes out of it with the passphrase is the file', async () => {
    const bytes = randomBytes(200_000);
    writeFileSync(join(dir, name), bytes);
    const download = await openDownload({ dir, name, passphrase: PASS });
    expect(download.ok).toBe(true);
    if (!download.ok) return;
    expect(download.filename).toBe(`${name}.enc`);

    const encrypted = await readAll(download.stream);
    expect(encrypted.subarray(0, 8).toString('ascii')).toBe('Salted__');
    expect(encrypted.includes(bytes.subarray(0, 64))).toBe(false);

    const again = await openDownload({ dir, name, passphrase: PASS });
    if (!again.ok) throw new Error('second download refused');
    expect((await readAll(again.stream, PASS)).equals(bytes)).toBe(true);
  });

  it.each([
    ['a name that is not a backup', 'passwd'],
    ['a path', `../${name}`],
    ['a path inside the folder', `sub/${name}`],
    ['a download', `${name}.enc`],
    ['a script’s backup', 'bde-backup-2026-10-26_02-00-00.tar.gz'],
    ['nothing', undefined],
    ['a number', 42],
  ])('refuses %s', async (_what, asked) => {
    mkdirSync(join(dir, 'sub'));
    writeFileSync(join(dir, name), 'x');
    expect(await openDownload({ dir, name: asked, passphrase: PASS })).toEqual({
      ok: false,
      refusal: 'badName',
    });
  });

  it('refuses a passphrase that is too short or too long, or not a text, before reading anything', async () => {
    expect(await openDownload({ dir, name, passphrase: 'short' })).toEqual({
      ok: false,
      refusal: 'tooShort',
    });
    expect(await openDownload({ dir, name, passphrase: 'x'.repeat(201) })).toEqual({
      ok: false,
      refusal: 'tooLong',
    });
    expect(await openDownload({ dir, name, passphrase: { toString: () => PASS } })).toEqual({
      ok: false,
      refusal: 'tooShort',
    });
  });

  it('says a backup is missing when the rotation has taken it, or when it is a folder', async () => {
    expect(await openDownload({ dir, name, passphrase: PASS })).toEqual({
      ok: false,
      refusal: 'missing',
    });
    mkdirSync(join(dir, name));
    expect(await openDownload({ dir, name, passphrase: PASS })).toEqual({
      ok: false,
      refusal: 'missing',
    });
  });
});

describe('a download carries the keys, under the passphrase', () => {
  const KEY = 'the-settings-key-of-this-platform-0123456789abcdef=';
  const AUTH = 'the-session-secret-0123456789abcdef0123456789';
  let secrets: string;

  /** An archive as the platform keeps it: no key in it. */
  async function keptArchive(extra: Record<string, string> = {}) {
    const sql = 'CREATE TABLE "User" ();\n-- PostgreSQL database dump complete\n';
    const files: Record<string, string> = { 'database.sql': sql, 'info.txt': 'note', ...extra };
    const work = join(dir, 'made');
    mkdirSync(work);
    for (const [file, text] of Object.entries(files)) writeFileSync(join(work, file), text);
    const sha = (text: string) => createHash('sha256').update(text).digest('hex');
    writeFileSync(
      join(work, 'manifest.json'),
      JSON.stringify({
        format: 1,
        createdAt: '2026-10-26T02:00:00Z',
        version: '1.6.0',
        timeZone: 'Europe/Paris',
        secrets: 'secrets.tar' in extra,
        logo: false,
        files: Object.fromEntries(
          Object.entries(files).map(([f, t]) => [f, { bytes: t.length, sha256: sha(t) }]),
        ),
      }),
    );
    await realExec('tar', ['-czf', name, '-C', 'made', ...Object.keys(files), 'manifest.json'], {
      cwd: dir,
    });
    rmSync(work, { recursive: true });
  }

  async function opened(stream: ReadableStream<Uint8Array>) {
    const file = join(dir, 'received.tar.gz');
    writeFileSync(file, await readAll(stream, PASS));
    const into = join(dir, 'received');
    mkdirSync(into);
    await realExec('tar', ['-xzf', 'received.tar.gz', '-C', 'received'], { cwd: dir });
    return into;
  }

  beforeEach(() => {
    secrets = join(dir, 'secrets');
    mkdirSync(secrets);
    writeFileSync(join(secrets, 'settings_key'), `${KEY}\n`);
    writeFileSync(join(secrets, 'auth_secret'), `${AUTH}\n`);
  });

  it('adds secrets.tar and says so in the manifest, while the file on the server is left as it was', async () => {
    await keptArchive();
    const before = readFileSync(join(dir, name));
    const download = await openDownload({
      dir,
      name,
      passphrase: PASS,
      keys: { secretsDir: secrets, env: {} },
    });
    if (!download.ok) throw new Error('refused');
    expect(download.withKeys).toBe(true);

    const received = await opened(download.stream);
    const manifest = JSON.parse(readFileSync(join(received, 'manifest.json'), 'utf8'));
    expect(manifest.secrets).toBe(true);
    expect(Object.keys(manifest.files).sort()).toEqual(['database.sql', 'info.txt', 'secrets.tar']);
    const bytes = readFileSync(join(received, 'secrets.tar'));
    expect(manifest.files['secrets.tar'].sha256).toBe(
      createHash('sha256').update(bytes).digest('hex'),
    );
    expect(bytes.toString('latin1')).toContain(KEY);
    expect(bytes.toString('latin1')).toContain(AUTH);

    expect(readFileSync(join(dir, name)).equals(before)).toBe(true);
    // the folder goes once the last byte has left: the one who received it can be there first
    await vi.waitFor(() =>
      expect(readdirSync(dir).filter((file) => file.startsWith('.work-'))).toEqual([]),
    );
  });

  it('never gives the keys without the passphrase: the bytes that leave hold neither', async () => {
    await keptArchive();
    const download = await openDownload({
      dir,
      name,
      passphrase: PASS,
      keys: { secretsDir: secrets, env: {} },
    });
    if (!download.ok) throw new Error('refused');
    const leaving = (await readAll(download.stream)).toString('latin1');
    expect(leaving).not.toContain(KEY);
    expect(leaving).not.toContain(AUTH);
  });

  it('leaves an archive that already has its keys as it is, and one when the platform has none', async () => {
    await keptArchive({ 'secrets.tar': 'old keys' });
    const old = await openDownload({
      dir,
      name,
      passphrase: PASS,
      keys: { secretsDir: secrets, env: {} },
    });
    expect(old).toMatchObject({ ok: true, withKeys: false });

    rmSync(join(dir, name));
    await keptArchive();
    const nothing = await openDownload({
      dir,
      name,
      passphrase: PASS,
      keys: { secretsDir: join(dir, 'nowhere'), env: {} },
    });
    expect(nothing).toMatchObject({ ok: true, withKeys: false });
  });

  it('says it cannot read an archive that is not one, and leaves nothing behind', async () => {
    writeFileSync(join(dir, name), 'not a tar');
    expect(
      await openDownload({
        dir,
        name,
        passphrase: PASS,
        keys: { secretsDir: secrets, env: {} },
      }),
    ).toEqual({ ok: false, refusal: 'unreadable' });
    expect(readdirSync(dir).filter((file) => file.startsWith('.work-'))).toEqual([]);
  });
});
