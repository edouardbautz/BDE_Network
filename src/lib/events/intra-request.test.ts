import { describe, expect, it } from 'vitest';
import { contentWith, staffContextOf } from '@/test/staff-answers';
import {
  canonicalContent,
  dateValues,
  diffContent,
  fieldText,
  hashContent,
  intraDay,
  intraReadiness,
  intraTime,
  isEmptyChange,
  isOnIntra,
  needsStaff,
  parseIntraUrl,
  readContent,
  sameContent,
  saidText,
  type IntraContent,
  type IntraSource,
} from './intra-request';

const ZONE = 'Europe/Paris';
const FORM = staffContextOf();

const INTRA = {
  formAnswers: {
    organizer: 'demo-president',
    audience: 'both',
    'max-people': 60,
    'waiting-list': true,
    kind: 'meet-meet-up',
    'unsubscribe-hours': 24,
    keywords: 'bde, jeux',
  },
};

/** The same event, with other answers to the staff. */
const answering = (answers: Record<string, unknown>) => ({
  formAnswers: { ...INTRA.formAnswers, ...answers },
});

const OCT5 = new Date('2026-10-05T16:00:00Z');

function event(overrides: Partial<IntraSource> = {}): IntraSource {
  return {
    id: 'evt',
    title: 'Game night',
    description: 'Board games',
    location: 'Room B',
    categoryKey: 'sport',
    status: 'CONFIRMED',
    startsAt: OCT5,
    endsAt: new Date(OCT5.getTime() + 2 * 3_600_000),
    repeat: null,
    recurrenceUntil: null,
    schoolYear: '2026-2027',
    updatedAt: new Date('2026-09-01T00:00:00Z'),
    assignees: [],
    cancellations: [],
    occurrences: [],
    ...INTRA,
    ...overrides,
  };
}

const weekly = (overrides: Partial<IntraSource> = {}) =>
  event({
    repeat: { freq: 'WEEKLY', interval: 1 },
    recurrenceUntil: new Date('2026-10-19T16:00:00Z'),
    ...overrides,
  });

const own = (start: string, values: Record<string, unknown> = {}) => ({
  occurrenceStart: new Date(start),
  title: null,
  description: null,
  location: null,
  categoryKey: null,
  status: null,
  startsAt: null,
  endsAt: null,
  assigneesOverridden: false,
  confirmationNotifiedAt: null,
  updatedAt: new Date('2026-09-02T00:00:00Z'),
  assignees: [],
  ...values,
});

function contentOf(source: IntraSource): IntraContent {
  const readiness = intraReadiness(source, FORM);
  if (!readiness.ok) throw new Error(`not ready: ${readiness.reason}`);
  return readiness.content;
}

const words = {
  yes: 'yes',
  no: 'no',
};

