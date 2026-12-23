import { cascade } from './apply';
import { sharedChannels } from './catalog';
import type { MentionDirectory } from './mentions';
import { validateTemplate, type TemplateScope } from './schema';
import { validateStyle, type NotificationStyle } from './style';
import {
  TEMPLATE_CHANNELS,
  type TemplateChannel,
  type TemplateContent,
  type TemplateType,
} from './types';

/**
 * The templates written before the BDE had a style, tidied up into it **without changing a message**: what they all repeat becomes the
 * style, and a text written the same way for every channel becomes the text of the notification. Pure: `convert-run.ts` draws every
 * message before and after, compares, and writes.
 */

export interface TemplateRow {
  type: TemplateType;
  scope: TemplateScope;
  content: unknown;
}

/** The template of each notification, by scope. */
export type Contents = Map<TemplateType, Partial<Record<TemplateScope, TemplateContent>>>;

export interface ConversionPlan {
  style: NotificationStyle;
  contents: Contents;
}

/** What the person is told: plain identifiers, put into words by the page. */
export interface ConversionReport {
  /** What became the style of the BDE, and how many notifications repeated it. */
  style: NotificationStyle;
  styleTypes: number;
  /** The notifications whose channels said the same thing, now written once. */
  merged: TemplateType[];
  /** What stays different on one channel. */
  own: Array<{ type: TemplateType; channel: TemplateChannel; fields: string[] }>;
  /** The notifications that keep something of their own for every channel. */
  kept: TemplateType[];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const clone = <T>(value: T): T => structuredClone(value);
export const isEmpty = (content: TemplateContent | undefined) =>
  content === undefined || Object.keys(content).length === 0;

/** What a channel is sent with: its own template over the one for all of them. */
export function effective(
  scopes: Partial<Record<TemplateScope, TemplateContent>> | undefined,
  type: TemplateType,
  channel: TemplateChannel,
): TemplateContent | undefined {
  const shared = sharedChannels(type).includes(channel) ? scopes?.all : undefined;
  return cascade(shared, scopes?.[channel]);
}

/** The scopes a channel of a type is sent with. */
const scopesOf = (type: TemplateType, channel: TemplateChannel): TemplateScope[] =>
  sharedChannels(type).includes(channel) ? ['all', channel] : [channel];

const STYLE_FIELDS = ['color', 'emoji', 'footer'] as const;

/** A value the templates repeat, as the style says it; undefined when the style cannot. */
function asStyle(
  field: (typeof STYLE_FIELDS)[number],
  value: string,
): NotificationStyle | undefined {
  const style: NotificationStyle =
    field === 'color'
      ? { color: value }
      : field === 'emoji'
        ? { emoji: value === '' ? 'none' : value }
        : { signature: value };
  const checked = validateStyle(style);
  return checked.ok ? checked.value : undefined;
}

/**
 * The plan. `active` says on which channels each notification is sent: one that is sent nowhere and that nobody customised does not
 * hold back what all the others repeat. A notification with a template that cannot be used any more is left exactly as it is, and
 * holds the style back where it is sent, since it is sent as the platform does it.
 */
export function planConversion(
  rows: readonly TemplateRow[],
  directory: MentionDirectory,
  active: (type: TemplateType) => readonly TemplateChannel[],
  types: readonly TemplateType[],
  options: { style: boolean },
): { plan: ConversionPlan; report: ConversionReport } {
  const contents: Contents = new Map();
  const unusable = new Set<TemplateType>();
  for (const row of rows) {
    const checked = validateTemplate(row.type, row.scope, row.content, directory);
    if (!checked.ok) unusable.add(row.type);
    const scopes = contents.get(row.type) ?? {};
    scopes[row.scope] = clone(row.content as TemplateContent);
    contents.set(row.type, scopes);
  }
  const before: Contents = clone(contents);
  const usable = [...contents.keys()].filter((type) => !unusable.has(type));

  // 1. What every notification repeats is the style.
  const style: NotificationStyle = {};
  const styled = new Set<TemplateType>();
  for (const field of options.style ? STYLE_FIELDS : []) {
    const values: Array<string | undefined> = [];
    const saying = new Set<TemplateType>();
    for (const type of types) {
      for (const channel of TEMPLATE_CHANNELS) {
        const own = unusable.has(type) ? undefined : effective(contents.get(type), type, channel);
        if (isEmpty(own) && !active(type).includes(channel)) continue;
        values.push(own?.[field]);
        if (own?.[field] !== undefined) saying.add(type);
      }
    }
    const [value] = values;
    if (value === undefined || saying.size < 2 || values.some((other) => other !== value)) continue;
    const said = asStyle(field, value);
    if (!said) continue;
    Object.assign(style, said);
    for (const type of usable) {
      for (const content of Object.values(contents.get(type)!)) delete content[field];
    }
    for (const type of saying) styled.add(type);
  }

  // 2. What a notification says the same way on every channel is said once.
  for (const type of usable) {
    const scopes = contents.get(type)!;
    const shared = sharedChannels(type);
    const owned = shared.filter((channel) => scopes[channel]);
    if (owned.length === 0) continue;
    // a text that was written for all of them already reaches the channels that are not sent today: they count too
    const reached = !isEmpty(before.get(type)!.all);
    const concerned = shared.filter(
      (channel) => reached || scopes[channel] || active(type).includes(channel),
    );
    const fields = new Set(
      owned.flatMap((channel) => Object.keys(scopes[channel]!) as Array<keyof TemplateContent>),
    );
    for (const field of fields) {
      const readers = concerned.filter((channel) =>
        field === 'above'
          ? channel !== 'email'
          : field === 'subject' || field === 'preheader' || field === 'note'
            ? channel === 'email'
            : true,
      );
      const said = readers.map((channel) => effective(scopes, type, channel)?.[field]);
      const value = said[0];
      if (value === undefined || !said.every((other) => same(other, value))) continue;
      const everywhere = scopes.all?.[field];
      // a channel that follows the shared text without being sent today keeps following the same words
      if (everywhere !== undefined && !same(everywhere, value)) continue;
      const lifted = { ...scopes.all, [field]: value };
      if (!validateTemplate(type, 'all', lifted, directory).ok) continue;
      scopes.all = lifted;
      for (const channel of owned) delete scopes[channel]![field];
    }
  }

  // 3. What says nothing any more goes, except that a BDE that wrote its announcement did not tell the author of a proposal: it must
  // not start to because its template became empty.
  for (const type of usable) {
    const scopes = contents.get(type)!;
    if (type === 'eventConfirmed') {
      const old = before.get(type)!;
      const silent = (['discord', 'slack'] as const).filter(
        (channel) =>
          scopesOf(type, channel).some((scope) => old[scope] !== undefined) &&
          scopesOf(type, channel).every((scope) => isEmpty(scopes[scope])),
      );
      if (silent.length > 0 && old.all) scopes.all = { ...scopes.all, above: '' };
      else for (const channel of silent) scopes[channel] = { above: '' };
    }
    for (const scope of Object.keys(scopes) as TemplateScope[]) {
      if (isEmpty(scopes[scope])) delete scopes[scope];
    }
    if (Object.keys(scopes).length === 0) contents.delete(type);
  }

  const own: ConversionReport['own'] = [];
  const kept: TemplateType[] = [];
  const merged: TemplateType[] = [];
  for (const type of before.keys()) {
    const scopes = contents.get(type) ?? {};
    for (const channel of TEMPLATE_CHANNELS) {
      if (scopes[channel]) own.push({ type, channel, fields: Object.keys(scopes[channel]!) });
    }
    if (scopes.all) kept.push(type);
    const channelsBefore = sharedChannels(type).filter((channel) => before.get(type)![channel]);
    if (channelsBefore.length > 0 && channelsBefore.some((channel) => !scopes[channel])) {
      merged.push(type);
    }
  }
  return {
    plan: { style, contents },
    report: { style, styleTypes: styled.size, merged, own, kept },
  };
}
