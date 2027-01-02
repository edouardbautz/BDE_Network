import type { SupportedLocale } from '@/config/locales';
import type { StaffTemplate, TemplateField } from './staff-template';

// The form a platform has until its owners write their own: the one of 42 Nice, which was written in the code before each BDE had its own.
// Its labels are data that an owner then edits, so they are here and not in the catalogs: in the two languages of the platform.
//
// The events written before hold answers to these ids (migration 20270102120000_staff_form_answers): none is ever renamed.

const LABELS = {
  fr: {
    organizer: "Login de l'organisateur",
    title: 'Nom',
    audience: 'Disponible pour',
    students: 'Étudiants',
    pisciners: 'Piscineux',
    both: 'Les deux',
    startDate: 'Date de début',
    startTime: 'Heure de début',
    endDate: 'Date de fin',
    endTime: 'Heure de fin',
    description: 'Description',
    location: 'Localisation',
    maxPeople: 'Nombre max de personnes',
    waitingList: "Liste d'attente",
    kind: 'Genre',
    unsubscribeHours: 'Délai de désinscription (heures)',
    unsubscribeHelp: "Par exemple 12 : on peut se désinscrire jusqu'à 12 heures avant le début.",
    keywords: 'Mots-clés',
  },
  en: {
    organizer: "Organizer's login",
    title: 'Name',
    audience: 'Available for',
    students: 'Students',
    pisciners: 'Pisciners',
    both: 'Both',
    startDate: 'Start date',
    startTime: 'Start time',
    endDate: 'End date',
    endTime: 'End time',
    description: 'Description',
    location: 'Location',
    maxPeople: 'Maximum number of people',
    waitingList: 'Waiting list',
    kind: 'Kind',
    unsubscribeHours: 'Delay before unsubscribing (hours)',
    unsubscribeHelp: 'For example 12: people can unsubscribe up to 12 hours before the start.',
    keywords: 'Keywords',
  },
} as const satisfies Record<SupportedLocale, Record<string, string>>;

/** The kinds of event of the intra, as the network writes them. */
const KINDS = [
  ['pedago-rush', 'Pedago/Rush'],
  ['pedago-piscine', 'Pedago/Piscine'],
  ['pedago-partnership', 'Pedago/Partnership'],
  ['meet-conference', 'Meet/Conference'],
  ['meet-meet-up', 'Meet/meet_up'],
  ['meet-event', 'Meet/event'],
  ['association', 'Association'],
  ['speed-working-hackathon', 'Speed working/Hackathon'],
  ['speed-working-workshop', 'Speed working/Workshop'],
  ['speed-working-challenge', 'Speed working/Challenge'],
  ['extern', 'Extern'],
] as const;

export function defaultTemplate(locale: string): StaffTemplate {
  const t = LABELS[locale === 'en' ? 'en' : 'fr'];
  const taken = (
    id: string,
    label: string,
    type: TemplateField['type'],
    source: TemplateField['source'],
  ): TemplateField => ({ id, label, type, required: true, answer: 'event', source });
  const kept = { required: true, answer: 'prefilled', source: 'lastAnswer' } as const;
  return {
    fields: [
      { id: 'organizer', label: t.organizer, type: 'shortText', format: 'login', ...kept },
      taken('title', t.title, 'shortText', 'title'),
      {
        id: 'audience',
        label: t.audience,
        type: 'choice',
        ...kept,
        options: [
          { id: 'students', label: t.students },
          { id: 'pisciners', label: t.pisciners },
          { id: 'both', label: t.both },
        ],
      },
      taken('start-date', t.startDate, 'date', 'startDate'),
      taken('start-time', t.startTime, 'time', 'startTime'),
      taken('end-date', t.endDate, 'date', 'endDate'),
      taken('end-time', t.endTime, 'time', 'endTime'),
      taken('description', t.description, 'longText', 'description'),
      taken('location', t.location, 'shortText', 'location'),
      {
        id: 'max-people',
        label: t.maxPeople,
        type: 'number',
        min: 1,
        max: 10_000,
        required: true,
        answer: 'asked',
      },
      {
        id: 'waiting-list',
        label: t.waitingList,
        type: 'checkbox',
        required: true,
        answer: 'asked',
      },
      {
        id: 'kind',
        label: t.kind,
        type: 'choice',
        ...kept,
        options: KINDS.map(([id, label]) => ({ id, label })),
      },
      {
        id: 'unsubscribe-hours',
        label: t.unsubscribeHours,
        help: t.unsubscribeHelp,
        type: 'number',
        min: 0,
        max: 8_760,
        ...kept,
      },
      {
        id: 'keywords',
        label: t.keywords,
        type: 'shortText',
        format: 'list',
        required: true,
        answer: 'asked',
      },
    ],
  };
}

/** The names of the fields in the Airtable form of 42 Nice: a start that an owner corrects by hand. */
const AIRTABLE_NAMES: Record<string, string> = {
  organizer: "Login de l'organisateur",
  title: "Nom de l'event",
  audience: 'Disponible pour ?',
  'start-date': 'Date de début',
  'start-time': 'Heure de début',
  'end-date': 'Date de fin',
  'end-time': 'Heure de fin',
  description: "Description de l'event",
  location: 'Localisation',
  'max-people': 'Nombre max de personnes',
  'waiting-list': 'Waitlist',
  kind: 'Genre',
  'unsubscribe-hours': 'Temps avant de ne plus pouvoir se désinscrire',
  keywords: 'Mots clés',
};
const AIRTABLE_AUDIENCES: Record<string, string> = {
  students: 'Etudiants',
  pisciners: 'Piscineux',
  both: 'Les deux',
};

/** The same form, with the names it has in the Airtable of 42 Nice. */
export function airtableTemplate(locale: string): StaffTemplate {
  return {
    fields: defaultTemplate(locale).fields.map((field) => {
      const options = field.options?.map((option) => ({
        ...option,
        // the form writes the kinds with spaces around the slash
        externalName: AIRTABLE_AUDIENCES[option.id] ?? option.label.replace('/', ' / '),
      }));
      return { ...field, externalName: AIRTABLE_NAMES[field.id], ...(options && { options }) };
    }),
  };
}
