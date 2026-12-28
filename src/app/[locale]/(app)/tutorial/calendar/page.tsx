import { getTranslations } from 'next-intl/server';
import { CalendarLink } from '@/components/events/calendar-link';
import { PracticePage } from '@/components/tutorial/practice-page';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { pageTitle } from '@/lib/page-title';
import { requireScene } from '@/lib/tutorial/access';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('profile', 'title');

/** The card of the profile. Not the profile itself: opening it makes the person's own link when they have none. */
export default async function PracticeCalendarPage() {
  await requireScene('calendar');
  const t = await getTranslations('profile');
  return (
    <PracticePage title={t('title')}>
      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>{t('calendar.title')}</CardTitle>
          <CardDescription>{t('calendar.description')}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <CalendarLink url="https://example.org/agenda-exemple.ics" />
        </CardContent>
      </Card>
    </PracticePage>
  );
}
