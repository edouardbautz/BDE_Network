// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { readContent, type IntraContent } from '@/lib/events/intra-request';
import { missingAnswers, readAnswers } from '@/lib/events/staff-template';
import { defaultTemplate } from '@/lib/events/staff-template-default';
import { contentWith, staffContextOf } from '@/test/staff-answers';

/**
 * The answers to the form of the staff (migration 20270102120000_staff_form_answers): what seven columns held is read the same from one,
 * for every kind and every audience, and an event that would lose something stops the migration with nothing changed.
 * Applies every real migration, in order, to a real PostgreSQL. Runs only when MIGRATION_TEST_DATABASE_URL is set.
 */

const ADMIN_URL = process.env.MIGRATION_TEST_DATABASE_URL;
const describeWithDatabase = ADMIN_URL ? describe : describe.skip;
const MIGRATIONS_DIR = join(process.cwd(), 'prisma', 'migrations');
const THIS = '20270102120000_staff_form_answers';

const created: string[] = [];
const clients: Client[] = [];

const migrations = () =>
  readdirSync(MIGRATIONS_DIR)
    .filter((entry) => /^\d{14}_/.test(entry))
    .sort();

const apply = (client: Client, name: string) =>
  client.query(readFileSync(join(MIGRATIONS_DIR, name, 'migration.sql'), 'utf8'));

/** A database with every migration before this one applied: the platform as it was. */
async function databaseBefore(): Promise<Client> {
  const name = `migtest_${randomBytes(6).toString('hex')}`;
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  created.push(name);

  const url = new URL(ADMIN_URL as string);
  url.pathname = `/${name}`;
  const client = new Client({ connectionString: url.toString() });
  await client.connect();
  clients.push(client);
  for (const migration of migrations().filter((entry) => entry < THIS))
    await apply(client, migration);
  return client;
}

interface Before {
  organizer: string;
  audience: string;
  maxPeople: number;
  waitingList: boolean;
  kind: string;
  hours: number;
  keywords: string[];
}

const FIELDS: Before = {
  organizer: 'alice',
  audience: 'BOTH',
  maxPeople: 60,
  waitingList: true,
  kind: 'Meet/meet_up',
  hours: 24,
  keywords: ['bde', 'jeux de société'],
};

/** What the form had before each BDE wrote its own. */
const INTRA_AUDIENCES = ['STUDENTS', 'PISCINERS', 'BOTH'];
const INTRA_KINDS = [
  'Pedago/Rush',
  'Pedago/Piscine',
  'Pedago/Partnership',
  'Meet/Conference',
  'Meet/meet_up',
  'Meet/event',
  'Association',
  'Speed working/Hackathon',
  'Speed working/Workshop',
  'Speed working/Challenge',
  'Extern',
];
const FORM = defaultTemplate('fr');

/** The same answers under the ids of the form: a choice by its name, the words as one text. */
const answersOf = (fields: Before) => ({
  organizer: fields.organizer,
  audience: fields.audience.toLowerCase(),
  'max-people': fields.maxPeople,
  'waiting-list': fields.waitingList,
  kind: FORM.fields
    .find(({ id }) => id === 'kind')!
    .options!.find(({ label }) => label === fields.kind)!.id,
  'unsubscribe-hours': fields.hours,
  keywords: fields.keywords.join(', '),
});

const insert = (client: Client, id: string, fields?: Before) =>
  client.query(
    `INSERT INTO "Event" ("id", "title", "categoryKey", "startsAt", "endsAt", "schoolYear", "authorLogin", "updatedAt",
       "intraOrganizerLogin", "intraAudience", "intraMaxPeople", "intraWaitingList", "intraKind", "intraUnsubscribeHours", "intraKeywords")
     VALUES ($1, 'Soirée', 'soiree', '2026-11-06 18:00', '2026-11-06 21:30', '2026-2027', 'alice', CURRENT_TIMESTAMP,
       $2, $3::"IntraAudience", $4, $5, $6, $7, $8)`,
    fields
      ? [
          id,
          fields.organizer,
          fields.audience,
          fields.maxPeople,
          fields.waitingList,
          fields.kind,
          fields.hours,
          fields.keywords,
        ]
      : [id, null, null, null, null, null, null, []],
  );

const rows = async (client: Client) =>
  (await client.query(`SELECT * FROM "Event" ORDER BY "id"`)).rows as Record<string, unknown>[];

afterAll(async () => {
  await Promise.all(clients.map((client) => client.end().catch(() => undefined)));
  if (!ADMIN_URL) return;
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  for (const name of created) await admin.query(`DROP DATABASE IF EXISTS ${name}`);
  await admin.end();
}, 60_000);

