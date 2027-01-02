import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToHtml } from '@/test/render-server';

/**
 * The page of the notifications: whoever does not hold the permission is sent back to the dashboard before anything is read; the channels'
 * details are given to an owner and to nobody else; an address that asks for a notification that does not exist, or that this platform does
 * not have, gets the list.
 */

const { RedirectSignal } = vi.hoisted(() => ({
  RedirectSignal: class RedirectSignal extends Error {
    constructor(public href: string) {
      super(`REDIRECT:${href}`);
    }
  },
}));

const mocks = vi.hoisted(() => ({
  getEditor: vi.fn(),
  getOwner: vi.fn(),
  editable: vi.fn(),
  loadHome: vi.fn(),
  loadEditor: vi.fn(),
  configured: vi.fn(),
  events: null as object | null,
  home: vi.fn(),
  editor: vi.fn(),
  channelsOnly: vi.fn(),
}));

vi.mock('@/i18n/navigation', () => ({
  redirect: vi.fn((options: { href: string }) => {
    throw new RedirectSignal(options.href);
  }),
}));
vi.mock('next-intl/server', () => ({ getTranslations: vi.fn(async () => (key: string) => key) }));
vi.mock('@/lib/page-title', () => ({ pageTitle: () => undefined }));
vi.mock('@/lib/notifications/templates/access', () => ({ getTemplateEditor: mocks.getEditor }));
vi.mock('@/lib/settings/access', () => ({
  getSettingsOwner: mocks.getOwner,
  isSettingsEditable: mocks.editable,
}));
vi.mock('@/lib/settings/view', () => ({
  settingsView: () => ({
    notifications: {
      discordWebhookTail: 'a1b2',
      smtp: { host: 'smtp.exemple.fr', port: '587', user: '', from: 'bde@exemple.fr' },
    },
  }),
  settingsExtras: async () => ({ events: mocks.events }),
}));
vi.mock('@/lib/notifications/templates/home-data', () => ({ loadHomeData: mocks.loadHome }));
vi.mock('@/lib/notifications/templates/editor-data', () => ({ loadEditorData: mocks.loadEditor }));
vi.mock('@/lib/notifications/templates/test-send', () => ({
  isChannelConfigured: mocks.configured,
}));
vi.mock('@/components/layout/page-header', () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock('@/components/settings/staff-channel-section', () => ({
  StaffChannelSection: () => <div data-testid="staff-room" />,
}));
vi.mock('@/components/notifications/notifications-home', () => ({
  NotificationsHome: (props: { staffRoom?: ReactNode }) => {
    mocks.home(props);
    return <div data-testid="home">{props.staffRoom}</div>;
  },
}));
vi.mock('@/components/notifications/notification-editor', () => ({
  NotificationEditor: (props: object) => {
    mocks.editor(props);
    return <div data-testid="editor" />;
  },
}));
vi.mock('@/components/notifications/channels-only', () => ({
  ChannelsOnly: (props: object) => {
    mocks.channelsOnly(props);
    return <div data-testid="channels-only" />;
  },
}));

const { default: Page } = await import('./page');

const params = Promise.resolve({ locale: 'fr' });
const render = (query: Record<string, string | string[]> = {}) =>
  renderToHtml(
    <>{Page({ params, searchParams: Promise.resolve(query) }) as unknown as ReactNode}</>,
  );

const paula = { user: { email: 'paula@exemple.fr', discordUserId: '1', slackUserId: null } };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.events = null;
  mocks.getEditor.mockResolvedValue(paula);
  mocks.getOwner.mockResolvedValue(null);
  mocks.editable.mockReturnValue(true);
  mocks.loadHome.mockResolvedValue({ types: ['eventConfirmed', 'memberPending'] });
  mocks.loadEditor.mockImplementation(async (type: string) => ({ type }));
  mocks.configured.mockImplementation((channel: string) => channel !== 'slack');
});

describe('who gets the page', () => {
  it('sends anybody without the permission back to the dashboard, reading nothing', async () => {
    mocks.getEditor.mockResolvedValue(null);
    await expect(Page({ params, searchParams: Promise.resolve({}) })).rejects.toThrow(
      'REDIRECT:/dashboard',
    );
    expect(mocks.loadHome).not.toHaveBeenCalled();
    expect(mocks.loadEditor).not.toHaveBeenCalled();
  });

  it('gives what is known of the channels to an owner only', async () => {
    await render();
    expect(mocks.home.mock.calls[0]![0]).toMatchObject({ owner: null, myEmail: true });

    mocks.getOwner.mockResolvedValue(paula);
    await render();
    expect(mocks.home.mock.calls[1]![0].owner).toEqual({
      tails: { discord: 'a1b2', slack: null },
      smtp: {
        host: 'smtp.exemple.fr',
        port: '587',
        user: '',
        from: 'bde@exemple.fr',
        hasPassword: false,
      },
      idsMissing: { discord: false, slack: true },
      email: 'paula@exemple.fr',
    });

    // settings still in the files: nothing to write to
    mocks.editable.mockReturnValue(false);
    await render();
    expect(mocks.home.mock.calls[2]![0].owner).toBeNull();
  });

  it('gives an owner who still has an id to give the channels, and nothing else', async () => {
    mocks.getEditor.mockResolvedValue(null);
    mocks.getOwner.mockResolvedValue(paula);
    for (const query of [{}, { type: 'eventConfirmed' }] as Array<Record<string, string>>) {
      const html = await render(query);
      expect(html).toContain('channels-only');
      expect(html).not.toContain('data-testid="home"');
      expect(html).not.toContain('data-testid="editor"');
    }
    expect(mocks.loadEditor).not.toHaveBeenCalled();
  });

  it('has the room of the staff for an owner, once the platform publishes on the intra', async () => {
    mocks.events = {
      intraPublication: true,
      staffChannel: {},
      staffForm: { delivery: 'platform' },
    };
    expect(await render()).not.toContain('staff-room');
    mocks.getOwner.mockResolvedValue(paula);
    expect(await render()).toContain('staff-room');
    mocks.events = { intraPublication: false, staffChannel: {} };
    expect(await render()).not.toContain('staff-room');
    // a staff that has a form of its own reads nothing on a channel of the platform
    mocks.events = { intraPublication: true, staffChannel: {}, staffForm: { delivery: 'form' } };
    expect(await render()).not.toContain('staff-room');
  });
});

describe('what the address asks for', () => {
  it('is the list, or one notification of this platform', async () => {
    expect(await render()).toContain('data-testid="home"');
    expect(await render({ type: 'nothing' })).toContain('data-testid="home"');
    // the module is off: it is not in the list
    expect(await render({ type: 'intraRequested' })).toContain('data-testid="home"');
    expect(mocks.loadEditor).not.toHaveBeenCalled();
    expect(await render({ type: ['memberPending', 'x'] })).toContain('data-testid="editor"');
    expect(mocks.loadEditor).toHaveBeenLastCalledWith('memberPending');
  });

  it('reads the notice defensively, and says which channels a test can go through', async () => {
    await render({ type: 'eventConfirmed', notice: 'restored' });
    expect(mocks.editor.mock.calls[0]![0]).toMatchObject({
      notice: 'restored',
      testable: { discord: true, slack: false, email: true },
    });
    mocks.getEditor.mockResolvedValue({ user: { email: null } });
    await render({ type: 'eventConfirmed', notice: '<script>' });
    expect(mocks.editor.mock.calls[1]![0]).toMatchObject({
      notice: null,
      testable: { discord: true, slack: false, email: false },
    });
  });
});
