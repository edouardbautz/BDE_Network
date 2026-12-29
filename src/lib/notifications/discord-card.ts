import { getConfig } from '@/config';
import type { NotificationEvent } from '@/config/names';
import { channelsFor } from '@/config/schema';
import type { DiscordEmbed, DiscordPayload } from './discord-embed';
import type { RenderedAbove } from './templates/mentions';
import { attachmentUrl, discordSender, type DiscordSender } from './sender';
import type { NotificationMessage } from './types';

/**
 * The BDE signs every card the same way, here rather than in each builder: its name and logo on the
 * line above the title, and its logo as the thumbnail of a card that has no picture of its own (an
 * event; a member keeps their 42 photo). `logoUrl` is the file sent with the message (`attachmentUrl`), or the address
 * the editor's browser shows; without it the card has the name alone, never a broken picture.
 */
export function signCard(
  embed: DiscordEmbed,
  { username, logoUrl }: { username?: string; logoUrl?: string },
): DiscordEmbed {
  return {
    ...embed,
    ...(username && { author: { name: username, ...(logoUrl && { icon_url: logoUrl }) } }),
    ...(logoUrl && !embed.thumbnail && { thumbnail: { url: logoUrl } }),
  };
}

/** A card signed by the BDE, with who it comes from and the file its pictures are. */
export function signedPayload(
  card: DiscordEmbed,
  { username, logo }: DiscordSender,
): Pick<DiscordPayload, 'embeds' | 'username' | 'files'> {
  return {
    embeds: [signCard(card, { username, ...(logo && { logoUrl: attachmentUrl(logo) }) })],
    ...(username && { username }),
    ...(logo && { files: [logo] }),
  };
}

/**
 * Adds the Discord card to a notification, when (and only when) its channel is Discord: the
 * card, and the reading of the BDE's logo that goes with it, cost nothing for email or Slack. The
 * plain `subject` and `body` stay, as the fallback of an adapter that cannot show cards.
 */
export async function withDiscordCard(
  event: NotificationEvent,
  message: Omit<NotificationMessage, 'to'>,
  card: () => DiscordEmbed,
  above?: () => RenderedAbove | undefined,
): Promise<Omit<NotificationMessage, 'to'>> {
  if (!channelsFor(getConfig(), event).includes('discord')) {
    return message;
  }

  const payload = signedPayload(card(), await discordSender());
  return {
    ...message,
    discord: {
      ...payload,
      ...(above && { above: above() }),
    },
  };
}
