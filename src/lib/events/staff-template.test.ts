import { describe, expect, it } from 'vitest';
import { airtableTemplate, defaultTemplate } from './staff-template-default';
import {
  askedFields,
  checkTemplate,
  cleanLine,
  isFieldId,
  mergeAnswers,
  missingAnswers,
  newId,
  parseAnswers,
  rawAnswersOf,
  readAnswers,
  readRawAnswers,
  sameAnswers,
  sourceFits,
  startFromEvent,
  startingAnswers,
  TEMPLATE_LIMITS,
  typeKeepsAnswers,
  unknownAnswers,
  type StaffTemplate,
  type TemplateField,
} from './staff-template';

const FORM = defaultTemplate('fr');

const field = (over: Partial<TemplateField> = {}): TemplateField => ({
  id: 'room',
  label: 'Salle',
  type: 'shortText',
  required: true,
  answer: 'asked',
  ...over,
});
const form = (...fields: TemplateField[]): StaffTemplate => ({ fields });
const options = [
  { id: 'a', label: 'Amphi' },
  { id: 'b', label: 'Bocal' },
];
const problemOf = (over: Partial<TemplateField>) => checkTemplate(form(field(over)))?.problem;

describe('the form every platform starts from', () => {
  it('can be used, in the order of the form of the staff', () => {
    expect(checkTemplate(FORM)).toBeNull();
    expect(FORM.fields.map(({ id }) => id)).toEqual([
      'organizer',
      'title',
      'audience',
      'start-date',
      'start-time',
      'end-date',
      'end-time',
      'description',
      'location',
      'max-people',
      'waiting-list',
      'kind',
      'unsubscribe-hours',
      'keywords',
    ]);
  });

  it('has the ids the migration wrote in the events', () => {
    const optionsOf = (id: string) =>
      FORM.fields.find((known) => known.id === id)?.options?.map((option) => option.id);
    expect(optionsOf('audience')).toEqual(['students', 'pisciners', 'both']);
    expect(optionsOf('kind')).toEqual([
      'pedago-rush',
      'pedago-piscine',
      'pedago-partnership',
      'meet-conference',
      'meet-meet-up',
      'meet-event',
      'association',
      'speed-working-hackathon',
      'speed-working-workshop',
      'speed-working-challenge',
      'extern',
    ]);
  });

  it('is the same form in the two languages, and the one of Airtable only adds names to it', () => {
    const shape = ({ fields }: StaffTemplate) =>
      fields.map(({ id, type, answer, source, options }) => [
        id,
        type,
        answer,
        source,
        options?.map((option) => option.id),
      ]);
    expect(shape(defaultTemplate('en'))).toEqual(shape(FORM));
    expect(shape(airtableTemplate('fr'))).toEqual(shape(FORM));
    expect(checkTemplate(airtableTemplate('fr'))).toBeNull();
    expect(airtableTemplate('fr').fields.every(({ externalName }) => externalName)).toBe(true);
  });
});

