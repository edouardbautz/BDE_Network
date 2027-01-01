import { randomBytes } from 'node:crypto';
import { JSDOM } from 'jsdom';
import { callAction, locate, readManifest } from '../access/actions-run';
import { changedTables, snapshot, withDatabase, type Platform } from '../access/http';
import { FIXTURES } from '../dataset';
import { isNotFoundPage, send, type Report } from './core';
import { PAYLOADS, verdict } from './injection';

/**
 * What can be tried against the sending of the events to a staff that has a form of its own (`sh qa/platform.sh up --variant events-form`):
 * the text of an event that ends up in the address of the form, and the action that says "it is sent". The form itself is never opened.
 *
 *  - **the address**: whatever a member types, the link leads to the form of the settings and nowhere else, opens apart, and the text is a
 *    value of one field: it adds no parameter and no fragment;
 *  - **forged actions**: a version, a date or an event no page sent, or somebody who may not send, changes nothing.
 */

const tag = `form${randomBytes(3).toString('hex')}`;
const FORM = 'https://forms.example.org/qa/staff';

/** Text made to get out of a parameter of an address. */
const ADDRESS_PAYLOADS: readonly string[] = [
  'x&prefill_Login=somebody-else',
  'x#prefill_Login=somebody-else',
  'x?prefill_Nom=y&https://evil.example',
  '"><a href="https://evil.example">',
  '%26prefill_Login%3Dsomebody-else',
  '\r\nLocation: https://evil.example',
  '//evil.example/',
];

export async function checkStaffForm(platform: Platform, report: Report): Promise<void> {
  const listed = await send(platform, '/fr/events/intra', { as: 'owner' });
  const staff = await send(platform, '/fr/events/intra', { as: 'staff' });
  // Another way of running the platform: nobody is offered a form.
  if (isNotFoundPage(listed) || !isNotFoundPage(staff)) return;

  await withDatabase(platform, async (db) => {
    const source = FIXTURES.events.intraPending;
    const ids: string[] = [];
    try {
      const texts = [...ADDRESS_PAYLOADS, ...PAYLOADS];
      const bad: string[] = [];
      for (const [index, text] of texts.entries()) {
        const id = `${tag}-${index}`;
        ids.push(id);
        await db.query(
          `INSERT INTO "Event" ("id","title","description","location","categoryKey","status","startsAt","endsAt","schoolYear","authorLogin","updatedAt",
             "intraOrganizerLogin","intraAudience","intraMaxPeople","intraWaitingList","intraKind","intraUnsubscribeHours","intraKeywords")
           SELECT $1,$2,$5,$2,"categoryKey",'CONFIRMED',now() + interval '40 days',now() + interval '40 days 2 hours',"schoolYear","authorLogin",now(),
             "intraOrganizerLogin","intraAudience","intraMaxPeople","intraWaitingList","intraKind","intraUnsubscribeHours",ARRAY[$3]::text[]
           FROM "Event" WHERE "id" = $4`,
          // an address typed in a description is drawn as a link, rightly (the `intra` suite holds it): none here
          [id, text, text.slice(0, 30), source, text.replaceAll('https://', '')],
        );
        await db.query(
          `INSERT INTO "IntraRequest" ("id","eventId","status","contentHash","requestedAt","requestedByLogin","createdAt","updatedAt")
           VALUES ($1,$2,'PENDING',$3,now(),'qa-validator',now(),now())`,
          [`${id}-req`, id, 'c'.repeat(64)],
        );
        const page = await send(platform, `/fr/events/${id}`, { as: 'validator' });
        verdict(report, `staff-form: the page of an event (text n° ${index})`, page, PAYLOADS);

        const links = [
          ...new JSDOM(page.body).window.document.querySelectorAll<HTMLAnchorElement>('a[href]'),
        ].filter((link) => link.href.startsWith(FORM));
        const link = links[0];
        if (!link || links.length !== 1) {
          bad.push(`${text.slice(0, 30)} → ${links.length} link(s) to the form`);
          continue;
        }
        const url = new URL(link.href);
        const names = [...url.searchParams.keys()];
        if (url.hash !== '' || new Set(names).size !== names.length || names.length !== 12) {
          bad.push(
            `${text.slice(0, 30)} → ${names.length} parameters${url.hash && ', a fragment'}`,
          );
        }
        if (url.searchParams.get('prefill_Nom') !== text)
          bad.push(`${text.slice(0, 30)} → changed`);
        if (
          !/noopener/.test(link.rel) ||
          !/noreferrer/.test(link.rel) ||
          link.target !== '_blank'
        ) {
          bad.push(`${text.slice(0, 30)} → not opened apart`);
        }
      }
      report.check(
        'staff-form',
        'the link to the form leads there whatever a member typed, holds each text as one value, and opens apart without saying where from',
        bad.length === 0,
        bad.slice(0, 3).join('; ') || `${texts.length} events`,
      );

      const seen = await send(platform, `/fr/events/${source}`, { as: 'member' });
      report.check(
        'staff-form',
        'a member who cannot send is given neither the link nor the state of the sending',
        !seen.body.includes(new URL(FORM).hostname),
        `status ${seen.status}`,
      );
    } finally {
      for (const id of ids) await db.query(`DELETE FROM "Event" WHERE "id" = $1`, [id]);
    }

    const action = locate(readManifest(), 'intra.markSentToStaff');
    const hash = String(
      (await db.query(`SELECT "contentHash" FROM "IntraRequest" WHERE "eventId" = $1`, [source]))
        .rows[0]?.contentHash,
    );
    const call = (as: 'member' | 'proposer' | 'staff' | 'validator', args: unknown[]) =>
      callAction(platform, as, action.id, action.page, args);
    const forged: [string, () => Promise<{ status: number }>][] = [
      ['said by a member', () => call('member', [source, hash, null])],
      ['said by somebody who only proposes', () => call('proposer', [source, hash, null])],
      ['said by the staff', () => call('staff', [source, hash, null])],
      ['a version that is not a hash', () => call('validator', [source, "' OR '1'='1", null])],
      ['a version that is not text', () => call('validator', [source, { hash }, null])],
      [
        'an event that is not an identifier',
        () => call('validator', ['x'.repeat(5000), hash, null]),
      ],
      ['a date that is not an instant', () => call('validator', [source, hash, 'tomorrow'])],
      ['a date that is an object', () => call('validator', [source, hash, { gt: 0 }])],
    ];
    for (const [name, play] of forged) {
      const before = await snapshot(db);
      const { status } = await play();
      const changed = changedTables(before, await snapshot(db));
      report.check(
        'staff-form',
        `forged: "it is sent", ${name}, is refused and changes nothing`,
        status >= 400 && changed.length === 0,
        `status ${status}${changed.length ? `, changed ${changed.join(', ')}` : ''}`,
      );
    }

    const before = await snapshot(db);
    const control = await call('validator', [source, hash, null]);
    report.check(
      'staff-form',
      'with what the page sends, somebody who validates is believed (the refusals above mean something)',
      control.status < 400 && changedTables(before, await snapshot(db)).includes('IntraRequest'),
      `status ${control.status}`,
    );
    await db.query(
      `UPDATE "IntraRequest" SET "status" = 'PENDING', "publishedContent" = NULL, "publishedAt" = NULL, "answeredAt" = NULL, "answeredByLogin" = NULL, "answeredById" = NULL WHERE "eventId" = $1`,
      [source],
    );
  });
}
