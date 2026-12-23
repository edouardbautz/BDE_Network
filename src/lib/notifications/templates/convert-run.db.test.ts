// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { notificationsConfig } from '@/test/notifications';
import { checkInvariants } from '../../../../qa/invariants';
import { ADMIN_URL, createMigratedDatabase, type TestDatabase } from '../../../../qa/test-database';
import { ITEMS } from './catalog';

/**
 * The conversion of the templates a BDE wrote before the notifications had a style, on a real PostgreSQL: the migration asks for it only
 * where there is something to convert, the start that follows does it once, in one transaction, with its history and its audit entry, and
 * what is sent afterwards is what was sent before.
 */

vi.mock('@/config', () => ({
  getConfig: () => ({
    bde: {
      name: 'BDE Nice',
      defaultLocale: 'fr',
      timezone: 'Europe/Paris',
      accentColor: '#2f5bea',
    },
    notifications: notificationsConfig({
      ...Object.fromEntries(Object.keys(ITEMS).map((type) => [type, 'none'])),
      eventReminder: ['discord', 'email'],
      eventProposed: ['discord'],
      memberPending: ['discord'],
    }),
  }),
}));

const MIGRATION = readdirSync(join(process.cwd(), 'prisma', 'migrations')).find((name) =>
  name.endsWith('_notification_style'),
)!;

