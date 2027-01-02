import { Copy } from 'lucide-react';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { getConfig } from '@/config';
import { EventForm } from '@/components/events/event-form';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { redirect } from '@/i18n/navigation';
import { getEventsAccess } from '@/lib/events/access';
import { getCategories } from '@/lib/events/categories';
import { lastAnswersOf } from '@/lib/events/form-start';
import { copiedFields, dateToCopy, sourceIdOf } from '@/lib/events/duplicate';
import { formatDateTimeRange } from '@/lib/events/format';
import { askedTemplate, staffForm } from '@/lib/events/intra-config';
import { rawAnswersOf, readAnswers, startingAnswers } from '@/lib/events/staff-template';
import { getVisibleEvent, listAssignableMembers } from '@/lib/events/queries';
import { isRepeating } from '@/lib/events/repeat';
import { NO_REPEAT } from '@/lib/events/repeat-input';
import { draftVisibility, reviewActorOf, statusChoices } from '@/lib/events/review';
import { cancelHrefFor, defaultEventTimes, requestedEventDay } from '@/lib/events/defaults';
import type { RawSearchParams } from '@/lib/events/search-params';
import { createEvent } from '../actions';
import { saveEventFormView } from './actions';
import { PageHeader } from '@/components/layout/page-header';
import { pageTitle } from '@/lib/page-title';
import { ClientMessages } from '@/i18n/client-messages';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('events', 'form.createTitle');

/**
 * The form starts from 18:00–20:00 (BDE timezone), on the day of the "+" of the calendar (`?date=YYYY-MM-DD`, ignored
 * when it is not a real day) or, from the button, on tomorrow. Only the people who can create events get here: the
 * link of the calendar is hidden from the others, and this page and the action check it again.
 *
 * `?from=<id>` (and `occ=<date>` for a date of a series) duplicates an event: the form opens on what it says, with the date to
 * choose (lib/events/duplicate.ts). An event the reader may not see is not found, here as on its own page.
 */
export default async function NewEventPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const access = await getEventsAccess();
  if (!access) {
    notFound();
  }
  if (!access.canCreate) {
    // Members can read events but not create them: send them back to the list.
    redirect({ href: '/events', locale: await getLocale() });
  }

  const template = askedTemplate();
  const { user } = access.session;
  const [t, raw, locale, members, lastAnswers] = await Promise.all([
    getTranslations('events'),
    searchParams,
    getLocale(),
    listAssignableMembers(),
    template ? lastAnswersOf(user.login) : null,
  ]);
  const day = requestedEventDay(raw.date);
  const timeZone = getConfig().bde.timezone;
  const categories = getCategories();
  // A validator starts a draft; somebody who can only propose starts a proposal, which is what they come to do.
  const choices = statusChoices(reviewActorOf(access), null);
  const status = access.canValidate ? 'DRAFT' : 'PROPOSED';

  const from = sourceIdOf(raw.from);
  const visibility = draftVisibility(access);
  const source = from ? await getVisibleEvent(from, visibility) : null;
  const copied = source ? dateToCopy(source, raw.occ, visibility, timeZone) : null;
  if (from !== '' && !copied) {
    notFound();
  }

  // A copy answers what the event it copies answers; another new event starts from what this person said last.
  const start =
    template && source
      ? { raw: rawAnswersOf(readAnswers(template, source.formAnswers)), kept: [] }
      : template
        ? startingAnswers(template, lastAnswers?.formAnswers, user.login)
        : { raw: {}, kept: [] };

  return (
    <>
      <PageHeader title={t(copied ? 'form.duplicateTitle' : 'form.createTitle')} />
      {source && copied && (
        <Alert role="status" className="mb-4">
          <Copy />
          <AlertTitle>{t('form.duplicate.title', { title: copied.title })}</AlertTitle>
          <AlertDescription>
            <p>
              {t('form.duplicate.date', {
                date: formatDateTimeRange(copied.start, copied.end, locale, timeZone),
              })}
            </p>
            {isRepeating(source) && <p>{t('form.duplicate.series')}</p>}
          </AlertDescription>
        </Alert>
      )}
      <ClientMessages of={['events.form', 'events.repeat', 'events.scope']}>
        <EventForm
          action={createEvent}
          initial={{
            title: '',
            description: '',
            location: '',
            categoryKey: categories[0]?.key ?? '',
            ...defaultEventTimes(new Date(), timeZone, day),
            ...NO_REPEAT,
            status,
            assigneeLogins: [],
            staff: start.raw,
            ...(copied
              ? copiedFields(copied, {
                  categoryKeys: categories.map((category) => category.key),
                  memberLogins: members.map((member) => member.login),
                })
              : {}),
          }}
          duplicate={
            source && copied
              ? { id: source.id, durationMs: copied.end.getTime() - copied.start.getTime() }
              : undefined
          }
          template={template}
          byForm={staffForm() !== null}
          kept={start.kept}
          view={{ showAll: user.eventFormShowAll, save: saveEventFormView }}
          statusChoices={choices}
          categories={categories.map(({ key, label, color }) => ({ key, label, color }))}
          members={members}
          timeZone={timeZone}
          cancelHref={
            source && copied
              ? isRepeating(source)
                ? {
                    pathname: `/events/${source.id}`,
                    query: { occ: copied.originalStart.getTime() },
                  }
                : `/events/${source.id}`
              : cancelHrefFor(day)
          }
          isEditing={false}
        />
      </ClientMessages>
    </>
  );
}
