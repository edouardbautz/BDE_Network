import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { inspectImage } from './image';
import { ICON_MAX_BYTES } from './icons';
import { logoVersionOf, readIcon, readLogo } from './storage';

/**
 * The BDE's logo as a message carries it: **the picture itself, never its address**. Discord, Slack and most webmails load a
 * picture from their own servers, and a platform is often reachable from its school's network alone: an address that answers here
 * says nothing about what they can see, and what they cannot see is a broken picture. A Discord card and an e-mail can hold the
 * file, so they do.
 *
 * It is the 192 px icon drawn when the logo was sent (more than the 80 px a card shows, and light), the logo itself when that size is
 * missing, or the picture that comes with the platform.
 */

export interface LogoFile {
  /** What the message calls it: `logo.png`. */
  filename: string;
  contentType: string;
  bytes: Buffer;
}

/** A picture of `public/` a configuration file may name: plain folders and names, so that nothing outside is ever read. */
const PUBLIC_PICTURE = /^(?:\/[A-Za-z0-9_-][A-Za-z0-9._-]*)+\.(?:png|jpe?g|gif|webp)$/i;
const DEFAULT_PICTURE = '/icons/icon-192.png';

async function bytesOf(logoPath: string): Promise<Buffer | null> {
  const version = logoVersionOf(logoPath);
  if (version) return (await readIcon(version, 192)) ?? (await readLogo(version));
  const path = PUBLIC_PICTURE.test(logoPath) ? logoPath : DEFAULT_PICTURE;
  return readFile(join(process.cwd(), 'public', path)).catch(() => null);
}

/** The logo to put in a message, or undefined when there is none that can be shown: the BDE's name then stands alone. */
export async function messageLogo(logoPath: string): Promise<LogoFile | undefined> {
  const bytes = await bytesOf(logoPath);
  const info = bytes && inspectImage(bytes);
  if (!bytes || !info) return undefined;
  return { filename: `logo.${info.type}`, contentType: info.mime, bytes };
}

/** The same for an e-mail, which carries it once for each person: a logo too heavy for that is left out. */
export async function mailLogo(logoPath: string): Promise<LogoFile | undefined> {
  const logo = await messageLogo(logoPath);
  return logo && logo.bytes.length <= ICON_MAX_BYTES ? logo : undefined;
}
