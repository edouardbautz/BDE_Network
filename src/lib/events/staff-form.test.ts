import { describe, expect, it } from 'vitest';
import { bdeConfigSchema } from '@/config/schema';
import { contentWith, staffContextOf } from '@/test/staff-answers';
import type { IntraContent, IntraDate } from './intra-request';
import { exampleContent } from './staff-example';
import {
  checkStaffForm,
  fillStaffForm,
  MAX_FORM_ADDRESS,
  parseFormAddress,
  readFilledAddress,
  staffFormPreset,
  type StaffForm,
} from './staff-form';
import type { Answers, StaffTemplate, TemplateField } from './staff-template';
import { airtableTemplate, defaultTemplate } from './staff-template-default';

const PARIS = 'Europe/Paris';
const NOW = new Date('2027-01-01T12:00:00Z');
const OPTIONS = { timeZone: PARIS, datesTitle: 'Toutes les dates :', now: NOW };
const AIRTABLE = airtableTemplate('fr');

interface Said {
  title?: string;
  description?: string;
  location?: string;
  dates?: IntraDate[];
}
const content = (over: Said = {}, answers: Answers = {}, template = AIRTABLE): IntraContent =>
  contentWith(
    {
      title: 'Soirée « jeux » & crêpes',
      description: 'Une **soirée**.\nÀ 18h = précises ; 100 % gratuite ?',
      location: 'Salle B (2e étage)',
      dates: [{ start: '2027-02-05T17:30:00.000Z', end: '2027-02-05T21:00:00.000Z' }],
      ...over,
    },
    { kind: 'meet-event', keywords: 'bde, jeux', ...answers },
    { ...staffContextOf('fr'), template },
  );

const form = (over: Partial<StaffForm> = {}): StaffForm => ({
  ...staffFormPreset('airtable'),
  url: 'https://airtable.com/app1/shr1',
  ...over,
});
/** The form of Airtable with some of its fields changed (null: taken out). */
const withFields = (change: Record<string, Partial<TemplateField> | null>): StaffTemplate => ({
  fields: AIRTABLE.fields.flatMap((field) => {
    const over = change[field.id];
    return over === null ? [] : [{ ...field, ...over }];
  }),
});

const valuesOf = (url: string) => Object.fromEntries(new URL(url).searchParams);
const filled = (f: StaffForm, c: IntraContent, more: object = {}) =>
  fillStaffForm(f, AIRTABLE, c, { ...OPTIONS, ...more })!;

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
    };
    const names: Record<string, string> = {
      title: 'entry.1',
      'start-date': 'entry.2',
      'waiting-list': 'entry.3',
    };
    const template: StaffTemplate = {
      fields: defaultTemplate('fr').fields.map((field) => ({
        ...field,
        externalName: names[field.id],
      })),
    };
    expect(valuesOf(fillStaffForm(google, template, content(), OPTIONS)!.url)).toEqual({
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
    const none = content({}, { 'waiting-list': false });
    const box = (over: Partial<StaffForm>, template = AIRTABLE) =>
      valuesOf(fillStaffForm(form(over), template, none, OPTIONS)!.url).prefill_Waitlist;
    expect(box({})).toBe('false');
    expect(box({}, withFields({ 'waiting-list': { externalAlways: true } }))).toBe('true');
    // no word for an unticked box: the field is left alone
    expect(box({ no: '' })).toBeUndefined();
  });

  it('gives several choices as a list to Airtable and one by one to Google, by the names they have there', () => {
    const template: StaffTemplate = {
      fields: [
        {
          id: 'rooms',
          label: 'Salles',
          type: 'choices',
          required: true,
          answer: 'asked',
          externalName: 'entry.9',
          options: [
            { id: 'a', label: 'Amphi', externalName: 'Amphithéâtre' },
            { id: 'b', label: 'Bocal' },
          ],
        },
      ],
    };
    const both = content({}, { rooms: ['a', 'b'] }, template);
    const sent = (provider: StaffForm['provider']) =>
      new URL(
        fillStaffForm({ ...form(), provider }, template, both, OPTIONS)!.url,
      ).searchParams.getAll(provider === 'airtable' ? 'prefill_entry.9' : 'entry.9');
    expect(sent('airtable')).toEqual(['Amphithéâtre,Bocal']);
    expect(sent('google')).toEqual(['Amphithéâtre', 'Bocal']);
  });

  it('writes a day that was answered as the form takes its dates, and leaves out what nobody answered', () => {
    const day: TemplateField = {
      id: 'day',
      label: 'Jour',
      type: 'date',
      required: false,
      answer: 'asked',
      externalName: 'Jour',
    };
    const template = { fields: [day, { ...day, id: 'other', externalName: 'Autre' }] };
    const said = content({}, { day: '2027-01-31' }, template);
    const values = (dates: StaffForm['dates']) =>
      valuesOf(fillStaffForm(form({ dates }), template, said, OPTIONS)!.url);
    expect(values('iso')).toEqual({ prefill_Jour: '2027-01-31' });
    expect(values('dmy')).toEqual({ prefill_Jour: '31/01/2027' });
    expect(values('mdy')).toEqual({ prefill_Jour: '01/31/2027' });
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
    expect(values["prefill_Nom de l'event"]).toBe('Soirée « jeux » & crêpes');
    expect(values["prefill_Description de l'event"]).toBe(
      `Une **soirée**.\nÀ 18h = précises ; 100 % gratuite ?\n\nToutes les dates :\n- 26/03/2027 18:30 - 22:00\n- 02/04/2027 18:30 - 03/04/2027 00:30 (La finale, Amphithéâtre)`,
    );
  });

  it('or one sending for each date, with what the date has of its own and no list', () => {
    const values = valuesOf(filled(form(), series, { date: series.dates[2] }).url);
    expect(values["prefill_Nom de l'event"]).toBe('La finale');
    expect(values.prefill_Localisation).toBe('Amphithéâtre');
    expect(values['prefill_Date de début']).toBe('2027-04-02');
    expect(values["prefill_Description de l'event"]).toBe(
      'Une **soirée**.\nÀ 18h = précises ; 100 % gratuite ?',
    );
  });
});