describe.skipIf(!ADMIN_URL)('the conversion of the templates', () => {
  let database: TestDatabase;
  let run: typeof import('./convert-run');
  let resolve: typeof import('./resolve');
  let prismaClient: typeof import('@/lib/prisma').prisma;

  beforeAll(async () => {
    database = await createMigratedDatabase();
    process.env.DATABASE_URL = database.url;
    delete (globalThis as { prismaClient?: unknown }).prismaClient;
    vi.resetModules();
    ({ prisma: prismaClient } = await import('@/lib/prisma'));
    run = await import('./convert-run');
    resolve = await import('./resolve');
  });

  afterAll(async () => {
    await prismaClient?.$disconnect();
    await database?.drop();
  });

  const query = async (sql: string, values: unknown[] = []) =>
    (await database.client.query(sql, values)).rows;

  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    await query(
      'TRUNCATE "NotificationStyle", "NotificationStyleVersion", "NotificationTemplate", "NotificationTemplateVersion", "NotificationMention", "AuditLog"',
    );
  });

  const template = async (type: string, scope: string, content: unknown) => {
    await query(
      `INSERT INTO "NotificationTemplate" (id, type, scope, content, version, "basedOnRevision", "updatedAt", "updatedByLogin")
       VALUES ($1, $2, $3, $4, 1, 1, now(), 'paula')`,
      [`${type}-${scope}`, type, scope, JSON.stringify(content)],
    );
    await query(
      `INSERT INTO "NotificationTemplateVersion" (id, type, scope, version, content, "basedOnRevision", action, "authorLogin")
       VALUES ($1, $2, $3, 1, $4, 1, 'save', 'paula')`,
      [`${type}-${scope}-1`, type, scope, JSON.stringify(content)],
    );
  };
  /** The two last statements of the migration: what asks for the conversion. */
  const ask = async () => {
    const sql = readFileSync(
      join(process.cwd(), 'prisma', 'migrations', MIGRATION, 'migration.sql'),
      'utf8',
    );
    await database.client.query(sql.slice(sql.indexOf('INSERT INTO "NotificationStyle"')));
  };
  const look = { color: '#e4572e', emoji: '🌴', footer: 'Le BDE de Nice' };

  it('is not asked for on a platform that customised nothing, which keeps no row at all', async () => {
    await ask();
    await run.convertTemplatesOnce();
    expect(await query('SELECT * FROM "NotificationStyle"')).toEqual([]);
    expect(await query('SELECT * FROM "NotificationStyleVersion"')).toEqual([]);
    expect(await query('SELECT * FROM "AuditLog"')).toEqual([]);
  });

  it('makes a style of what was repeated, keeps the history, says what it did, and is done once', async () => {
    await template('eventReminder', 'all', { ...look, title: 'Demain : {title}' });
    await template('eventProposed', 'discord', look);
    await template('memberPending', 'all', look);
    await ask();
    const before = await Promise.all(
      (['eventReminder', 'eventProposed', 'memberPending'] as const).map(async (type) =>
        (await resolve.templatesFor(type)).context('discord'),
      ),
    );

    await run.convertTemplatesOnce();

    const [style] = await query('SELECT * FROM "NotificationStyle"');
    expect(style).toMatchObject({
      content: { color: '#e4572e', emoji: '🌴', signature: 'Le BDE de Nice' },
      version: 2,
      conversion: { status: 'done', styleTypes: 3, kept: ['eventReminder'] },
    });
    expect(await query('SELECT type, scope, content, version FROM "NotificationTemplate"')).toEqual(
      [{ type: 'eventReminder', scope: 'all', content: { title: 'Demain : {title}' }, version: 2 }],
    );
    // the old template is still in the history, the new state over it
    expect(
      await query(
        `SELECT version, action, content FROM "NotificationTemplateVersion" WHERE type = 'eventProposed' ORDER BY version`,
      ),
    ).toEqual([
      { version: 1, action: 'save', content: look },
      { version: 2, action: 'convert', content: null },
    ]);
    expect(await query('SELECT "actorLogin", action FROM "AuditLog"')).toEqual([
      { actorLogin: 'system', action: 'notification_style.convert' },
    ]);
    const after = await Promise.all(
      (['eventReminder', 'eventProposed', 'memberPending'] as const).map(async (type) =>
        (await resolve.templatesFor(type)).context('discord'),
      ),
    );
    expect(after).toEqual(before);
    expect(await checkInvariants(database.client)).toEqual([]);

    await run.convertTemplatesOnce();
    expect(await query('SELECT count(*)::int AS n FROM "AuditLog"')).toEqual([{ n: 1 }]);
  });

  it('is done by one start when two happen at once', async () => {
    await template('eventReminder', 'all', look);
    await template('eventProposed', 'all', look);
    await template('memberPending', 'all', look);
    await ask();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await Promise.all([run.convertTemplatesOnce(), run.convertTemplatesOnce()]);
    expect(await query('SELECT version FROM "NotificationStyle"')).toEqual([{ version: 2 }]);
    expect(await query('SELECT count(*)::int AS n FROM "AuditLog"')).toEqual([{ n: 1 }]);
  });

  it('leaves alone the style somebody chose after a conversion that failed', async () => {
    await template('eventReminder', 'all', look);
    await template('eventProposed', 'all', look);
    await template('memberPending', 'all', look);
    await ask();
    await query(`UPDATE "NotificationStyle" SET content = '{"tone":"fun"}'`);
    await run.convertTemplatesOnce();
    expect(await query('SELECT content, version FROM "NotificationStyle"')).toEqual([
      { content: { tone: 'fun' }, version: 1 },
    ]);
    expect(await query('SELECT count(*)::int AS n FROM "NotificationTemplate"')).toEqual([
      { n: 3 },
    ]);
    expect(await query(`SELECT conversion->>'status' AS status FROM "NotificationStyle"`)).toEqual([
      { status: 'done' },
    ]);
  });

  it('writes nothing and is asked for again when it fails', async () => {
    await template('eventReminder', 'all', look);
    await template('eventProposed', 'all', look);
    await template('memberPending', 'all', look);
    await ask();
    // somebody else's row takes the version the conversion is about to write
    await query(
      `INSERT INTO "NotificationStyleVersion" (id, version, content, action, "authorLogin") VALUES ('taken', 2, '{}', 'save', 'x')`,
    );
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(run.convertTemplatesOnce()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledOnce();
    expect(await query('SELECT conversion FROM "NotificationStyle"')).toEqual([
      { conversion: { status: 'pending' } },
    ]);
    expect(await query('SELECT count(*)::int AS n FROM "NotificationTemplate"')).toEqual([
      { n: 3 },
    ]);
    expect(await query('SELECT * FROM "AuditLog"')).toEqual([]);
  });

  it('the database refuses a second style, and an action it does not know', async () => {
    await expect(
      query(
        `INSERT INTO "NotificationStyle" (id, content, version, "updatedAt", "updatedByLogin") VALUES ('other', '{}', 1, now(), 'x')`,
      ),
    ).rejects.toThrow(/NotificationStyle_one_row/);
    await expect(
      query(
        `INSERT INTO "NotificationStyleVersion" (id, version, content, action, "authorLogin") VALUES ('v', 1, '{}', 'delete', 'x')`,
      ),
    ).rejects.toThrow(/NotificationStyleVersion_action_known/);
  });
});
