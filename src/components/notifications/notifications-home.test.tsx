import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOTIFICATION_EVENTS } from '@/config/schema';
import type { HomeData } from '@/lib/notifications/templates/home-data';
import type { NotificationMatrix } from '@/lib/setup/notifications';
import fr from '../../../messages/fr.json';
import type { OwnerChannels } from './channel-tiles';

/** The page of the notifications: one bar saves the style and the boxes, a channel is linked on its own by an owner, and the first setup is one click. */

const actions = vi.hoisted(() => ({
  acknowledgeConversion: vi.fn(),
  previewTemplate: vi.fn(),
  saveNotificationsPage: vi.fn(),
  sendTemplateTestMessage: vi.fn(),
}));
const settings = vi.hoisted(() => ({ saveNotifications: vi.fn(), testNotification: vi.fn() }));
const profile = vi.hoisted(() => ({ saveMentionIds: vi.fn() }));
vi.mock('@/app/[locale]/(app)/notifications/actions', () => actions);
vi.mock('@/app/[locale]/(app)/settings/actions', () => settings);
vi.mock('@/app/[locale]/(app)/profile/actions', () => profile);
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/components/layout/page-header', () => ({
  PageHeader: ({ title, back }: { title: string; back?: { href: string; label: string } }) => (
    <>
      {back && <a href={back.href}>{back.label}</a>}
      <h1>{title}</h1>
    </>
  ),
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, ...rest }: { href: { pathname: string; query: { type: string } } }) => (
    <a href={`${href.pathname}?type=${href.query.type}`} {...rest} />
  ),
}));

const { NotificationsHome } = await import('./notifications-home');

afterEach(cleanup);

const matrix = (over: Partial<NotificationMatrix> = {}) =>
  ({
    ...Object.fromEntries(NOTIFICATION_EVENTS.map((event) => [event, []])),
    ...over,
  }) as unknown as NotificationMatrix;

const dataWith = (over: Partial<HomeData> = {}): HomeData => ({
  types: ['eventConfirmed', 'eventReminder', 'eventApproved', 'memberRemoved'],
  matrix: matrix({ eventReminder: ['discord'] }),
  configured: { discord: true, slack: false, email: true },
  style: { tone: 'detailed', mention: true },
  styleVersion: 4,
  changed: {},
  conversion: null,
  bde: { name: 'BDE Nice', accent: '#2f5bea', locale: 'fr' },
  ...over,
});

const OWNER: OwnerChannels = {
  tails: { discord: 'a1b2', slack: null },
  smtp: { host: '', port: '587', user: '', from: 'bde@exemple.fr', hasPassword: true },
  idsMissing: { discord: false, slack: true },
  email: 'paula@exemple.fr',
};

const open = (data = dataWith(), owner: OwnerChannels | null = OWNER) =>
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Europe/Paris">
      <NotificationsHome data={data} owner={owner} backToSettings={owner !== null} myEmail />
    </NextIntlClientProvider>,
  );

const row = (type: string) =>
  within(document.querySelector<HTMLElement>(`[data-notification="${type}"]`)!);
/** The button says something else while it saves. */
const save = async () =>
  fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer' }));

beforeEach(() => {
  for (const mock of [actions, settings, profile].flatMap((all) => Object.values(all))) {
    mock.mockReset();
  }
  actions.previewTemplate.mockResolvedValue({
    ok: true,
    preview: { channel: 'discord', embed: { title: 'Soirée' } },
  });
  actions.acknowledgeConversion.mockResolvedValue({ ok: true });
  actions.saveNotificationsPage.mockResolvedValue({ ok: true, styleVersion: 5 });
});

