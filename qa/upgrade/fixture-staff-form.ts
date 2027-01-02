import type { Client } from 'pg';
import { CURRENT } from './fixture-proposals';

/**
 * A BDE of 1.7.0 whose staff receives the events by a form of its own: the settings as 1.7.0 writes them (the names over there, one of them
 * given twice, a box that is always ticked), and events with the seven columns of the intra in every state of a sending. The update turns the
 * columns into the answers to a form and the settings into its fields; whoever opens the page of an event must be given the same address.
 */

export const FORM = 'https://forms.example.org/upgrade/staff';

/** What is added to the events section of the configuration of the operator. */
export const STAFF_FORM_CONFIG = `  intraPublication: true
  staffDelivery: 'form'
  staffForm:
    url: '${FORM}'
    provider: 'airtable'
    fields:
      - { info: 'title', name: "Nom de l'event" }
      - { info: 'title', name: 'Titre affiché' }
      - { info: 'organizerLogin', name: 'Qui ?' }
      - { info: 'kind', name: 'Genre' }
      - { info: 'audience', name: 'Disponible pour ?' }
      - { info: 'startDate', name: 'Date de début' }
      - { info: 'startTime', name: 'Heure de début' }
      - { info: 'endDate', name: 'Date de fin' }
      - { info: 'endTime', name: 'Heure de fin' }
      - { info: 'description', name: 'Texte' }
      - { info: 'location', name: 'Lieu' }
      - { info: 'maxPeople', name: 'Places' }
      - { info: 'waitingList', name: 'Waitlist' }
      - { info: 'unsubscribeHours', name: 'Délai' }
      - { info: 'keywords', name: 'Mots' }
    dates: 'dmy'
    audiences: { STUDENTS: 'Etudiants', PISCINERS: 'Piscineux', BOTH: 'Les deux' }
    kinds:
      'Pedago/Rush': 'Pedago/Rush'
      'Pedago/Piscine': 'Pedago/Piscine'
      'Pedago/Partnership': 'Pedago/Partnership'
      'Meet/Conference': 'Meet/Conference'
      'Meet/meet_up': 'Meet / meet_up'
      'Meet/event': 'Meet/event'
      'Association': 'Asso'
      'Speed working/Hackathon': 'Speed working/Hackathon'
      'Speed working/Workshop': 'Speed working/Workshop'
      'Speed working/Challenge': 'Speed working/Challenge'
      'Extern': 'Extern'
    yes: 'vrai'
    no: 'faux'
    waitingList: 'always'
    reminderDays: 0
`;

interface Said {
  organizerLogin: string;
  audience: 'STUDENTS' | 'PISCINERS' | 'BOTH';
  maxPeople: number;
  waitingList: boolean;
  kind: string;
  unsubscribeHours: number;
  keywords: string[];
}

const SAID: Said = {
  organizerLogin: CURRENT.member,
  audience: 'BOTH',
  maxPeople: 1,
  waitingList: false,
  kind: 'Meet/meet_up',
  unsubscribeHours: 24,
  keywords: ['jeux', "l'été & co"],
};

const DATES = [{ start: '2027-02-10T18:00:00.000Z', end: '2027-02-10T21:30:00.000Z' }];
const WEEKS = ['2027-03-25', '2027-04-01'].map((day, index) => ({
  // the clocks go forward between the two
  start: `${day}T${index === 0 ? '18' : '17'}:00:00.000Z`,
  end: `${day}T${index === 0 ? '19' : '18'}:00:00.000Z`,
}));

interface Sent {
  id: string;
  title: string;
  location: string;
  dates: { start: string; end: string }[];
  said: Said;
  /** What the staff received, or null: nothing was sent yet. */
  received: { title: string; location: string; said: Said } | null;
  status: 'PENDING' | 'PUBLISHED' | 'OUTDATED';
  /** What the page of the event says (in English). */
  shown: 'To send' | 'Sent' | 'To send again';
}

const event = (id: string, title: string, more: Partial<Sent> = {}): Sent => ({
  id: `upg7-${id}`,
  title,
  location: 'Foyer',
  dates: DATES,
  said: SAID,
  received: null,
  status: 'PENDING',
  shown: 'To send',
  ...more,
});
const same = (title: string) => ({ title, location: 'Foyer', said: SAID });