describeWithDatabase('migration staff_form_answers', () => {
  it('reads from the answers exactly what the columns said, and changes nothing else', async () => {
    const client = await databaseBefore();
    const written = new Map<string, Before>();
    for (const [index, kind] of INTRA_KINDS.entries()) {
      written.set(`kind-${index}`, { ...FIELDS, kind, waitingList: index % 2 === 0 });
    }
    for (const audience of INTRA_AUDIENCES) written.set(audience, { ...FIELDS, audience });
    written.set('edges', {
      ...FIELDS,
      organizer: 'a-b_c',
      maxPeople: 1,
      hours: 0,
      keywords: ["l'été", '100 %', 'a "b"', '\\'],
    });
    written.set('biggest', { ...FIELDS, maxPeople: 10_000, hours: 8_760 });
    for (const [id, fields] of written) await insert(client, id, fields);
    await insert(client, 'none');
    const before = await rows(client);

    await apply(client, THIS);

    const after = await rows(client);
    expect(after).toHaveLength(before.length);
    for (const [index, { formAnswers, ...row }] of after.entries()) {
      expect(row).toEqual(before[index]);
      const fields = written.get(String(row.id));
      if (fields) {
        expect(missingAnswers(FORM, readAnswers(FORM, formAnswers))).toEqual([]);
        expect(readAnswers(FORM, formAnswers)).toEqual(answersOf(fields));
      }
      if (!fields) expect(formAnswers).toBeNull();
    }
  });

  it.each([
    ['a kind the form does not have', { ...FIELDS, kind: 'Meet/party' }],
    ['a keyword that would become two', { ...FIELDS, keywords: ['a, b'] }],
  ])('stops, with nothing changed, for %s', async (_case, fields) => {
    const client = await databaseBefore();
    await insert(client, 'fine', FIELDS);
    await insert(client, 'odd', fields);
    const before = await rows(client);
    await expect(apply(client, THIS)).rejects.toThrow(/1 event\(s\) would lose/);
    expect(await rows(client)).toEqual(before);
  });

  it('takes an object for the answers, and nothing else', async () => {
    const client = await databaseBefore();
    await insert(client, 'evt');
    await apply(client, THIS);
    await expect(client.query(`UPDATE "Event" SET "formAnswers" = '[]'`)).rejects.toThrow(
      /Event_form_answers_object/,
    );
  });

  describe('what the staff received', () => {
    const shared = (title: string, fields: Before) => ({
      title,
      description: 'Une **soirée**',
      location: 'Salle "B"',
      fields: {
        organizerLogin: fields.organizer,
        audience: fields.audience,
        maxPeople: fields.maxPeople,
        waitingList: fields.waitingList,
        kind: fields.kind,
        unsubscribeHours: fields.hours,
        keywords: fields.keywords,
      },
    });
    const DATES = [
      { start: '2026-11-06T17:00:00.000Z', end: '2026-11-06T20:30:00.000Z' },
      { start: '2026-11-13T17:00:00.000Z', end: '2026-11-13T20:30:00.000Z', location: 'Foyer' },
    ];
    const received = (client: Client, id: string, content: object) =>
      client.query(
        `INSERT INTO "IntraRequest" ("id", "eventId", "status", "contentHash", "publishedContent", "publishedAt", "requestedByLogin",
           "answeredAt", "answeredByLogin", "updatedAt")
         VALUES ($1, $1, 'PUBLISHED', repeat('a', 64), $2, now(), 'alice', now(), 'staff', '2026-10-01')`,
        [id, JSON.stringify(content)],
      );
    const requests = async (client: Client) =>
      (await client.query(`SELECT * FROM "IntraRequest" ORDER BY "id"`)).rows;

    it.each(['fr', 'en'] as const)(
      'is read field by field, in the language of the BDE (%s), and stays published',
      async (locale) => {
        const client = await databaseBefore();
        if (locale === 'en') {
          await client.query(
            `INSERT INTO "PlatformSettings" ("id", "config", "environment", "source", "installedAt", "updatedAt")
             VALUES ('platform', '{"bde":{"defaultLocale":"en"}}', '{}', 'installer', now(), now())`,
          );
        }
        const cases = [
          ...INTRA_KINDS.map((kind): Before => ({ ...FIELDS, kind })),
          ...INTRA_AUDIENCES.map((audience): Before => ({
            ...FIELDS,
            audience,
            waitingList: false,
            hours: 0,
          })),
        ];
        const expected: IntraContent[] = [];
        for (const [index, fields] of cases.entries()) {
          const id = `evt${String(index).padStart(2, '0')}`;
          await insert(client, id, fields);
          // one date was sent before the event changed: it keeps what it was sent with
          const earlier = { ...fields, maxPeople: 5 };
          await received(client, id, {
            ...shared('Soirée', fields),
            dates: [DATES[0], { ...DATES[1], sentAs: shared('Avant', earlier) }],
          });
          const said = (title: string, before: Before) =>
            contentWith(
              { title, description: 'Une **soirée**', location: 'Salle "B"', dates: [] },
              answersOf(before),
              staffContextOf(locale),
            );
          const then = said('Avant', earlier);
          expected.push({
            ...said('Soirée', fields),
            dates: [DATES[0]!, { ...DATES[1]!, sentAs: { title: 'Avant', fields: then.fields } }],
          });
        }
        const before = await requests(client);

        await apply(client, THIS);

        const after = await requests(client);
        expect(after.map(({ publishedContent }) => readContent(publishedContent))).toEqual(
          expected,
        );
        for (const [index, row] of after.entries()) {
          expect({ ...row, publishedContent: null }).toEqual({
            ...before[index],
            publishedContent: null,
          });
        }
      },
    );

    it('stops, with nothing changed, when something of it would be lost', async () => {
      const client = await databaseBefore();
      await insert(client, 'evt', FIELDS);
      const without: Record<string, unknown> = { ...shared('Soirée', FIELDS) };
      delete without.location;
      await received(client, 'evt', { ...without, dates: DATES });
      const before = await requests(client);
      await expect(apply(client, THIS)).rejects.toThrow(/1 field\(s\) of what the staff received/);
      expect(await requests(client)).toEqual(before);
      expect(await rows(client)).not.toContainEqual(
        expect.objectContaining({ formAnswers: expect.anything() }),
      );
    });
  });
});
