import { describe, expect, it } from 'vitest';
import { bdeConfigSchema } from '@/config/schema';
import type { IntraContent } from './intra-request';
import {
  checkStaffForm,
  exampleContent,
  fillStaffForm,
  MAX_FORM_ADDRESS,
  parseFormAddress,
  readFilledAddress,
  STAFF_FORM_INFOS,
  staffFormPreset,
  type StaffForm,
} from './staff-form';

const PARIS = 'Europe/Paris';
const NOW = new Date('2027-01-01T12:00:00Z');
const OPTIONS = { timeZone: PARIS, datesTitle: 'Toutes les dates :', now: NOW };

const content = (over: Partial<IntraContent> = {}): IntraContent => ({
  title: 'Soirée « jeux » & crêpes',
  description: 'Une **soirée**.\nÀ 18h = précises ; 100 % gratuite ?',
  location: 'Salle B (2e étage)',
  fields: {
    organizerLogin: 'cmartin',
    audience: 'BOTH',
    maxPeople: 80,
    waitingList: true,
    kind: 'Meet/event',
    unsubscribeHours: 24,
    keywords: ['bde', 'jeux'],
  },
  dates: [{ start: '2027-02-05T17:30:00.000Z', end: '2027-02-05T21:00:00.000Z' }],
  ...over,
});

const form = (over: Partial<StaffForm> = {}): StaffForm => ({
  ...staffFormPreset('airtable'),
  url: 'https://airtable.com/app1/shr1',
  ...over,
});

const valuesOf = (url: string) => Object.fromEntries(new URL(url).searchParams);
const filled = (f: StaffForm, c: IntraContent, more: object = {}) =>
  fillStaffForm(f, c, { ...OPTIONS, ...more })!;

describe('the address that opens the form already filled', () => {
  it('holds every field under the name it has in Airtable, and the text as it was typed', () => {
    const { url, host, omitted } = filled(form(), content());
    expect(host).toBe('airtable.com');
    expect(omitted).toEqual([]);
    expect(valuesOf(url)).toEqual({
      "prefill_Login de l'organisateur": 'cmartin',
      "prefill_Nom de l'event": 'Soirée « jeux » & crêpes',
      'prefill_Disponible pour ?': 'Les deux',
      'prefill_Date de début': '2027-02-05',
      'prefill_Heure de début': '18:30',
      'prefill_Date de fin': '2027-02-05',
      'prefill_Heure de fin': '22:00',
      "prefill_Description de l'event": 'Une **soirée**.\nÀ 18h = précises ; 100 % gratuite ?',
      prefill_Localisation: 'Salle B (2e étage)',
      'prefill_Nombre max de personnes': '80',
      prefill_Waitlist: 'true',
      prefill_Genre: 'Meet / event',
      'prefill_Temps avant de ne plus pouvoir se désinscrire': '24',
      'prefill_Mots clés': 'bde, jeux',
    });
    // a space is %20 and a plus is a plus: nothing here relies on the reading of a form
    expect(url).not.toContain('+');
  });

  it('uses the numbers of Google Forms as they are, and keeps what the address already holds', () => {
    const google = {
      ...staffFormPreset('google'),
      url: 'https://docs.google.com/forms/d/e/abc/viewform?usp=pp_url',
      fields: [
        { info: 'title' as const, name: 'entry.1' },
        { info: 'startDate' as const, name: 'entry.2' },
        { info: 'waitingList' as const, name: 'entry.3' },
      ],
    };
    expect(valuesOf(filled(google, content()).url)).toEqual({
      usp: 'pp_url',
      'entry.1': 'Soirée « jeux » & crêpes',
      'entry.2': '2027-02-05',
      'entry.3': 'Oui',
    });
  });

  it('writes the dates as the form takes them, in the time zone of the BDE', () => {
    const late = content({
      dates: [{ start: '2027-02-05T23:30:00.000Z', end: '2027-02-06T01:00:00.000Z' }],
    });
    const day = (dates: StaffForm['dates']) =>
      valuesOf(filled(form({ dates }), late).url)['prefill_Date de début'];
    expect([day('iso'), day('dmy'), day('mdy')]).toEqual([
      '2027-02-06',
      '06/02/2027',
      '02/06/2027',
    ]);
  });

  it('says the waiting list as the event does, or always ticked when the form wants the box', () => {
    const none = content({ fields: { ...content().fields, waitingList: false } });
    const box = (over: Partial<StaffForm>) =>
      valuesOf(filled(form(over), none).url).prefill_Waitlist;
    expect(box({})).toBe('false');
    expect(box({ waitingList: 'always' })).toBe('true');
    // no word for an unticked box: the field is left alone
    expect(box({ no: '' })).toBeUndefined();
  });
});

