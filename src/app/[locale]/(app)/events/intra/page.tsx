import { Send } from 'lucide-react';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getConfig } from '@/config';
import { EmptyState } from '@/components/galets/empty-state';
import { IntraRequestRow } from '@/components/events/intra-request-parts';
import { IntraNoticeAlert } from '@/components/events/intra-notice';
import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { IntraRequestStatus } from '@/generated/prisma/client';
import { getIntraAccess } from '@/lib/events/access';
import { staffContext, staffForm } from '@/lib/events/intra-config';
import { listIntraRequests } from '@/lib/events/intra-queries';
import { readIntraNotice } from '@/lib/events/intra-notice';
import { intraReadiness, needsStaff } from '@/lib/events/intra-request';
import { pageTitle } from '@/lib/page-title';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('events', 'intra.list.title');

/**
 * The events the school's staff has to publish on the intra, and where each stands: first what waits (a first publication, or an
 * update of an event that changed), then what was answered. For the staff, and for whoever follows the publications (read only):
 * for anybody else the page does not exist. The answers are on the page of each request.
 */
export default async function IntraRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  const access = await getIntraAccess();
  if (!access) {
    notFound();
  }

  const [t, raw, requests] = await Promise.all([
    getTranslations('events.intra'),
    searchParams,
    listIntraRequests(),
  ]);
  const timeZone = getConfig().bde.timezone;

  // The staff that has a form of its own: the list is the members', and each event is sent from its own page.
  const form = staffForm();
  const toDo = (status: IntraRequestStatus) => (form ? status !== 'PUBLISHED' : needsStaff(status));
  const waiting = requests.filter((request) => toDo(request.status));
  const answered = requests.filter((request) => !toDo(request.status));
  const words = form ? 'formList' : 'list';

  const section = (title: string, rows: typeof requests) => (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul>
          {rows.map((request) => {
            const readiness = intraReadiness(request.event, staffContext());
            const dates = readiness.ok ? readiness.content.dates : [];
            const first = dates[0];
            return (
              <IntraRequestRow
                key={request.id}
                href={form ? `/events/${request.eventId}` : `/events/intra/${request.eventId}`}
                title={request.event.title}
                status={form && request.status === 'REFUSED' ? 'PENDING' : request.status}
                byForm={form !== null}
                date={first ? { start: new Date(first.start), end: new Date(first.end) } : null}
                moreDates={Math.max(0, dates.length - 1)}
                login={request.requestedByLogin}
                requestedAt={request.requestedAt}
                timeZone={timeZone}
              >
                {request.status === 'OUTDATED' && !form && (
                  <p className="text-small">{t('list.outdatedNote')}</p>
                )}
                {request.status === 'REFUSED' && request.refusalComment && !form && (
                  <p className="text-muted-foreground text-small line-clamp-2">
                    {t('list.refusedNote', { comment: request.refusalComment })}
                  </p>
                )}
              </IntraRequestRow>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );

  return (
    <>
      <PageHeader title={t(`${words}.title`)} />
      <p className="text-body text-muted-foreground -mt-2 mb-4 max-w-[68ch] sm:-mt-3 sm:mb-5">
        {t(access.canPublish || access.canSend ? `${words}.subtitle` : `${words}.subtitleReadOnly`)}
      </p>
      <div className="flex flex-col gap-3 sm:gap-4">
        <IntraNoticeAlert notice={readIntraNotice(raw.notice)} />

        {requests.length === 0 ? (
          <Card>
            <CardContent>
              <EmptyState
                icon={Send}
                title={t(`${words}.emptyTitle`)}
                description={t(`${words}.emptyDescription`)}
              />
            </CardContent>
          </Card>
        ) : (
          <>
            {waiting.length === 0 ? (
              <Card>
                <CardContent>
                  <EmptyState
                    icon={Send}
                    title={t(`${words}.nothingWaitingTitle`)}
                    description={t(`${words}.nothingWaitingDescription`)}
                  />
                </CardContent>
              </Card>
            ) : (
              section(t(`${words}.waiting`), waiting)
            )}
            {answered.length > 0 && section(t(`${words}.answered`), answered)}
          </>
        )}
      </div>
    </>
  );
}