describe('a form that cannot be used', () => {
  it.each<[string, Partial<TemplateField>, string]>([
    ['an id that is not one', { id: 'Salle 1' }, 'fieldId'],
    ['an id every object has', { id: 'constructor' }, 'fieldId'],
    ['no label', { label: '' }, 'label'],
    ['a label on two lines', { label: 'a\nb' }, 'label'],
    ['a label that turns the text around', { label: 'a\u202eb' }, 'label'],
    ['a label too long', { label: 'x'.repeat(TEMPLATE_LIMITS.label + 1) }, 'label'],
    ['a help too long', { help: 'x'.repeat(TEMPLATE_LIMITS.help + 1) }, 'help'],
    ['a choice without options', { type: 'choice' }, 'options'],
    ['options for a text', { options }, 'options'],
    [
      'two options with one id',
      { type: 'choice', options: [options[0]!, { id: 'a', label: 'C' }] },
      'optionTwice',
    ],
    [
      'two options with one label',
      { type: 'choice', options: [options[0]!, { id: 'c', label: 'Amphi' }] },
      'optionTwice',
    ],
    ['bounds for a text', { min: 1 }, 'bounds'],
    ['bounds upside down', { type: 'number', min: 5, max: 1 }, 'bounds'],
    ['a login that is a number', { type: 'number', format: 'login' }, 'format'],
    ['taken from nowhere', { answer: 'event' }, 'source'],
    ['a source that is not used', { source: 'title' }, 'source'],
    [
      'a description in a number',
      { type: 'number', answer: 'event', source: 'description' },
      'source',
    ],
    ['a last answer that is not asked', { answer: 'event', source: 'lastAnswer' }, 'source'],
    ['always the same, and nothing said', { answer: 'fixed' }, 'fixedValue'],
    [
      'a fixed option that does not exist',
      { type: 'choice', options, answer: 'fixed', value: 'z' },
      'fixedValue',
    ],
  ])('%s', (_case, over, problem) => {
    expect(problemOf(over)).toBe(problem);
  });

  it('has a field, not too many, each once', () => {
    expect(checkTemplate(form())).toEqual({ problem: 'noField', field: null });
    const many = (count: number) =>
      form(...Array.from({ length: count }, (_, n) => field({ id: `f${n}` })));
    expect(checkTemplate(many(TEMPLATE_LIMITS.fields))).toBeNull();
    expect(checkTemplate(many(TEMPLATE_LIMITS.fields + 1))?.problem).toBe('tooManyFields');
    expect(checkTemplate(form(field(), field()))).toEqual({ problem: 'fieldTwice', field: 'room' });
    expect(
      checkTemplate(form(field({ externalName: 'X' }), field({ id: 'other', externalName: 'X' }))),
    ).toEqual({ problem: 'externalTwice', field: 'other' });
  });

  it('takes the same source for two fields, and a login from the author', () => {
    expect(sourceFits('authorLogin', 'shortText', 'prefilled')).toBe(true);
    expect(sourceFits('startDate', 'time', 'event')).toBe(false);
    expect(sourceFits('lastAnswer', 'choices', 'prefilled')).toBe(true);
  });
});

