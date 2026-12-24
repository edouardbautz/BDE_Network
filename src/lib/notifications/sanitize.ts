/**
 * Texts sent to a chat webhook contain things members typed (a name from the 42 profile,
 * an event title...). Left as they are, they could make the webhook ping a whole server or
 * channel. These helpers defuse the broadcast mentions of each service; the adapters call
 * them on every subject and body, whoever the caller is.
 */

import type { DiscordEmbed } from './discord-embed';

export const ZERO_WIDTH_SPACE = String.fromCharCode(0x200b);

/** `@everyone`, `@here`, `@channel`: a zero-width space after the `@` keeps the text readable
 * but is no longer a mention. */
export function defuseMentions(text: string): string {
  return text.replace(/@(everyone|here|channel)\b/gi, `@${ZERO_WIDTH_SPACE}$1`);
}

/** Discord: also breaks the `<@id>`, `<@&role>`, `<#channel>` and `<!...>` forms. The webhook
 * additionally sends `allowed_mentions: { parse: [] }`, which stops any ping on Discord's side. */
export function neutralizeForDiscord(text: string): string {
  return defuseMentions(text).replace(/<(?=[@#!])/g, `<${ZERO_WIDTH_SPACE}`);
}

/**
 * Discord draws `[words](https://address)` as a link that says "words" and goes to the address. A title, a place or a name typed by a
 * member could therefore show "Ticket office" and lead anywhere, inside a card that carries the BDE's name and logo (audit of v1.6.0).
 * A zero-width space between `]` and `(` ends the link and leaves the text readable. It is applied to **what members typed**, before
 * the card is built (the links the platform writes itself, the title's address and the buttons, are added after and stay): every string of
 * the facts it is given, however deep, the dates and everything else being left as they are. A text that ends with `]` or starts with `(`
 * is closed on that side too: in a template, `{title}({place})` puts two of them side by side, and the pair made the link.
 */
export function defuseDiscordLinks<T>(value: T): T {
  if (typeof value === 'string') {
    return value
      .replace(/\](?=\(|$)/g, `]${ZERO_WIDTH_SPACE}`)
      .replace(/^\(/, `${ZERO_WIDTH_SPACE}(`) as T;
  }
  if (Array.isArray(value)) return value.map((item) => defuseDiscordLinks(item)) as T;
  if (
    value !== null &&
    typeof value === 'object' &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, defuseDiscordLinks(item)]),
    ) as T;
  }
  return value;
}

/** A Discord card with every text a member could have written made harmless. Links, pictures,
 * colour and timestamp are not text and are left as they are (the `<t:…>` date markup the platform
 * writes itself is not touched either: only `<@`, `<#` and `<!` are broken). */
export function neutralizeEmbedForDiscord(embed: DiscordEmbed): DiscordEmbed {
  const safe = neutralizeForDiscord;
  return {
    ...embed,
    ...(embed.author && { author: { ...embed.author, name: safe(embed.author.name) } }),
    ...(embed.title !== undefined && { title: safe(embed.title) }),
    ...(embed.description !== undefined && { description: safe(embed.description) }),
    ...(embed.footer && { footer: { text: safe(embed.footer.text) } }),
    ...(embed.fields && {
      fields: embed.fields.map((field) => ({
        ...field,
        name: safe(field.name),
        value: safe(field.value),
      })),
    }),
  };
}

/** Slack: its own escaping rule (`&`, `<`, `>`) turns `<!channel>`, `<@U123>` and `<url|label>`
 * into plain text. */
export function neutralizeForSlack(text: string): string {
  return defuseMentions(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