describe('an event that repeats', () => {
  const series = content({
    dates: [
      { start: '2026-12-25T17:30:00.000Z', end: '2026-12-25T21:00:00.000Z' },
      { start: '2027-03-26T17:30:00.000Z', end: '2027-03-26T21:00:00.000Z' },
      // after the change of clock, and until the next day
      {
        start: '2027-04-02T16:30:00.000Z',
        end: '2027-04-02T22:30:00.000Z',
        location: 'Amphithéâtre',
        title: 'La finale',
      },
    ],
  });

  it('is one sending: the next date in the fields, and the list of those to come in the description', () => {
    const values = valuesOf(filled(form(), series).url);
    expect(values['prefill_Date de début']).toBe('2027-03-26');
    expect(values["prefill_Nom de l'event"]).toBe(series.title);
    expect(values["prefill_Description de l'event"]).toBe(
      `${series.description}\n\nToutes les dates :\n- 26/03/2027 18:30 - 22:00\n- 02/04/2027 18:30 - 03/04/2027 00:30 (La finale, Amphithéâtre)`,
    );
  });

  it('or one sending for each date, with what the date has of its own and no list', () => {
    const values = valuesOf(filled(form(), series, { date: series.dates[2] }).url);
    expect(values["prefill_Nom de l'event"]).toBe('La finale');
    expect(values.prefill_Localisation).toBe('Amphithéâtre');
    expect(values['prefill_Date de début']).toBe('2027-04-02');
    expect(values["prefill_Description de l'event"]).toBe(series.description);
  });
});

describe('an address that would be too long', () => {
  it('leaves the description out, then the keywords, and says so', () => {
    const long = filled(form(), content({ description: 'é'.repeat(3000) }));
    expect(long.omitted).toEqual(['description']);
    expect(long.url.length).toBeLessThanOrEqual(MAX_FORM_ADDRESS);
    expect(long.description).toHaveLength(3000);
    expect(valuesOf(long.url)).not.toHaveProperty("prefill_Description de l'event");
    expect(valuesOf(long.url)['prefill_Mots clés']).toBe('bde, jeux');
  });

  it('says nothing is missing for a field the form does not have', () => {
    const without = form({ fields: form().fields.filter(({ info }) => info !== 'description') });
    expect(filled(without, content({ description: 'é'.repeat(3000) })).omitted).toEqual([]);
  });
});

