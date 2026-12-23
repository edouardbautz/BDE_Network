import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EditorData, ScopeState } from '@/lib/notifications/templates/editor-data';
import type { ChannelDefaults } from '@/lib/notifications/templates/defaults-shape';
import { SLOTS } from '@/lib/notifications/templates/slots';
import type { TemplateContent } from '@/lib/notifications/templates/types';
import fr from '../../../messages/fr.json';

/** One notification: its texts are changed in the picture, and what is saved is what differs from the style of the BDE and nothing else. */

const actions = vi.hoisted(() => ({
  acknowledgeRevision: vi.fn(),
  previewTemplate: vi.fn(),
  saveNotification: vi.fn(),
  sendTemplateTestMessage: vi.fn(),
  loadHistory: vi.fn(),
  restoreVersion: vi.fn(),
  addMention: vi.fn(),
  removeMention: vi.fn(),
}));
vi.mock('@/app/[locale]/(app)/notifications/actions', () => actions);
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/components/layout/page-header', () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));

const { NotificationEditor } = await import('./notification-editor');

afterEach(cleanup);

const DISCORD: ChannelDefaults = {
  eyebrow: 'Nouvel événement confirmé',
  title: '{title}',
  emoji: '🎉',
  footer: 'BDE_Network',
  button: { label: "Voir l'événement", native: false },
  items: {
    when: { label: 'Quand', emoji: '📅' },
    repeats: { label: 'Répétition', emoji: '🔁' },
    where: { label: 'Où', emoji: '📍' },
    description: {},
    category: { label: 'Catégorie', emoji: '🏷️' },
    assignees: { label: 'Membres en charge', emoji: '👥' },
  },
};
const COMMON: ChannelDefaults = {
  ...DISCORD,
  emoji: '',
  footer: '',
  button: { label: "Voir l'événement", native: true },
  items: {
    when: { label: 'Quand' },
    repeats: { label: 'Répétition' },
    where: { label: 'Où' },
    description: {},
    category: { label: 'Catégorie' },
    assignees: { label: 'Membres en charge' },
  },
};
const EMAIL: ChannelDefaults = {
  ...COMMON,
  footer: 'Vous recevez ce message car vous êtes membre de {bde}.',
  subject: 'Nouvel événement : {title}',
};

const none = (): ScopeState => ({
  content: null,
  version: 0,
  updatedByLogin: null,
  updatedAt: null,
  fallback: null,
  outdated: [],
});
const scope = (content: TemplateContent, version = 1): ScopeState => ({
  ...none(),
  content,
  version,
  updatedByLogin: 'paula',
  updatedAt: '2026-10-22T10:00:00.000Z',
});

function dataWith(
  scopes: Partial<EditorData['scopes']> = {},
  over: Partial<EditorData> = {},
): EditorData {
  return {
    type: 'eventConfirmed',
    locale: 'fr',
    channels: ['discord', 'slack', 'email'],
    shared: ['discord', 'slack', 'email'],
    ticked: ['discord', 'email'],
    scopes: { all: none(), discord: none(), slack: none(), email: none(), ...scopes },
    defaults: { all: COMMON, discord: DISCORD, slack: COMMON, email: EMAIL },
    items: ['when', 'repeats', 'where', 'description', 'category', 'assignees'],
    nativeOrder: {
      discord: ['when', 'where', 'description', 'category', 'assignees', 'repeats'],
      slack: ['description', 'when', 'where', 'category', 'assignees', 'repeats'],
      email: ['description', 'when', 'repeats', 'where', 'category', 'assignees'],
    },
    variables: [
      { id: 'title', sample: 'Soirée de rentrée' },
      { id: 'place', sample: 'Foyer' },
      { id: 'bde', sample: 'BDE Nice' },
    ],
    mentions: [],
    inherited: {},
    bde: { name: 'BDE Nice', accent: '#2f5bea' },
    ...over,
  };
}

const PREVIEW = {
  ok: true,
  preview: {
    channel: 'discord',
    embed: {
      title: `🎉  ${SLOTS.title}`,
      description: `-# NOUVEL ÉVÉNEMENT\n${SLOTS.intro}`,
      footer: { text: SLOTS.footer },
    },
  },
};

async function open(data: EditorData = dataWith()) {
  const view = render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Europe/Paris">
      <NotificationEditor
        data={data}
        notice={null}
        testable={{ discord: true, slack: false, email: true }}
      />
    </NextIntlClientProvider>,
  );
  await screen.findByRole('button', { name: /^Modifier le titre/ });
  return view;
}

