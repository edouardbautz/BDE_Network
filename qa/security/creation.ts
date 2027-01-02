import { randomBytes } from 'node:crypto';
import { callAction, contextOf, locate, readManifest } from '../access/actions-run';
import { eventForm } from '../access/actions';
import { changedTables, snapshot, withDatabase, type Platform } from '../access/http';
import { FIXTURES } from '../dataset';
import type { PersonaKey } from '../personas';
import { Report, isNotFoundPage, send } from './core';

/**
 * What can be tried through the form of a new event and through what an account keeps for itself:
 *
 *  - **the steps**: they are a way of asking, never a rule. Somebody who proposes does not publish, and nobody proposes or publishes an event
 *    whose answers for the staff were left "for later", whatever the request says;
 *  - **a copy**: naming an event one may not read gives nothing of it, on the page or in the history, and a copy gives no more rights than a
 *    new event;
 *  - **fields the form does not have** (an author, an identifier, a date of validation): never read;
 *  - **the choices of a person** and **the export of their data**: theirs alone, whatever is added to the request.
 */

const NO_ANSWER = {
  'staff-organizer': '',
  'staff-audience': '',
  'staff-max-people': '',
  'staff-waiting-list': '',
  'staff-kind': '',
  'staff-unsubscribe-hours': '',
  'staff-keywords': '',
};

