// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NOTIFICATION_EVENTS } from '@/config/names';
import { notificationsConfig } from '@/test/notifications';
import type { NotificationMessage } from './types';

/**
 * The pictures of every message that leaves the platform, on a platform **that answers itself but that nobody outside can reach** (a
 * school's network, this computer): Discord, Slack and a webmail fetch a picture from their own servers, so an address of the platform
 * is a broken picture there. A message carries its picture, or has none.
 */

const mocks = vi.hoisted(() => ({ notify: vi.fn(), address: '' }));

vi.mock('.', () => ({ notify: mocks.notify }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findMany: async () => [], findUnique: async () => null },
    notificationStyle: { findUnique: async () => null },
  },
}));
vi.mock('@/lib/events/intra-audience', () => ({
  staffAudience: async () => ({ emails: [], discordIds: [], slackIds: [] }),
}));
vi.mock('@/config', () => ({
  getConfig: () => ({
    bde: {
      name: 'BDE Nice',
      defaultLocale: 'fr',
      timezone: 'Europe/Paris',
      accentColor: '#2F5BEA',
      logoPath: '/logo.svg',
    },
    notifications: notificationsConfig({ eventProposed: ['discord', 'slack', 'email'] }),
  }),
}));
vi.mock('@/lib/public-address', () => ({ registeredAddress: () => mocks.address }));
vi.mock('@/lib/settings/runtime', () => ({ setting: () => 'https://hook.example/x' }));
vi.mock('./templates/store', () => ({ loadMentions: async () => ({ rows: [], directory: {} }) }));

const { sendTemplateTest } = await import('./templates/test-send');
const { channelsOfType } = await import('./templates/catalog');
const { buildTestMessage } = await import('./test-message');
const { withRichMessage } = await import('./rich');

/** Every address of a picture in a message, wherever its channel puts one. */
function picturesOf(message: NotificationMessage): string[] {
  const found: string[] = [];
  const walk = (value: unknown, key = ''): void => {
    if (typeof value === 'string') {
      if (/^(icon_url|avatarUrl|avatar_url|image_url)$/.test(key)) found.push(value);
    } else if (value && typeof value === 'object' && !Buffer.isBuffer(value)) {
      if (key === 'thumbnail' || key === 'image') found.push((value as { url: string }).url);
      for (const [name, inner] of Object.entries(value)) walk(inner, name);
    }
  };
  walk(message.discord);
  walk(message.slack);
  for (const [, src] of (message.email?.html ?? '').matchAll(/<img[^>]* src="([^"]*)"/g)) {
    found.push(src!);
  }
  return found;
}

/** What each picture of the message is: carried by it, or on the public site of 42 (the photo of a member). */
function expectShown(message: NotificationMessage) {
  for (const address of picturesOf(message)) {
    if (address.startsWith('attachment://')) {
      expect(message.discord?.files?.map((file) => file.filename)).toContain(address.slice(13));
    } else if (address.startsWith('cid:')) {
      expect(message.email?.logo?.bytes.length).toBeGreaterThan(100);
    } else {
      expect(new URL(address).hostname).toMatch(/\.intra\.42\.fr$/);
    }
  }
}

const cases = NOTIFICATION_EVENTS.flatMap((type) =>
  channelsOfType(type).map((channel) => [type, channel] as const),
);

describe.each(['http://localhost:3000', 'https://bde.school.example'])(
  'a platform at %s that answers here only',
  (address) => {
    beforeEach(() => {
      vi.clearAllMocks();
      globalThis.templateTestClock = undefined;
      mocks.address = address;
      // the platform reaches itself, as in a school: that says nothing about the others
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(null, { headers: { 'content-type': 'image/png' } })),
      );
    });

    it.each(cases)('the test of %s on %s holds no address of its own', async (type, channel) => {
      const outcome = await sendTemplateTest({
        type,
        channel,
        drafts: {},
        withMentions: false,
        login: 'paula',
        to: 'paula@example.fr',
      });
      expect(outcome).toEqual({ ok: true });
      expectShown(mocks.notify.mock.calls[0]![1]);
    });

    it.each(['discord', 'slack', 'email'] as const)(
      'nor does the message that links %s',
      async (channel) => {
        const message = await buildTestMessage(channel, {
          name: 'BDE Nice',
          locale: 'fr',
          timeZone: 'Europe/Paris',
          accent: '#2F5BEA',
          appUrl: address,
          installed: true,
        });
        expectShown(message);
      },
    );

    it('nor does a real notification, whose card and mail have the logo all the same', async () => {
      const message = await withRichMessage(
        'eventProposed',
        { subject: 's', body: 'b' },
        {
          discord: () => ({ title: 'Soirée' }),
          slack: (brand) => ({ fallback: brand.logoUrl ?? '', color: '#000000', blocks: [] }),
          email: (brand) => ({ html: `<img src="${brand.logoUrl}">`, text: '' }),
        },
      );
      expectShown(message);
      expect(message.slack?.fallback).toBe('');
      expect(picturesOf(message)).toEqual([
        'attachment://logo.png',
        'attachment://logo.png',
        'cid:bde-logo',
      ]);
    });
  },
);
