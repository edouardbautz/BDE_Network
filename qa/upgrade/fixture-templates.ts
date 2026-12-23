import type { Client } from 'pg';
import type { TemplateContent } from '../../src/lib/notifications/templates/types';
import { OLD } from './fixture';

/**
 * What a BDE had changed of its notifications on a version that had templates and no style (1.6.1): the same look written on each of them, one
 * at a time, a text written twice, and what one channel says that the others do not. The update tidies it up (`convert.ts`) without changing a
 * message; `EXPECTED` is what it must come to, and `fixture-templates.test.ts` holds it against the rules of the repository.
 */

const LOOK = { color: '#e4572e', emoji: '🌴', footer: 'Le bureau du BDE' };
const TITLE = '{title} · {place}';
const ABOVE = '{@role:bureau} à vos agendas !';
export const REMINDER_SUBJECT = 'Demain, on compte sur vous';

export interface OldTemplate {
  type: string;
  scope: 'all' | 'discord' | 'slack' | 'email';
  content: TemplateContent;
}

export const OLD_TEMPLATES: OldTemplate[] = [
  { type: 'eventConfirmed', scope: 'all', content: { ...LOOK, title: TITLE } },
  { type: 'eventConfirmed', scope: 'discord', content: { ...LOOK, title: TITLE, above: ABOVE } },
  { type: 'eventReminder', scope: 'email', content: { ...LOOK, subject: REMINDER_SUBJECT } },
  { type: 'memberApproved', scope: 'discord', content: LOOK },
  { type: 'memberPending', scope: 'all', content: LOOK },
  { type: 'memberRemoved', scope: 'all', content: LOOK },
];

export const OLD_MENTION = {
  key: 'bureau',
  platform: 'discord',
  kind: 'role',
  label: 'Le Bureau',
  externalId: '123456789012345678',
} as const;

export const EXPECTED = {
  style: { color: LOOK.color, emoji: LOOK.emoji, signature: LOOK.footer },
  templates: [
    { type: 'eventConfirmed', scope: 'all', content: { title: TITLE } },
    { type: 'eventConfirmed', scope: 'discord', content: { above: ABOVE } },
    { type: 'eventReminder', scope: 'all', content: { subject: REMINDER_SUBJECT } },
  ] satisfies OldTemplate[],
};

export async function writeTemplates(db: Client): Promise<void> {
  await db.query(
    `INSERT INTO "NotificationMention" ("id","key","platform","kind","label","externalId","createdByLogin") VALUES ('upg-board',$1,$2,$3,$4,$5,$6)`,
    [
      OLD_MENTION.key,
      OLD_MENTION.platform,
      OLD_MENTION.kind,
      OLD_MENTION.label,
      OLD_MENTION.externalId,
      OLD.owner,
    ],
  );
  for (const { type, scope, content } of OLD_TEMPLATES) {
    const id = `upg-${type}-${scope}`;
    await db.query(
      `INSERT INTO "NotificationTemplate" ("id","type","scope","content","version","basedOnRevision","updatedAt","updatedByLogin") VALUES ($1,$2,$3,$4,1,1,now(),$5)`,
      [id, type, scope, JSON.stringify(content), OLD.owner],
    );
    await db.query(
      `INSERT INTO "NotificationTemplateVersion" ("id","type","scope","version","content","basedOnRevision","action","authorLogin") VALUES ($1,$2,$3,1,$4,1,'save',$5)`,
      [`${id}-v1`, type, scope, JSON.stringify(content), OLD.owner],
    );
  }
}

/** The same value whatever the order of the keys: PostgreSQL does not keep the one a JSON was written in. */
export const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : value !== null && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([key, inner]) => [key, sorted(inner)]),
        )
      : value;

export const sameJson = (a: unknown, b: unknown): boolean =>
  JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

/** Every template and the mentions, as text to compare. */
export async function templatesOf(db: Client): Promise<string> {
  const templates = await db.query(
    `SELECT "type", "scope", "content" FROM "NotificationTemplate" ORDER BY "type", "scope"`,
  );
  const mentions = await db.query(
    `SELECT "key", "externalId" FROM "NotificationMention" ORDER BY "key"`,
  );
  return JSON.stringify(sorted({ templates: templates.rows, mentions: mentions.rows }));
}

export const templatesAs = (templates: readonly OldTemplate[]): string =>
  JSON.stringify(
    sorted({
      templates,
      mentions: [{ key: OLD_MENTION.key, externalId: OLD_MENTION.externalId }],
    }),
  );

/** What the conversion made, and what it kept of before. */
export async function conversionOf(db: Client) {
  const style = await db.query(
    `SELECT "content", "conversion"->>'status' AS status FROM "NotificationStyle"`,
  );
  const history = await db.query(
    `SELECT count(*)::int AS n FROM "NotificationTemplateVersion" WHERE "action" = 'save'`,
  );
  const audit = await db.query(
    `SELECT count(*)::int AS n FROM "AuditLog" WHERE "action" = 'notification_style.convert'`,
  );
  return {
    status: style.rows[0]?.status as string | undefined,
    style: style.rows[0]?.content as unknown,
    templates: await templatesOf(db),
    history: Number(history.rows[0]?.n),
    audit: Number(audit.rows[0]?.n),
  };
}
