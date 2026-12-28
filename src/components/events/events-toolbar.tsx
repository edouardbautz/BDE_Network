import {
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  List,
  SlidersHorizontal,
} from 'lucide-react';
import { pillButton } from '@/components/galets/styles';
import { getLocale, getTranslations } from 'next-intl/server';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Link } from '@/i18n/navigation';
import { shiftMonth, type MonthRef } from '@/lib/events/calendar';
import type { CategoryView } from '@/lib/events/categories';
import { formatMonthTitle } from '@/lib/events/format';
import type { FilterOptions } from '@/lib/events/queries';
import { eventsLinkQuery, type EventsQuery } from '@/lib/events/search-params';
import { NativeSelect } from './field-styles';

/** The buttons stand on the page, not on a card: the ground of a card, and 44 px under a finger. */
const plain = 'bg-surface elev-1 max-sm:h-11';

interface EventsToolbarProps {
  query: EventsQuery;
  categories: readonly CategoryView[];
  options: FilterOptions;
  /** False in list view, where there is no month to navigate. */
  showMonthNav: boolean;
  currentMonth: MonthRef;
}

export async function EventsToolbar({
  query,
  categories,
  options,
  showMonthNav,
  currentMonth,
}: EventsToolbarProps) {
  const [locale, t] = await Promise.all([getLocale(), getTranslations('events')]);
  const active = Object.values(query.filters).filter(Boolean).length;
  const hasFilters = active > 0;
  const activeView = query.view;

  const viewLink = (view: 'calendar' | 'list') => ({
    pathname: '/events',
    query: eventsLinkQuery(query, { view, month: view === 'calendar' ? query.month : undefined }),
  });
  const monthLink = (month: MonthRef) => ({
    pathname: '/events',
    query: eventsLinkQuery(query, { view: 'calendar', month }),
  });

  /** The other way of looking at the events. With no choice made the layout follows the screen, and so does what this offers. */
  const switchTo = (view: 'calendar' | 'list', className?: string) => {
    const Icon = view === 'calendar' ? CalendarDays : List;
    return (
      <Link
        href={viewLink(view)}
        data-tour="view"
        className={cn(pillButton({ variant: 'secondary', size: 'md' }), plain, className)}
      >
        <Icon className="size-4" aria-hidden />
        {t(`views.${view}`)}
      </Link>
    );
  };

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {showMonthNav && (
          <div
            className={cn(
              'mr-auto items-center gap-1 max-sm:w-full',
              activeView === undefined ? 'hidden md:flex' : 'flex',
            )}
          >
            <Button
              variant="secondary"
              size="icon-sm"
              render={<Link href={monthLink(shiftMonth(currentMonth, -1))} />}
              aria-label={t('calendar.previous')}
            >
              <ChevronLeft />
            </Button>
            <h2 className="text-title-3 min-w-40 text-center" aria-live="polite">
              {formatMonthTitle(currentMonth, locale)}
            </h2>
            <Button
              variant="secondary"
              size="icon-sm"
              render={<Link href={monthLink(shiftMonth(currentMonth, 1))} />}
              aria-label={t('calendar.next')}
            >
              <ChevronRight />
            </Button>
            <Button
              variant="secondary"
              size="sm"
              render={
                <Link
                  href={{
                    pathname: '/events',
                    query: eventsLinkQuery(query, { view: 'calendar' }),
                  }}
                />
              }
            >
              {t('calendar.today')}
            </Button>
          </div>
        )}
        {activeView === undefined ? (
          <>
            {switchTo('list', 'max-md:hidden')}
            {switchTo('calendar', 'md:hidden')}
          </>
        ) : (
          switchTo(activeView === 'list' ? 'calendar' : 'list')
        )}
        <Link
          href="/profile#calendar"
          className={cn(pillButton({ variant: 'secondary', size: 'md' }), plain, 'max-sm:hidden')}
        >
          <CalendarPlus className="size-4" aria-hidden />
          {t('views.subscribe')}
        </Link>
        {/* The filters are folded: most people never use them. Open while one is on, so that nobody wonders where the events went. */}
        <details open={hasFilters} className="group/filters open:basis-full">
          <summary
            className={cn(
              pillButton({ variant: 'secondary', size: 'md' }),
              plain,
              'w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden',
            )}
          >
            <SlidersHorizontal className="size-4" aria-hidden />
            {hasFilters ? t('filters.openActive', { count: active }) : t('filters.open')}
          </summary>
          <form
            method="get"
            className="bg-surface elev-1 mt-2 grid grid-cols-1 gap-4 rounded-xl p-4 sm:grid-cols-2 sm:rounded-2xl sm:p-5 lg:grid-cols-[repeat(3,1fr)_auto]"
          >
            {activeView && <input type="hidden" name="view" value={activeView} />}
            {activeView !== 'list' && showMonthNav && (
              <input
                type="hidden"
                name="month"
                value={`${currentMonth.year}-${String(currentMonth.month).padStart(2, '0')}`}
              />
            )}

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="filter-category">{t('filters.category')}</Label>
              <NativeSelect
                id="filter-category"
                name="category"
                defaultValue={query.filters.categoryKey ?? ''}
              >
                <option value="">{t('filters.allCategories')}</option>
                {categories.map((category) => (
                  <option key={category.key} value={category.key}>
                    {category.label}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="filter-assignee">{t('filters.assignee')}</Label>
              <NativeSelect
                id="filter-assignee"
                name="assignee"
                defaultValue={query.filters.assigneeLogin ?? ''}
              >
                <option value="">{t('filters.allAssignees')}</option>
                {options.assignees.map((member) => (
                  <option key={member.login} value={member.login}>
                    {member.name}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="filter-school-year">{t('filters.schoolYear')}</Label>
              <NativeSelect
                id="filter-school-year"
                name="schoolYear"
                defaultValue={query.filters.schoolYear ?? ''}
              >
                <option value="">{t('filters.allSchoolYears')}</option>
                {options.schoolYears.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="flex items-end gap-2">
              <Button type="submit" variant="secondary" size="lg">
                {t('filters.apply')}
              </Button>
              {hasFilters && (
                <Button
                  variant="ghost"
                  size="lg"
                  render={
                    <Link
                      href={{
                        pathname: '/events',
                        query: eventsLinkQuery(
                          { filters: {} },
                          {
                            view: activeView,
                            month: activeView === 'list' ? undefined : query.month,
                          },
                        ),
                      }}
                    />
                  }
                >
                  {t('filters.reset')}
                </Button>
              )}
            </div>
          </form>
        </details>
      </div>
    </div>
  );
}
