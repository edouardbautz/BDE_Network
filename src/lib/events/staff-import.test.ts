import { describe, expect, it } from 'vitest';
import { staffTemplateSection } from '@/config/schema';
import {
  airtableBaseOf,
  changeOfForm,
  googleFormAddress,
  kindOfText,
  proposeFields,
  readAirtable,
  readFormFile,
  readGoogleForm,
  readPasted,
  writeFormFile,
  type ReadField,
} from './staff-import';
import { checkTemplate, type StaffTemplate } from './staff-template';
import { airtableTemplate, defaultTemplate } from './staff-template-default';

const USUAL = defaultTemplate('fr');
const read = (label: string, over: Partial<ReadField> = {}): ReadField => ({
  label,
  type: 'shortText',
  required: true,
  ...over,
});
const propose = (fields: ReadField[], current: StaffTemplate = USUAL) =>
  proposeFields(fields, current, 'fr');

describe('pasted questions', () => {
  it('are the lines with a star, and the lines under them are their help', () => {
    const text = `Demande d'event\nNom de l'event *\nLe nom affiché\nsur deux lignes\nVotre réponse\nDate de début\n*\nYou can subscribe ?\nSubmit\nPowered by Airtable`;
    expect(readPasted(text)).toEqual([
      {
        label: "Nom de l'event",
        help: 'Le nom affiché\nsur deux lignes',
        type: null,
        required: true,
      },
      { label: 'Date de début', help: '', type: null, required: true },
      { label: 'You can subscribe ?', help: '', type: null, required: false },
    ]);
  });

  it('are one on each line when there is no star', () => {
    expect(readPasted('Nom\r\n\r\n  Salle  \nEnvoyer').map(({ label }) => label)).toEqual([
      'Nom',
      'Salle',
    ]);
  });

  it('are none in an empty text, and never more than a form can have', () => {
    expect(readPasted(' \n ')).toEqual([]);
    expect(readPasted(Array.from({ length: 90 }, (_, i) => `Q${i} *`).join('\n'))).toHaveLength(40);
  });

  it('lose the characters that hide or turn a text around', () => {
    expect(readPasted('Sal\u202ele\u0007 *')[0]!.label).toBe('Salle');
  });

  it('are read quickly, however they are written', () => {
    const started = performance.now();
    readPasted('*'.repeat(50_000));
    readPasted(' *'.repeat(25_000));
    readPasted(`${'a '.repeat(25_000)}*`);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe('a Google form', () => {
  const page = (items: unknown[]) =>
    `<html><script>var FB_PUBLIC_LOAD_DATA_ = ${JSON.stringify([null, ['', items]])};</script>`;

  it('gives its questions, their types, their choices and the numbers that fill them', () => {
    expect(
      readGoogleForm(
        page([
          [1, 'Une page', null, 8],
          [2, 'Nom', 'Son nom', 0, [[11, null, 1]]],
          [3, 'Genre', null, 2, [[12, [['Meet'], ['Pedago'], ['Meet']], 0]]],
          [4, 'Jours', null, 4, [[13, [['Lundi'], ['Mardi']], 1]]],
          [5, 'Le', null, 9, [[14, null, 0]]],
          [6, 'Un fichier', null, 13, [[15, null, 0]]],
        ]),
      ),
    ).toEqual([
      {
        label: 'Nom',
        help: 'Son nom',
        type: 'shortText',
        required: true,
        externalName: 'entry.11',
      },
      {
        label: 'Genre',
        help: '',
        type: 'choice',
        required: false,
        options: ['Meet', 'Pedago'],
        externalName: 'entry.12',
      },
      {
        label: 'Jours',
        help: '',
        type: 'choices',
        required: true,
        options: ['Lundi', 'Mardi'],
        externalName: 'entry.13',
      },
      { label: 'Le', help: '', type: 'date', required: false, externalName: 'entry.14' },
      // a file is not filled from an address: somebody looks at it
      { label: 'Un fichier', help: '', type: null, required: false },
    ]);
  });

  it('says why it was not read', () => {
    expect(readGoogleForm('<a href="https://accounts.google.com/v3/signin">')).toBe('private');
    expect(readGoogleForm('<html>')).toBe('format');
    expect(readGoogleForm('FB_PUBLIC_LOAD_DATA_ = {oops;</script>')).toBe('format');
    for (const odd of [null, 3, [], [null, 3], [null, [null, [3, null, {}]]]])
      expect(readGoogleForm(`FB_PUBLIC_LOAD_DATA_ = ${JSON.stringify(odd)};</script>`)).toBe(
        'format',
      );
  });

  it('has one address, rebuilt', () => {
    const id = 'a'.repeat(30);
    const form = `https://docs.google.com/forms/d/e/${id}/viewform`;
    expect(googleFormAddress(` ${form}?embedded=true#x `)).toBe(form);
    expect(googleFormAddress(`https://docs.google.com/forms/u/0/d/e/${id}/formResponse`)).toBe(
      form,
    );
    expect(googleFormAddress(form.replace('https', 'http'))).toBeNull();
    expect(googleFormAddress(form.replace('docs.google.com', 'evil.example'))).toBeNull();
    // the address of who writes the form, not of who fills it
    expect(googleFormAddress(`https://docs.google.com/forms/d/${id}/edit`)).toBeNull();
  });
});

describe('an Airtable base', () => {
  it('is found in any address that holds it', () => {
    for (const address of [
      'appABCDEFGHIJKLMN',
      'https://airtable.com/appABCDEFGHIJKLMN/shrX?a=1',
      'https://airtable.com/appABCDEFGHIJKLMN',
    ])
      expect(airtableBaseOf(address)).toBe('appABCDEFGHIJKLMN');
    expect(airtableBaseOf('https://airtable.com/shrABCDEFGHIJKLMN')).toBeNull();
    expect(airtableBaseOf('appABC')).toBeNull();
  });

  it('gives the fields a form can ask, under the names an address must hold', () => {
    const tables = readAirtable({
      tables: [
        {
          name: 'Events',
          fields: [
            { name: 'Nom', type: 'singleLineText', description: 'Le nom' },
            { name: 'Genre', type: 'singleSelect', options: { choices: [{ name: 'A' }, {}] } },
            { name: 'Calcul', type: 'formula' },
            { name: ' espace', type: 'number' },
            { name: 'Fichier', type: 'multipleAttachments' },
          ],
        },
        { name: 'Vide', fields: [{ name: 'X', type: 'autoNumber' }] },
      ],
    });
    expect(tables).toEqual([
      {
        name: 'Events',
        fields: [
          { label: 'Nom', help: 'Le nom', type: 'shortText', required: false, externalName: 'Nom' },
          {
            label: 'Genre',
            help: '',
            type: 'choice',
            required: false,
            options: ['A'],
            externalName: 'Genre',
          },
          { label: 'Fichier', help: '', type: null, required: false, externalName: 'Fichier' },
        ],
      },
    ]);
    for (const odd of [null, {}, { tables: [] }, { tables: [null, { fields: 3 }] }])
      expect(readAirtable(odd)).toBe('format');
  });
});

describe('the fields that are proposed', () => {
  it('are always a form that can be saved', () => {
    const odd: ReadField[] = [
      read('Nom'),
      read('Nom'),
      read('???'),
      read('constructor'),
      read('Liste', { type: 'choice' }),
      read('Places', { type: 'choice', options: ['10', '20'] }),
      read('Date', { type: 'longText' }),
      read('Un', { externalName: 'entry.1' }),
      read('Deux', { externalName: 'entry.1' }),
    ];
    const fields = propose(odd).map(({ field }) => field);
    expect(checkTemplate({ fields })).toBeNull();
    expect(staffTemplateSection.safeParse({ fields }).success).toBe(true);
  });

  it('keep the identifier of what the BDE already asks, whatever it is called now', () => {
    const ids = propose([
      read("Login de l'organisateur"),
      read("Nom de l'event"),
      read('Nombre maximum de personnes', { type: 'number' }),
      read('Budget', { type: 'number' }),
    ]).map(({ field, unsure }) => [field.id, unsure]);
    expect(ids).toEqual([
      ['organizer', false],
      ['title', false],
      ['max-people', false],
      ['budget', true],
    ]);
  });

  it('recognise a field by its name over there before its words', () => {
    const current: StaffTemplate = {
      fields: [
        {
          id: 'room',
          label: 'Autre',
          type: 'shortText',
          required: true,
          answer: 'asked',
          externalName: 'entry.9',
        },
      ],
    };
    expect(propose([read('Salle', { externalName: 'entry.9' })], current)[0]!.field.id).toBe(
      'room',
    );
  });

  it('take from the event what the event knows, and ask the rest', () => {
    const [title, when, kind] = propose([
      read("Nom de l'event", { type: null }),
      read('Date de début', { type: 'date' }),
      read('Genre', { type: 'choice', options: ['Meet/meet_up', 'Autre'] }),
    ]).map(({ field }) => field);
    expect(title).toMatchObject({ answer: 'event', source: 'title', type: 'shortText' });
    expect(when).toMatchObject({ answer: 'event', source: 'startDate', type: 'date' });
    // a choice that was there keeps its identifier, and with it the answers
    expect(kind!.options).toEqual([
      { id: 'meet-meet-up', label: 'Meet/meet_up' },
      { id: 'autre', label: 'Autre' },
    ]);
  });

  it('give another identifier when the answers could not be read as the new type', () => {
    const [field] = propose([read('Genre', { type: 'checkbox' })]).map((one) => one.field);
    expect(field!.id).not.toBe('kind');
  });

  it('mark what was guessed', () => {
    expect(propose([read('Budget', { type: null })])[0]!.unsure).toBe(true);
    expect(propose([read('Budget', { type: 'choice' })])[0]!.unsure).toBe(true);
    expect(propose([read('Nom', { type: null })])[0]!.unsure).toBe(false);
  });
});

describe('the file of a form', () => {
  it('is read back as it was written, without the address or anything else', () => {
    const template = airtableTemplate('fr');
    const file = writeFormFile({ ...template, url: 'https://secret' } as StaffTemplate);
    expect(file).not.toContain('secret');
    expect(readFormFile(file)).toEqual(template);
  });

  it.each([
    ['not JSON', 'x'],
    ['another file', '{"fields":[]}'],
    ['a version of tomorrow', '{"kind":"bde-network-staff-form","version":2,"fields":[]}'],
    ['a form with nothing', '{"kind":"bde-network-staff-form","version":1,"fields":[]}'],
    ['nothing', 'null'],
    ['a file too big', ' '.repeat(300_001)],
  ])('is refused when it is %s', (_what, text) => {
    expect(readFormFile(text)).toBeNull();
  });

  it('is refused with a field that is not one', () => {
    const fields = [{ ...USUAL.fields[0]!, id: '__proto__' }];
    expect(readFormFile(writeFormFile({ fields }))).toBeNull();
  });
});

describe('a file somebody made by hand', () => {
  const WRONG: unknown[] = [
    'html',
    '__proto__',
    'constructor',
    'x'.repeat(5000),
    {},
    [],
    null,
    3,
    -1e99,
    true,
    { toString: 1 },
    [[]],
    [{}],
    [{ id: 'a', label: 'A', externalName: {} }],
    [{ id: 'a', label: 'A', more: 1 }],
  ];
  const KEYS = [
    'id',
    'label',
    'type',
    'required',
    'help',
    'options',
    'format',
    'min',
    'max',
    'answer',
    'source',
    'value',
    'externalName',
    'externalAlways',
    'more',
    'toString',
  ];
  const fields = airtableTemplate('fr').fields;
  const places = [
    0,
    fields.findIndex(({ type }) => type === 'choice'),
    fields.findIndex(({ type }) => type === 'number'),
  ];

  it('is a form exactly when the server would take it, and never an exception', () => {
    for (const place of places) {
      for (const key of KEYS) {
        for (const value of WRONG) {
          const changed = structuredClone(fields) as unknown as Record<string, unknown>[];
          changed[place] = { ...changed[place], [key]: value };
          const file = JSON.parse(
            writeFormFile({ fields: changed } as unknown as StaffTemplate),
          ) as { fields: unknown };
          expect(
            readFormFile(JSON.stringify(file)) !== null,
            `${place}.${key} = ${JSON.stringify(value).slice(0, 60)}`,
          ).toBe(staffTemplateSection.safeParse({ fields: file.fields }).success);
        }
      }
    }
  });
});

describe('what somebody gives', () => {
  it.each([
    ['google', ` https://docs.google.com/forms/d/e/${'a'.repeat(30)}/viewform?usp=x `],
    ['google', 'https://forms.gle/AbCdE12345'],
    ['airtable', 'https://airtable.com/appABCDEFGHIJKLMN/pagX/form'],
    ['address', 'https://airtable.com/shrOnlyTheForm'],
    ['address', 'http://169.254.169.254/'],
    ['questions', 'Budget *'],
    ['questions', 'Nom *\nhttps://forms.gle/AbCdE12345\nLieu *'],
    ['questions', ''],
  ])('is %s: %s', (kind, text) => {
    expect(kindOfText(text)).toBe(kind);
  });
});

describe('questions pasted again', () => {
  it('keep the names a field and its choices have in the form of the staff', () => {
    const kind = {
      id: 'kind',
      label: 'Genre',
      type: 'choice' as const,
      required: true,
      answer: 'asked' as const,
      externalName: 'Event kind',
      options: [{ id: 'party', label: 'Soirée', externalName: 'Party' }],
    };
    const [proposed] = propose([read('Genre', { type: null })], { fields: [kind] });
    expect(proposed!.field).toEqual(kind);
  });

  it('never give one identifier to two choices', () => {
    const answers = {
      ...USUAL.fields[0]!,
      id: 'wait',
      label: 'Attente',
      type: 'choice' as const,
      answer: 'asked' as const,
      options: [{ id: 'yes', label: 'Oui' }],
    };
    delete answers.source;
    delete answers.format;
    const [proposed] = propose([read('Attente', { type: 'choice', options: ['Oui', 'oui !'] })], {
      fields: [answers],
    });
    expect(new Set(proposed!.field.options!.map(({ id }) => id)).size).toBe(2);
    expect(checkTemplate({ fields: [proposed!.field] })).toBeNull();
  });

  it('are questions without a star too, when the platform knows them', () => {
    const text = "Budget *\nEn euros\nListe d'attente\nMots clés";
    expect(readPasted(text)).toHaveLength(1);
    const labels = USUAL.fields.map(({ label }) => label);
    expect(readPasted(text, labels)).toMatchObject([
      { label: 'Budget', help: 'En euros', required: true },
      { label: "Liste d'attente", required: false },
      { label: 'Mots clés', required: false },
    ]);
  });

  it('leave out a star alone', () => {
    expect(readPasted('   *')).toEqual([]);
  });
});

describe('what a new form does to the answers', () => {
  it('is said by field: kept, new, no longer asked', () => {
    const [organizer, title, ...rest] = USUAL.fields;
    const after = {
      fields: [
        { ...title!, label: 'Titre' },
        { ...organizer!, id: 'other' },
      ],
    };
    expect(changeOfForm({ fields: [organizer!, title!] }, after)).toEqual({
      kept: ['Titre'],
      added: ["Login de l'organisateur"],
      removed: ["Login de l'organisateur"],
    });
    expect(rest).not.toHaveLength(0);
  });
});
