// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The server side of the notifications page: nothing without the permission (a crafted request is refused by a throw, before
 * anything is read or written), the input is read again, and the writing is the service's (tested apart). The actions that change
 * what the page shows answer the address to load, in the language of the person.
 */

const mocks = vi.hoisted(() => ({
  requireEditor: vi.fn(),
  service: {
    saveTemplate: vi.fn(),
    resetTemplate: vi.fn(),
    restoreVersion: vi.fn(),
    acknowledgeRevision: vi.fn(),
    addMention: vi.fn(),
    removeMention: vi.fn(),
  },
  styleService: { saveStyle: vi.fn(), acknowledgeConversion: vi.fn() },
  updateSettings: vi.fn(),
  editable: vi.fn(),
  loadTemplates: vi.fn(),
  loadMentions: vi.fn(),
  renderPreview: vi.fn(),
  previewOptions: vi.fn(),
  sendTest: vi.fn(),
  findVersions: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next-intl/server', () => ({ getLocale: async () => 'fr' }));
vi.mock('@/i18n/navigation', () => ({
  getPathname: ({
    href,
    locale,
  }: {
    href: { pathname: string; query: Record<string, string> };
    locale: string;
  }) => `/${locale}${href.pathname}?${new URLSearchParams(href.query).toString()}`,
}));
vi.mock('@/lib/notifications/templates/access', () => ({
  requireTemplateEditor: mocks.requireEditor,
}));
vi.mock('@/lib/notifications/templates/service', () => mocks.service);
vi.mock('@/lib/notifications/templates/store', () => ({
  loadMentions: mocks.loadMentions,
  loadTemplates: mocks.loadTemplates,
}));
vi.mock('@/lib/notifications/templates/style-service', () => mocks.styleService);
vi.mock('@/lib/settings/access', () => ({ isSettingsEditable: mocks.editable }));
vi.mock('@/lib/settings/update', () => ({ updateSettings: mocks.updateSettings }));
vi.mock('@/lib/notifications/templates/preview', () => ({ renderPreview: mocks.renderPreview }));
vi.mock('@/lib/notifications/templates/test-send', () => ({
  previewOptions: mocks.previewOptions,
  sendTemplateTest: mocks.sendTest,
}));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    notificationTemplateVersion: { findMany: mocks.findVersions },
    notificationStyle: { findUnique: async () => ({ content: { signature: 'Le BDE' } }) },
  },
}));

const actions = await import('./actions');

const EDITOR = { user: { login: 'paula', id: 'u-paula', email: 'paula@exemple.fr' } };
const ACTOR = { login: 'paula', id: 'u-paula' };

const writers = [...Object.values(mocks.service), ...Object.values(mocks.styleService)];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireEditor.mockResolvedValue(EDITOR);
  mocks.loadMentions.mockResolvedValue({ rows: [], directory: {} });
  mocks.previewOptions.mockResolvedValue({ locale: 'fr' });
  mocks.loadTemplates.mockResolvedValue([]);
  mocks.editable.mockReturnValue(true);
  mocks.updateSettings.mockResolvedValue({ ok: true, changed: true });
  for (const service of writers) service.mockResolvedValue({ ok: true });
});

const CALLS: Array<[string, (input: unknown) => Promise<unknown>, unknown]> = [
  [
    'saveNotification',
    actions.saveNotification,
    { type: 'eventConfirmed', changes: [{ scope: 'all', content: {}, expectedVersion: 0 }] },
  ],
  ['saveNotificationsPage', actions.saveNotificationsPage, { matrix: {} }],
  ['restoreVersion', actions.restoreVersion, { type: 'eventConfirmed', scope: 'all', version: 1 }],
  ['acknowledgeRevision', actions.acknowledgeRevision, { type: 'eventConfirmed', scope: 'all' }],
  [
    'addMention',
    actions.addMention,
    {
      platform: 'discord',
      kind: 'role',
      key: 'bureau',
      label: 'Bureau',
      externalId: '123456789012345678',
    },
  ],
  ['removeMention', actions.removeMention, { id: 'm1' }],
  [
    'previewTemplate',
    actions.previewTemplate,
    { type: 'eventConfirmed', channel: 'discord', drafts: {} },
  ],
  [
    'sendTemplateTestMessage',
    actions.sendTemplateTestMessage,
    { type: 'eventConfirmed', channel: 'discord', drafts: {}, withMentions: false },
  ],
  ['loadHistory', actions.loadHistory, { type: 'eventConfirmed', scope: 'all' }],
];