/** Opens a text of the picture and writes after what it holds. */
function write(name: string, text: string) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^Modifier ${name}`) }));
  const field = screen.getByRole('textbox', { name });
  field.append(text);
  fireEvent.input(field);
  return field;
}

/** The button says something else while it saves. */
const save = async () =>
  fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer' }));
const saved = () => actions.saveNotification.mock.calls[0]![0];

beforeEach(() => {
  for (const mock of Object.values(actions)) mock.mockReset();
  actions.previewTemplate.mockResolvedValue(PREVIEW);
  actions.saveNotification.mockResolvedValue({ ok: true, versions: { all: 1 } });
});

describe('a text of the picture', () => {
  it('shows the example, and its information as pills once it is clicked', async () => {
    await open();
    expect(screen.getByRole('button', { name: /^Modifier le titre/ }).textContent).toContain(
      'Soirée de rentrée',
    );
    const field = write('le titre', ' !');
    expect(field.querySelector('[data-variable="title"]')?.textContent).toBe(
      "Titre de l'événement",
    );
    expect(field.querySelector('[data-variable]')?.getAttribute('contenteditable')).toBe('false');
  });

  it('is saved for every channel, with the subject of the e-mail that follows the title', async () => {
    await open();
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull();
    write('le titre', ' !');
    expect(
      screen.getByText('1 modification non enregistrée', { selector: 'section *' }),
    ).toBeTruthy();
    await save();
    await waitFor(() => expect(actions.saveNotification).toHaveBeenCalledTimes(1));
    expect(saved()).toEqual({
      type: 'eventConfirmed',
      changes: [
        {
          scope: 'all',
          // the author of a proposal was told while nothing was written: writing something keeps it so
          content: expect.objectContaining({ title: '{title} !', above: '{@author}' }),
          expectedVersion: 0,
        },
      ],
    });
    expect(saved().changes[0].content.subject).toContain('{title} !');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull());
  });

  it('takes a piece of information where the cursor is', async () => {
    await open();
    write('le petit mot', 'Rendez-vous : ');
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Insérer une information' })).getByRole('button', {
        name: 'Lieu',
      }),
    );
    await save();
    await waitFor(() => expect(actions.saveNotification).toHaveBeenCalled());
    expect(saved().changes[0].content.intro).toMatch(
      /Rendez-vous : ?\{place\}|\{place\}Rendez-vous/,
    );
  });

  it('is given back with Escape, and the focus with it; Cancel forgets what was written', async () => {
    await open();
    const field = write('le titre', ' !');
    fireEvent.keyDown(field, { key: 'Escape' });
    const button = screen.getByRole('button', { name: /^Modifier le titre/ });
    expect(button.textContent).toContain('Soirée de rentrée !');
    await waitFor(() => expect(document.activeElement).toBe(button));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.getByRole('button', { name: /^Modifier le titre/ }).textContent).not.toContain(
      '!',
    );
    expect(actions.saveNotification).not.toHaveBeenCalled();
  });
});

describe('whom it mentions and what it shows', () => {
  it('ticks what the style mentions, and unticking it is a choice of its own', async () => {
    const above = { above: '{@author}' };
    await open(dataWith({}, { inherited: { discord: above, slack: above }, styleMentions: true }));
    const box = screen.getByRole('checkbox', { name: /Auteur/ });
    expect((box as HTMLInputElement).checked).toBe(true);
    fireEvent.click(box);
    await save();
    await waitFor(() => expect(actions.saveNotification).toHaveBeenCalled());
    expect(saved().changes[0].content).toEqual({ above: '' });
  });

  it('hides a fact, and takes the choice back when the box is ticked again', async () => {
    await open();
    const box = screen.getByRole('checkbox', { name: 'Lieu' });
    fireEvent.click(box);
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeTruthy();
    fireEvent.click(box);
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull();
  });
});

describe('a text that a channel has of its own', () => {
  const data = () =>
    dataWith({ all: scope({ title: 'Commun' }, 3), discord: scope({ title: 'Discord' }, 2) });

  it('is said, is what is changed on that channel, and leaves the common one alone', async () => {
    await open(data());
    expect(screen.getByText(/Discord a gardé ce qui lui était propre : le titre/)).toBeTruthy();
    write('le titre', ' !');
    await save();
    await waitFor(() => expect(actions.saveNotification).toHaveBeenCalled());
    expect(saved().changes).toEqual([
      { scope: 'discord', content: { title: 'Discord !' }, expectedVersion: 2 },
    ]);
  });

  it('gives way to the common one', async () => {
    await open(data());
    fireEvent.click(screen.getByRole('button', { name: 'Utiliser le texte commun' }));
    expect(screen.getByRole('button', { name: /^Modifier le titre/ }).textContent).toContain(
      'Commun',
    );
    await save();
    await waitFor(() => expect(actions.saveNotification).toHaveBeenCalled());
    expect(saved().changes).toEqual([{ scope: 'discord', content: null, expectedVersion: 2 }]);
  });

  it('goes with everything else when the notification takes the style of the BDE again', async () => {
    await open(data());
    fireEvent.click(screen.getByRole('button', { name: 'Revenir au style du BDE' }));
    await save();
    await waitFor(() => expect(actions.saveNotification).toHaveBeenCalled());
    expect(saved().changes.map((change: { scope: string; content: unknown }) => change)).toEqual([
      { scope: 'all', content: null, expectedVersion: 3 },
      { scope: 'discord', content: null, expectedVersion: 2 },
    ]);
  });
});

describe('what can go wrong', () => {
  it('says that somebody saved first, and keeps what was typed', async () => {
    actions.saveNotification.mockResolvedValue({ ok: false, code: 'conflict', versions: {} });
    await open();
    write('le titre', ' !');
    await save();
    expect(await screen.findByText("Quelqu'un a enregistré avant")).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Enregistrer' })).toBeTruthy();
  });

  it('does not count again what was saved before a refusal', async () => {
    actions.saveNotification.mockResolvedValue({
      ok: false,
      code: 'conflict',
      versions: { all: 4 },
    });
    await open(dataWith({ all: scope({ title: 'Commun' }, 3), discord: scope({ title: 'D' }, 2) }));
    fireEvent.click(screen.getByRole('button', { name: 'Revenir au style du BDE' }));
    await save();
    await screen.findByText("Quelqu'un a enregistré avant");
    actions.saveNotification.mockClear();
    await save();
    await waitFor(() => expect(actions.saveNotification).toHaveBeenCalled());
    expect(saved().changes.map((change: { scope: string }) => change.scope)).toEqual(['discord']);
  });

  it('says next to the text what the platform refuses', async () => {
    actions.previewTemplate.mockResolvedValueOnce(PREVIEW).mockResolvedValue({
      ok: false,
      code: 'invalid',
      issues: [{ scope: 'all', path: 'title', code: 'tooLong' }],
    });
    await open();
    write('le titre', 'x'.repeat(300));
    expect(await screen.findByText(/^Trop long/)).toBeTruthy();
  });
});

describe('the test', () => {
  it('goes to every channel it is sent on, with what is on the screen, and pings nobody', async () => {
    actions.sendTemplateTestMessage.mockResolvedValue({ ok: true });
    await open();
    write('le titre', ' !');
    fireEvent.click(screen.getAllByRole('button', { name: 'Tester' })[0]!);
    expect(
      await screen.findByText("Test envoyé sur Discord et E-mail. Personne n'a été mentionné."),
    ).toBeTruthy();
    const sent = actions.sendTemplateTestMessage.mock.calls.map(([input]) => input);
    expect(sent.map((input) => [input.channel, input.withMentions])).toEqual([
      ['discord', false],
      ['email', false],
    ]);
    expect(sent[0].drafts.all.title).toBe('{title} !');
  });

  it('says which channel refused it', async () => {
    actions.sendTemplateTestMessage.mockImplementation(async ({ channel }) =>
      channel === 'email' ? { ok: true } : { ok: false, code: 'rateLimited', retryAfterSeconds: 7 },
    );
    await open();
    fireEvent.click(screen.getAllByRole('button', { name: 'Tester' })[0]!);
    expect(await screen.findByText(/^Discord : .*7 s/)).toBeTruthy();
    expect(screen.getByText(/^Test envoyé sur E-mail/)).toBeTruthy();
  });
});

describe('an improvement of the platform', () => {
  it('is said once when it reaches several channels, and is marked as seen for each', async () => {
    const improved = { ...scope({ title: 'Le nôtre' }), outdated: ['proposalDetails'] };
    actions.acknowledgeRevision.mockResolvedValue({ ok: false, code: 'unknown' });
    actions.acknowledgeRevision.mockResolvedValueOnce({ href: '/fr/notifications' });
    await open(dataWith({ all: improved, discord: improved }));
    expect(screen.getAllByText('La plateforme a amélioré ce message')).toHaveLength(1);
    expect(screen.getAllByText(/venu d'une proposition peut désormais/)).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: "C'est noté" }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: "C'est noté" }),
    );
    await waitFor(() => expect(actions.acknowledgeRevision).toHaveBeenCalledTimes(2));
    expect(actions.acknowledgeRevision.mock.calls.map(([input]) => input.scope)).toEqual([
      'all',
      'discord',
    ]);
  });
});