export async function checkCreation(platform: Platform, report: Report): Promise<void> {
  const area = 'creation';
  const manifest = readManifest();
  const create = locate(manifest, 'events.createEvent');
  const update = locate(manifest, 'events.updateEvent');
  const setStatus = locate(manifest, 'events.setEventStatus');
  const tag = `new${randomBytes(3).toString('hex')}`;

  if (isNotFoundPage(await send(platform, '/en/events', { as: 'member' }))) {
    const page = await send(platform, '/en/events/new', { as: 'validator' });
    report.check(
      area,
      'with the module off there is no form',
      isNotFoundPage(page),
      `${page.status}`,
    );
    return;
  }
  const onIntra = !isNotFoundPage(await send(platform, '/en/events/intra', { as: 'staff' }));

  await withDatabase(platform, async (db) => {
    const one = async (sql: string, values: unknown[]) =>
      ((await db.query(sql, values)).rows[0] ?? {}) as Record<string, unknown>;
    const createAs = (who: PersonaKey, fields: Record<string, string>) =>
      callAction(platform, who, create.id, create.page, [{}, eventForm(fields)]);

    // --- what must write nothing ------------------------------------------------------------------------------------
    const refused: [string, () => Promise<{ status: number }>][] = [
      [
        'somebody who proposes publishes a new event',
        () => createAs('proposer', { status: 'CONFIRMED' }),
      ],
      [
        'somebody who proposes publishes a copy',
        () =>
          createAs('proposer', { status: 'CONFIRMED', duplicatedFrom: FIXTURES.events.confirmed }),
      ],
      [
        'somebody who proposes publishes with the staff’s form left for later',
        () => createAs('proposer', { ...NO_ANSWER, status: 'CONFIRMED', staffLater: '1' }),
      ],
      [
        'somebody who proposes publishes their draft from the edit form',
        () =>
          callAction(platform, 'proposer', update.id, update.page, [
            FIXTURES.events.ownDraft,
            {},
            eventForm({ status: 'CONFIRMED' }),
          ]),
      ],
      ['a status that does not exist', () => createAs('validator', { status: 'PUBLISHED' })],
      [
        'the first step alone, with nothing of the others',
        () => createAs('validator', { status: 'CONFIRMED', location: '', description: '' }),
      ],
      ...(onIntra
        ? ([
            [
              'a validator publishes with the staff’s form left for later',
              () => createAs('validator', { ...NO_ANSWER, status: 'CONFIRMED', staffLater: '1' }),
            ],
            [
              'a proposal with the staff’s form left for later',
              () => createAs('proposer', { ...NO_ANSWER, status: 'PROPOSED', staffLater: '1' }),
            ],
            [
              'a draft without the answers for the staff that does not say so',
              () => createAs('proposer', { ...NO_ANSWER, status: 'DRAFT' }),
            ],
            [
              'the edit form with the staff’s form left for later',
              () =>
                callAction(platform, 'proposer', update.id, update.page, [
                  FIXTURES.events.ownDraft,
                  {},
                  eventForm({ ...NO_ANSWER, status: 'DRAFT', staffLater: '1' }),
                ]),
            ],
          ] satisfies [string, () => Promise<{ status: number }>][])
        : []),
    ];
    for (const [name, play] of refused) {
      const before = await snapshot(db);
      const call = await play();
      const changed = changedTables(before, await snapshot(db));
      report.check(
        area,
        `${name}: nothing is written`,
        changed.length === 0,
        `status ${call.status}${changed.length ? `, changed ${changed.join(', ')}` : ''}`,
      );
    }

    // --- fields the form does not have ------------------------------------------------------------------------------
    const forgedTitle = `${tag} forged`;
    await createAs('proposer', {
      title: forgedTitle,
      status: 'PROPOSED',
      id: `${tag}-chosen`,
      authorLogin: 'qa-owner',
      authorId: 'qa-persona-owner',
      seriesId: FIXTURES.events.series,
      confirmationNotifiedAt: '2020-01-01T00:00:00Z',
      refusalComment: 'x',
    });
    const forged = await one(
      `SELECT "id", "authorLogin", "seriesId", "confirmationNotifiedAt", "refusalComment", "status" FROM "Event" WHERE "title" = $1`,
      [forgedTitle],
    );
    report.check(
      area,
      'an author, an identifier or a date of validation added to the request is not read (and the event itself is created)',
      forged.authorLogin === 'qa-proposer' &&
        forged.status === 'PROPOSED' &&
        forged.id !== `${tag}-chosen` &&
        forged.seriesId !== FIXTURES.events.series &&
        forged.confirmationNotifiedAt === null &&
        forged.refusalComment === null,
      JSON.stringify(forged),
    );

    // --- a draft that waits for the intra, then somebody publishes it -------------------------------------------------
    if (onIntra) {
      const laterTitle = `${tag} later`;
      await createAs('proposer', {
        ...NO_ANSWER,
        title: laterTitle,
        status: 'DRAFT',
        staffLater: '1',
      });
      const later = await one(`SELECT "id", "formAnswers" FROM "Event" WHERE "title" = $1`, [
        laterTitle,
      ]);
      report.check(
        area,
        'a draft may leave the staff’s form for later (the refusals above mean something)',
        typeof later.id === 'string' && later.formAnswers === null,
        JSON.stringify(later),
      );
      const publishLater = async (name: string) => {
        const { eventVersions } = await contextOf(db);
        await callAction(platform, 'validator', setStatus.id, setStatus.page, [
          later.id,
          'CONFIRMED',
          undefined,
          undefined,
          'event',
          eventVersions[String(later.id)],
        ]);
        const { status } = await one(`SELECT "status" FROM "Event" WHERE "id" = $1`, [later.id]);
        report.check(
          area,
          `${name} is not published without them`,
          status !== 'CONFIRMED',
          `${status}`,
        );
      };
      await publishLater('that draft');
      await callAction(platform, 'proposer', setStatus.id, setStatus.page, [later.id, 'PROPOSED']);
      await publishLater('its proposal');
    }

    // --- a copy of what one may not read ------------------------------------------------------------------------------
    for (const [name, hidden] of [
      ['a draft of somebody else', FIXTURES.events.draft],
      ['the proposal of somebody else', FIXTURES.events.proposed],
    ] as const) {
      const { title } = await one(`SELECT "title" FROM "Event" WHERE "id" = $1`, [hidden]);
      const page = await send(platform, `/en/events/new?from=${hidden}`, { as: 'proposer' });
      report.check(
        area,
        `the form opened on ${name} does not exist and does not say its title`,
        isNotFoundPage(page) && !page.body.includes(String(title)),
        `${page.status}`,
      );
      const copyTitle = `${tag} copy of ${hidden}`;
      await createAs('proposer', { title: copyTitle, duplicatedFrom: hidden });
      const entry = await one(
        `SELECT "metadata"::text AS "metadata" FROM "AuditLog" WHERE "targetLabel" = $1 AND "action" = 'event.create'`,
        [copyTitle],
      );
      report.check(
        area,
        `the history of a copy says nothing of ${name}`,
        typeof entry.metadata === 'string' &&
          !entry.metadata.includes(hidden) &&
          !entry.metadata.includes(String(title)),
        String(entry.metadata),
      );
    }

    // --- the choices of a person ----------------------------------------------------------------------------------------
    const view = locate(manifest, 'new.saveEventFormView');
    const hide = locate(manifest, 'dashboard.hideHomeSteps');
    const others = `SELECT count(*)::int AS "n" FROM "User" WHERE "login" <> 'qa-proposer' AND ("eventFormShowAll" OR "homeStepsHidden")`;
    const own = `SELECT "eventFormShowAll", "homeStepsHidden", "status", "roleId" FROM "User" WHERE "login" = 'qa-proposer'`;
    const countBefore = (await one(others, [])).n;
    const ownBefore = await one(own, []);
    for (const crafted of [
      [true, 'qa-persona-owner'],
      [{ set: true }],
      ['true'],
      [{ status: 'OWNER' }],
    ])
      await callAction(platform, 'proposer', view.id, view.page, crafted);
    await callAction(platform, 'proposer', hide.id, hide.page, [
      'qa-persona-owner',
      { id: 'qa-persona-owner' },
    ]);
    const ownAfter = await one(own, []);
    report.check(
      area,
      'a choice of display is written on the account of who asks, and on no other',
      (await one(others, [])).n === countBefore &&
        ownAfter.eventFormShowAll === true &&
        ownAfter.homeStepsHidden === true &&
        ownAfter.status === ownBefore.status &&
        ownAfter.roleId === ownBefore.roleId,
      JSON.stringify(ownAfter),
    );

    // --- the export of one's own data -----------------------------------------------------------------------------------
    const emails = (
      await db.query(
        `SELECT "email" FROM "User" WHERE "login" <> 'qa-member' AND "email" IS NOT NULL`,
      )
    ).rows.map((row) => String((row as { email: unknown }).email));
    const { calendarToken } = await one(
      `SELECT "calendarToken" FROM "User" WHERE "login" = 'qa-member'`,
      [],
    );
    for (const query of [
      '',
      '?id=qa-persona-owner&userId=qa-persona-owner&login=qa-owner',
      '?user[id][not]=x&where={}',
    ]) {
      const answer = await send(platform, `/api/me/export${query}`, {
        as: 'member',
        headers: { 'x-user-id': 'qa-persona-owner', 'x-login': 'qa-owner' },
      });
      const login = answer.status === 200 ? JSON.parse(answer.body).user?.login : null;
      const leaked = emails.filter((email) => answer.body.includes(email));
      report.check(
        area,
        `the export${query ? ` asked with ${query}` : ''} is the caller’s: no address of anybody else, no calendar link`,
        login === 'qa-member' &&
          leaked.length === 0 &&
          !(typeof calendarToken === 'string' && answer.body.includes(calendarToken)),
        `status ${answer.status}, login ${login}, ${leaked.length} other addresses`,
      );
    }
  });
}