describe('the address of the form', () => {
  it.each([
    'http://airtable.com/app1/shr1',
    'javascript:alert(1)',
    'https://user:secret@airtable.com/x',
    'https://localhost/x',
    'https://127.0.0.1/x',
    'https://[::1]/x',
    'airtable.com/app1',
    '',
    `https://airtable.com/${'a'.repeat(600)}`,
  ])('refuses %s', (url) => {
    expect(parseFormAddress(url)).toBeNull();
    expect(checkStaffForm(form({ url }))).toBe('staffFormAddress');
    expect(fillStaffForm(form({ url }), content(), OPTIONS)).toBeNull();
  });

  it('reads the fields of a link that is already filled, and gives the address without them', () => {
    expect(
      readFilledAddress(
        'https://docs.google.com/forms/d/e/abc/viewform?usp=pp_url&entry.11=Nom&entry.22=2027-01-31&entry.22=twice',
      ),
    ).toEqual({
      url: 'https://docs.google.com/forms/d/e/abc/viewform?usp=pp_url',
      fields: [
        { name: 'entry.11', example: 'Nom' },
        { name: 'entry.22', example: '2027-01-31' },
      ],
    });
    expect(readFilledAddress('https://airtable.com/a/b?prefill_Genre=Extern')?.fields).toEqual([
      { name: 'Genre', example: 'Extern' },
    ]);
    expect(readFilledAddress('https://airtable.com/a/b?view=1')).toBeNull();
    expect(readFilledAddress('nothing')).toBeNull();
  });
});

describe('what the settings refuse', () => {
  it('accepts the start of Airtable once it has an address', () => {
    expect(checkStaffForm(form())).toBeNull();
    expect(form().fields.map(({ info }) => info)).toEqual([...STAFF_FORM_INFOS]);
  });

  it.each([
    ['staffFormNoField', { fields: [] }],
    ['staffFormNoField', { fields: [{ info: 'title', name: '' }] }],
    [
      'staffFormFieldTwice',
      {
        fields: [
          { info: 'title', name: 'Nom' },
          { info: 'location', name: 'Nom' },
        ],
      },
    ],
    ['staffFormChoice', { audiences: { STUDENTS: 'Etudiants', PISCINERS: '', BOTH: 'Les deux' } }],
    ['staffFormChoice', { kinds: { Association: 'Association' } }],
    ['staffFormChoice', { yes: '' }],
    ['staffFormInvalid', { reminderDays: 61 }],
    ['staffFormInvalid', { reminderDays: 1.5 }],
  ] as [string, Partial<StaffForm>][])('%s', (problem, over) => {
    expect(checkStaffForm(form(over))).toBe(problem);
  });

  it('asks for the words of a choice only when the form has that field', () => {
    const fields = [{ info: 'title' as const, name: 'Nom' }];
    expect(checkStaffForm(form({ fields, kinds: {}, yes: '' }))).toBeNull();
  });
});

describe('the configuration', () => {
  const config = (events: object) =>
    bdeConfigSchema.safeParse({
      bde: {
        name: 'BDE',
        campus: 'Nice',
        timezone: PARIS,
        defaultLocale: 'fr',
        accentColor: '#0f766e',
        logoPath: '/logo.svg',
      },
      auth: { owners: ['alice'], allowedCampuses: [] },
      modules: { enabled: ['events'] },
      events: { categories: [{ key: 'a', label: 'A', color: '#000000' }], ...events },
    });

  it('leaves a platform as it is when nothing says otherwise', () => {
    const result = config({ intraPublication: true });
    expect(result.data?.events?.staffDelivery).toBe('platform');
    expect(result.data?.events?.staffForm).toBeUndefined();
  });

  it('does not start on a form that cannot be used, and keeps one that waits aside', () => {
    expect(config({ staffDelivery: 'form' }).success).toBe(false);
    expect(config({ staffDelivery: 'form', staffForm: form({ url: 'http://a.b' }) }).success).toBe(
      false,
    );
    expect(config({ staffDelivery: 'form', staffForm: form() }).success).toBe(true);
    expect(config({ staffForm: form({ url: '' }) }).success).toBe(true);
  });
});

it('tries the form with an invented event that fills every field', () => {
  const { url, omitted } = filled(form(), exampleContent(NOW, 'owner'));
  expect(omitted).toEqual([]);
  expect(Object.keys(valuesOf(url))).toHaveLength(STAFF_FORM_INFOS.length);
  expect(Object.values(valuesOf(url)).every((value) => value !== '')).toBe(true);
});
