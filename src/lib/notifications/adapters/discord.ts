import type { LogoFile } from '@/lib/branding/message-logo';
import { fitEmbed } from '../discord-embed';
import { neutralizeEmbedForDiscord, neutralizeForDiscord } from '../sanitize';
import type { NotificationAdapter, NotificationMessage } from '../types';
import { setting } from '@/lib/settings/runtime';
import { WEBHOOK_TIMEOUT_MS } from '../timeouts';

/** Discord accepts up to ten cards in a message; the platform sends one. */
const MAX_EMBEDS = 10;

/** What is posted to the webhook for this message: cards when the notification has them, the
 * plain subject and body otherwise. Every text is made harmless first and cut to Discord's limits,
 * and the webhook never pings anyone whatever the text says. */
function payloadOf(message: NotificationMessage): Record<string, unknown> {
  const noMention = { parse: [] };

  if (message.discord && message.discord.embeds.length > 0) {
    const { embeds, username, above } = message.discord;
    return {
      ...(username && { username: neutralizeForDiscord(username) }),
      // The message above the cards is made harmless by the template, which spells the mentions the BDE asked for: Discord is told
      // exactly those and no others.
      ...(above && { content: above.text }),
      embeds: embeds
        .slice(0, MAX_EMBEDS)
        .map((embed) => fitEmbed(neutralizeEmbedForDiscord(embed))),
      allowed_mentions: above
        ? {
            parse: above.mentions.everyone ? ['everyone'] : [],
            roles: above.mentions.roles,
            users: above.mentions.users,
          }
        : noMention,
    };
  }

  return {
    content: `**${neutralizeForDiscord(message.subject)}**\n${neutralizeForDiscord(message.body)}`,
    // Whatever the text says, this webhook never pings anyone.
    allowed_mentions: noMention,
  };
}

/** The files a card really shows: Discord draws any other one under the message, as a picture of its own. */
function filesOf({ discord }: NotificationMessage): LogoFile[] {
  if (!discord?.files) return [];
  const shown = new Set(
    discord.embeds.flatMap((embed) => [embed.author?.icon_url, embed.thumbnail?.url]),
  );
  return discord.files.filter((file) => shown.has(`attachment://${file.filename}`));
}

/** The request: JSON, or a form with the same JSON and the files its cards show. */
function requestOf(message: NotificationMessage): Pick<RequestInit, 'headers' | 'body'> {
  const payload = payloadOf(message);
  const files = filesOf(message);
  if (files.length === 0) {
    return { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) };
  }
  const form = new FormData();
  form.set(
    'payload_json',
    JSON.stringify({
      ...payload,
      attachments: files.map(({ filename }, id) => ({ id, filename })),
    }),
  );
  files.forEach(({ filename, contentType, bytes }, id) =>
    form.set(`files[${id}]`, new Blob([new Uint8Array(bytes)], { type: contentType }), filename),
  );
  return { body: form };
}

export class DiscordAdapter implements NotificationAdapter {
  /** `webhookUrl`: the address to post to, when it is not the one of the settings (the test of a channel not saved yet). */
  constructor(private readonly webhookUrl?: string) {}

  async send(message: NotificationMessage): Promise<void> {
    const webhookUrl = this.webhookUrl ?? setting('DISCORD_WEBHOOK_URL');
    if (!webhookUrl) {
      throw new Error(
        'DiscordAdapter: DISCORD_WEBHOOK_URL must be set in .env to send Discord notifications',
      );
    }

    const response = await fetch(webhookUrl, {
      method: 'POST',
      ...requestOf(message),
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(`DiscordAdapter: webhook responded with ${response.status}`);
    }
  }
}
