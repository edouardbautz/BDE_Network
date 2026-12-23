import { cascade } from './apply';
import { sharedChannels } from './catalog';
import { mentionRanges, type MentionDirectory } from './mentions';
import type { MentionGroup } from './mention-groups';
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

/**
 * The source of a message above a card with its mentions made inert: each one becomes the plain name it goes by (the group's, or the
 * one the BDE gave), so a test shows where the mention goes without notifying anybody. One the platform does not know is left out, as it
 * is when the message is really sent.
 */
export function inertMentions(
  source: string,
  directory: MentionDirectory,
  platform: 'discord' | 'slack',
  groupName: (group: MentionGroup) => string,
): string {
  let out = '';
  let last = 0;
  for (const { token, start, end } of mentionRanges(source)) {
    let name: string | undefined;
    if ('key' in token) name = directory[`${platform}:${token.key}`]?.label;
    else if (token.kind === 'everyone' || token.kind === 'here' || token.kind === 'channel')
      name = token.kind;
    else name = groupName(token.kind);
    out += source.slice(last, start) + (name ? `@${name}` : '');
    last = end;
  }
  return out + source.slice(last);
}