describe('every action is an entry point of its own', () => {
  for (const [name, action, input] of CALLS) {
    it(`${name} is refused without the permission, before anything is read or written`, async () => {
      mocks.requireEditor.mockRejectedValue(new Error('Forbidden'));
      await expect(action(input)).rejects.toThrow('Forbidden');
      for (const service of writers) expect(service).not.toHaveBeenCalled();
      expect(mocks.sendTest).not.toHaveBeenCalled();
      expect(mocks.findVersions).not.toHaveBeenCalled();
      expect(mocks.loadMentions).not.toHaveBeenCalled();
    });

    it(`${name} reads its input again: a crafted one throws before the service is asked`, async () => {
      await expect(
        action({ type: 'nope', scope: 'nope', channel: 'nope', id: 1 }),
      ).rejects.toThrow();
      await expect(action(null)).rejects.toThrow();
      for (const service of writers) expect(service).not.toHaveBeenCalled();
      expect(mocks.sendTest).not.toHaveBeenCalled();
    });
  }
});

describe('what an action writes is the service’s, as the person who asks', () => {
  const change = (scope: string, content: unknown, expectedVersion: number) => ({
    scope,
    content,
    expectedVersion,
  });

  it('saves what changed for the person behind the request, and resets what says nothing any more', async () => {
    mocks.service.saveTemplate.mockResolvedValue({ ok: true, version: 2, changed: true });
    mocks.service.resetTemplate.mockResolvedValue({ ok: true, changed: true });
    const answer = await actions.saveNotification({
      type: 'eventConfirmed',
      changes: [change('all', { title: 'x' }, 1), change('slack', null, 4), change('email', {}, 3)],
    });
    expect(answer).toEqual({ ok: true, versions: { all: 2, slack: 0, email: 0 } });
    expect(mocks.service.saveTemplate).toHaveBeenCalledExactlyOnceWith(
      { type: 'eventConfirmed', ...change('all', { title: 'x' }, 1) },
      ACTOR,
    );
    expect(mocks.service.resetTemplate.mock.calls).toEqual([
      [{ type: 'eventConfirmed', scope: 'slack', expectedVersion: 4 }, ACTOR],
      [{ type: 'eventConfirmed', scope: 'email', expectedVersion: 3 }, ACTOR],
    ]);
  });

  it('answers a refusal as a code, with what was saved before it, and stops there', async () => {
    mocks.service.saveTemplate
      .mockResolvedValueOnce({ ok: true, version: 5, changed: true })
      .mockResolvedValueOnce({ ok: false, code: 'conflict' });
    const answer = await actions.saveNotification({
      type: 'eventConfirmed',
      changes: [
        change('all', { title: 'x' }, 4),
        change('slack', { title: 'y' }, 1),
        change('email', { title: 'z' }, 1),
      ],
    });
    expect(answer).toEqual({ ok: false, code: 'conflict', versions: { all: 5 } });
    expect(mocks.service.saveTemplate).toHaveBeenCalledTimes(2);
  });

  it('saves the page: the style, then what goes where', async () => {
    mocks.styleService.saveStyle.mockResolvedValue({ ok: true, version: 3, changed: true });
    const style = { content: { tone: 'fun' }, expectedVersion: 2 };
    const matrix = { eventConfirmed: ['discord'] };
    expect(await actions.saveNotificationsPage({ style, matrix })).toEqual({
      ok: true,
      styleVersion: 3,
    });
    expect(mocks.styleService.saveStyle).toHaveBeenCalledWith(style, ACTOR);
    expect(mocks.updateSettings).toHaveBeenCalledWith(
      { section: 'notification-matrix', matrix },
      ACTOR,
    );
  });

  it('saves only what it is given, and nothing after a refusal', async () => {
    await actions.saveNotificationsPage({ matrix: {} });
    expect(mocks.styleService.saveStyle).not.toHaveBeenCalled();
    mocks.updateSettings.mockClear();
    mocks.styleService.saveStyle.mockResolvedValue({ ok: false, code: 'conflict' });
    const style = { content: {}, expectedVersion: 0 };
    expect(await actions.saveNotificationsPage({ style, matrix: {} })).toMatchObject({
      ok: false,
      code: 'conflict',
    });
    expect(mocks.updateSettings).not.toHaveBeenCalled();
  });

  it('tells the version of a style that was saved before the boxes were refused', async () => {
    mocks.styleService.saveStyle.mockResolvedValue({ ok: true, version: 7, changed: true });
    mocks.updateSettings.mockResolvedValue({ ok: false, code: 'channelNotConfigured' });
    const input = { style: { content: {}, expectedVersion: 6 }, matrix: {} };
    expect(await actions.saveNotificationsPage(input)).toEqual({
      ok: false,
      code: 'channelNotConfigured',
      styleVersion: 7,
    });
    mocks.editable.mockReturnValue(false);
    expect(await actions.saveNotificationsPage({ matrix: {} })).toMatchObject({ code: 'readOnly' });
  });

  it('notes that the conversion was read, for those who hold the permission only', async () => {
    expect(await actions.acknowledgeConversion()).toEqual({ ok: true });
    mocks.requireEditor.mockRejectedValue(new Error('Forbidden'));
    await expect(actions.acknowledgeConversion()).rejects.toThrow('Forbidden');
    expect(mocks.styleService.acknowledgeConversion).toHaveBeenCalledTimes(1);
  });

  it('adds and removes somebody to mention for the person behind the request', async () => {
    mocks.service.addMention.mockResolvedValue({ ok: true, id: 'm9' });
    const mention = {
      platform: 'slack',
      kind: 'user',
      key: 'paula',
      label: 'Paula',
      externalId: 'U01ABCDE2F3',
    };
    expect(await actions.addMention(mention)).toEqual({ ok: true, id: 'm9' });
    expect(mocks.service.addMention).toHaveBeenCalledWith(mention, ACTOR);
    await actions.removeMention({ id: 'm9' });
    expect(mocks.service.removeMention).toHaveBeenCalledWith({ id: 'm9' }, ACTOR);
  });
});

