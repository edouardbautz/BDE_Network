import type { ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The settings page: owners only, a list that opens one subject at a time, read only while in files. */

const mocks = vi.hoisted(() => {
  class Redirect extends Error {
    constructor(public href: string) {
      super(`REDIRECT:${href}`);
    }
  }
  return {
    Redirect,
    manager: vi.fn(),
    editable: vi.fn(),
    secretsStatus: 'ok' as 'ok' | 'resealed' | 'lost',
    installedAt: new Date('2026-10-01T10:00:00Z') as Date | null,
    panels: vi.fn(),
    credentials: vi.fn(),
    updatesCheck: true,
    backupChannels: [] as string[],
    stale: false,
    duplicates: [] as unknown[],
  };
});

const LINES = vi.hoisted(() => [
  'identity',
  'events',
  'notifications',
  'owners',
  'campuses',
  'history',
  'backups',
  'connection',
  'features',
]);

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string, values?: Record<string, string>) =>
    `${key}${values ? JSON.stringify(values) : ''}`,
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children?: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
  usePathname: () => '/settings',
  redirect: ({ href }: { href: string }) => {
    throw new mocks.Redirect(href);
  },
}));
vi.mock('@/lib/auth/oauth-check', () => ({ checkFortyTwoCredentials: mocks.credentials }));
vi.mock('@/config', () => ({
  getConfig: () => ({
    updates: { check: mocks.updatesCheck },
    bde: { timezone: 'Europe/Paris' },
    notifications: { backupFailed: mocks.backupChannels, backupStale: [] },
  }),
}));
vi.mock('@/lib/backups/list', () => ({
  readOverview: async (dir: string) => ({
    dir,
    backups: [],
    last: null,
    lastFailure: null,
    folder: {},
    stale: mocks.stale,
  }),
}));
vi.mock('@/lib/backups/service', () => ({ backupDir: () => '/auto-backups' }));
vi.mock('@/components/settings/backups-section', () => ({
  // an async Server Component with a client dialog inside: its own test is next to it
  BackupsSection: (props: {
    notice: string | null;
    timeZone: string;
    locale: string;
    told: boolean;
  }) => (
    <div>
      backups, notice: {props.notice ?? 'none'}, {props.timeZone}, {props.locale}, told:{' '}
      {String(props.told)}
    </div>
  ),
}));
vi.mock('@/lib/settings/overview', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/settings/overview')>()),
  // what each line says has its own test
  settingsStates: async () =>
    Object.fromEntries(LINES.map((id) => [id, { detail: `${id} today` }])),
}));
vi.mock('@/components/settings/settings-list', () => ({
  // an async Server Component: its own test is next to it
  SettingsList: ({ states }: { states: object }) => (
    <div>lines: {Object.keys(states).join(' ')}</div>
  ),
}));
vi.mock('@/components/updates/update-banner', () => ({
  // a client component that asks the network: its own test is next to it
  UpdateBanner: ({ enabled }: { enabled: boolean }) => (
    <div>update banner, enabled: {String(enabled)}</div>
  ),
}));
vi.mock('@/components/settings/oauth-rejected-alert', () => ({
  // an async Server Component cannot be rendered inside another by Testing Library: its own test is next to it
  OAuthRejectedAlert: ({ withLink }: { withLink?: boolean }) => (
    <div role="alert">{withLink ? 'rejected, with link' : 'rejected'}</div>
  ),
}));
vi.mock('@/lib/settings/access', () => ({
  getSettingsOwner: mocks.manager,
  isSettingsEditable: mocks.editable,
}));
vi.mock('@/lib/settings/runtime', () => ({
  getRuntimeSettings: () => ({ secretsStatus: mocks.secretsStatus }),
}));
vi.mock('@/lib/settings/view', () => ({
  settingsView: () => ({ name: 'BDE Test', owners: ['alice'] }),
  settingsExtras: async () => ({
    logo: { path: '/logo.svg', custom: false },
    updates: { check: true },
    events: null,
  }),
}));
vi.mock('@/lib/mention-ids/taken', () => ({
  duplicateMentionIds: async () => mocks.duplicates,
}));
vi.mock('@/components/settings/duplicate-ids-alert', () => ({
  // an async Server Component: its own test is next to it
  DuplicateIdsAlert: ({ duplicates }: { duplicates: unknown[] }) => (
    <div>same ids: {duplicates.length}</div>
  ),
}));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    platformSettings: {
      findUnique: async () => (mocks.installedAt ? { installedAt: mocks.installedAt } : null),
    },
  },
}));
vi.mock('@/components/settings/settings-panels', () => ({
  SettingsPanels: (props: {
    sections: string[];
    actorLogin: string;
    view: { name: string };
    extras: unknown;
  }) => {
    mocks.panels(props);
    return (
      <div>
        panels of {props.sections.join(' ')} for {props.actorLogin}
      </div>
    );
  },
}));

