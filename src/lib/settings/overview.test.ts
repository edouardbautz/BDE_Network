import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTranslator } from 'next-intl';
import fr from '../../../messages/fr.json';
import { bdeConfigSchema } from '@/config/schema';
import type { BackupOverview } from '@/lib/backups/list';

/** What each line of the settings says today, in the words of the French catalog. */

const mocks = vi.hoisted(() => ({
  config: {} as unknown,
  settings: {} as Record<string, string>,
  address: null as string | null,
}));

vi.mock('@/config', () => ({ getConfig: () => mocks.config }));
vi.mock('./runtime', () => ({ setting: (key: string) => mocks.settings[key] }));
vi.mock('@/lib/public-address', () => ({ registeredAddress: () => mocks.address }));
vi.mock('@/lib/prisma', () => ({
  prisma: { user: { findMany: async () => [{ login: 'alice', fullName: 'Alice Martin' }] } },
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async (namespace: string) =>
    createTranslator({ locale: 'fr', messages: fr, namespace: namespace as never }),
}));

const { settingsStates } = await import('./overview');

const config = (patch: Record<string, unknown> = {}) =>
  bdeConfigSchema.parse({
    bde: {
      name: 'BDE Nice',
      campus: 'Nice',
      timezone: 'Europe/Paris',
      defaultLocale: 'fr',
      accentColor: '#0f766e',
      logoPath: '/logo.svg',
    },
    auth: { allowedCampuses: ['Nice'], owners: ['alice', 'bob'] },
    modules: { enabled: ['events'] },
    events: {
      reminderHour: 18,
      categories: [
        { key: 'soiree', label: 'Soirée', color: '#db2777' },
        { key: 'sport', label: 'Sport', color: '#16a34a' },
      ],
    },
    notifications: {
      memberPending: [],
      memberApproved: [],
      memberRemoved: [],
      eventConfirmed: ['discord'],
      eventReminder: ['discord', 'slack'],
    },
    ...patch,
  });

const healthy = {
  last: { at: new Date('2026-12-24T02:00:00Z') },
  lastFailure: null,
  stale: false,
  folder: { problem: null },
} as unknown as BackupOverview;

const states = (patch: Partial<Parameters<typeof settingsStates>[0]> = {}) =>
  settingsStates({ locale: 'fr', backups: healthy, rejected: false, version: '1.6.1', ...patch });

beforeEach(() => {
  mocks.config = config();
  mocks.settings = {};
  mocks.address = 'https://bde.exemple.fr';
});

describe('what the settings say on the list', () => {
  it('is what is set today, in a few words', async () => {
    mocks.settings = {
      DISCORD_WEBHOOK_URL: 'https://discord.com/api/webhooks/1/secret',
      SMTP_HOST: 'smtp.exemple.fr',
    };
    const all = await states();
    expect(
      Object.fromEntries(Object.entries(all).map(([id, state]) => [id, state.detail])),
    ).toEqual({
      identity: 'BDE Nice',
      events: '2 catégories · rappel la veille à 18 h',
      notifications: 'Discord et e-mail · 2 notifications actives',
      // an owner who never signed in has no name yet: their login
      owners: 'Alice Martin, bob',
      campuses: 'Nice',
      history: 'Qui a fait quoi, et quand',
      backups: 'La dernière : 24 décembre 2026 à 03:00, vérifiée',
      connection: 'bde.exemple.fr',
      features: 'Version 1.6.1',
    });
    // an address that posts in a room is never written on a page
    expect(JSON.stringify(all)).not.toContain('secret');
  });

  it('says it when nothing is set', async () => {
    mocks.config = config({ modules: { enabled: [] }, events: undefined });
    mocks.address = null;
    const all = await states({ version: null, backups: { ...healthy, last: null } });
    expect(all.events.detail).toBe('Désactivés');
    expect(all.notifications.detail).toBe("Personne ne reçoit de message pour l'instant");
    expect(all.connection.detail).toBe('Aucune adresse enregistrée');
    expect(all.backups).toEqual({ detail: 'La première est faite cette nuit à 3 h' });
  });

  it.each([
    ['two days without a backup', { stale: true }],
    ['a failure', { lastFailure: { code: 'dump' } }],
    ['a folder that cannot be used', { folder: { problem: 'missing' } }],
  ])('asks to look at the backups after %s', async (_label, patch) => {
    const all = await states({ backups: { ...healthy, ...patch } as unknown as BackupOverview });
    expect(all.backups.health).toBe('attention');
  });

  it('says the backups are in order only when one was made and nothing is wrong', async () => {
    expect((await states()).backups.health).toBe('ok');
  });

  it('asks to look at the sign-in while 42 refuses the application', async () => {
    expect((await states()).connection.health).toBeUndefined();
    expect((await states({ rejected: true })).connection.health).toBe('attention');
  });
});
