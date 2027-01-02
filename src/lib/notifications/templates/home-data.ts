import { getConfig } from '@/config';
import type { NotificationChannel } from '@/config/schema';
import { prisma } from '@/lib/prisma';
import { setting } from '@/lib/settings/runtime';
import type { Configured } from '@/lib/setup/notification-matrix';
import type { NotificationMatrix } from '@/lib/setup/notifications';
import { settingsMatrix } from '@/lib/settings/update';
import type { Conversion } from './convert-run';
import type { ConversionReport } from './convert';
import { listedTypes } from './editor-data';
import { loadTemplates } from './store';
import type { NotificationStyle } from './style';
import { readStyle, STYLE_ID } from './style-store';
import type { TemplateContent, TemplateType } from './types';

/** What the page of the notifications shows of them all: plain data, for a client component. No address and no secret is in it. */
export interface HomeData {
  types: TemplateType[];
  matrix: NotificationMatrix;
  /** The channels the BDE linked. */
  configured: Configured;
  style: NotificationStyle;
  styleVersion: number;
  /** For each notification the BDE changed, the message above the card it wrote for all channels, or for a chat channel. */
  changed: Partial<Record<TemplateType, { above?: string }>>;
  /** What became of the templates written before the style, until somebody has read it. */
  conversion: ConversionReport | null;
  bde: { name: string; accent: string; locale: 'fr' | 'en' };
}

export function configuredChannels(): Configured {
  return {
    discord: Boolean(setting('DISCORD_WEBHOOK_URL')),
    slack: Boolean(setting('SLACK_WEBHOOK_URL')),
    email: Boolean(setting('SMTP_HOST') && setting('SMTP_PORT') && setting('SMTP_FROM')),
  } satisfies Record<NotificationChannel, boolean>;
}

/** Whether there is something to say about a conversion: one that found nothing to convert says nothing. */
export function conversionToTell(value: unknown): ConversionReport | null {
  const conversion = value as Conversion | null | undefined;
  if (conversion?.status !== 'done' || conversion.acknowledged) return null;
  const { style, styleTypes, merged, own, kept } = conversion;
  const nothing =
    Object.keys(style).length === 0 && merged.length === 0 && own.length === 0 && kept.length === 0;
  return nothing ? null : { style, styleTypes, merged, own, kept };
}

export async function loadHomeData(): Promise<HomeData> {
  const config = getConfig();
  const [row, templates] = await Promise.all([
    prisma.notificationStyle.findUnique({ where: { id: STYLE_ID } }),
    loadTemplates(),
  ]);

  const changed: HomeData['changed'] = {};
  for (const { type, scope, content } of templates) {
    const above = (content as TemplateContent | null)?.above;
    const entry = (changed[type] ??= {});
    if (above !== undefined && (scope === 'all' || entry.above === undefined)) entry.above = above;
  }

  return {
    types: listedTypes(
      config.modules.enabled,
      config.events?.intraPublication === true,
      config.events?.staffDelivery === 'form',
    ),
    matrix: settingsMatrix(config),
    configured: configuredChannels(),
    style: row ? readStyle(row.content) : {},
    styleVersion: row?.version ?? 0,
    changed,
    conversion: conversionToTell(row?.conversion),
    bde: {
      name: config.bde.name,
      accent: config.bde.accentColor,
      locale: config.bde.defaultLocale as 'fr' | 'en',
    },
  };
}
