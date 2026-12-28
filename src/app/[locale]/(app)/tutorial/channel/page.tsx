import { getTranslations } from 'next-intl/server';
import { PracticeChannel } from '@/components/tutorial/practice-channel';
import { PracticePage } from '@/components/tutorial/practice-page';
import { NOTIFICATION_EVENTS } from '@/config/names';
import { ClientMessages } from '@/i18n/client-messages';
import type { NotificationMatrix } from '@/lib/setup/notifications';
import { pageTitle } from '@/lib/page-title';
import { requireScene } from '@/lib/tutorial/access';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('templates', 'page.title');

const NOTHING_SENT = Object.fromEntries(
  NOTIFICATION_EVENTS.map((event) => [event, []]),
) as unknown as NotificationMatrix;

export default async function PracticeChannelPage() {
  await requireScene('channel');
  const t = await getTranslations('templates');
  return (
    <PracticePage title={t('page.title')}>
      <ClientMessages
        of={[
          'mentionIds.errors',
          'secretField',
          'setup.errors',
          'setup.notifications',
          'templates.channels',
          'templates.home',
        ]}
      >
        <PracticeChannel matrix={NOTHING_SENT} />
      </ClientMessages>
    </PracticePage>
  );
}