describe('the actions that change what the page shows send the browser to load it again', () => {
  const cases: Array<[string, (input: unknown) => Promise<unknown>, unknown, string]> = [
    [
      'restoreVersion',
      actions.restoreVersion,
      { type: 'eventConfirmed', scope: 'all', version: 3 },
      'notice=restored',
    ],
    [
      'acknowledgeRevision',
      actions.acknowledgeRevision,
      { type: 'eventConfirmed', scope: 'discord' },
      'notice=acknowledged',
    ],
  ];
  for (const [name, action, input, expected] of cases) {
    it(`${name} answers an address on the same notification`, async () => {
      const answer = (await action(input)) as { href: string };
      expect(answer.href).toBe(`/fr/notifications?type=eventConfirmed&${expected}`);
    });
  }

  it('answers the code instead when the service refuses', async () => {
    mocks.service.restoreVersion.mockResolvedValue({ ok: false, code: 'restoreInvalid' });
    expect(
      await actions.restoreVersion({ type: 'eventConfirmed', scope: 'all', version: 3 }),
    ).toEqual({ ok: false, code: 'restoreInvalid' });
  });
});

describe('the preview', () => {
  it('is drawn from the drafts as they would be saved, with the BDE’s directory, and writes nothing', async () => {
    mocks.renderPreview.mockResolvedValue({ channel: 'discord', embed: { title: 'T' } });
    const answer = await actions.previewTemplate({
      type: 'eventConfirmed',
      channel: 'discord',
      drafts: { all: { title: 'Mon {title}' }, own: null },
    });
    expect(answer).toEqual({ ok: true, preview: { channel: 'discord', embed: { title: 'T' } } });
    const template = mocks.renderPreview.mock.calls[0]![2];
    expect(template).toEqual({ title: 'Mon {title}', footer: 'Le BDE' });
    for (const service of writers) expect(service).not.toHaveBeenCalled();
  });

  it('says what is wrong with a draft instead of drawing it', async () => {
    const answer = (await actions.previewTemplate({
      type: 'eventConfirmed',
      channel: 'discord',
      drafts: { all: { title: '{nothing}' } },
    })) as { ok: boolean; code: string; issues: Array<{ code: string }> };
    expect(answer.ok).toBe(false);
    expect(answer.code).toBe('invalid');
    expect(answer.issues[0]!.code).toBe('unknownVariable');
    expect(mocks.renderPreview).not.toHaveBeenCalled();
  });
});

