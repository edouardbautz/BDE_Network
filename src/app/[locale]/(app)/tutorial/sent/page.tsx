import { getTranslations } from 'next-intl/server';
import { ProposalsCard } from '@/components/dashboard/proposals-card';
import { PracticePage } from '@/components/tutorial/practice-page';
import { PracticeRows } from '@/components/tutorial/practice-rows';
import { getConfig } from '@/config';
import { pageTitle } from '@/lib/page-title';
import { requireScene } from '@/lib/tutorial/access';
import { exampleEvents } from '@/lib/tutorial/examples';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('dashboard', 'proposals.title');

/** What the home page shows of a proposal that was sent. */
export default async function PracticeSentPage() {
  await requireScene('sent');
  const [t, tDashboard] = await Promise.all([
    getTranslations('tutorial.examples'),
    getTranslations('dashboard'),
  ]);
  const timeZone = getConfig().bde.timezone;
  const now = new Date();
  const [event] = exampleEvents(t, now, timeZone);
  return (
    <PracticePage title={tDashboard('proposals.title')}>
      <PracticeRows>
        <ProposalsCard
          proposals={
            event
              ? [{ ...event, state: 'waiting', refusalComment: null, refusedByLogin: null }]
              : []
          }
          now={now}
          timeZone={timeZone}
        />
      </PracticeRows>
    </PracticePage>
  );
}