describe('an address that would be too long', () => {
  it('leaves the description out, then the keywords, and says so', () => {
    const long = filled(form(), content({ description: 'é'.repeat(3000) }));
    expect(long.omitted).toEqual([
      { id: 'description', label: 'Description', value: 'é'.repeat(3000) },
    ]);
    expect(long.url.length).toBeLessThanOrEqual(MAX_FORM_ADDRESS);
    expect(valuesOf(long.url)).not.toHaveProperty("prefill_Description de l'event");
    expect(valuesOf(long.url)['prefill_Mots clés']).toBe('bde, jeux');
  });

  it('goes on with the next longest text, and always gives an address that is taken', () => {
    const text = 'é'.repeat(1500);
    const long = filled(form(), content({ description: text, location: text }));
    expect(long.omitted.map(({ id }) => id)).toEqual(['description', 'keywords', 'location']);
    expect(long.url.length).toBeLessThanOrEqual(MAX_FORM_ADDRESS);
  });

  it('says nothing is missing for a field the form does not have', () => {
    const template = withFields({ description: { externalName: undefined } });
    const long = content({ description: 'é'.repeat(3000) }, {}, template);
    expect(fillStaffForm(form(), template, long, OPTIONS)!.omitted).toEqual([]);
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
    expect(checkStaffForm(form({ url }), AIRTABLE)).toBe('staffFormAddress');
    expect(fillStaffForm(form({ url }), AIRTABLE, content(), OPTIONS)).toBeNull();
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
    expect(checkStaffForm(form(), AIRTABLE)).toBeNull();
  });

  it.each([
    ['staffFormNoField', {}, defaultTemplate('fr')],
    ['staffFormChoice', { yes: '' }, AIRTABLE],
    ['staffFormInvalid', { reminderDays: 61 }, AIRTABLE],
    ['staffFormInvalid', { reminderDays: -1 }, AIRTABLE],
    ['staffFormInvalid', { reminderDays: 1.5 }, AIRTABLE],
  ] as [string, Partial<StaffForm>, StaffTemplate][])('%s', (problem, over, template) => {
    expect(checkStaffForm(form(over), template)).toBe(problem);
  });

  it('asks for the word of a ticked box only when the form has one', () => {
    const template = withFields({ 'waiting-list': null });
    expect(checkStaffForm(form({ yes: '' }), template)).toBeNull();
    expect(checkStaffForm(form({ reminderDays: 60 }), template)).toBeNull();
    expect(checkStaffForm(form({ reminderDays: 0 }), template)).toBeNull();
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
    const delivered = (staffForm?: StaffForm, more: object = { form: AIRTABLE }) =>
      config({ staffDelivery: 'form', staffForm, ...more }).success;
    expect(delivered()).toBe(false);
    expect(delivered(form({ url: 'http://a.b' }))).toBe(false);
    expect(delivered(form())).toBe(true);
    // the fields it starts with have no name in the staff's own form
    expect(delivered(form(), {})).toBe(false);
    expect(config({ staffForm: form({ url: '' }) }).success).toBe(true);
  });

  it('does not start on fields nobody could answer', () => {
    expect(config({ form: { fields: [] } }).success).toBe(false);
    expect(config({ form: withFields({ kind: { options: [] } }) }).success).toBe(false);
  });
});

it('tries the form with an invented event that fills every field', () => {
  const example = exampleContent(AIRTABLE, {
    title: 'Essai',
    description: 'Ne pas envoyer',
    location: 'Salle de test',
    login: 'owner',
    start: new Date('2027-02-01T17:00:00Z'),
    end: new Date('2027-02-01T19:00:00Z'),
  });
  const { url, omitted } = filled(form(), example);
  expect(omitted).toEqual([]);
  expect(Object.keys(valuesOf(url))).toHaveLength(AIRTABLE.fields.length);
  expect(Object.values(valuesOf(url)).every((value) => value !== '')).toBe(true);
});