describe('the test message', () => {
  it('is what is saved, when nothing is on the screen: the list of the notifications', async () => {
    mocks.sendTest.mockResolvedValue({ ok: true });
    mocks.loadTemplates.mockResolvedValue([
      { scope: 'all', content: { title: 'A' } },
      { scope: 'slack', content: { title: 'S' } },
      { scope: 'discord', content: { title: 'D' } },
    ]);
    await actions.sendTemplateTestMessage({
      type: 'eventConfirmed',
      channel: 'discord',
      withMentions: false,
      style: { tone: 'fun' },
    });
    expect(mocks.sendTest.mock.calls[0]![0]).toMatchObject({
      drafts: { all: { title: 'A' }, own: { title: 'D' } },
      style: { tone: 'fun' },
    });
  });

  it('goes to the address of the person who asks, for the e-mail', async () => {
    mocks.sendTest.mockResolvedValue({ ok: true });
    const input = {
      type: 'eventConfirmed',
      channel: 'email',
      drafts: { all: { title: 'x' } },
      withMentions: true,
    };
    expect(await actions.sendTemplateTestMessage(input)).toEqual({ ok: true });
    expect(mocks.sendTest).toHaveBeenCalledWith({
      ...input,
      to: 'paula@exemple.fr',
      login: 'paula',
    });
  });

  it('has no address to write to when the account has none', async () => {
    mocks.requireEditor.mockResolvedValue({ user: { login: 'paula', id: 'u-paula' } });
    mocks.sendTest.mockResolvedValue({ ok: false, code: 'notConfigured' });
    await actions.sendTemplateTestMessage({
      type: 'eventConfirmed',
      channel: 'email',
      drafts: {},
      withMentions: false,
    });
    expect(mocks.sendTest.mock.calls[0]![0].to).toBeNull();
  });
});

describe('the history', () => {
  it('lists the versions newest first, saying what made each, and gives no content', async () => {
    mocks.findVersions.mockResolvedValue([
      {
        version: 3,
        action: 'restore:1',
        authorLogin: 'paula',
        createdAt: new Date('2026-10-22T10:00:00Z'),
        content: { title: 'x' },
      },
      {
        version: 2,
        action: 'reset',
        authorLogin: 'sam',
        createdAt: new Date('2026-10-21T10:00:00Z'),
        content: null,
      },
      {
        version: 1,
        action: 'save',
        authorLogin: 'sam',
        createdAt: new Date('2026-10-20T10:00:00Z'),
        content: { title: 'y' },
      },
    ]);
    const result = await actions.loadHistory({ type: 'eventConfirmed', scope: 'all' });
    expect(result.entries).toEqual([
      {
        version: 3,
        action: 'restore',
        restoredFrom: 1,
        authorLogin: 'paula',
        createdAt: '2026-10-22T10:00:00.000Z',
        reset: false,
      },
      {
        version: 2,
        action: 'reset',
        authorLogin: 'sam',
        createdAt: '2026-10-21T10:00:00.000Z',
        reset: true,
      },
      {
        version: 1,
        action: 'save',
        authorLogin: 'sam',
        createdAt: '2026-10-20T10:00:00.000Z',
        reset: false,
      },
    ]);
    expect(mocks.findVersions.mock.calls[0]![0].where).toEqual({
      type: 'eventConfirmed',
      scope: 'all',
    });
  });
});
