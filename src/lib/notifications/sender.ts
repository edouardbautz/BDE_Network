import { getConfig } from '@/config';
import { messageLogo, type LogoFile } from '@/lib/branding/message-logo';
import { logoVersionOf } from '@/lib/branding/storage';
import { EMBED_LIMITS } from './discord-embed';
import { httpUrl, truncate } from './text';

/**
 * Who a Discord message appears to come from: the BDE's name, and its logo, which travels with the message (see
 * `branding/message-logo.ts`) and is shown inside the card. The picture of the sender itself is the one the webhook has in Discord:
 * a message can only replace it by an address, which Discord would have to reach.
 */

export interface DiscordSender {
  username?: string;
  /** The picture the card shows, as a file of the message. */
  logo?: LogoFile;
}

/** The address, in a card, of a file sent with the message. */
export const attachmentUrl = (logo: LogoFile) => `attachment://${logo.filename}`;

/** Shipped in `public/`: what stands in for the logo of a BDE whose `logoPath` is an SVG. */
export const DEFAULT_AVATAR_PATH = '/logo.png';

const RASTER_PATH = /\.(png|jpe?g|gif|webp)$/i;
const RASTER_TYPE = /^image\/(png|jpe?g|gif|webp)\b/i;

/** Discord refuses a webhook name that contains these words. */
const FORBIDDEN_NAMES = /clyde|discord/i;

const CACHE_MS = 10 * 60 * 1000;
const checked = new Map<string, { at: number; usable: boolean }>();

/** Whether the picture answers as an image. Remembered for ten minutes: the picture of the editor is drawn at each change. */
async function answersAsImage(url: string): Promise<boolean> {
  const known = checked.get(url);
  if (known && Date.now() - known.at < CACHE_MS) return known.usable;

  let usable = false;
  try {
    const response = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(3000) });
    usable = response.ok && RASTER_TYPE.test(response.headers.get('content-type') ?? '');
  } catch {
    usable = false;
  }
  checked.set(url, { at: Date.now(), usable });
  return usable;
}

/**
 * The address of the BDE's logo **for the browser of the person who edits a notification**, which is on the platform already, or
 * undefined when it does not answer. Never for a message that leaves: what reads it may not reach this address.
 */
export async function resolveLogoUrl(
  appUrl: string | undefined,
  logoPath: string,
): Promise<string | undefined> {
  const base = httpUrl(appUrl?.trim());
  if (!base) return undefined;
  const root = new URL(base);

  // A path of this very site: `//other.example/x.png` would point elsewhere.
  const own =
    (RASTER_PATH.test(logoPath) || logoVersionOf(logoPath) !== null) && /^\/(?!\/)/.test(logoPath);
  const logo = root.origin + (own ? logoPath : DEFAULT_AVATAR_PATH);
  return (await answersAsImage(logo)) ? logo : undefined;
}

/** Forgets what was learnt about logos: for tests. */
export function forgetCheckedLogos(): void {
  checked.clear();
}

/** The sender of the BDE's Discord messages: its name, and its logo for the card. */
export async function discordSender(): Promise<DiscordSender> {
  const { bde } = getConfig();
  const sender: DiscordSender = {};

  const name = bde.name.trim();
  if (name && !FORBIDDEN_NAMES.test(name)) {
    sender.username = truncate(name, EMBED_LIMITS.username);
  }

  const logo = await messageLogo(bde.logoPath);
  if (logo) sender.logo = logo;

  return sender;
}
