import {
  defuseDiscordLinks,
  neutralizeForDiscord,
  neutralizeForSlack,
  ZERO_WIDTH_SPACE,
} from '../sanitize';
import { truncate } from '../text';
import { MENTION_GROUPS, type MentionGroup } from './mention-groups';

/**
 * Mentions: the only way a message of the platform ever pings somebody, and it is written by a BDE in a template, never by
 * data.
 *
 * - **Only the message above the card can ping.** Discord does not notify for a mention inside a card, and Slack's is not
 *   reliable there: the template has one text above the card (`TemplateContent.above`), and it is the only place a mention is read.
 * - **Only what the template spells as a mention is one.** `{@everyone}`, `{@here}`, `{@channel}` (Slack), a group of accounts
 *   (`{@assignees}`, `{@author}`, `{@validators}`, `{@managers}`, `{@staff}`, `{@owners}`: `mention-groups.ts`, each person pinged by the id
 *   they gave on their profile, never a name typed here), and `{@role:bureau}`, `{@user:paula}`, `{@group:bureau}`, whose names stand for an identifier of the platform in the BDE's directory
 *   (`NotificationMention`). A mention typed as plain text (`@everyone`), and everything a variable stands for (a title, a place,
 *   a name), comes out defused, as every text sent to a chat has always been: no mention, and no link of its own on Discord. Two harmless
 *   texts put side by side (`@{title}` for an event called "everyone") do not make a mention either.
 * - What comes out is the text with its mentions written for the platform, and the list of who may be pinged: Discord is told
 *   exactly that list (`allowed_mentions`), so even a mention that slipped into the text could not ping anybody else.
 *
 * The result is `TrustedText`: the adapters post it as it is and are given nothing else that way.
 */

declare const trusted: unique symbol;

/** A text already made harmless, and carrying the mentions the template asked for: the adapters post it as it is. */
export type TrustedText = string & { readonly [trusted]: true };

export type MentionPlatform = 'discord' | 'slack';
export type MentionKind = 'role' | 'user' | 'group';

export interface MentionEntry {
  platform: MentionPlatform;
  kind: MentionKind;
  label: string;
  externalId: string;
}

/** The BDE's directory, by the name templates use: `directoryKey('discord', 'bureau')`. */
export type MentionDirectory = Readonly<Record<string, MentionEntry>>;

export const directoryKey = (platform: MentionPlatform, key: string) => `${platform}:${key}`;

/** The ids of the people a group stands for, by platform (those who gave them on their profile). */
export interface MentionIds {
  discord: readonly string[];
  slack: readonly string[];
}

/** Who each group stands for in one message. A group that is not there mentions nobody. */
export type MentionPeople = Readonly<Partial<Record<MentionGroup, MentionIds>>>;

export interface AllowedMentions {
  /** `@everyone` or `@here` is in the text. */
  everyone: boolean;
  roles: string[];
  users: string[];
}

export interface RenderedAbove {
  text: TrustedText;
  mentions: AllowedMentions;
}

/** A mention as a template spells it. */
export type MentionToken =
  { kind: 'everyone' | 'here' | 'channel' | MentionGroup } | { kind: MentionKind; key: string };

const TOKEN = new RegExp(
  [
    '\\{\\{|\\}\\}',
    `\\{@(everyone|here|channel|${MENTION_GROUPS.join('|')})\\}`,
    '\\{@(role|user|group):([a-z0-9]+(?:-[a-z0-9]+)*)\\}',
    '\\{([a-z][a-z0-9_]*)\\}',
  ].join('|'),
  'g',
);

const isGroup = (word: string): word is MentionGroup =>
  (MENTION_GROUPS as readonly string[]).includes(word);

/** A mention as it is written in a template. */
export const spell = (token: MentionToken): string =>
  'key' in token ? `{@${token.kind}:${token.key}}` : `{@${token.kind}}`;

/** The mentions written in a text, in order, with where each one is. */
export function mentionRanges(
  source: string,
): Array<{ token: MentionToken; start: number; end: number }> {
  const found: Array<{ token: MentionToken; start: number; end: number }> = [];
  for (const match of source.matchAll(TOKEN)) {
    const at = { start: match.index, end: match.index + match[0].length };
    if (match[1]) found.push({ token: { kind: match[1] } as MentionToken, ...at });
    else if (match[2])
      found.push({ token: { kind: match[2] as MentionKind, key: match[3]! }, ...at });
  }
  return found;
}

/** The mentions written in a text, in order. */
export const mentionsIn = (source: string): MentionToken[] =>
  mentionRanges(source).map((range) => range.token);

