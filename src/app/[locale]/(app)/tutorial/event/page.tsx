import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { PracticeEvent } from '@/components/tutorial/practice-event';
import { PracticePage } from '@/components/tutorial/practice-page';
import { getConfig } from '@/config';
import { ClientMessages } from '@/i18n/client-messages';
import { getEventsAccess } from '@/lib/events/access';
import { getCategories } from '@/lib/events/categories';
import { defaultEventTimes } from '@/lib/events/defaults';
import { rawIntraOf } from '@/lib/events/intra';
import { NO_REPEAT } from '@/lib/events/repeat-input';
import { reviewActorOf, statusChoices } from '@/lib/events/review';
import { pageTitle } from '@/lib/page-title';
import { requireScene } from '@/lib/tutorial/access';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('events', 'form.createTitle');

export default async function PracticeEventPage() {
  await requireScene('event');
  const access = await getEventsAccess();
  if (!access) notFound();
  const [t, tEvents] = await Promise.all([getTranslations('tutorial'), getTranslations('events')]);
  const timeZone = getConfig().bde.timezone;
  const categories = getCategories();
  const { user } = access.session;
  return (
    <PracticePage title={tEvents('form.createTitle')}>
      <ClientMessages of={['events.form', 'events.repeat', 'events.scope']}>
        <PracticeEvent
          done={t('practiceDone')}
          initial={{
            title: t('examples.games.title'),
            description: t('examples.games.description'),
            location: t('examples.games.location'),
            categoryKey: categories[0]?.key ?? '',
            ...defaultEventTimes(new Date(), timeZone, null),
            ...NO_REPEAT,
            status: access.canValidate ? 'DRAFT' : 'PROPOSED',
            assigneeLogins: [],
            ...rawIntraOf(null, user.login),
          }}
          statusChoices={statusChoices(reviewActorOf(access), null)}
          categories={categories}
          members={[{ login: user.login, name: user.name ?? user.login }]}
          timeZone={timeZone}
          cancelHref="/events"
        />
      </ClientMessages>
    </PracticePage>
  );
}
