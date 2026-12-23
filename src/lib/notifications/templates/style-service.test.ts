// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NOTIFICATION_EVENTS } from '@/config/schema';
import { createFakeTemplatesDb } from '@/test/fake-templates-db';
import { notificationsConfig } from '@/test/notifications';

/** The style of the BDE and what the page of the notifications is told of it, on the in-memory database (PostgreSQL: `service.db.test.ts`). */

const fake = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof createFakeTemplatesDb>,
  settings: {} as Record<string, string>,
}));
vi.mock('@/lib/prisma', () => ({
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.db.prisma, key) }),
}));
vi.mock('@/lib/settings/runtime', async (original) => ({
  ...(await original<object>()),
  setting: (key: string) => fake.settings[key],
}));
vi.mock('@/config', () => ({
  getConfig: () => ({
    bde: {
      name: 'BDE Nice',
      defaultLocale: 'fr',
      timezone: 'Europe/Paris',
      accentColor: '#2f5bea',
    },
    modules: { enabled: ['events'] },
    notifications: notificationsConfig({
      ...Object.fromEntries(NOTIFICATION_EVENTS.map((event) => [event, 'none'])),
      eventReminder: ['discord'],
    }),
  }),
}));

const { acknowledgeConversion, saveStyle } = await import('./style-service');
const { loadHomeData } = await import('./home-data');
const paula = { login: 'paula', id: 'u-paula' };

beforeEach(() => {
  fake.db = createFakeTemplatesDb();
  fake.settings = {};
});

describe('saving the style', () => {
  it('writes it with its history and an audit entry that names what changed, not what it says', async () => {
    expect(
      await saveStyle(
        { content: { tone: 'fun', signature: 'Le bureau' }, expectedVersion: 0 },
        paula,
      ),
    ).toEqual({ ok: true, version: 1, changed: true });
    expect(fake.db.styles).toMatchObject([
      { version: 1, content: { tone: 'fun' }, updatedByLogin: 'paula' },
    ]);
    expect(fake.db.styleVersions).toMatchObject([
      { version: 1, action: 'save', authorLogin: 'paula' },
    ]);
    expect(fake.db.audit).toMatchObject([
      {
        action: 'notification_style.update',
        metadata: { version: 1, changed: ['tone', 'signature'] },
      },
    ]);
    expect(JSON.stringify(fake.db.audit)).not.toContain('Le bureau');
  });

  it('writes nothing for the same style, whatever the order of what it says', async () => {
    await saveStyle({ content: { tone: 'fun', emoji: 'none' }, expectedVersion: 0 }, paula);
    expect(
      await saveStyle({ content: { emoji: 'none', tone: 'fun' }, expectedVersion: 1 }, paula),
    ).toEqual({ ok: true, version: 1, changed: false });
    expect(fake.db.styleVersions).toHaveLength(1);
  });

  it('refuses what is not a style, and a save over a version that was not seen', async () => {
    expect(
      await saveStyle({ content: { tone: 'angry' }, expectedVersion: 0 }, paula),
    ).toMatchObject({ ok: false, code: 'invalid' });
    await saveStyle({ content: { tone: 'fun' }, expectedVersion: 0 }, { login: 'sam' });
    expect(fake.db.styles[0]!.updatedById).toBeNull();
    expect(await saveStyle({ content: { tone: 'sober' }, expectedVersion: 0 }, paula)).toEqual({
      ok: false,
      code: 'conflict',
    });
    expect(fake.db.styles[0]!.content).toEqual({ tone: 'fun' });
  });
});

describe('what the page is told', () => {
  const report = {
    style: { tone: 'fun' },
    styleTypes: 3,
    merged: ['eventReminder'],
    own: [],
    kept: [],
  };

  it('holds the style, where each goes, which channels are linked and what was changed, and no address', async () => {
    fake.settings = { DISCORD_WEBHOOK_URL: 'https://discord.com/api/webhooks/1/secret' };
    fake.db.seed({
      styles: [{ id: 'bde', version: 4, content: { tone: 'fun' }, conversion: null }],
      templates: [
        { type: 'eventReminder', scope: 'discord', content: { above: '{@here}' } },
        { type: 'eventReminder', scope: 'all', content: { above: '{@owners}' } },
        { type: 'memberPending', scope: 'email', content: { title: 'x' } },
      ],
    });
    const data = await loadHomeData();
    expect(data).toMatchObject({
      style: { tone: 'fun' },
      styleVersion: 4,
      configured: { discord: true, slack: false, email: false },
      // the message for every channel is the one that is told
      changed: { eventReminder: { above: '{@owners}' }, memberPending: {} },
      conversion: null,
      bde: { name: 'BDE Nice', locale: 'fr' },
    });
    expect(data.matrix.eventReminder).toEqual(['discord']);
    expect(JSON.stringify(data)).not.toContain('secret');
  });

  it('needs the three parts of a mail server to call the e-mail linked', async () => {
    fake.settings = { SMTP_HOST: 'smtp.example.org', SMTP_PORT: '587' };
    expect((await loadHomeData()).configured.email).toBe(false);
    fake.settings.SMTP_FROM = 'bde@example.org';
    expect((await loadHomeData()).configured.email).toBe(true);
    expect(await loadHomeData()).toMatchObject({ style: {}, styleVersion: 0 });
  });

  it('says what became of the earlier templates until somebody has read it, and nothing of a conversion that found nothing', async () => {
    const seed = (conversion: object) =>
      fake.db.seed({ styles: [{ id: 'bde', version: 1, content: {}, conversion }] });
    seed({ status: 'pending' });
    expect((await loadHomeData()).conversion).toBeNull();
    expect(await acknowledgeConversion()).toEqual({ ok: false, code: 'notFound' });

    seed({ status: 'done', at: 'x', ...report, style: {}, merged: [] });
    expect((await loadHomeData()).conversion).toBeNull();

    seed({ status: 'done', at: 'x', ...report });
    expect((await loadHomeData()).conversion).toEqual(report);
    expect(await acknowledgeConversion()).toEqual({ ok: true });
    expect(await acknowledgeConversion()).toEqual({ ok: true });
    expect((await loadHomeData()).conversion).toBeNull();
  });
});