/** What Discord's and Slack's own markup is for each mention. */
function markup(token: MentionToken, entry: MentionEntry | undefined, platform: MentionPlatform) {
  if (token.kind === 'everyone') return platform === 'discord' ? '@everyone' : '<!everyone>';
  if (token.kind === 'here') return platform === 'discord' ? '@here' : '<!here>';
  if (token.kind === 'channel') return platform === 'slack' ? '<!channel>' : undefined;
  if (!entry || entry.platform !== platform || entry.kind !== token.kind) return undefined;
  if (platform === 'discord') {
    return token.kind === 'role' ? `<@&${entry.externalId}>` : `<@${entry.externalId}>`;
  }
  return token.kind === 'group' ? `<!subteam^${entry.externalId}>` : `<@${entry.externalId}>`;
}

/** The longest message above a card: Discord's own limit for the text of a message. */
export const ABOVE_LIMIT = 2000;

/**
 * The text above a card, written for one platform. Words typed in the template and what the variables stand for are
 * defused; the mentions the template spells are written in the platform's markup (a mention whose name the directory does not
 * know, or is of the other platform, is left out). `undefined` when nothing is left to say.
 */
export function renderAbove(
  source: string | undefined,
  values: Readonly<Record<string, string>>,
  platform: MentionPlatform,
  directory: MentionDirectory = {},
  people: MentionPeople = {},
): RenderedAbove | undefined {
  if (!source) return undefined;
  const defuse = platform === 'discord' ? neutralizeForDiscord : neutralizeForSlack;
  const mentions: AllowedMentions = { everyone: false, roles: [], users: [] };

  const parts: Array<{ text: string; cuttable: boolean }> = [];
  // The words written since the last mention: what follows them must not finish a mention they began.
  let words = '';
  const write = (text: string) => {
    const joined = words + text;
    const kept = neutralizeForDiscord(joined) === joined ? text : ZERO_WIDTH_SPACE + text;
    parts.push({ text: kept, cuttable: true });
    words += kept;
  };
  let last = 0;
  for (const match of source.matchAll(TOKEN)) {
    const index = match.index ?? 0;
    if (index > last) write(defuse(source.slice(last, index)));
    last = index + match[0].length;

    if (match[0] === '{{' || match[0] === '}}') {
      write(match[0] === '{{' ? '{' : '}');
    } else if (match[4]) {
      const value = values[match[4]] ?? '';
      write(defuse(platform === 'discord' ? defuseDiscordLinks(value) : value));
    } else {
      words = '';
      if (match[1] && isGroup(match[1])) {
        // The people who gave their id, each pinged by it: nobody typed in the template, nothing read from a variable. Somebody who is in
        // two groups is written once, and each person is a part of their own: a long group is cut between two people, not dropped.
        const ids = [...new Set(people[match[1]]?.[platform] ?? [])].filter(
          (id) => !mentions.users.includes(id),
        );
        ids.forEach((id, place) =>
          parts.push({ text: `${place > 0 ? ' ' : ''}<@${id}>`, cuttable: false }),
        );
        mentions.users.push(...ids);
        continue;
      }
      const token: MentionToken = match[1]
        ? { kind: match[1] as 'everyone' | 'here' | 'channel' }
        : { kind: match[2] as MentionKind, key: match[3]! };
      const entry = 'key' in token ? directory[directoryKey(platform, token.key)] : undefined;
      const written = markup(token, entry, platform);
      if (!written) continue;
      parts.push({ text: written, cuttable: false });
      if (token.kind === 'everyone' || token.kind === 'here') mentions.everyone = true;
      else if (entry && token.kind === 'role') mentions.roles.push(entry.externalId);
      else if (entry && token.kind === 'user') mentions.users.push(entry.externalId);
    }
  }
  if (last < source.length) write(defuse(source.slice(last)));

  // Cut to the limit between two parts: never in the middle of a mention.
  let text = '';
  let room = ABOVE_LIMIT;
  for (const part of parts) {
    const length = Array.from(part.text).length;
    if (length <= room) {
      text += part.text;
      room -= length;
    } else {
      if (part.cuttable && room > 1) text += truncate(part.text, room);
      break;
    }
  }
  text = text.trim();
  if (text === '') return undefined;

  // A mention that was cut away no longer pings.
  const kept = (id: string) => text.includes(id);
  return {
    text: text as TrustedText,
    mentions: {
      everyone: mentions.everyone && /@everyone|@here|<!everyone>|<!here>/.test(text),
      roles: [...new Set(mentions.roles)].filter(kept),
      users: [...new Set(mentions.users)].filter(kept),
    },
  };
}
