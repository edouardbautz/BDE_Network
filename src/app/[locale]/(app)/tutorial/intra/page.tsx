import { getTranslations } from 'next-intl/server';
import { PracticeIntra } from '@/components/tutorial/practice-intra';
import { PracticePage } from '@/components/tutorial/practice-page';
import { getConfig } from '@/config';
import { ClientMessages } from '@/i18n/client-messages';
import { staffTemplate } from '@/lib/events/intra-config';
import { dateSourceOf, dateValues, fieldText } from '@/lib/events/intra-request';
import { exampleContent } from '@/lib/events/staff-example';
import { pageTitle } from '@/lib/page-title';
import { requireScene } from '@/lib/tutorial/access';
import { exampleEvents } from '@/lib/tutorial/examples';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('events', 'intra.list.title');

export default async function PracticeIntraPage() {
  await requireScene('intra');
  const [tExamples, tEvents] = await Promise.all([
    getTranslations('tutorial.examples'),
    getTranslations('events'),
  ]);
  const timeZone = getConfig().bde.timezone;
  const words = { yes: tEvents('form.staff.yes'), no: tEvents('form.staff.no') };
  const requests = exampleEvents(tExamples, new Date(), timeZone).map((event) => {
    const { fields, dates } = exampleContent(staffTemplate(), event, ['BDE']);
    const date = dateValues(dates[0]!, timeZone);
    return {
      event,
      rows: fields.map((field) => {
        const source = dateSourceOf(field);
        return {
          field: field.id,
          label: field.label,
          value: source ? date[source] : fieldText(field, words),
          kind: source
            ? ('date' as const)
            : field.type === 'longText'
              ? ('long' as const)
              : undefined,
        };
      }),
    };
  });
  return (
    <PracticePage title={tEvents('intra.list.title')}>
      <ClientMessages of={['events.intra']}>
        <PracticeIntra requests={requests} timeZone={timeZone} />
      </ClientMessages>
    </PracticePage>
  );
}