describe('the answers that were typed', () => {
  const parse = (over: Partial<TemplateField>, ...raw: string[]) => {
    const result = parseAnswers(form(field(over)), { room: raw });
    return result.ok ? result.answers.room : result.errors.room;
  };

  it.each<[string, Partial<TemplateField>, string[], unknown]>([
    ['a text, its spaces put in order', {}, ['  Salle \t B '], 'Salle B'],
    ['a text that hides something', {}, ['a\u202eb\u0000'], 'ab'],
    ['a long text keeps its lines', { type: 'longText' }, ['a\r\nb '], 'a\nb'],
    ['a text too long', {}, ['x'.repeat(TEMPLATE_LIMITS.shortText + 1)], 'tooLong'],
    ['nothing', {}, ['   '], 'required'],
    ['a login in capitals', { format: 'login' }, ['ALice'], 'alice'],
    ['a login that is not one', { format: 'login' }, ['al ice'], 'invalid'],
    ['a number', { type: 'number' }, ['42'], 42],
    ['a fraction', { type: 'number' }, ['4.2'], 'invalid'],
    ['a number in another base', { type: 'number' }, ['0x10'], 'invalid'],
    ['a number too small', { type: 'number', min: 1 }, ['0'], 'tooSmall'],
    ['the smallest number', { type: 'number', min: 1 }, ['1'], 1],
    ['the biggest number', { type: 'number', max: 9 }, ['9'], 9],
    ['a number too big', { type: 'number', max: 9 }, ['10'], 'tooBig'],
    ['a day', { type: 'date' }, ['2028-02-29'], '2028-02-29'],
    ['a day that does not exist', { type: 'date' }, ['2027-02-29'], 'invalid'],
    ['a time', { type: 'time' }, ['23:59'], '23:59'],
    ['a time that does not exist', { type: 'time' }, ['24:00'], 'invalid'],
    ['a yes', { type: 'checkbox' }, ['yes'], true],
    ['a no is an answer', { type: 'checkbox' }, ['no'], false],
    ['neither yes nor no', { type: 'checkbox' }, ['on'], 'invalid'],
    ['a yes or no left alone', { type: 'checkbox' }, [], 'required'],
    ['an option', { type: 'choice', options }, ['b'], 'b'],
    ['an option that does not exist', { type: 'choice', options }, ['Bocal'], 'invalid'],
    ['several options', { type: 'choices', options }, ['a', 'b'], ['a', 'b']],
    ['an option twice', { type: 'choices', options }, ['a', 'a'], 'invalid'],
    ['no option', { type: 'choices', options }, [''], 'required'],
  ])('%s', (_case, over, raw, expected) => {
    expect(parse(over, ...raw)).toEqual(expected);
  });

  it('leaves out what is not required and was not answered', () => {
    expect(parseAnswers(form(field({ required: false })), {})).toEqual({ ok: true, answers: {} });
  });

  it('reports every field at once, and reads nothing that is not asked', () => {
    const template = form(
      field(),
      field({ id: 'size', type: 'number' }),
      field({ id: 'name', answer: 'event', source: 'title' }),
    );
    expect(parseAnswers(template, { size: ['x'], name: ['typed'], other: ['y'] })).toEqual({
      ok: false,
      errors: { room: 'required', size: 'invalid' },
    });
    expect(parseAnswers(template, { room: ['B'], size: ['1'], name: ['typed'] })).toEqual({
      ok: true,
      answers: { room: 'B', size: 1 },
    });
    expect(unknownAnswers(template, { room: ['B'], name: ['typed'], other: ['y'] })).toEqual([
      'name',
      'other',
    ]);
  });
});

describe('the answers an event holds', () => {
  const template = form(
    field(),
    field({ id: 'size', type: 'number', required: false }),
    field({ id: 'box', type: 'checkbox' }),
  );

  it('reads what the form asks, and nothing that is not an answer to it', () => {
    expect(readAnswers(template, { room: 'B', size: '12', gone: 'kept' })).toEqual({ room: 'B' });
    for (const stored of [null, undefined, 'x', 3, ['room']])
      expect(readAnswers(template, stored)).toEqual({});
  });

  it('knows what is missing, a no being an answer', () => {
    expect(missingAnswers(template, {}).map(({ id }) => id)).toEqual(['room', 'box']);
    expect(missingAnswers(template, { room: 'B', box: false })).toEqual([]);
    expect(askedFields(FORM)).toHaveLength(7);
  });

  it('keeps the answers to a field that was taken out, and forgets one that was emptied', () => {
    expect(
      mergeAnswers(template, { gone: 'kept', size: 12, room: 'A', 'No id': 1 }, { room: 'B' }),
    ).toEqual({
      gone: 'kept',
      room: 'B',
    });
    expect(mergeAnswers(template, null, { room: 'B' })).toEqual({ room: 'B' });
  });

  it('changes a type only where no answer is lost', () => {
    expect(typeKeepsAnswers('shortText', 'longText')).toBe(true);
    expect(typeKeepsAnswers('longText', 'shortText')).toBe(false);
    expect(typeKeepsAnswers('number', 'number')).toBe(true);
    expect(typeKeepsAnswers('choices', 'choice')).toBe(false);
  });
});

describe('ids', () => {
  it('are made from the label, once each', () => {
    expect(newId('Liste d’attente ?', new Set())).toBe('liste-d-attente');
    expect(newId('Élève', new Set(['eleve', 'eleve-2']))).toBe('eleve-3');
    expect(newId('???', new Set())).toBe('field');
    expect(isFieldId(newId('constructor', new Set()))).toBe(true);
    expect(isFieldId(newId('x'.repeat(200), new Set()))).toBe(true);
  });

  it('a line has no hidden character', () => {
    expect(cleanLine(' a\u2066\u0007 \n b ')).toBe('a b');
  });
});

