import { getTranslations } from 'next-intl/server';
import { PracticeIntra } from '@/components/tutorial/practice-intra';
import { PracticePage } from '@/components/tutorial/practice-page';
import { getConfig } from '@/config';
import { ClientMessages } from '@/i18n/client-messages';
import {
  COPY_FIELDS,
  DATE_FIELDS,
  dateValues,
  fieldValue,
  type CopyField,
  type DateField,
  type IntraContent,
} from '@/lib/events/intra-request';
import { pageTitle } from '@/lib/page-title';
import { requireScene } from '@/lib/tutorial/access';
import { exampleEvents, type ExampleEvent } from '@/lib/tutorial/examples';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('events', 'intra.list.title');

const isDate = (field: CopyField): field is DateField =>
  (DATE_FIELDS as readonly CopyField[]).includes(field);

/** The invented event as the intra asks for it. */
const contentOf = (event: ExampleEvent): IntraContent => ({
  title: event.title,
  description: event.description,
  location: event.location,
  fields: {
    organizerLogin: event.login,
    audience: 'STUDENTS',
    maxPeople: 30,
    waitingList: true,
    kind: 'Association',
    unsubscribeHours: 24,
    keywords: ['BDE'],
  },
  dates: [{ start: event.start.toISOString(), end: event.end.toISOString() }],
});

export default async function PracticeIntraPage() {
  await requireScene('intra');
  const [tExamples, tEvents] = await Promise.all([
    getTranslations('tutorial.examples'),
    getTranslations('events'),
  ]);
  const timeZone = getConfig().bde.timezone;
  const words = {
    audience: (audience: IntraContent['fields']['audience']) =>
      tEvents(`form.intra.audiences.${audience}`),
    waitingList: (value: boolean) => tEvents(value ? 'form.intra.yes' : 'form.intra.no'),
  };
  const requests = exampleEvents(tExamples, new Date(), timeZone).map((event) => {
    const content = contentOf(event);
    const [date] = content.dates;
    return {
      event,
      rows: COPY_FIELDS.map((field) => ({
        field,
        label: tEvents(`intra.fields.${field}`),
        value: isDate(field)
          ? (date && dateValues(date, timeZone)[field]) || ''
          : fieldValue(content, field, words),
        kind: isDate(field)
          ? ('date' as const)
          : field === 'description'
            ? ('long' as const)
            : undefined,
      })),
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
