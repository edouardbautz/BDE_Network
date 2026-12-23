import { getConfig } from '@/config';
import { prisma } from '@/lib/prisma';
import { getNotificationRaw } from '../translate';
import { cascade } from './apply';
import { styleLayer, validateStyle, type NotificationStyle } from './style';
import type { TemplateChannel, TemplateContent, TemplateType } from './types';

/** The one row of the table. */
export const STYLE_ID = 'bde';

/** The style as it is used: a row that is not a style any more (edited by hand) is no style, never a lost notification. */
export function readStyle(content: unknown): NotificationStyle {
  const checked = validateStyle(content ?? {});
  if (checked.ok) return checked.value;
  console.error(
    `[notifications] the style of the BDE is not valid (${checked.issues[0]?.path}:${checked.issues[0]?.code}), it is not applied`,
  );
  return {};
}

export async function loadStyle(): Promise<NotificationStyle> {
  const row = await prisma.notificationStyle.findUnique({ where: { id: STYLE_ID } });
  return row ? readStyle(row.content) : {};
}

/** The notifications the fun tone has a sentence for. A refusal, a removal, a failed backup are never joked about. */
const WITH_WORDS: ReadonlySet<TemplateType> = new Set([
  'eventConfirmed',
  'eventReminder',
  'eventProposed',
  'eventApproved',
  'memberPending',
  'memberApproved',
]);

function wordsKey(type: TemplateType, channel: TemplateChannel): string | undefined {
  if (!WITH_WORDS.has(type)) return undefined;
  // the e-mail speaks to the person, the chat channels to the team
  return type === 'memberApproved' && channel === 'email' ? 'memberApprovedEmail' : type;
}

/** What the style says for a notification on a channel, in the language and the colour of the BDE. */
export async function layerFor(
  type: TemplateType,
  channel: TemplateChannel,
  style: NotificationStyle,
): Promise<TemplateContent | undefined> {
  const { bde } = getConfig();
  const key = style.tone === 'fun' ? wordsKey(type, channel) : undefined;
  const words = key
    ? await getNotificationRaw(bde.defaultLocale as 'fr' | 'en', 'templates.style.words', key)
    : undefined;
  return styleLayer(type, channel, style, { accent: bde.accentColor, ...(words && { words }) });
}

/** What a notification says of its own, over the style of the BDE: what the editor draws and what its test sends. */
export async function withStyle(
  type: TemplateType,
  channel: TemplateChannel,
  template: TemplateContent | undefined,
  /** The style on the screen, not saved yet; the saved one when there is none. */
  draft?: NotificationStyle,
): Promise<TemplateContent | undefined> {
  return cascade(await layerFor(type, channel, draft ?? (await loadStyle())), template);
}