describe('each notification', () => {
  it('says where it goes and whom it mentions, and offers only the channels it can go to', () => {
    open(dataWith({ changed: { eventReminder: { above: '{@everyone}' } } }));
    const reminder = row('eventReminder');
    expect(reminder.getByRole('button', { name: 'Discord' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(reminder.getByRole('button', { name: 'E-mail' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(reminder.queryByRole('button', { name: 'Slack' })).toBeNull();
    expect(reminder.getByText('Mentionne @everyone')).toBeTruthy();
    expect(reminder.getByText('Modifiée')).toBeTruthy();
    expect(row('eventConfirmed').getByText("N'est envoyée nulle part")).toBeTruthy();
    expect(row('eventApproved').getByText(/^Personnel/)).toBeTruthy();
    expect(row('eventApproved').queryByRole('button', { name: 'Discord' })).toBeNull();
    expect(row('memberRemoved').queryByRole('button', { name: 'E-mail' })).toBeNull();
  });

  it('follows the style for whom it mentions', () => {
    open();
    expect(row('eventReminder').getByText('Mentionne les membres en charge')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: /Mentionner les personnes concernées/ }));
    expect(row('eventReminder').getByText('Ne mentionne personne')).toBeTruthy();
  });

  it('is tested on the channels it goes to, with the style on the screen, mentioning nobody', async () => {
    actions.sendTemplateTestMessage.mockResolvedValue({ ok: true });
    open();
    fireEvent.click(screen.getByRole('radio', { name: /Fun/ }));
    fireEvent.click(row('eventReminder').getByRole('button', { name: /^Tester/ }));
    expect(await screen.findByText(/envoyé sur Discord\. Personne n'a été mentionné/)).toBeTruthy();
    expect(actions.sendTemplateTestMessage).toHaveBeenCalledExactlyOnceWith({
      type: 'eventReminder',
      channel: 'discord',
      withMentions: false,
      style: { tone: 'fun', mention: true },
    });
    expect(
      (row('eventConfirmed').getByRole('button', { name: /^Tester/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});

describe('the bar', () => {
  it('counts each change, saves the style and the boxes together, and goes', async () => {
    open();
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /Sobre/ }));
    fireEvent.click(row('eventReminder').getByRole('button', { name: 'E-mail' }));
    expect(screen.getAllByText('2 modifications non enregistrées').length).toBeGreaterThan(0);
    await save();
    await waitFor(() => expect(actions.saveNotificationsPage).toHaveBeenCalled());
    expect(actions.saveNotificationsPage).toHaveBeenCalledWith({
      style: { content: { tone: 'sober', mention: true }, expectedVersion: 4 },
      matrix: matrix({ eventReminder: ['discord', 'email'] }),
    });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull());

    // the next save starts from the version just made, and sends what changed only
    fireEvent.click(screen.getByRole('radio', { name: /Fun/ }));
    await save();
    await waitFor(() => expect(actions.saveNotificationsPage).toHaveBeenCalledTimes(2));
    expect(actions.saveNotificationsPage.mock.calls[1]![0]).toEqual({
      style: { content: { tone: 'fun', mention: true }, expectedVersion: 5 },
    });
  });

  it('goes by itself when a change is undone by hand, and with Cancel', () => {
    open();
    const box = () => row('eventReminder').getByRole('button', { name: 'E-mail' });
    fireEvent.click(box());
    fireEvent.click(box());
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull();
    fireEvent.click(box());
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(box().getAttribute('aria-pressed')).toBe('false');
  });

  it('asks before a link leaves the page, and stays when the answer is no', async () => {
    open();
    fireEvent.click(row('eventReminder').getByRole('button', { name: 'E-mail' }));
    const link = row('eventReminder').getByRole('button', { name: /^Modifier/ });
    expect(fireEvent.click(link)).toBe(false);
    const dialog = await screen.findByRole('alertdialog').catch(() => screen.getByRole('dialog'));
    expect(within(dialog).getByText('1 modification sera perdue.')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.queryByText('1 modification sera perdue.')).toBeNull());
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeTruthy();
  });

  it('keeps what was refused: the style that was saved is not sent again', async () => {
    actions.saveNotificationsPage.mockResolvedValueOnce({
      ok: false,
      code: 'readOnly',
      styleVersion: 5,
    });
    open();
    fireEvent.click(screen.getByRole('radio', { name: /Sobre/ }));
    fireEvent.click(row('eventReminder').getByRole('button', { name: 'E-mail' }));
    await save();
    await waitFor(() =>
      expect(screen.getAllByText('1 modification non enregistrée').length).toBeGreaterThan(0),
    );
    await save();
    await waitFor(() => expect(actions.saveNotificationsPage).toHaveBeenCalledTimes(2));
    expect(actions.saveNotificationsPage.mock.calls[1]![0]).not.toHaveProperty('style');
  });
});

describe('the first setup', () => {
  const fresh = (configured = { discord: true, slack: false, email: false }) =>
    dataWith({ matrix: matrix(), style: {}, styleVersion: 0, configured });

  it('is one click once a channel is linked, and nothing is written before Save', async () => {
    open(fresh());
    fireEvent.click(screen.getByRole('button', { name: 'Utiliser la configuration recommandée' }));
    expect(actions.saveNotificationsPage).not.toHaveBeenCalled();
    await save();
    await waitFor(() => expect(actions.saveNotificationsPage).toHaveBeenCalled());
    expect(actions.saveNotificationsPage.mock.calls[0]![0]).toEqual({
      style: {
        content: { tone: 'detailed', color: 'bde', emoji: 'each', mention: true },
        expectedVersion: 0,
      },
      matrix: matrix({
        eventConfirmed: ['discord'],
        eventReminder: ['discord'],
        memberRemoved: ['discord'],
      }),
    });
  });

  it('waits for a channel', () => {
    open(fresh({ discord: false, slack: false, email: false }));
    const button = screen.getByRole('button', { name: 'Utiliser la configuration recommandée' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('the channels', () => {
  it('are only shown to somebody who is not an owner', () => {
    open(dataWith(), null);
    expect(screen.queryByRole('button', { name: /Relié/ })).toBeNull();
    expect(screen.getByText(/réservé aux propriétaires/)).toBeTruthy();
    expect(screen.queryByText(/a1b2/)).toBeNull();
  });

  const typeSlack = async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /Slack.*Relier/ }));
    const dialog = within(await screen.findByRole('dialog'));
    fireEvent.change(dialog.getByRole('textbox', { name: /Slack/, description: /^(?!.*U ou W)/ }), {
      target: { value: 'https://hooks.slack.com/services/T1/B1/x' },
    });
    return dialog;
  };

  it('are linked once the test went through, with the id of the owner before the address', async () => {
    const order: string[] = [];
    settings.testNotification.mockImplementation(async () => (order.push('test'), { ok: true }));
    settings.saveNotifications.mockImplementation(async () => (order.push('save'), { ok: true }));
    profile.saveMentionIds.mockImplementation(async () => (order.push('id'), { saved: true }));
    const dialog = await typeSlack();
    fireEvent.change(dialog.getByRole('textbox', { name: 'Votre identifiant Slack' }), {
      target: { value: 'U01ABCDE2F3' },
    });
    fireEvent.click(dialog.getByRole('button', { name: 'Tester et relier' }));
    expect(await screen.findByText(/^Slack est relié/)).toBeTruthy();
    expect(order).toEqual(['test', 'id', 'save']);
    expect(profile.saveMentionIds.mock.calls[0]![1].getAll('linking')).toEqual(['slack']);
    expect(settings.saveNotifications.mock.calls[0]![0]).toMatchObject({
      slackWebhook: 'https://hooks.slack.com/services/T1/B1/x',
      discordWebhook: '',
      removed: [],
      matrix: { eventReminder: ['discord'] },
    });
    expect(row('eventReminder').getByRole('button', { name: 'Slack' })).toBeTruthy();
  });

  it('are not linked when the test fails', async () => {
    settings.testNotification.mockResolvedValue({
      ok: false,
      code: 'slackWebhook',
      field: 'slackWebhook',
    });
    const dialog = await typeSlack();
    fireEvent.click(dialog.getByRole('button', { name: 'Tester et relier' }));
    await waitFor(() => expect(dialog.getAllByRole('alert').length).toBeGreaterThan(0));
    // the focus is on what was refused, not lost with the button that was busy
    await waitFor(() => expect(document.activeElement?.getAttribute('aria-invalid')).toBe('true'));
    expect(settings.saveNotifications).not.toHaveBeenCalled();
    expect(profile.saveMentionIds).not.toHaveBeenCalled();
  });

  it('are removed after a question, with their boxes, and what is not saved yet stays', async () => {
    settings.saveNotifications.mockResolvedValue({ ok: true });
    open();
    fireEvent.click(screen.getByRole('radio', { name: /Fun/ }));
    fireEvent.click(screen.getByRole('button', { name: /Discord.*Relié/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Retirer ce canal' }));
    expect(await screen.findByText('Retirer Discord ?')).toBeTruthy();
    expect(settings.saveNotifications).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Retirer ce canal' }));
    expect(await screen.findByText(/^Discord est retiré/)).toBeTruthy();
    expect(settings.saveNotifications.mock.calls[0]![0]).toMatchObject({
      removed: ['discord'],
      matrix: { eventReminder: [] },
    });
    expect(row('eventReminder').getByText("N'est envoyée nulle part")).toBeTruthy();
    expect((screen.getByRole('radio', { name: /Fun/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getAllByText('1 modification non enregistrée').length).toBeGreaterThan(0);
  });
});

describe('what became of the templates written before the style', () => {
  const report: HomeData['conversion'] = {
    style: { color: '#e4572e', signature: 'Le BDE' },
    styleTypes: 4,
    merged: [],
    own: [{ type: 'eventConfirmed', channel: 'discord', fields: ['title'] }],
    kept: ['eventReminder'],
  };

  it('is said once, with the detail on demand', async () => {
    open(dataWith({ conversion: report }));
    expect(screen.getByText('Vos réglages ont été repris')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Voir le détail' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText('la couleur et la signature')).toBeTruthy();
    expect(dialog.getByText('Événement confirmé (Discord)')).toBeTruthy();
    fireEvent.click(dialog.getAllByRole('button', { name: 'Fermer' })[0]!);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: "J'ai compris" }));
    expect(actions.acknowledgeConversion).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Vos réglages ont été repris')).toBeNull();
  });
});

describe('the way back', () => {
  it('is to the settings, of which the page is a line, for an owner only', () => {
    open();
    expect(screen.getByRole('link', { name: 'Réglages' })).toHaveAttribute('href', '/settings');
    cleanup();
    open(dataWith(), null);
    expect(screen.queryByRole('link', { name: 'Réglages' })).toBeNull();
  });
});
