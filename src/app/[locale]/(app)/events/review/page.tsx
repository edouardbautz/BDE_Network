import { ClipboardCheck } from 'lucide-react';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { getConfig } from '@/config';
import { channelsFor } from '@/config/schema';
import { ProposalRow } from '@/components/events/proposal-row';
import { EmptyState } from '@/components/galets/empty-state';
import { PageHeader } from '@/components/layout/page-header';
import { EventNoticeAlert } from '@/components/events/event-notice';
import { Card, CardContent } from '@/components/ui/card';
import { getEventsAccess } from '@/lib/events/access';
import { resolveCategory } from '@/lib/events/categories';
import { chatNames, confirmationNotice } from '@/lib/events/confirmation-notice';
import { readEventNotice } from '@/lib/events/notice';
import { listProposals } from '@/lib/events/queries';
import { isRepeating } from '@/lib/events/repeat';
import { summarizeRepeat, summaryInputOf, type RepeatTranslate } from '@/lib/events/repeat-summary';
import { resolveOccurrences } from '@/lib/events/series';
import { eventVersion } from '@/lib/events/version';
import { pageTitle } from '@/lib/page-title';
import { refuseEvent, setEventStatus } from '../actions';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('events', 'review.title');

/**
 * The proposals waiting for a validator, the oldest first, each with its two answers: approve (the event is
 * published for every member) or refuse (it goes back to its author with a comment). For somebody who can validate;
 * for anybody else the page does not exist. The answers are server actions that guard themselves again.
 */
export default async function ReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  const access = await getEventsAccess();
  if (!access?.canValidate) {
    notFound();
  }

  const [t, tRepeatSummary, locale, raw, proposals] = await Promise.all([
    getTranslations('events'),
    getTranslations('events.repeat.summary'),
    getLocale(),
    searchParams,
    listProposals(),
  ]);
  const tRepeat = tRepeatSummary as unknown as RepeatTranslate;
  const config = getConfig();
  const timeZone = config.bde.timezone;
  const confirmationChannels = channelsFor(config, 'eventConfirmed');

  return (
    <>
      <PageHeader title={t('review.title')} />
      <p className="text-body text-muted-foreground -mt-2 mb-4 max-w-[68ch] sm:-mt-3 sm:mb-5">
        {t('review.subtitle')}
      </p>
      <div className="flex flex-col gap-3 sm:gap-4">
        <EventNoticeAlert notice={readEventNotice(raw.notice)} />

        {proposals.length === 0 ? (
          <Card>
            <CardContent>
              <EmptyState
                icon={ClipboardCheck}
                title={t('review.emptyTitle')}
                description={t('review.emptyDescription')}
              />
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent>
              <ul>
                {proposals.map((event) => {
                  const isSeries = isRepeating(event);
                  const version = eventVersion(event);
                  const repeatSummary = summaryInputOf(event, timeZone);
                  const dates = resolveOccurrences(event, timeZone).filter((d) => !d.cancelled);
                  const first = dates[0];
                  const notice = confirmationNotice(
                    confirmationChannels,
                    event.confirmationNotifiedAt !== null,
                  );
                  const noticeText = notice
                    ? t(`detail.confirmDialog.${notice.key}`, {
                        channels: chatNames(notice, locale),
                      })
                    : null;

                  return (
                    <ProposalRow
                      key={event.id}
                      href={{
                        pathname: `/events/${event.id}`,
                        ...(isSeries && first
                          ? { query: { occ: first.originalStart.getTime() } }
                          : {}),
                      }}
                      title={event.title}
                      category={resolveCategory(event.categoryKey)}
                      date={first ?? null}
                      repeats={repeatSummary && summarizeRepeat(repeatSummary, tRepeat, locale)}
                      author={event.author?.fullName ?? event.authorLogin}
                      proposedAt={event.proposedAt ?? event.createdAt}
                      timeZone={timeZone}
                      notice={noticeText}
                      onRefuse={async (_choice, comment) => {
                        'use server';
                        return refuseEvent(event.id, comment, 'review', version);
                      }}
                      onApprove={async () => {
                        'use server';
                        // A proposal is the whole event: for a series, from its first date.
                        return setEventStatus(
                          event.id,
                          'CONFIRMED',
                          isSeries ? event.startsAt.getTime() : undefined,
                          isSeries ? 'following' : undefined,
                          'review',
                          version,
                        );
                      }}
                    />
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