describe('what there is to publish for an event', () => {
  it('is every field of the form with what the event says, its name and its words, and the dates', () => {
    const content = contentOf(event());
    expect(content.title).toBe('Game night');
    expect(content.dates).toEqual([
      { start: '2026-10-05T16:00:00.000Z', end: '2026-10-05T18:00:00.000Z' },
    ]);
    expect(content.fields.map(({ id }) => id)).toEqual(FORM.template.fields.map(({ id }) => id));
    const field = (id: string) => content.fields.find((one) => one.id === id);
    expect(field('organizer')).toEqual({
      id: 'organizer',
      label: "Organizer's login",
      type: 'shortText',
      value: 'demo-president',
    });
    expect(field('title')).toMatchObject({ value: 'Game night', from: 'title' });
    expect(field('location')).toMatchObject({ value: 'Room B', from: 'location' });
    expect(field('start-date')).toMatchObject({ value: null, from: 'startDate' });
    expect(field('kind')).toMatchObject({ value: 'meet-meet-up', text: 'Meet/meet_up' });
    expect(field('waiting-list')).toMatchObject({ value: true });
  });

  it('is not held back by a field that was made required after the event was written: it says nobody was asked', () => {
    const content = contentOf(event({ formAnswers: { organizer: 'bob' } }));
    expect(content.fields.filter(({ open }) => open).map(({ id }) => id)).toEqual([
      'audience',
      'max-people',
      'waiting-list',
      'kind',
      'unsubscribe-hours',
      'keywords',
    ]);
  });

  it('is nothing while the fields of the intra are missing', () => {
    expect(
      intraReadiness(
        event({
          formAnswers: null,
        }),
        FORM,
      ),
    ).toEqual({ ok: false, reason: 'fieldsMissing' });
  });

  it.each(['DRAFT', 'PROPOSED'] as const)('is nothing for a %s', (status) => {
    expect(intraReadiness(event({ status }), FORM)).toEqual({ ok: false, reason: 'notPublished' });
  });

  it('lists the dates of a series that are published and not cancelled, in order', () => {
    const source = weekly({
      cancellations: [{ occurrenceStart: new Date('2026-10-12T16:00:00Z') }],
    });
    expect(contentOf(source).dates.map((date) => date.start)).toEqual([
      '2026-10-05T16:00:00.000Z',
      '2026-10-19T16:00:00.000Z',
    ]);
  });

  it('leaves out the dates of a published series that went back to draft, and has only the date confirmed alone of a draft one', () => {
    const goneBack = weekly({
      occurrences: [own('2026-10-12T16:00:00Z', { status: 'DRAFT' })],
    });
    expect(contentOf(goneBack).dates).toHaveLength(2);

    const aloneConfirmed = weekly({
      status: 'DRAFT',
      occurrences: [own('2026-10-12T16:00:00Z', { status: 'CONFIRMED' })],
    });
    expect(contentOf(aloneConfirmed).dates.map((date) => date.start)).toEqual([
      '2026-10-12T16:00:00.000Z',
    ]);
  });

  it('is nothing once every date is cancelled', () => {
    const source = event({ cancellations: [{ occurrenceStart: OCT5 }] });
    expect(intraReadiness(source, FORM)).toEqual({ ok: false, reason: 'notPublished' });
  });

  it('gives a date the values of its own only when they differ from the series’, and the moved time as it is', () => {
    const source = weekly({
      occurrences: [
        own('2026-10-12T16:00:00Z', {
          title: 'Tournament',
          location: 'Room B',
          startsAt: new Date('2026-10-12T17:00:00Z'),
          endsAt: new Date('2026-10-12T19:00:00Z'),
        }),
      ],
    });
    expect(contentOf(source).dates[1]).toEqual({
      start: '2026-10-12T17:00:00.000Z',
      end: '2026-10-12T19:00:00.000Z',
      title: 'Tournament',
    });
  });

  it('treats a missing description and place as empty text', () => {
    const content = contentOf(event({ description: null, location: null }));
    expect(saidText(content, 'description')).toBe('');
    expect(saidText(content, 'location')).toBe('');
  });
});

