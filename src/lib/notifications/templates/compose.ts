import { cascade } from './apply';
import { sharedChannels } from './catalog';
import {
  directoryKey,
  mentionRanges,
  spell,
  type MentionDirectory,
  type MentionToken,
} from './mentions';
import { validateTemplate, type TemplateIssue } from './schema';
import type { TemplateChannel, TemplateContent, TemplateType } from './types';

/**
 * What the editor has on screen, as the template a channel would be sent with: the draft for that channel over the draft for all of
 * them (when the channel follows it), each checked as it would be saved. A draft that is not valid says so, with the places, and
 * nothing is drawn from it.
 */

export interface Drafts {
  /** The draft of the template for all channels; absent or null: there is none. */
  all?: unknown;
  /** The draft of the channel's own template; absent or null: the channel has none and follows the shared one. */
  own?: unknown;
}

export type Composed =
  | { ok: true; template: TemplateContent | undefined }
  | { ok: false; issues: Array<TemplateIssue & { scope: 'all' | TemplateChannel }> };

export function composeDrafts(
  type: TemplateType,
  channel: TemplateChannel,
  drafts: Drafts,
  directory: MentionDirectory,
): Composed {
  const issues: Array<TemplateIssue & { scope: 'all' | TemplateChannel }> = [];
  const check = (scope: 'all' | TemplateChannel, draft: unknown): TemplateContent | undefined => {
    if (draft === undefined || draft === null) return undefined;
    const result = validateTemplate(type, scope, draft, directory);
    if (result.ok) return result.value;
    for (const issue of result.issues) issues.push({ ...issue, scope });
    return undefined;
  };

  const shared = sharedChannels(type).includes(channel) ? check('all', drafts.all) : undefined;
  const own = check(channel, drafts.own);
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, template: cascade(shared, own) };
}

/** The name of whoever asks for a test, in the directory of that test alone. */
export const TESTER = 'tester';

/**
 * The source of a message above a card as a test sends it: each mention becomes the one of the person who asks (`{@user:tester}`), so
 * that they see a real mention and nobody else is notified, and `real` says whom the message will mention, in its order. Without an
 * id for that person, a mention inside a sentence is the words for whom it stands for, and one that stands alone goes: a name behind an
 * "@" that notifies nobody looks like a mention that is broken. One the platform does not know is left out, as it is when the message
 * is really sent.
 */
export function testMentions(
  source: string,
  directory: MentionDirectory,
  platform: 'discord' | 'slack',
  { words, hasId }: { words: (token: MentionToken, name: string) => string; hasId: boolean },
): { above: string; real: string[] } {
  const ranges = mentionRanges(source);
  const alone = ranges
    .reduceRight((text, { start, end }) => text.slice(0, start) + text.slice(end), source)
    .trim();
  const real: string[] = [];
  let above = '';
  let last = 0;
  for (const { token, start, end } of ranges) {
    const between = source.slice(last, start);
    last = end;
    const name = 'key' in token ? directory[directoryKey(platform, token.key)]?.label : '';
    if (name === undefined || (token.kind === 'channel' && platform === 'discord')) {
      above += between;
      continue;
    }
    // two mentions side by side are one: the same person
    const beside = real.length > 0 && /^[\s,]*$/.test(between);
    const who = words(token, name);
    if (!real.includes(who)) real.push(who);
    if (hasId) above += beside ? '' : `${between}${spell({ kind: 'user', key: TESTER })}`;
    else above += between + (alone ? `(${who.replaceAll('{', '{{').replaceAll('}', '}}')})` : '');
  }
  above += source.slice(last);
  return { above: above.trim(), real };
}