const { default: SettingsPage } = await import('./page');

const renderPage = async (
  search: { section?: string | string[]; backup?: string | string[] } = {},
) =>
  render(
    await SettingsPage({
      params: Promise.resolve({ locale: 'fr' }),
      searchParams: Promise.resolve(search),
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.manager.mockResolvedValue({ user: { login: 'alice' } });
  mocks.editable.mockReturnValue(true);
  mocks.credentials.mockResolvedValue('valid');
  mocks.secretsStatus = 'ok';
  mocks.updatesCheck = true;
  mocks.stale = false;
  mocks.backupChannels = [];
  mocks.duplicates = [];
  mocks.installedAt = new Date('2026-10-01T10:00:00Z');
});
afterEach(cleanup);

describe('SettingsPage', () => {
  it('sends away anybody who is not an owner, before reading anything', async () => {
    mocks.manager.mockResolvedValue(null);
    await expect(renderPage()).rejects.toThrow(mocks.Redirect);
    expect(mocks.panels).not.toHaveBeenCalled();
  });

  it('opens on the list, with every line and no form', async () => {
    await renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'title' })).toBeInTheDocument();
    expect(screen.getByText(`lines: ${LINES.join(' ')}`)).toBeInTheDocument();
    expect(mocks.panels).not.toHaveBeenCalled();
    expect(screen.queryByText(/^backups, notice/)).toBeNull();
  });

  it('tells the owner when several accounts gave the same id, and says nothing otherwise', async () => {
    await renderPage();
    expect(screen.queryByText(/same ids/)).toBeNull();
    cleanup();
    mocks.duplicates = [{ platform: 'discord', people: [] }];
    await renderPage();
    expect(screen.getByText('same ids: 1')).toBeInTheDocument();
    expect(screen.getByText('subtitleAttention')).toBeInTheDocument();
  });

  it.each(['identity', 'events', 'owners', 'campuses', 'connection', 'features'])(
    'opens "%s" alone, under its name, with the values of the platform and a way back',
    async (section) => {
      await renderPage({ section });
      expect(
        screen.getByRole('heading', { level: 1, name: `list.lines.${section}` }),
      ).toBeVisible();
      expect(screen.getByRole('link', { name: 'title' })).toHaveAttribute('href', '/settings');
      expect(screen.getByText(`panels of ${section} for alice`)).toBeInTheDocument();
      expect(screen.queryByText(/^lines:/)).toBeNull();
      expect(mocks.panels.mock.calls[0]?.[0].view.name).toBe('BDE Test');
      expect(mocks.panels.mock.calls[0]?.[0].extras).toMatchObject({ updates: { check: true } });
    },
  );

  it.each([['nothing'], [''], ['<script>'], ['constructor'], [['nothing', 'identity']]])(
    'shows the list for a subject that does not exist (%j), and never echoes it',
    async (section) => {
      const { container } = await renderPage({ section });
      expect(screen.getByText(/^lines:/)).toBeInTheDocument();
      expect(container.innerHTML).not.toContain('nothing');
      expect(container.innerHTML).not.toContain('script');
    },
  );

  it('says that everything works only when it does', async () => {
    await renderPage();
    expect(screen.getByText('subtitle')).toBeInTheDocument();
    cleanup();
    mocks.stale = true;
    await renderPage();
    expect(screen.getByText('subtitleAttention')).toBeInTheDocument();
    cleanup();
    mocks.stale = false;
    mocks.credentials.mockResolvedValue('rejected');
    await renderPage();
    expect(screen.getByText('subtitleAttention')).toBeInTheDocument();
  });

  it('shows the notice of a new version, with the setting that turns it off', async () => {
    await renderPage();
    expect(screen.getByText('update banner, enabled: true')).toBeInTheDocument();
    cleanup();
    mocks.updatesCheck = false;
    await renderPage();
    expect(screen.getByText('update banner, enabled: false')).toBeInTheDocument();
  });

  it('shows the backups, in the time zone of the BDE', async () => {
    await renderPage({ section: 'backups' });
    expect(
      screen.getByText('backups, notice: none, Europe/Paris, fr, told: false'),
    ).toBeInTheDocument();
  });

  it.each(['made', 'busy', 'dump'])(
    'says what the backup that was just asked came to (%s)',
    async (backup) => {
      await renderPage({ section: 'backups', backup });
      expect(
        screen.getByText(`backups, notice: ${backup}, Europe/Paris, fr, told: false`),
      ).toBeInTheDocument();
    },
  );

  it.each(['<script>alert(1)</script>', 'nothing', ''])(
    'ignores a notice that is not in the list, and never echoes it (%j)',
    async (backup) => {
      await renderPage({ section: 'backups', backup });
      expect(
        screen.getByText('backups, notice: none, Europe/Paris, fr, told: false'),
      ).toBeInTheDocument();
    },
  );

  it('says since when the settings are in the database', async () => {
    await renderPage();
    expect(screen.getByText(/since/)).toBeInTheDocument();
  });

  it('is read only, and says why, while the settings are still in the files', async () => {
    mocks.editable.mockReturnValue(false);
    await renderPage();
    expect(screen.getByText('readOnly.title')).toBeInTheDocument();
    // no line that would open a form with nothing to write to
    expect(screen.getByText('lines: notifications history backups')).toBeInTheDocument();
    cleanup();
    await renderPage({ section: 'identity' });
    expect(mocks.panels).not.toHaveBeenCalled();
    expect(screen.getByText('readOnly.title')).toBeInTheDocument();
    cleanup();
    // the backups stay: they concern the platform, not the settings that are in the files
    await renderPage({ section: 'backups' });
    expect(screen.getByText(/^backups, notice/)).toBeInTheDocument();
  });

  it.each([
    ['lost', 'secrets.lostTitle'],
    ['resealed', 'secrets.resealedTitle'],
  ] as const)('warns when the secrets were %s at start-up', async (status, title) => {
    mocks.secretsStatus = status;
    await renderPage();
    expect(screen.getByText(title)).toBeInTheDocument();
  });

  it('tells the owner when 42 refuses the application, on the list and on the subject that repairs it', async () => {
    mocks.credentials.mockResolvedValue('rejected');
    await renderPage();
    expect(screen.getByText('rejected, with link')).toBeInTheDocument();
    cleanup();
    await renderPage({ section: 'connection' });
    expect(screen.getByText('rejected')).toBeInTheDocument();
  });

  it.each(['valid', 'unknown'] as const)('says nothing about 42 when it is %s', async (status) => {
    mocks.credentials.mockResolvedValue(status);
    await renderPage();
    expect(screen.queryByText(/^rejected/)).toBeNull();
  });

  it('does not warn when the secrets opened', async () => {
    await renderPage();
    expect(screen.queryByText('secrets.lostTitle')).toBeNull();
    expect(screen.queryByText('secrets.resealedTitle')).toBeNull();
  });
});

describe('the backups section, told or not', () => {
  it('knows whether a message tells the owners when a backup fails', async () => {
    mocks.backupChannels = ['email'];
    await renderPage({ section: 'backups' });
    expect(screen.getByText(/told: true/)).toBeInTheDocument();
  });
});