describe('the version of an event', () => {
  it('is the same for the same content, and a hash that is 64 hexadecimal characters', () => {
    expect(hashContent(contentOf(event()))).toBe(hashContent(contentOf(event())));
    expect(hashContent(contentOf(event()))).toMatch(/^[0-9a-f]{64}$/);
  });

  it.each([
    ['the title', { title: 'Other' }],
    ['the description', { description: 'Other' }],
    ['the place', { location: 'Other' }],
    ['the organizer', answering({ organizer: 'someone' })],
    ['the public', answering({ audience: 'students' })],
    ['the size', answering({ 'max-people': 61 })],
    ['the waiting list', answering({ 'waiting-list': false })],
    ['the kind', answering({ kind: 'association' })],
    ['the delay', answering({ 'unsubscribe-hours': 25 })],
    ['the keywords', answering({ keywords: 'jeux, bde' })],
    ['the start', { startsAt: new Date(OCT5.getTime() + 3_600_000) }],
    ['the end', { endsAt: new Date(OCT5.getTime() + 3 * 3_600_000) }],
  ])('changes with %s', (_what, change) => {
    expect(hashContent(contentOf(event(change)))).not.toBe(hashContent(contentOf(event())));
  });

  it.each([
    ['the category', { categoryKey: 'soiree' }],
    ['the members in charge', { assignees: [{ login: 'bob', user: null }] }],
    ['the last update', { updatedAt: new Date('2030-01-01T00:00:00Z') }],
  ])('does not change with %s (it is not on the intra)', (_what, change) => {
    expect(hashContent(contentOf(event(change)))).toBe(hashContent(contentOf(event())));
  });

  it('writes the content the same way whatever order its keys were built in', () => {
    const content = contentOf(event());
    const shuffled: IntraContent = {
      dates: content.dates,
      fields: content.fields.map(({ type, label, value, id, ...rest }) => ({
        ...rest,
        value,
        label,
        type,
        id,
      })),
      title: content.title,
    };
    expect(canonicalContent(shuffled)).toBe(canonicalContent(content));
    expect(sameContent(shuffled, content)).toBe(true);
    expect(sameContent(null, content)).toBe(false);
    expect(sameContent(null, null)).toBe(true);
  });
});

describe('reading a content back from the database', () => {
  it('gives back what was stored', () => {
    const content = contentOf(
      weekly({ occurrences: [own('2026-10-12T16:00:00Z', { title: 'Tournament' })] }),
    );
    expect(readContent(JSON.parse(JSON.stringify(content)))).toEqual(content);
  });

  it.each([
    ['null', null],
    ['a number', 3],
    ['a list', []],
    ['an object with nothing in it', {}],
  ])('refuses %s', (_what, value) => {
    expect(readContent(value)).toBeNull();
  });

  it('refuses a content with a wrong field, or a date that is not text', () => {
    const good = JSON.parse(JSON.stringify(contentOf(event())));
    const withField = (change: Record<string, unknown>) => ({
      ...good,
      fields: [{ ...good.fields[0], ...change }],
    });
    expect(readContent(good)).not.toBeNull();
    expect(readContent(withField({}))).not.toBeNull();
    for (const change of [
      { id: 1 },
      { label: null },
      { type: 'password' },
      { value: { a: 1 } },
      { value: [1] },
      { text: 3 },
      { from: 'secret' },
    ]) {
      expect(readContent(withField(change)), JSON.stringify(change)).toBeNull();
    }
    expect(readContent({ ...good, title: 3 })).toBeNull();
    expect(readContent({ ...good, fields: { organizerLogin: 'alice' } })).toBeNull();
    expect(readContent({ ...good, dates: [{ start: 1, end: 2 }] })).toBeNull();
    expect(
      readContent({ ...good, dates: [{ start: 'a', end: 'b', title: { not: 'text' } }] }),
    ).toBeNull();
  });
});

describe('dates and times as the intra’s form takes them', () => {
  it('writes DD/MM/YYYY and HH:mm in the BDE’s zone, not in the language of the interface', () => {
    expect(intraDay('2026-10-05T16:00:00.000Z', ZONE)).toBe('05/10/2026');
    expect(intraTime('2026-10-05T16:00:00.000Z', ZONE)).toBe('18:00');
  });

  it('follows the change of clock: the same wall-clock hour on both sides', () => {
    expect(intraTime('2026-10-24T16:00:00.000Z', ZONE)).toBe('18:00'); // summer time
    expect(intraTime('2026-10-26T17:00:00.000Z', ZONE)).toBe('18:00'); // winter time
  });

  it('puts a date that the zone has already reached on the next day', () => {
    expect(intraDay('2026-12-31T23:30:00.000Z', ZONE)).toBe('01/01/2027');
    expect(intraTime('2026-12-31T23:30:00.000Z', ZONE)).toBe('00:30');
    expect(intraDay('2026-12-31T23:30:00.000Z', 'America/Los_Angeles')).toBe('31/12/2026');
  });

  it('gives the four values of a date', () => {
    expect(
      dateValues({ start: '2026-10-05T16:00:00.000Z', end: '2026-10-06T01:00:00.000Z' }, ZONE),
    ).toEqual({
      startDate: '05/10/2026',
      startTime: '18:00',
      endDate: '06/10/2026',
      endTime: '03:00',
    });
  });

  it('gives the fields that are not dates as text to copy', () => {
    const said = (id: string) =>
      fieldText(
        contentOf(event()).fields.find((field) => field.id === id)!,
        words,
      );
    expect(said('keywords')).toBe('bde, jeux');
    expect(said('audience')).toBe('Both');
    expect(said('waiting-list')).toBe('yes');
    expect(said('max-people')).toBe('60');
    expect(said('title')).toBe('Game night');
    expect(said('kind')).toBe('Meet/meet_up');
    const list = { id: 'x', label: 'X', type: 'choices', value: ['a', 'b'] } as const;
    expect(fieldText({ ...list, value: [...list.value] }, words)).toBe('a, b');
    expect(fieldText({ ...list, value: null }, words)).toBe('');
  });
});

