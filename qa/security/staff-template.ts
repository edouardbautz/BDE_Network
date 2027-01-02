import { upgradeStaffForm } from '../../src/lib/events/staff-form-legacy';
import type { StaffForm } from '../../src/lib/events/staff-form';
import {
  cleanLine,
  type StaffTemplate,
  type TemplateField,
} from '../../src/lib/events/staff-template';
import { callAction, locate, readManifest } from '../access/actions-run';
import { changedTables, snapshot, withDatabase, type Platform } from '../access/http';
import { FIXTURES } from '../dataset';
import type { PersonaKey } from '../personas';
import { isNotFoundPage, send, type Report } from './core';
import { PAYLOADS, verdict } from './injection';

/**
 * What can be tried through the form a BDE writes for its staff, which an owner may have taken from a page, a file or another BDE without reading
 * it:
 *
 *  - **its words**: hostile text in every question, help and choice is text on every page that shows the form or its answers;
 *  - **its shape**: what is not a form (an identifier every object has, a type that does not exist, thousands of fields, megabytes) is refused
 *    and changes nothing, and so is a form sent by anybody but an owner;
 *  - **the reading of a form elsewhere**: the server asks nothing of an address that is not a form of Google or a base of Airtable, and says
 *    nothing of what it would have found there.
 */

const AREA = 'staff-template';

const field = (over: Partial<TemplateField>): TemplateField => ({
  id: 'x',
  label: 'x',
  type: 'shortText',
  required: false,
  answer: 'asked',
  ...over,
});

/** A form whose every word is hostile, one payload after the other. */
function hostile(): StaffTemplate {
  // (a hidden character is refused, which the requests above try: here it is what is left of the text)
  const texts = PAYLOADS.map((text) => cleanLine(text).slice(0, 190).trim()).filter(Boolean);
  const fields = texts.slice(0, 30).map((text, index) => {
    const id = `hostile-${index}`;
    const choice = index % 3 === 0;
    return field({
      id,
      label: `${text} ${index}`,
      help: text,
      type: choice ? 'choice' : index % 3 === 1 ? 'shortText' : 'checkbox',
      ...(choice && {
        options: texts.slice(0, 5).map((label, at) => ({ id: `o${at}`, label: `${label} ${at}` })),
      }),
    });
  });
  return {
    fields: [
      field({ id: 'title', label: 'Nom', answer: 'event', source: 'title', externalName: 'Nom' }),
      ...fields,
    ],
  };
}

const AIRTABLE_TOKEN = 'patAAAAAAAAAAAAAA.qaSecretTokenOfTheStaff';

/** Requests to the inside of the network, to another site, or to something that is not the web. */
const ADDRESSES = [
  'http://169.254.169.254/latest/meta-data/',
  'https://127.0.0.1:3000/api/health',
  'https://localhost/forms/d/e/aaaaaaaaaaaaaaaaaaaaaaaaaaaa/viewform',
  'https://qa-postgres:5432/forms/d/e/aaaaaaaaaaaaaaaaaaaaaaaaaaaa/viewform',
  'https://docs.google.com@qa-postgres/forms/d/e/aaaaaaaaaaaaaaaaaaaaaaaaaaaa/viewform',
  'https://docs.google.com.evil.example/forms/d/e/aaaaaaaaaaaaaaaaaaaaaaaaaaaa/viewform',
  'https://docs.google.com:22/forms/d/e/aaaaaaaaaaaaaaaaaaaaaaaaaaaa/viewform',
  'https://docs.google.com/url?q=https://evil.example',
  'https://forms.gle/../../x',
  'file:///etc/passwd',
  'gopher://qa-postgres:5432/_x',
];