describe('where the answers of a new event start', () => {
  const kept = field({ id: 'kept', answer: 'prefilled', source: 'lastAnswer' });
  const host = field({ id: 'host', format: 'login', answer: 'prefilled', source: 'lastAnswer' });
  const author = field({ id: 'author', answer: 'prefilled', source: 'authorLogin' });

  it('from the last event, only where the form asks for it', () => {
    const last = { kept: 'Foyer', host: 'bob', room: 'Amphi', gone: 'x', author: 'bob' };
    expect(startingAnswers(form(kept, host, author, field()), last, 'paula')).toEqual({
      raw: { kept: ['Foyer'], host: ['bob'], author: ['paula'] },
      kept: ['kept', 'host'],
    });
  });

  it('with the login of the person when there is no last event, or one that no longer fits', () => {
    for (const last of [null, {}, [], { kept: 3, host: 'Not A Login' }]) {
      expect(startingAnswers(form(kept, host), last, 'paula')).toEqual({
        raw: { host: ['paula'] },
        kept: [],
      });
    }
  });

  it('from what is being typed of the event', () => {
    const typed = {
      title: 'Jeux',
      description: 'Venez',
      location: 'Foyer',
      startsAt: '2027-01-31T18:30',
      endsAt: '2027-02-01T01:15',
      category: 'Soirée',
      assignees: 'paula',
    };
    const start = (source: TemplateField['source'], answer: 'prefilled' | 'event' = 'prefilled') =>
      startFromEvent(field({ answer, source }), typed);
    expect(
      (['title', 'description', 'location', 'category', 'assignees'] as const).map((s) => start(s)),
    ).toEqual(['Jeux', 'Venez', 'Foyer', 'Soirée', 'paula']);
    expect([start('startDate'), start('startTime')]).toEqual(['2027-01-31', '18:30']);
    expect([start('endDate'), start('endTime')]).toEqual(['2027-02-01', '01:15']);
    expect([start('lastAnswer'), start('title', 'event'), startFromEvent(field(), typed)]).toEqual([
      null,
      null,
      null,
    ]);
  });

  it('goes to the page and comes back the same', () => {
    const template = form(
      field({ id: 'n', type: 'number' }),
      field({ id: 'box', type: 'checkbox' }),
      field({ id: 'many', type: 'choices', options }),
      field({ id: 'one', type: 'choice', options }),
    );
    const answers = { n: 0, box: false, many: ['b', 'a'], one: 'a' };
    const entries = Object.entries(rawAnswersOf(answers)).flatMap(([id, values]) =>
      values.map((value): [string, unknown] => [`staff-${id}`, value]),
    );
    const raw = readRawAnswers([
      ...entries,
      ['title', 'x'],
      ['staff-__proto__', 'x'],
      ['staff-n', 3],
    ]);
    expect(parseAnswers(template, raw)).toEqual({ ok: true, answers });
    expect(sameAnswers(answers, { one: 'a', many: ['b', 'a'], box: false, n: 0 })).toBe(true);
    expect(sameAnswers(answers, { ...answers, n: 1 })).toBe(false);
    expect(sameAnswers(null, {})).toBe(false);
  });

  it('refuses the longest answer when all of them together are too long', () => {
    const many = Array.from({ length: 20 }, (_, i) => field({ id: `t${i}`, type: 'longText' }));
    const raw = Object.fromEntries(
      many.map(({ id }, i) => [id, ['x'.repeat(i === 7 ? 4900 : 4800)]]),
    );
    expect(parseAnswers(form(...many), raw)).toEqual({ ok: false, errors: { t7: 'tooLong' } });
  });
});