describe('what changed between what the intra holds and the event', () => {
  const base = contentOf(weekly());

  it('is nothing for the same content', () => {
    expect(isEmptyChange(diffContent(base, base, words))).toBe(true);
  });

  it('lists the fields that differ, with the old and the new value', () => {
    const after = contentOf(weekly({ title: 'Game night 2', ...answering({ 'max-people': 80 }) }));
    const change = diffContent(base, after, words);
    expect(change.fields).toEqual([
      {
        field: expect.objectContaining({ id: 'title' }),
        before: 'Game night',
        after: 'Game night 2',
      },
      { field: expect.objectContaining({ id: 'max-people' }), before: '60', after: '80' },
    ]);
    expect(change.removed).toEqual([]);
    expect(change.added).toEqual([]);
  });

  it('lists the dates that went and the dates that came, a moved date being both', () => {
    const after = contentOf(
      weekly({
        cancellations: [{ occurrenceStart: new Date('2026-10-19T16:00:00Z') }],
        occurrences: [
          own('2026-10-12T16:00:00Z', {
            startsAt: new Date('2026-10-12T17:00:00Z'),
            endsAt: new Date('2026-10-12T19:00:00Z'),
          }),
        ],
      }),
    );
    const change = diffContent(base, after, words);
    expect(change.removed.map((date) => date.start)).toEqual([
      '2026-10-12T16:00:00.000Z',
      '2026-10-19T16:00:00.000Z',
    ]);
    expect(change.added.map((date) => date.start)).toEqual(['2026-10-12T17:00:00.000Z']);
    expect(isEmptyChange(change)).toBe(false);
  });

  it('lists a date that stays and whose own text changed', () => {
    const after = contentOf(
      weekly({ occurrences: [own('2026-10-12T16:00:00Z', { location: 'Pool' })] }),
    );
    const change = diffContent(base, after, words);
    expect(change.edited).toHaveLength(1);
    expect(change.edited[0]?.after).toMatchObject({ location: 'Pool' });
  });
});