export async function checkStaffTemplate(platform: Platform, report: Report): Promise<void> {
  const manifest = readManifest();
  const save = locate(manifest, 'settings.saveStaffForm');
  const google = locate(manifest, 'settings.readGoogleQuestions');
  const airtable = locate(manifest, 'settings.readAirtableTables');
  const call = (who: PersonaKey, action: { id: string; page: string }, args: unknown[]) =>
    callAction(platform, who, action.id, action.page, args);

  // --- asking another site ------------------------------------------------------------------------------------------------
  // whatever is done with it, the last suite looks for it in the logs
  report.secrets.set('the token of Airtable', AIRTABLE_TOKEN);
  const asked: string[] = [];
  const untouched = await withDatabase(platform, snapshot);
  const started = Date.now();
  for (const address of [...ADDRESSES, 'https://airtable.com/shrOnlyTheForm']) {
    for (const [name, answer] of [
      ['google', await call('owner', google, [address])],
      ['airtable', await call('owner', airtable, [address, AIRTABLE_TOKEN])],
    ] as const) {
      if (!answer.text.includes('"problem":"address"')) {
        asked.push(`${name} ${address}: ${answer.status} ${answer.text.slice(-80)}`);
      }
    }
  }
  report.check(
    AREA,
    'an address that is not a form of Google or a base of Airtable is never asked, and every one gives the same answer',
    asked.length === 0 && Date.now() - started < 30_000,
    asked.slice(0, 3).join('; ') || `${ADDRESSES.length} addresses in ${Date.now() - started} ms`,
  );

  const written = changedTables(untouched, await withDatabase(platform, snapshot));
  report.check(
    AREA,
    'reading a form writes nothing, the token of Airtable included',
    written.length === 0,
    written.join(', '),
  );

  // A platform that publishes nothing has no form to ask.
  const published = !isNotFoundPage(await send(platform, '/fr/events/intra', { as: 'validator' }));

  await withDatabase(platform, async (db) => {
    const stored = (await db.query(`SELECT "config" FROM "PlatformSettings"`)).rows[0]?.config;
    const { events } = upgradeStaffForm(stored) as {
      events?: { staffDelivery?: 'platform' | 'form'; staffForm?: StaffForm; form?: StaffTemplate };
    };
    if (!events || !published) return;
    const delivery = events.staffDelivery ?? 'platform';
    const form = delivery === 'form' ? events.staffForm : null;
    const usual = (events.form ?? null) as StaffTemplate | null;

    // --- what is not a form ---------------------------------------------------------------------------------------------
    const one = field({ id: 'room', label: 'Salle' });
    const refused: [string, PersonaKey, unknown][] = [
      ['a member', 'member', { fields: [one] }],
      ['somebody who validates', 'validator', { fields: [one] }],
      ['the staff', 'staff', { fields: [one] }],
      ['somebody with every permission who is not an owner', 'admin', { fields: [one] }],
      ['an identifier every object has', 'owner', { fields: [{ ...one, id: '__proto__' }] }],
      ['an identifier that is a path', 'owner', { fields: [{ ...one, id: '../x' }] }],
      ['the same identifier twice', 'owner', { fields: [one, one] }],
      ['a type that does not exist', 'owner', { fields: [{ ...one, type: 'html' }] }],
      ['no field', 'owner', { fields: [] }],
      [
        'a thousand fields',
        'owner',
        { fields: Array.from({ length: 1000 }, (_, i) => ({ ...one, id: `f${i}` })) },
      ],
      ['a question of a megabyte', 'owner', { fields: [{ ...one, label: 'x'.repeat(1_000_000) }] }],
      [
        'a question that turns the text around',
        'owner',
        { fields: [{ ...one, label: 'a\u202eb' }] },
      ],
      ['a list of fields that is not one', 'owner', { fields: { length: 3 } }],
    ];
    const through: string[] = [];
    for (const [name, who, template] of refused) {
      const before = await snapshot(db);
      const { status } = await call(who, save, [{ delivery, form, template }]);
      const changed = changedTables(before, await snapshot(db));
      if (changed.length > 0) through.push(`${name}: ${status}, changed ${changed.join(', ')}`);
    }
    report.check(
      AREA,
      'what is not a form, or comes from somebody who is not an owner, is refused and changes nothing',
      through.length === 0,
      through.join('; ') || `${refused.length} requests`,
    );

    // --- hostile words, on every page that shows them ---------------------------------------------------------------------------
    const template = hostile();
    const answers = Object.fromEntries(
      template.fields.flatMap(({ id, type }, index) =>
        id === 'title'
          ? []
          : [
              [
                id,
                type === 'choice'
                  ? 'o1'
                  : type === 'checkbox'
                    ? true
                    : PAYLOADS[index % PAYLOADS.length]!,
              ],
            ],
      ),
    );
    const source = FIXTURES.events.intraPending;
    const kept = (await db.query(`SELECT "formAnswers" FROM "Event" WHERE "id" = $1`, [source]))
      .rows[0]?.formAnswers;
    try {
      const before = await snapshot(db);
      const saved = await call('owner', save, [{ delivery, form, template }]);
      report.check(
        AREA,
        'an owner can save it, hostile words included: they are words (the checks below mean something)',
        changedTables(before, await snapshot(db)).includes('PlatformSettings'),
        `${saved.status} ${saved.text.slice(-120)}`,
      );
      await db.query(`UPDATE "Event" SET "formAnswers" = $2::jsonb WHERE "id" = $1`, [
        source,
        JSON.stringify(answers),
      ]);
      for (const [name, path, as] of [
        ['the settings', '/fr/settings?section=staff', 'owner'],
        ['a new event', '/fr/events/new', 'validator'],
        ['the page of an event', `/fr/events/${source}`, 'validator'],
        ['its form', `/fr/events/${source}/edit`, 'validator'],
        ['the request the staff reads', `/fr/events/intra/${source}`, 'staff'],
      ] as const) {
        const page = await send(platform, path, { as });
        // the staff has no page when it has a form of its own
        if (as === 'staff' && isNotFoundPage(page)) continue;
        report.check(
          AREA,
          `${name} shows the form`,
          page.body.includes('hostile-') || page.body.includes('&lt;'),
          `${page.status}`,
        );
        verdict(report, `${AREA}: ${name}`, page, PAYLOADS);
      }
    } finally {
      await db.query(`UPDATE "Event" SET "formAnswers" = $2::jsonb WHERE "id" = $1`, [
        source,
        kept === null || kept === undefined ? null : JSON.stringify(kept),
      ]);
      const { defaultTemplate } = await import('../../src/lib/events/staff-template-default');
      const back = await call('owner', save, [
        { delivery, form, template: usual ?? defaultTemplate('fr') },
      ]);
      report.check(AREA, 'the form of before is put back', back.status === 200, `${back.status}`);
    }
  });
}
