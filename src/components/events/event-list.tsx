import { MapPin, Repeat, Users } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { Badge } from '@/components/ui/badge';
import { DateTile } from '@/components/galets/date-tile';
import { linkRow, RowLink } from '@/components/galets/link-row';
import { groupByWeek } from '@/lib/events/calendar';
import { resolveCategory, type CategoryView } from '@/lib/events/categories';
import { formatDayMonth, formatTimeRange, formatWeekdayDayMonth } from '@/lib/events/format';
import type { OccurrenceView } from '@/lib/events/occurrences';
import type { LocalDate } from '@/lib/events/time';
import { cardSurface } from '@/components/galets/styles';
import { cn } from '@/lib/utils';
import { CategoryBadge } from './category-badge';

interface EventRowsProps {
  occurrences: readonly OccurrenceView[];
  categories: readonly CategoryView[];
  timeZone: string;
}

/** One event line: its day, title (link to the detail page), time, place, category, people. Its separator is the hairline of the list. */
async function EventRow({
  occurrence,
  categories,
  timeZone,
}: { occurrence: OccurrenceView } & Omit<EventRowsProps, 'occurrences'>) {
  const [locale, t] = await Promise.all([getLocale(), getTranslations('events')]);
  const category = resolveCategory(occurrence.categoryKey, categories);

  return (
    <li className="border-line border-t first:border-t-0">
      <div className={cn(linkRow, 'flex items-start gap-3 py-3')}>
        <DateTile date={occurrence.start} locale={locale} timeZone={timeZone} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <RowLink
              href={{
                pathname: `/events/${occurrence.eventId}`,
                query: { occ: occurrence.originalStart.getTime() },
              }}
              className="text-body-strong rounded-xs"
            >
              {occurrence.title}
            </RowLink>
            {occurrence.status !== 'CONFIRMED' && (
              <Badge variant={occurrence.status === 'PROPOSED' ? 'warning' : 'outline'}>
                {t(`status.${occurrence.status}`)}
              </Badge>
            )}
            {occurrence.isRecurring && (
              <Repeat
                className="text-muted-foreground size-3.5 shrink-0"
                aria-label={t('recurring')}
              />
            )}
          </div>
          <div className="text-small text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="tabular">
              <span className="sr-only">
                {formatWeekdayDayMonth(occurrence.start, locale, timeZone)}{' '}
              </span>
              {formatTimeRange(occurrence.start, occurrence.end, locale, timeZone)}
            </span>
            {occurrence.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5 shrink-0" aria-hidden />
                {occurrence.location}
              </span>
            )}
            {occurrence.assignees.length > 0 && (
              <span className="inline-flex items-center gap-1">
                <Users className="size-3.5 shrink-0" aria-hidden />
                {occurrence.assignees.map((a) => a.name).join(', ')}
              </span>
            )}
            <CategoryBadge category={category} />
          </div>
        </div>
      </div>
    </li>
  );
}

/** What is coming, week by week, a card for each: this week, the next one, then the weeks by their Monday. */
export async function EventList({
  occurrences,
  categories,
  timeZone,
  today,
}: EventRowsProps & { today: LocalDate }) {
  const [locale, t] = await Promise.all([getLocale(), getTranslations('events.weeks')]);

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      {groupByWeek(occurrences, today, timeZone).map(({ monday, distance, occurrences: own }) => {
        const id = `week-${distance}`;
        const date = new Date(Date.UTC(monday.year, monday.month - 1, monday.day));
        return (
          <section key={id} aria-labelledby={id} className={cardSurface}>
            <h2 id={id} className="text-card-title text-ink">
              {distance === 0
                ? t('this')
                : distance === 1
                  ? t('next')
                  : t('of', {
                      date: formatDayMonth(date, locale, 'UTC', monday.year !== today.year),
                    })}
            </h2>
            <ul className="mt-1.5">
              {own.map((occurrence) => (
                <EventRow
                  key={occurrence.key}
                  occurrence={occurrence}
                  categories={categories}
                  timeZone={timeZone}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
