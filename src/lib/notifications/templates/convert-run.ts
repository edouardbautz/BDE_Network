import { getConfig } from '@/config';
import { channelsFor } from '@/config/schema';
import type { Prisma } from '@/generated/prisma/client';
import { logAuditEvent } from '@/lib/audit-log';
import { prisma } from '@/lib/prisma';
import { cascade } from './apply';
import { channelsOfType, ITEMS } from './catalog';
import {
  effective,
  isEmpty,
  planConversion,
  type ConversionPlan,
  type ConversionReport,
  type Contents,
  type TemplateRow,
} from './convert';
import { EXAMPLE_PEOPLE, MENTION_GROUPS } from './mention-groups';
import type { MentionDirectory, MentionPeople } from './mentions';
import { renderPreview } from './preview';
import { validateTemplate, type TemplateScope } from './schema';
import { directoryOf } from './store';
import { layerFor, STYLE_ID } from './style-store';
import type { NotificationStyle } from './style';
import type { TemplateChannel, TemplateContent, TemplateType } from './types';

/**
 * The conversion of the templates written before the BDE had a style (`convert.ts`), done once, when the platform starts after the
 * update: the migration left a row that asks for it. In one SERIALIZABLE transaction with its audit entry, and **only if every message
 * is drawn exactly as before**: the notifications are drawn with the old templates and with the new ones, for each type and each
 * channel, by the code that draws the real ones. A plan that would change one is given up for a smaller one (the channels merged, no
 * style), then for none at all: the templates stay as they are, which is always right.
 */

const TYPES = Object.keys(ITEMS) as TemplateType[];
/** Who the history and the audit log name. */
const SYSTEM = 'system';

export type Conversion =
  | { status: 'pending' }
  | ({ status: 'done'; at: string; acknowledged?: boolean } & ConversionReport);

const examplePeople: MentionPeople = Object.fromEntries(
  MENTION_GROUPS.map((group) => [
    group,
    { discord: [EXAMPLE_PEOPLE[group].discord], slack: [EXAMPLE_PEOPLE[group].slack] },
  ]),
);

/** What a channel is really sent with: a template that cannot be used is not used. */
function used(
  contents: Contents,
  type: TemplateType,
  channel: TemplateChannel,
  directory: MentionDirectory,
): TemplateContent | undefined {
  const scopes = contents.get(type);
  for (const scope of ['all', channel] as const) {
    const content = scopes?.[scope];
    if (content && effective({ [scope]: content }, type, channel)) {
      if (!validateTemplate(type, scope, content, directory).ok) return undefined;
    }
  }
  return effective(scopes, type, channel);
}

/** The messages that would not be drawn as before, as `type/channel`. */
export async function differences(
  before: Contents,
  plan: ConversionPlan,
  directory: MentionDirectory,
  active: (type: TemplateType) => readonly TemplateChannel[],
  now = new Date(),
): Promise<string[]> {
  const { bde } = getConfig();
  const options = {
    locale: bde.defaultLocale as 'fr' | 'en',
    timeZone: bde.timezone,
    bdeName: bde.name,
    accent: bde.accentColor,
    appUrl: 'https://bde.example',
    mentions: directory,
    people: examplePeople,
    now,
  };
  const changed: string[] = [];
  for (const type of TYPES) {
    for (const channel of channelsOfType(type)) {
      const old = used(before, type, channel, directory);
      // sent nowhere and never customised: it takes the style, like what the BDE will turn on tomorrow
      if (isEmpty(old) && !active(type).includes(channel)) continue;
      const next = cascade(
        await layerFor(type, channel, plan.style),
        used(plan.contents, type, channel, directory),
      );
      const [one, other] = await Promise.all([
        renderPreview(type, channel, old, options),
        renderPreview(type, channel, next, options),
      ]);
      if (JSON.stringify(one) !== JSON.stringify(other)) changed.push(`${type}/${channel}`);
    }
  }
  return changed;
}

const byType = (rows: readonly TemplateRow[]): Contents => {
  const contents: Contents = new Map();
  for (const row of rows) {
    contents.set(row.type, { ...contents.get(row.type), [row.scope]: row.content });
  }
  return contents;
};

/** The largest plan that changes no message. */
export async function safePlan(
  rows: readonly TemplateRow[],
  directory: MentionDirectory,
  active: (type: TemplateType) => readonly TemplateChannel[],
): Promise<{ plan: ConversionPlan; report: ConversionReport }> {
  const before = byType(rows);
  for (const style of [true, false]) {
    const candidate = planConversion(rows, directory, active, TYPES, { style });
    const changed = await differences(before, candidate.plan, directory, active);
    if (changed.length === 0) return candidate;
    console.warn(
      `[notifications] conversion: ${changed.join(', ')} would not be drawn as before, a smaller conversion is tried`,
    );
  }
  return {
    plan: { style: {}, contents: before },
    report: { style: {}, styleTypes: 0, merged: [], own: [], kept: [...before.keys()] },
  };
}

