import '@/lib/zod-config';
import { z } from 'zod';
import { ITEMS } from './catalog';
import { TEMPLATE_LIMITS } from './limits';
import { isOneEmoji } from './one-emoji';
import { variablesIn } from './text';
import type { ItemId, TemplateChannel, TemplateContent, TemplateType } from './types';

/**
 * The style of the BDE: what every notification looks like, said once. It is a layer **under** the templates: what a notification says of its
 * own wins over the style, field by field, and the style wins over what the platform does by itself.
 *
 * Like a template, every field is optional and an absent field means "as the platform does it". A BDE that chose nothing has no style, and
 * its notifications are, to the byte, those the platform has always sent.
 */

export const TONES = ['sober', 'detailed', 'fun'] as const;
export type Tone = (typeof TONES)[number];

export interface NotificationStyle {
  /** What a message shows and how it speaks: what, when and where; every fact; a warm sentence and what matters. */
  tone?: Tone;
  /** `bde`: the BDE's colour; `category`: the category's (the kind's for a member), as the platform does; or a colour of its own. */
  color?: 'bde' | 'category' | (string & {});
  /** The emoji in front of the title. `each`: the platform's, by kind of message; `none`; or always the same one. */
  emoji?: 'each' | 'none' | (string & {});
  /** The last line of every message. May hold `{bde}`. */
  signature?: string;
  /** Mention the people each message concerns ({@link CONCERNED}), where a notification says nothing of its own. */
  mention?: boolean;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

const styleSchema = z
  .object({
    tone: z.enum(TONES).optional(),
    color: z
      .string()
      .refine((value) => value === 'bde' || value === 'category' || HEX.test(value), 'badColor')
      .transform((value) => value.toLowerCase())
      .optional(),
    emoji: z
      .string()
      .refine((value) => value === 'each' || value === 'none' || isOneEmoji(value), 'notAnEmoji')
      .optional(),
    signature: z
      .string()
      .trim()
      .min(1, 'required')
      .max(TEMPLATE_LIMITS.footer, 'tooLong')
      .refine((value) => !value.includes('{@'), 'mentionNotAllowed')
      .refine((value) => variablesIn(value).every((id) => id === 'bde'), 'unknownVariable')
      .optional(),
    mention: z.boolean().optional(),
  })
  .strict();

export type StyleValidation =
  | { ok: true; value: NotificationStyle }
  | { ok: false; issues: Array<{ path: string; code: string }> };

const CODES: ReadonlySet<string> = new Set([
  'badColor',
  'notAnEmoji',
  'required',
  'tooLong',
  'mentionNotAllowed',
  'unknownVariable',
]);

/** Checks a style when it is saved, and again when it is used. */
export function validateStyle(input: unknown): StyleValidation {
  const parsed = styleSchema.safeParse(input);
  if (parsed.success) return { ok: true, value: parsed.data as NotificationStyle };
  return {
    ok: false,
    issues: parsed.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      code: CODES.has(issue.message) ? issue.message : 'invalid',
    })),
  };
}

/**
 * Whom each notification concerns, as the mention the style writes. The announcement of an event is not here: it tells the author of a
 * proposal in a sentence of its own (`defaultAbove`). The arrival and the departure of a member call nobody.
 */
export const CONCERNED: Readonly<Partial<Record<TemplateType, string>>> = {
  eventReminder: '{@assignees}',
  eventProposed: '{@validators}',
  intraRequested: '{@staff}',
  intraChanged: '{@staff}',
  intraCancelled: '{@staff}',
  intraPublished: '{@author}',
  intraRefused: '{@author}',
  memberPending: '{@managers}',
  backupFailed: '{@owners}',
  backupStale: '{@owners}',
};

/** What the message is for: a refusal without its reason, or a request to the staff without the fields to copy, would be useless. */
const ESSENTIAL: readonly ItemId[] = [
  'reason',
  'changes',
  'intraFields',
  'intraLink',
  'summary',
  'failure',
  'lastBackup',
];
const SHOWN: Record<Exclude<Tone, 'detailed'>, ReadonlySet<ItemId>> = {
  sober: new Set<ItemId>([...ESSENTIAL, 'when', 'where', 'login']),
  fun: new Set<ItemId>([
    ...ESSENTIAL,
    'when',
    'where',
    'description',
    'assignees',
    'login',
    'campus',
    'role',
    'requestedBy',
    'actedBy',
  ]),
};

export interface StyleContext {
  /** The colour of the BDE. */
  accent: string;
  /** The warm sentence of the fun tone for this type and channel, when it has one (`style-store.ts`). */
  words?: string;
}

/** What the style says for a notification on a channel, as the template under those the BDE wrote. Undefined when it says nothing. */
export function styleLayer(
  type: TemplateType,
  channel: TemplateChannel,
  style: NotificationStyle,
  context: StyleContext,
): TemplateContent | undefined {
  const layer: TemplateContent = {};

  if (style.tone === 'sober' || style.tone === 'fun') {
    const shown = SHOWN[style.tone];
    layer.items = {
      order: 'native',
      list: ITEMS[type]
        .filter((id) => shown.has(id))
        .map((id) => ({ id, enabled: true, ...(style.tone === 'sober' && { emoji: '' }) })),
    };
    if (style.tone === 'fun' && context.words) layer.intro = context.words;
  }
  if (style.color === 'bde') layer.color = context.accent;
  else if (style.color && style.color !== 'category') layer.color = style.color;
  if (style.emoji === 'none') layer.emoji = '';
  else if (style.emoji && style.emoji !== 'each') layer.emoji = style.emoji;
  if (style.signature) layer.footer = style.signature;
  if (style.mention && channel !== 'email' && CONCERNED[type]) layer.above = CONCERNED[type];

  return Object.keys(layer).length > 0 ? layer : undefined;
}
