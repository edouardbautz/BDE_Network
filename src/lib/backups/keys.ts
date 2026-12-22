import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { settingsKey } from '@/lib/settings/crypto';
import { SECRET_NAMES } from './manifest';

/**
 * The two keys of the platform (the `secrets` volume): the one that seals the settings and the one that signs the sessions. They are read
 * to check a backup against them and to put them in a backup that LEAVES the server, encrypted with the owner's passphrase. They are never
 * written into a backup that stays on the server: whoever can read that folder would otherwise hold the key that opens the sealed settings.
 */
export type Keys = Partial<Record<(typeof SECRET_NAMES)[number], string>>;

/** From the volume, and failing that from the environment (a platform started with `docker run` and no `secrets` volume). */
export async function readKeys(
  secretsDir: string,
  env: Record<string, string | undefined>,
): Promise<Keys> {
  const fromEnv: Keys = { auth_secret: env.AUTH_SECRET, settings_key: env.SETTINGS_KEY };
  const keys: Keys = {};
  for (const name of SECRET_NAMES) {
    const value =
      (await readFile(join(secretsDir, name), 'utf8').catch(() => '')).trim() ||
      fromEnv[name]?.trim();
    if (value) keys[name] = value;
  }
  return keys;
}

/** The key that opens the sealed settings, worked out the way the platform does; null when there is no key at all. */
export function sealingKeyOf(keys: Keys): Buffer | null {
  if (!keys.settings_key && !keys.auth_secret) return null;
  return settingsKey({ SETTINGS_KEY: keys.settings_key, AUTH_SECRET: keys.auth_secret });
}

/** Writes each key as a file of its own, for `tar`; returns the names written. */
export async function writeKeyFiles(keys: Keys, into: string): Promise<string[]> {
  await mkdir(into, { recursive: true, mode: 0o700 });
  const written: string[] = [];
  for (const name of SECRET_NAMES) {
    const value = keys[name];
    if (!value) continue;
    await writeFile(join(into, name), value, { mode: 0o600 });
    written.push(name);
  }
  return written;
}
