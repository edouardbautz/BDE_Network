// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ICON_MAX_BYTES } from './icons';
import { mailLogo, messageLogo } from './message-logo';
import { logoPathFor } from './storage';

/** The logo a message carries: which file it is, and what is never read. */

const VERSION = '0123456789abcdef';
const path = logoPathFor(VERSION);
let folder: string;
let icon: Buffer;
let logo: Buffer;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'bde-logo-'));
  vi.stubEnv('UPLOADS_DIR', folder);
  icon = await readFile('public/icons/icon-192.png');
  logo = await readFile('public/logo.png');
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true, force: true });
});

describe('messageLogo', () => {
  it('is the 192 px icon of the logo the BDE sent', async () => {
    await writeFile(join(folder, `logo-${VERSION}`), logo);
    await writeFile(join(folder, `logo-${VERSION}.192`), icon);
    expect(await messageLogo(path)).toEqual({
      filename: 'logo.png',
      contentType: 'image/png',
      bytes: icon,
    });
  });

  it('is the logo itself when that size was not drawn', async () => {
    await writeFile(join(folder, `logo-${VERSION}`), logo);
    expect((await messageLogo(path))?.bytes).toEqual(logo);
  });

  it('is none when the file is gone, or is not a picture', async () => {
    expect(await messageLogo(path)).toBeUndefined();
    await writeFile(join(folder, `logo-${VERSION}`), '<svg onload="x"/>');
    expect(await messageLogo(path)).toBeUndefined();
  });

  it('is the picture of the platform for a BDE that sent none, a picture of `public/` when one is named', async () => {
    expect((await messageLogo('/logo.svg'))?.bytes).toEqual(icon);
    expect((await messageLogo('/logo.png'))?.bytes).toEqual(logo);
    expect(await messageLogo('/missing.png')).toBeUndefined();
  });

  it.each([
    '/../secret.png',
    '/a/../../b.png',
    '//elsewhere.example/x.png',
    '/..%2fx.png',
    '/.env.png',
  ])('reads nothing outside of `public/` for %s', async (named) => {
    expect((await messageLogo(named))?.bytes).toEqual(icon);
  });
});

describe('mailLogo', () => {
  it('leaves out a logo too heavy to be sent to each person', async () => {
    const heavy = Buffer.concat([logo, Buffer.alloc(ICON_MAX_BYTES)]);
    await writeFile(join(folder, `logo-${VERSION}`), heavy);
    expect(await messageLogo(path)).toBeDefined();
    expect(await mailLogo(path)).toBeUndefined();
    await writeFile(join(folder, `logo-${VERSION}.192`), icon);
    expect((await mailLogo(path))?.bytes).toEqual(icon);
  });
});