describe('an event the staff already has, once the form changed', () => {
  const event = { title: 'Soirée' };
  const was = contentWith(event);
  const { template } = FORM;
  const now = (fields: typeof template.fields, answers = {}) =>
    contentWith(event, answers, { ...FORM, template: { fields } });
  const same = (after: IntraContent) => {
    expect(sameContent(was, after)).toBe(true);
    expect(isEmptyChange(diffContent(was, after, words))).toBe(true);
  };

  it('has not changed when a field was taken out, moved or renamed, or a choice renamed', () => {
    same(now(template.fields.filter(({ id }) => id !== 'keywords' && id !== 'description')));
    same(now([...template.fields].reverse()));
    same(
      now(
        template.fields.map((field) => ({
          ...field,
          label: `${field.label} (new)`,
          options: field.options?.map((option) => ({ ...option, label: `${option.label} (new)` })),
        })),
      ),
    );
  });

  it('has not changed when a field was added that nobody answered, required or not', () => {
    const added = { id: 'budget', label: 'Budget', type: 'number', answer: 'asked' } as const;
    same(now([...template.fields, { ...added, required: false }]));
    same(now([...template.fields, { ...added, required: true }]));
    same(
      now([...template.fields, { ...added, type: 'checkbox', id: 'loud', required: false }], {
        loud: false,
      }),
    );
  });

  it('has changed once somebody answers the new field', () => {
    const added = { id: 'budget', label: 'Budget', type: 'number', answer: 'asked' } as const;
    const after = now([...template.fields, { ...added, required: true }], { budget: 50 });
    expect(sameContent(was, after)).toBe(false);
    expect(diffContent(was, after, words).fields).toEqual([
      { field: expect.objectContaining({ id: 'budget' }), before: '', after: '50' },
    ]);
  });

  it('still shows a change of the event under the new form', () => {
    const after = now(
      template.fields.filter(({ id }) => id !== 'keywords'),
      { 'max-people': 10 },
    );
    expect(diffContent(was, after, words).fields).toEqual([
      { field: expect.objectContaining({ id: 'max-people' }), before: '80', after: '10' },
    ]);
  });
});

describe('the link the staff may give', () => {
  it('accepts an https address of the intra and its sites, and writes it normalised', () => {
    expect(parseIntraUrl('https://profile.intra.42.fr/events/12')).toEqual({
      ok: true,
      value: 'https://profile.intra.42.fr/events/12',
    });
    expect(parseIntraUrl('  https://intra.42.fr  ')).toEqual({
      ok: true,
      value: 'https://intra.42.fr/',
    });
    expect(parseIntraUrl('HTTPS://Profile.Intra.42.fr/x?a=1#b')).toEqual({
      ok: true,
      value: 'https://profile.intra.42.fr/x?a=1#b',
    });
  });

  it('writes a space as the address does, so that nothing in the stored link can break out of it', () => {
    expect(parseIntraUrl('https://intra.42.fr/a b')).toEqual({
      ok: true,
      value: 'https://intra.42.fr/a%20b',
    });
    expect(parseIntraUrl('https://intra.42.fr/"><script>')).toEqual({
      ok: true,
      value: 'https://intra.42.fr/%22%3E%3Cscript%3E',
    });
  });

  it('is optional: blank, or not text, is no link', () => {
    expect(parseIntraUrl('')).toEqual({ ok: true, value: null });
    expect(parseIntraUrl('   ')).toEqual({ ok: true, value: null });
    expect(parseIntraUrl(undefined)).toEqual({ ok: true, value: null });
  });

  it.each([
    'http://profile.intra.42.fr/x',
    'ftp://intra.42.fr/x',
    'javascript:alert(1)',
    'data:text/html,<script>1</script>',
    'https://evil.example/',
    'https://intra.42.fr.evil.example/',
    'https://evilintra.42.fr/',
    'https://notintra.42.fr.example',
    'https://user@intra.42.fr/',
    'https://user:pass@intra.42.fr/',
    'https://intra.42.fr:8443/',
    '//intra.42.fr/x',
    'intra.42.fr/x',
    `https://intra.42.fr/${'a'.repeat(300)}`,
  ])('refuses %s', (url) => {
    expect(parseIntraUrl(url)).toEqual({ ok: false });
  });

  it('refuses a "link" that is not text', () => {
    expect(parseIntraUrl({ href: 'https://intra.42.fr' })).toEqual({ ok: true, value: null });
    expect(parseIntraUrl(42)).toEqual({ ok: true, value: null });
  });
});

describe('the statuses', () => {
  it.each([
    ['PENDING', true, false],
    ['OUTDATED', true, true],
    ['PUBLISHED', false, true],
    ['REFUSED', false, false],
  ] as const)('%s waits for the staff: %s, is on the intra: %s', (status, waiting, onIntra) => {
    expect(needsStaff(status)).toBe(waiting);
    expect(isOnIntra(status)).toBe(onIntra);
  });
});
