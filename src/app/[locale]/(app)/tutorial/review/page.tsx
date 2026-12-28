import { getTranslations } from 'next-intl/server';
import { PracticePage } from '@/components/tutorial/practice-page';
import { PracticeReview } from '@/components/tutorial/practice-review';
import { getConfig } from '@/config';
import { ClientMessages } from '@/i18n/client-messages';
import { getCategories, resolveCategory } from '@/lib/events/categories';
import { pageTitle } from '@/lib/page-title';
import { requireScene } from '@/lib/tutorial/access';
import { exampleEvents } from '@/lib/tutorial/examples';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('events', 'review.title');

export default async function PracticeReviewPage() {
  await requireScene('review');
  const [t, tEvents] = await Promise.all([
    getTranslations('tutorial.examples'),
    getTranslations('events'),
  ]);
  const timeZone = getConfig().bde.timezone;
  return (
    <PracticePage title={tEvents('review.title')}>
      <ClientMessages
        of={[
          'events.detail.confirmDialog.body',
          'events.detail.review',
          'events.review.proposedBy',
          'events.viewDetails',
        ]}
      >
        <PracticeReview
          events={exampleEvents(t, new Date(), timeZone)}
          category={getCategories()[0] ?? resolveCategory('')}
          timeZone={timeZone}
        />
      </ClientMessages>
    </PracticePage>
  );
}
