import { CalendarDays, CalendarSync, Plus } from 'lucide-react';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getConfig } from '@/config';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EventList } from '@/components/events/event-list';
import { EmptyState } from '@/components/galets/empty-state';
import { PageHeader } from '@/components/layout/page-header';
import { EventsToolbar } from '@/components/events/events-toolbar';
import { EventNoticeAlert } from '@/components/events/event-notice';
import { MonthCalendar } from '@/components/events/month-calendar';
import { Link } from '@/i18n/navigation';
import { canManageSharedCalendar, getEventsAccess } from '@/lib/events/access';
import {
  buildMonthGrid,
  dayKey,
  gridRange,
  groupByLocalDay,
  today as todayOf,
} from '@/lib/events/calendar';
import { getCategories } from '@/lib/events/categories';
import { readEventNotice } from '@/lib/events/notice';
import { getFilterOptions, listOccurrences, listUpcomingOccurrences } from '@/lib/events/queries';
import { draftVisibility } from '@/lib/events/review';
import { parseEventsQuery, type RawSearchParams } from '@/lib/events/search-params';
import { fromLocalDateTime } from '@/lib/events/time';
import { pageTitle } from '@/lib/page-title';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('events', 'title');

const LIST_LIMIT = 100;

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const access = await getEventsAccess();
  if (!access) {
    notFound();
  }

  const [t, raw] = await Promise.all([getTranslations('events'), searchParams]);
  const timeZone = getConfig().bde.timezone;
  const categories = getCategories();
  const now = new Date();
  const visibility = draftVisibility(access);
  const options = await getFilterOptions(visibility);

  const query = parseEventsQuery(raw, {
    now,
    timeZone,
    categoryKeys: categories.map((category) => category.key),
    schoolYears: options.schoolYears,
    assigneeLogins: options.assignees.map((member) => member.login),
  });

  const showCalendar = query.view !== 'list';
  const showList = query.view !== 'calendar';
  const hasFilters = Object.values(query.filters).some(Boolean);
  const today = todayOf(now, timeZone);
  const todayKey = dayKey(today);

  const createButton = access.canCreate ? (
    <Button size="lg" render={<Link href="/events/new" />}>
      <Plus data-icon="inline-start" />
      {t(access.canValidate ? 'new' : 'propose')}
    </Button>
  ) : null;

  // Calendar data (only when the calendar can be shown)
  const grid = buildMonthGrid(query.month);
  const calendarOccurrences = showCalendar
    ? await listOccurrences({
        range: gridRange(grid, timeZone),
        ...visibility,
        filters: query.filters,
      })
    : [];
  const groups = groupByLocalDay(calendarOccurrences, timeZone);
  const monthPrefix = `${query.month.year}-${String(query.month.month).padStart(2, '0')}`;
  const monthHasEvents = [...groups.keys()].some((key) => key.startsWith(monthPrefix));
  const defaultDay = todayKey.startsWith(monthPrefix) ? todayKey : `${monthPrefix}-01`;
  const requestedDay = query.day ? dayKey(query.day) : null;
  const selectedKey =
    requestedDay && grid.flat().some((day) => day.key === requestedDay) ? requestedDay : defaultDay;

  // List data (upcoming events, from the start of today in the BDE timezone)
  const upcoming = showList
    ? await listUpcomingOccurrences({
        now: fromLocalDateTime({ ...today, hour: 0, minute: 0 }, timeZone),
        limit: LIST_LIMIT,
        ...visibility,
        filters: query.filters,
      })
    : [];

  // The BDE-wide calendar link needs its own permission (events.shared_calendar), not events.validate.
  const sharedCalendarButton = canManageSharedCalendar(access.session.user) ? (
    <Button variant="secondary" size="lg" render={<Link href="/events/shared-calendar" />}>
      <CalendarSync data-icon="inline-start" />
      {t('sharedCalendar.open')}
    </Button>
  ) : null;

  return (
    <>
      <PageHeader
        title={t('title')}
        actions={
          <>
            {sharedCalendarButton}
            {createButton}
          </>
        }
      />
      <p className="text-body text-muted-foreground -mt-2 mb-4 max-w-[68ch] sm:-mt-3 sm:mb-5">
        {t('subtitle')}
      </p>
      <div className="flex flex-col gap-3 sm:gap-4">
        <EventNoticeAlert notice={readEventNotice(raw.notice)} />

        <EventsToolbar
          query={query}
          categories={categories}
          options={options}
          showMonthNav={showCalendar}
          currentMonth={query.month}
        />

        {showCalendar && (
          <div className={query.view === undefined ? 'hidden md:block' : undefined}>
            <MonthCalendar
              grid={grid}
              month={query.month}
              groups={groups}
              categories={categories}
              timeZone={timeZone}
              todayKey={todayKey}
              selectedKey={selectedKey}
              query={query}
              canCreate={access.canCreate}
            />
            {!monthHasEvents && (
              <Card className="mt-3 sm:mt-4">
                <CardContent>
                  <EmptyState
                    icon={CalendarDays}
                    title={hasFilters ? t('empty.filteredTitle') : t('empty.monthTitle')}
                    description={
                      hasFilters ? t('empty.filteredDescription') : t('empty.monthDescription')
                    }
                    action={hasFilters ? undefined : (createButton ?? undefined)}
                  />
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {showList && (
          <div className={query.view === undefined ? 'md:hidden' : undefined}>
            {upcoming.length === 0 ? (
              <Card>
                <CardContent>
                  <EmptyState
                    icon={CalendarDays}
                    title={hasFilters ? t('empty.filteredTitle') : t('empty.title')}
                    description={
                      hasFilters
                        ? t('empty.filteredDescription')
                        : access.canValidate
                          ? t('empty.descriptionManager')
                          : access.canCreate
                            ? t('empty.descriptionProposer')
                            : t('empty.description')
                    }
                    action={hasFilters ? undefined : (createButton ?? undefined)}
                  />
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent>
                  <EventList occurrences={upcoming} categories={categories} timeZone={timeZone} />
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </>
  );
}
