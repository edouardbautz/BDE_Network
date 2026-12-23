import type { AuditLog } from '@/generated/prisma/client';

/**
 * How a line of the history is read. The audit log keeps codes ("member.approve") because they never change and can be searched; the
 * page says them in words. The words are in the catalog (`auditLog.actions`), at the place the code names, and a test holds one for
 * every code the application writes.
 */

/** What the catalog answers for a key, or undefined when it has none: a code of a later version is shown as it is, never hidden. */
export type AuditWords = (key: string) => string | undefined;

type Entry = Pick<AuditLog, 'action' | 'actorLogin' | 'targetType' | 'targetLabel'>;

interface Words {
  /** What signs an entry that nobody wrote. */
  platform: string;
  action: AuditWords;
  notification: AuditWords;
  channel: AuditWords;
}

/** What the migrations sign: nobody did it. */
const SYSTEM_ACTOR = 'system';

/** The targets whose label is a word of the code and not a name somebody gave. */
const TECHNICAL_LABELS = new Set(['CalendarFeed', 'NotificationStyle']);

function targetOf(entry: Entry, words: Pick<Words, 'notification' | 'channel'>): string | null {
  if (!entry.targetLabel || TECHNICAL_LABELS.has(entry.targetType)) return null;
  // "eventConfirmed · all": the notification by its name; the channel is said only when it is one
  const [type = '', scope] = entry.targetLabel.split(' · ');
  const name = entry.targetType === 'NotificationTemplate' ? words.notification(type) : undefined;
  if (name === undefined) return entry.targetLabel;
  const channel = scope === undefined ? undefined : words.channel(scope);
  return channel === undefined ? name : `${name} (${channel})`;
}

export function describeAuditEntry(
  entry: Entry,
  words: Words,
): { actor: string; action: string | null; target: string | null } {
  return {
    actor: entry.actorLogin === SYSTEM_ACTOR ? words.platform : entry.actorLogin,
    action: words.action(entry.action) ?? null,
    target: targetOf(entry, words),
  };
}
