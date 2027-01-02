import { getConfig } from '@/config';
import { channelsFor } from '@/config/schema';
import { emailsOfHolders } from '@/lib/notifications/recipients';
import { EVENTS_VALIDATE } from '@/lib/permissions';
import { prisma } from '@/lib/prisma';
import { EVENTS_INTRA_REQUEST } from './access';
import { eventInclude } from './include';
import { staffForm } from './intra-config';
import { notifyStaffFormForgotten } from './intra-notifications';
import { intraReadiness, readContent } from './intra-request';
import { nextToSend, staffIsUpToDate } from './staff-form-state';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** How long the members are left alone after an event was confirmed or changed: nobody has forgotten anything yet. */
const QUIET_MS = DAY_MS;
/** The same when the event starts within a day. */
const QUIET_LAST_DAY_MS = HOUR_MS;

/** Everybody who may send the form, once each. */
async function senderEmails(): Promise<string[]> {
  const lists = await Promise.all(
    [EVENTS_VALIDATE, EVENTS_INTRA_REQUEST].map((right) => emailsOfHolders(right)),
  );
  return [...new Set(lists.flat())];
}

/**
 * Recalls the events the staff has not received by its own form, a number of days before they start (`reminderDays`). Once for each date: the
 * date is written on the request before the message goes, by whoever finds it not written, so that two loops or a restart never send it twice.
 * Called by the loop of the reminders, with its instant.
 */
export async function runStaffFormTick(now: Date = new Date()): Promise<{ claimed: number }> {
  const result = { claimed: 0 };
  const form = staffForm();
  const config = getConfig();
  if (!form || !config.modules.enabled.includes('events')) return result;
  const timeZone = config.bde.timezone;

  const requests = await prisma.intraRequest.findMany({
    where: {
      status: { not: 'PUBLISHED' },
      event: { OR: [{ recurrenceUntil: { gt: now } }, { endsAt: { gt: now } }] },
    },
    include: { event: { include: eventInclude } },
  });

  for (const request of requests) {
    const readiness = intraReadiness(request.event, timeZone);
    if (!readiness.ok) continue;
    const { content } = readiness;
    const sent = readContent(request.publishedContent);

    if (sent && staffIsUpToDate(sent, content, now)) {
      // The dates that were missing are over: there is nothing left to send, and nothing to count.
      await prisma.intraRequest.updateMany({
        where: { id: request.id, status: 'OUTDATED', contentHash: request.contentHash },
        data: { status: 'PUBLISHED' },
      });
      continue;
    }
    if (form.reminderDays === 0) continue;
    const next = nextToSend(form, sent, content, now);
    if (!next) continue;
    const start = new Date(next.start);
    const left = start.getTime() - now.getTime();
    if (left > form.reminderDays * DAY_MS) continue;
    const quiet = left <= DAY_MS ? QUIET_LAST_DAY_MS : QUIET_MS;
    if (now.getTime() - request.updatedAt.getTime() < quiet) continue;

    const claim = await prisma.intraRequest.updateMany({
      where: {
        id: request.id,
        status: { not: 'PUBLISHED' },
        OR: [{ remindedFor: null }, { remindedFor: { not: start } }],
      },
      data: { remindedFor: start },
    });
    if (claim.count !== 1) continue;
    result.claimed += 1;
    await notifyStaffFormForgotten(
      request.event,
      { sent, content, date: next },
      channelsFor(config, 'intraReminder').includes('email') ? await senderEmails() : [],
    );
  }
  return result;
}