export const SENT_EVENTS: Sent[] = [
  event('new', 'Soirée « jeux » = 100 %'),
  event('weekly', 'Cours de danse', { dates: WEEKS, said: { ...SAID, audience: 'PISCINERS' } }),
  event('sent', 'Tournoi', {
    received: same('Tournoi'),
    status: 'PUBLISHED',
    shown: 'Sent',
  }),
  event('sent-weekly', 'Chorale', {
    dates: WEEKS,
    received: same('Chorale'),
    status: 'PUBLISHED',
    shown: 'Sent',
  }),
  event('changed', 'Conférence', {
    said: { ...SAID, maxPeople: 80, kind: 'Association' },
    received: { ...same('Conférence'), location: 'Amphi' },
    status: 'OUTDATED',
    shown: 'To send again',
  }),
];

/** The answers each event must have after the update, by the identifiers of the form every platform starts with. */
export const answersOf = (said: Said): Record<string, unknown> => ({
  organizer: said.organizerLogin,
  audience: { STUDENTS: 'students', PISCINERS: 'pisciners', BOTH: 'both' }[said.audience],
  'max-people': said.maxPeople,
  'waiting-list': said.waitingList,
  kind: { 'Meet/meet_up': 'meet-meet-up', Association: 'association' }[said.kind],
  'unsubscribe-hours': said.unsubscribeHours,
  keywords: said.keywords.join(', '),
});

const DESCRIPTION = 'Une **soirée** & plus\n\n- entrée libre';

export async function writeSentEvents(db: Client): Promise<void> {
  for (const { id, title, location, dates, said, received, status } of SENT_EVENTS) {
    const first = dates[0]!;
    const weekly = dates.length > 1;
    await db.query(
      `INSERT INTO "Event" ("id","title","description","location","categoryKey","status","startsAt","endsAt","repeat","recurrenceUntil","schoolYear","confirmationNotifiedAt","authorLogin","updatedAt",
         "intraOrganizerLogin","intraAudience","intraMaxPeople","intraWaitingList","intraKind","intraUnsubscribeHours","intraKeywords")
       VALUES ($1,$2,$3,$4,'soiree','CONFIRMED',$15::text::timestamp,$16::text::timestamp,$5::jsonb,$6::text::timestamp,'2026-2027',now(),$7,now(),
         $8,$9::"IntraAudience",$10,$11,$12,$13,$14)`,
      [
        id,
        title,
        DESCRIPTION,
        location,
        weekly ? JSON.stringify({ freq: 'WEEKLY', interval: 1, count: dates.length }) : null,
        weekly ? dates.at(-1)!.start.slice(0, -1) : null,
        CURRENT.validator,
        said.organizerLogin,
        said.audience,
        said.maxPeople,
        said.waitingList,
        said.kind,
        said.unsubscribeHours,
        said.keywords,
        first.start.slice(0, -1),
        first.end.slice(0, -1),
      ],
    );
    const published = received && {
      title: received.title,
      description: DESCRIPTION,
      location: received.location,
      fields: received.said,
      dates,
    };
    await db.query(
      `INSERT INTO "IntraRequest" ("id","eventId","status","contentHash","publishedContent","publishedAt","requestedAt","requestedByLogin","answeredAt","answeredByLogin","updatedAt")
       VALUES ($1,$2,$3::"IntraRequestStatus",repeat('a', 64),$4::jsonb,$5,now(),$6,$5,$7,now())`,
      [
        `${id}-request`,
        id,
        status,
        published && JSON.stringify(published),
        published ? new Date('2026-12-15T10:00:00Z') : null,
        CURRENT.validator,
        published ? CURRENT.validator : null,
      ],
    );
  }
}

/** What the page of an event says of its sending, in any version: the state, and what the address of the filled form holds. */
export function readSending(body: string): { shown: string; filled: string[][] } {
  const shown = />(To send again|To send|Sent)</.exec(body)?.[1] ?? 'nothing';
  const links = [...body.matchAll(/href="(https:\/\/forms\.example\.org\/[^"]*)"/g)];
  const filled = links.map(([, href]) =>
    [
      ...new URL(href!.replaceAll('&#x27;', "'").replaceAll('&quot;', '"').replaceAll('&amp;', '&'))
        .searchParams,
    ]
      .map(([name, value]) => `${name}=${value}`)
      .sort(),
  );
  return { shown, filled };
}
