import type { Prisma } from '@/generated/prisma/client';
import { logAuditEvent } from '@/lib/audit-log';
import type { Conversion } from './convert-run';
import { fail, HISTORY_KEPT, transact, type TemplateActor, type TemplateResult } from './service';
import { validateStyle, type NotificationStyle } from './style';
import { STYLE_ID } from './style-store';

/**
 * The style of the BDE as the database sees it, with the rules of the templates (`service.ts`): one transaction with its history and its
 * audit entry, what is given checked again, a save over somebody else's refused, and a code for what happens to somebody who did nothing wrong.
 */

const same = (a: NotificationStyle, b: NotificationStyle) =>
  JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

/** Saves the style. `expectedVersion` is the one the page was showing (0 when there was none). */
export function saveStyle(
  input: { content: unknown; expectedVersion: number },
  actor: TemplateActor,
): Promise<TemplateResult<{ version: number; changed: boolean }>> {
  return transact<{ version: number; changed: boolean }>(async (tx) => {
    const checked = validateStyle(input.content);
    if (!checked.ok) return fail('invalid', { issues: checked.issues });
    const style = checked.value;

    const current = await tx.notificationStyle.findUnique({ where: { id: STYLE_ID } });
    if ((current?.version ?? 0) !== input.expectedVersion) return fail('conflict');
    const before = (current?.content ?? {}) as NotificationStyle;
    if (same(before, style)) return { ok: true, version: input.expectedVersion, changed: false };

    const version = input.expectedVersion + 1;
    const content = style as Prisma.InputJsonValue;
    const data = {
      content,
      version,
      updatedByLogin: actor.login,
      updatedById: actor.id ?? null,
    };
    await tx.notificationStyle.upsert({
      where: { id: STYLE_ID },
      create: { id: STYLE_ID, ...data },
      update: data,
    });
    await tx.notificationStyleVersion.create({
      data: {
        version,
        content,
        action: 'save',
        authorLogin: actor.login,
        authorId: actor.id ?? null,
      },
    });
    await tx.notificationStyleVersion.deleteMany({
      where: { version: { lte: version - HISTORY_KEPT } },
    });
    const keys = ['tone', 'color', 'emoji', 'signature', 'mention'] as const;
    await logAuditEvent(
      {
        actorLogin: actor.login,
        actorId: actor.id ?? undefined,
        action: 'notification_style.update',
        targetType: 'NotificationStyle',
        targetId: STYLE_ID,
        targetLabel: 'style',
        metadata: { version, changed: keys.filter((key) => before[key] !== style[key]) },
      },
      tx,
    );
    return { ok: true, version, changed: true };
  });
}

/** "I have read it": the notice about what became of the earlier templates is not shown again, to anybody. */
export function acknowledgeConversion(): Promise<TemplateResult> {
  return transact<object>(async (tx) => {
    const row = await tx.notificationStyle.findUnique({ where: { id: STYLE_ID } });
    const conversion = row?.conversion as Conversion | null | undefined;
    if (conversion?.status !== 'done') return fail('notFound');
    if (!conversion.acknowledged) {
      await tx.notificationStyle.update({
        where: { id: STYLE_ID },
        data: {
          conversion: { ...conversion, acknowledged: true } as unknown as Prisma.InputJsonValue,
        },
      });
    }
    return { ok: true };
  });
}
