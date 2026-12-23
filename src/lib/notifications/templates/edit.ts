import type { ChannelDefaults } from './defaults-shape';
import { TEMPLATE_LIMITS } from './limits';
import { mentionsIn } from './mentions';
import type { NotificationStyle } from './style';
import type {
  CustomItemId,
  ItemId,
  TemplateChannel,
  TemplateContent,
  TemplateItem,
  TemplateType,
} from './types';

/**
 * What a change on the picture of a notification does to its template. Pure. The rule of `draft.ts` with the style of the BDE added: **what a
 * notification says like the style is not stored**, so that it keeps following the style. `inherited` is what the style says for it (`layerFor`).
 */

export type EditableText = 'title' | 'intro' | 'footer';

/** What the message says today: the notification's own words, else the style's, else the platform's. */
export function shownText(
  content: TemplateContent,
  field: EditableText,
  inherited: TemplateContent | undefined,
  defaults: ChannelDefaults,
): string {
  const own = content[field] ?? inherited?.[field];
  if (own !== undefined) return own;
  return field === 'intro' ? '' : defaults[field];
}

/** The subject of the e-mail follows the title: the platform's subject with the BDE's title in it, or the title itself. */
export function subjectFor(title: string, email: ChannelDefaults): string | undefined {
  const pattern = email.subject;
  const subject =
    pattern && email.title && pattern.includes(email.title)
      ? pattern.replace(email.title, () => title)
      : title;
  return subject.length <= TEMPLATE_LIMITS.subject ? subject : undefined;
}

/** Writes one of the three texts. An empty title or signature is the inherited one again; an empty sentence is no sentence. */
export function withShownText(
  content: TemplateContent,
  field: EditableText,
  value: string,
  inherited: TemplateContent | undefined,
  defaults: ChannelDefaults,
  /** The e-mail's own words, when this template reaches an e-mail: its subject follows the title. */
  email?: ChannelDefaults,
): TemplateContent {
  const next = { ...content };
  const text = value.trim();
  const before = shownText({}, field, inherited, defaults);
  if (text === before || (text === '' && field !== 'intro')) delete next[field];
  else next[field] = text;
  if (field === 'title' && email) {
    const subject = next.title === undefined ? undefined : subjectFor(next.title, email);
    if (subject === undefined) delete next.subject;
    else next.subject = subject;
  }
  return next;
}

const everyFact = (order: readonly ItemId[]): TemplateItem[] =>
  order.map((id) => ({ id, enabled: true }));

/** Whether each fact is shown, in the order of the type. */
export function shownFacts(
  content: TemplateContent,
  inherited: TemplateContent | undefined,
  order: readonly ItemId[],
): Array<{ id: ItemId; shown: boolean }> {
  const list = (content.items ?? inherited?.items)?.list ?? everyFact(order);
  return order.map((id) => ({ id, shown: list.some((item) => item.id === id && item.enabled) }));
}

/** Shows or hides a fact. What was written about it (its name, its place) stays. */
export function withFact(
  content: TemplateContent,
  id: ItemId | CustomItemId,
  shown: boolean,
  inherited: TemplateContent | undefined,
  order: readonly ItemId[],
): TemplateContent {
  const start = inherited?.items?.list ?? everyFact(order);
  const list = (content.items?.list ?? start).map((item) => ({ ...item }));
  const existing = list.find((item) => item.id === id);
  if (existing) existing.enabled = shown;
  else {
    // a fact the style leaves out looks like its neighbours
    const plain = inherited?.items?.list.every((item) => item.emoji === '') ?? false;
    list.push({ id, enabled: shown, ...(plain && { emoji: '' }) });
  }
  const signature = (items: readonly TemplateItem[]) =>
    JSON.stringify(
      items
        .filter((item) => item.enabled)
        .map((item) => [item.id, item.label, item.emoji, item.text])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    );
  const next = { ...content };
  const reordered = content.items?.order === 'custom';
  // back to what it inherits: it follows the style again, unless something else was written about a fact that is hidden
  const says = list.some((item) => !item.enabled && (item.label ?? item.text) !== undefined);
  if (!reordered && !says && signature(list) === signature(start)) delete next.items;
  else next.items = { order: content.items?.order ?? 'native', list };
  return next;
}

/**
 * The message above the card when the notification says nothing of its own: the people the style mentions; for the announcement of an event,
 * the author of the proposal, who is told unless the style says to mention nobody or the BDE wrote the notification before the style existed.
 */
export function inheritedAbove(
  type: TemplateType,
  channel: TemplateChannel,
  style: Pick<NotificationStyle, 'mention'>,
  inherited: TemplateContent | undefined,
  hasTemplate: boolean,
): string {
  if (channel === 'email') return '';
  if (inherited?.above !== undefined) return inherited.above;
  return type === 'eventConfirmed' && (style.mention ?? !hasTemplate) ? '{@author}' : '';
}

/**
 * Writes the message above the card. `''` is a choice: nobody is mentioned, whatever the style says. What it would say by itself is not stored,
 * when that is the same whether or not the notification says something else (`inheritedAbove`), or when it is all the notification says.
 */
export function withAbove(
  content: TemplateContent,
  value: string,
  byItself: { alone: string; written: string },
): TemplateContent {
  const rest = { ...content };
  delete rest.above;
  const text = value.trim();
  const alone = Object.keys(rest).length === 0;
  if (text === byItself.alone && (alone || byItself.alone === byItself.written)) return rest;
  return { ...rest, above: text };
}

/**
 * The template as it is saved. The first change of an announcement would silently stop telling the author of the proposal (a template is
 * never completed behind the back of whoever wrote it): what the page showed as ticked is written down.
 */
export function sealed(
  type: TemplateType,
  content: TemplateContent,
  above: { shown: string; afterSaving: string },
): TemplateContent {
  if (content.above !== undefined || above.shown === above.afterSaving) return content;
  return type === 'eventConfirmed' ? { ...content, above: above.shown } : content;
}

/** Whom a message mentions, once each, for a sentence. */
export const mentionedKinds = (above: string): string[] => [
  ...new Set(mentionsIn(above).map((token) => ('key' in token ? token.key : token.kind))),
];
