// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeTemplatesDb } from '@/test/fake-templates-db';
import { notificationsConfig } from '@/test/notifications';
import { ITEMS } from './catalog';

/** The conversion on the in-memory database; `convert-run.db.test.ts` holds it on a real PostgreSQL, with the migration that asks for it. */

const fake = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof createFakeTemplatesDb>,
}));
vi.mock('@/lib/prisma', () => ({
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.db.prisma, key) }),
}));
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

const { convertTemplatesOnce } = await import('./convert-run');

const LOOK = { color: '#e4572e', emoji: '🌴', footer: 'Le BDE de Nice' };
const template = (type: string, scope: string, content: object) => ({
  id: `${type}-${scope}`,
  type,
  scope,
  content,
  version: 1,
  basedOnRevision: 1,
  updatedByLogin: 'paula',
});
const history = (rows: Array<ReturnType<typeof template>>) =>
  rows.map((row) => ({ ...row, id: `${row.id}-1`, action: 'save', authorLogin: 'paula' }));
const waiting = (content: object = {}) => [
  { id: 'bde', content, version: 0, conversion: { status: 'pending' } },
];

beforeEach(() => {
  fake.db = createFakeTemplatesDb();
  vi.restoreAllMocks();
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
});

describe('the conversion of the templates', () => {
  it('opens no transaction when nothing asks for it', async () => {
    await convertTemplatesOnce();
    fake.db.seed({ styles: [{ id: 'bde', content: {}, version: 1, conversion: null }] });
    await convertTemplatesOnce();
    expect(fake.db.transactionRuns).toBe(0);
  });

  it('makes a style of what every notification repeats, writes a text said on each channel once, and keeps the history', async () => {
    const rows = [
      template('eventReminder', 'discord', { ...LOOK, title: 'Demain : {title}' }),
      template('eventReminder', 'email', { ...LOOK, title: 'Demain : {title}' }),
      template('eventProposed', 'discord', LOOK),
      template('memberPending', 'all', LOOK),
    ];
    fake.db.seed({ templates: rows, versions: history(rows), styles: waiting() });
    await convertTemplatesOnce();

    expect(fake.db.styles).toMatchObject([{ version: 1, conversion: { status: 'done' } }]);
    expect(fake.db.styles[0]!.content).toMatchObject({ signature: 'Le BDE de Nice' });
    expect(fake.db.styleVersions).toMatchObject([{ version: 1, action: 'convert' }]);
    // what only repeated the style is gone from the templates, and stays in the history
    expect(fake.db.templates.map((row) => row.type)).not.toContain('memberPending');
    const converted = fake.db.versions.filter((row) => row.action === 'convert');
    expect(converted.length).toBeGreaterThan(0);
    expect(converted.every((row) => row.authorLogin === 'system')).toBe(true);
    expect(converted.find((row) => row.type === 'memberPending')).toMatchObject({
      version: 2,
      content: null,
    });
    expect(fake.db.versions.filter((row) => row.action === 'save')).toHaveLength(4);
    expect(fake.db.audit).toMatchObject([{ action: 'notification_style.convert' }]);

    // once: the next start finds it done
    await convertTemplatesOnce();
    expect(fake.db.transactionRuns).toBe(1);
  });

  it('leaves a notification it does not know, and a template that cannot be used, as they are', async () => {
    const rows = [
      template('somethingNewer', 'all', LOOK),
      template('eventReminder', 'all', { title: '{nothing}' }),
    ];
    fake.db.seed({ templates: rows, versions: history(rows), styles: waiting() });
    const before = JSON.stringify(rows.map((row) => row.content));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await convertTemplatesOnce();
    expect(JSON.stringify(fake.db.templates.map((row) => row.content))).toBe(before);
    expect(fake.db.styles[0]!.conversion).toMatchObject({ status: 'done' });
  });

  it('converts nothing over a style that somebody chose since', async () => {
    const rows = [template('memberPending', 'all', LOOK)];
    fake.db.seed({ templates: rows, styles: waiting({ tone: 'fun' }) });
    await convertTemplatesOnce();
    expect(fake.db.styles[0]).toMatchObject({
      content: { tone: 'fun' },
      conversion: { status: 'done', kept: ['memberPending'] },
    });
    expect(fake.db.templates).toHaveLength(1);
    expect(fake.db.versions).toHaveLength(0);
  });

  it('never stops the platform: a failure writes nothing and is tried again at the next start', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const rows = ['eventReminder', 'eventProposed', 'memberPending'].map((type) =>
      template(type, 'all', LOOK),
    );
    fake.db.seed({ templates: rows, styles: waiting() });
    fake.db.failUniqueVersion(1);
    await convertTemplatesOnce();
    expect(error).toHaveBeenCalledOnce();
    expect(fake.db.styles[0]!.conversion).toEqual({ status: 'pending' });
    expect(fake.db.templates).toHaveLength(3);
    expect(fake.db.audit).toHaveLength(0);

    await convertTemplatesOnce();
    expect(fake.db.styles[0]!.conversion).toMatchObject({ status: 'done' });
  });
});

describe('the largest conversion that changes no message', () => {
  it('is given up for a smaller one, then for none, when a message would be drawn otherwise', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.resetModules();
    const real = await vi.importActual<typeof import('./convert')>('./convert');
    vi.doMock('./convert', () => ({
      ...real,
      planConversion: () => ({ plan: { style: {}, contents: new Map() }, report: {} }),
    }));
    const { safePlan } = await import('./convert-run');
    const rows = [template('eventReminder', 'all', { title: 'Le nôtre' })] as never;
    const { plan, report } = await safePlan(rows, { discord: {}, slack: {} } as never, () => [
      'discord',
    ]);
    vi.doUnmock('./convert');
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn.mock.calls[0]![0]).toContain('eventReminder/discord');
    expect(plan.contents.get('eventReminder')).toEqual({ all: { title: 'Le nôtre' } });
    expect(plan.style).toEqual({});
    expect(report.kept).toEqual(['eventReminder']);
  });
});