const json = (value: unknown) => value as Prisma.InputJsonValue;

async function convertIn(tx: Prisma.TransactionClient): Promise<ConversionReport | null> {
  const row = await tx.notificationStyle.findUnique({ where: { id: STYLE_ID } });
  if ((row?.conversion as Conversion | null | undefined)?.status !== 'pending') return null;

  const stored = await tx.notificationTemplate.findMany({
    orderBy: [{ type: 'asc' }, { scope: 'asc' }],
  });
  // a notification this version does not know is not touched
  const rows = stored.filter((one) => (TYPES as string[]).includes(one.type));
  // A conversion that failed is asked for again at the next start: what somebody chose in the meantime is theirs, and nothing is converted.
  if (Object.keys((row!.content ?? {}) as object).length > 0) {
    const kept = [...new Set(rows.map((one) => one.type as TemplateType))];
    const report: ConversionReport = { style: {}, styleTypes: 0, merged: [], own: [], kept };
    const conversion: Conversion = { status: 'done', at: new Date().toISOString(), ...report };
    await tx.notificationStyle.update({
      where: { id: STYLE_ID },
      data: { conversion: json(conversion) },
    });
    return report;
  }
  const directory = directoryOf(
    (await tx.notificationMention.findMany()) as unknown as Parameters<typeof directoryOf>[0],
  );
  const config = getConfig();
  const { plan, report } = await safePlan(rows as unknown as TemplateRow[], directory, (type) =>
    channelsFor(config, type),
  );

  const types = [...new Set(rows.map((one) => one.type as TemplateType))];
  for (const type of types) {
    const revision = Math.min(
      ...rows.filter((one) => one.type === type).map((one) => one.basedOnRevision),
    );
    for (const scope of ['all', 'discord', 'slack', 'email'] as TemplateScope[]) {
      const old = rows.find((one) => one.type === type && one.scope === scope);
      const next = plan.contents.get(type)?.[scope];
      if (JSON.stringify(old?.content) === JSON.stringify(next)) continue;
      const last = await tx.notificationTemplateVersion.aggregate({
        where: { type, scope },
        _max: { version: true },
      });
      const version = (last._max.version ?? 0) + 1;
      const basedOnRevision = old?.basedOnRevision ?? revision;
      if (next) {
        const data = {
          content: json(next),
          version,
          basedOnRevision,
          updatedByLogin: SYSTEM,
          updatedById: null,
        };
        await tx.notificationTemplate.upsert({
          where: { type_scope: { type, scope } },
          create: { type, scope, ...data },
          update: data,
        });
      } else {
        await tx.notificationTemplate.delete({ where: { type_scope: { type, scope } } });
      }
      await tx.notificationTemplateVersion.create({
        data: {
          type,
          scope,
          version,
          ...(next && { content: json(next) }),
          basedOnRevision,
          action: 'convert',
          authorLogin: SYSTEM,
        },
      });
    }
  }

  const conversion: Conversion = { status: 'done', at: new Date().toISOString(), ...report };
  const version = row!.version + 1;
  await tx.notificationStyle.update({
    where: { id: STYLE_ID },
    data: {
      content: json(plan.style satisfies NotificationStyle),
      version,
      conversion: json(conversion),
    },
  });
  await tx.notificationStyleVersion.create({
    data: { version, content: json(plan.style), action: 'convert', authorLogin: SYSTEM },
  });
  await logAuditEvent(
    {
      actorLogin: SYSTEM,
      action: 'notification_style.convert',
      targetType: 'NotificationStyle',
      targetId: STYLE_ID,
      targetLabel: 'style',
      metadata: json(report),
    },
    tx,
  );
  return report;
}

/** Converts what is waiting to be, if anything is. Never stops the platform: what could not be converted is asked for again next time. */
export async function convertTemplatesOnce(): Promise<void> {
  try {
    // nothing to do is the ordinary case: it costs one small read and no transaction
    const row = await prisma.notificationStyle.findUnique({
      where: { id: STYLE_ID },
      select: { conversion: true },
    });
    if ((row?.conversion as Conversion | null | undefined)?.status !== 'pending') return;
    const report = await prisma.$transaction(convertIn, {
      isolationLevel: 'Serializable',
      timeout: 30_000,
    });
    if (report) {
      console.info(
        `[notifications] personnalisation reprise : style du BDE commun à ${report.styleTypes} notification(s), ` +
          `${report.merged.length} fusionnée(s), ${report.own.length} texte(s) propre(s) à un canal. Les messages envoyés ne changent pas.`,
      );
    }
  } catch (error) {
    console.error(
      '[notifications] la reprise de la personnalisation a échoué : les modèles restent tels quels, elle sera retentée au prochain démarrage',
      error,
    );
  }
}
