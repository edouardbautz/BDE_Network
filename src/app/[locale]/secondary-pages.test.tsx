import type { ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { createTranslator } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fr from '../../../messages/fr.json';

/**
 * The pages that no scenario of the browser tests opens often: the waiting page, the privacy policy and the page
 * of a database that is down. They run here with the real French messages, so a key that went missing shows.
 */

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  redirect: vi.fn(),
  contactEmail: undefined as string | undefined,
  memberApproved: [] as string[],
  events: undefined as Record<string, unknown> | undefined,
}));

vi.mock('@/lib/auth', () => ({ signOut: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getEffectiveSession: mocks.session }));
vi.mock('@/components/locale-switcher', () => ({ LocaleSwitcher: () => null }));
vi.mock('@/components/layout/unavailable-retry', () => ({
  UnavailableRetry: () => <button type="button">retry</button>,
}));
vi.mock('@/config', () => ({
  getConfig: () => ({
    bde: { name: 'BDE Test', logoPath: '/logo.svg', contactEmail: mocks.contactEmail },
    notifications: { memberApproved: mocks.memberApproved },
    events: mocks.events,
  }),
}));
vi.mock('@/i18n/navigation', () => ({
  redirect: mocks.redirect,
  Link: ({ href, children }: { href: string; children?: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('next-intl/server', async () => {
  const { createTranslator: create } = await import('next-intl');
  const messages = (await import('../../../messages/fr.json')).default;
  return {
    getTranslations: async (namespace: string) =>
      create({ locale: 'fr', messages, namespace } as never),
    getLocale: async () => 'fr',
  };
});

const { default: PendingPage } = await import('./pending/page');
const { default: PrivacyPage } = await import('./privacy/page');
const { default: UnavailablePage } = await import('./unavailable/page');

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.contactEmail = undefined;
  mocks.memberApproved = [];
  mocks.events = undefined;
});

const pendingSession = {
  user: { login: 'dupont', name: 'Marie Dupont', status: 'PENDING' },
  realStatus: 'PENDING',
  missingIds: [],
};
const tPending = createTranslator({ locale: 'fr', messages: fr, namespace: 'pending' });
const tPrivacy = createTranslator({ locale: 'fr', messages: fr, namespace: 'privacy' });

describe('the waiting page', () => {
  const open = async () => render(await PendingPage({ params: Promise.resolve({ locale: 'fr' }) }));

  it('tells somebody who waits for approval who they are signed in as, and lets them sign out', async () => {
    mocks.session.mockResolvedValue(pendingSession);
    await open();

    expect(screen.getByRole('heading', { level: 1, name: tPending('title') })).toBeInTheDocument();
    expect(
      screen.getByText(tPending('signedInAs', { name: 'Marie Dupont', login: 'dupont' })),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /déconnecter|logout|Se /i })).toBeInTheDocument();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it('says who decides, what comes after, and offers to look again', async () => {
    mocks.session.mockResolvedValue(pendingSession);
    await open();
    expect(screen.getByText(/un responsable du BDE doit l'accepter/)).toBeInTheDocument();
    expect(screen.getByText(tPending('next'))).toBeInTheDocument();
    // the page itself, loaded again: an approved account lands on its home page
    expect(screen.getByRole('link', { name: tPending('check') })).toHaveAttribute(
      'href',
      '/pending',
    );
  });

  it('promises an e-mail only where the BDE sends one, and to an address it has', async () => {
    const withEmail = { ...pendingSession, user: { ...pendingSession.user, email: 'm@42.fr' } };
    mocks.session.mockResolvedValue(withEmail);
    await open();
    expect(screen.queryByText(/Vous recevrez un e-mail/)).toBeNull();
    expect(screen.getByText(tPending('comeBack'))).toBeInTheDocument();
    cleanup();

    mocks.memberApproved = ['discord'];
    await open();
    expect(screen.queryByText(/Vous recevrez un e-mail/)).toBeNull();
    cleanup();

    mocks.memberApproved = ['email'];
    await open();
    expect(screen.getByText(tPending('byEmail', { email: 'm@42.fr' }))).toBeInTheDocument();
    cleanup();

    mocks.session.mockResolvedValue(pendingSession);
    await open();
    expect(screen.queryByText(/Vous recevrez un e-mail/)).toBeNull();
  });

  it('gives the address of the BDE when it has one', async () => {
    mocks.session.mockResolvedValue(pendingSession);
    await open();
    expect(screen.queryByText(new RegExp(tPending('contact')))).toBeNull();
    cleanup();
    mocks.contactEmail = 'bureau@bde.example.fr';
    await open();
    expect(screen.getByRole('link', { name: 'bureau@bde.example.fr' })).toHaveAttribute(
      'href',
      'mailto:bureau@bde.example.fr',
    );
  });

  it('falls back on the login when the account has no name', async () => {
    mocks.session.mockResolvedValue({
      user: { login: 'dupont', name: null, status: 'PENDING' },
      realStatus: 'PENDING',
      missingIds: [],
    });
    await open();
    expect(
      screen.getByText(tPending('signedInAs', { name: 'dupont', login: 'dupont' })),
    ).toBeInTheDocument();
  });

  it('sends a visitor to the login page, and an approved member to the dashboard', async () => {
    mocks.session.mockResolvedValue(null);
    expect(await PendingPage({ params: Promise.resolve({ locale: 'fr' }) })).toBeNull();
    expect(mocks.redirect).toHaveBeenLastCalledWith({ href: '/', locale: 'fr' });

    mocks.session.mockResolvedValue({
      user: { login: 'bob', status: 'MEMBER' },
      realStatus: 'MEMBER',
      missingIds: [],
    });
    expect(await PendingPage({ params: Promise.resolve({ locale: 'fr' }) })).toBeNull();
    expect(mocks.redirect).toHaveBeenLastCalledWith({ href: '/dashboard', locale: 'fr' });
    // an owner is not "pending" either
    mocks.session.mockResolvedValue({
      user: { login: 'alice', status: 'OWNER' },
      realStatus: 'OWNER',
      missingIds: [],
    });
    await PendingPage({ params: Promise.resolve({ locale: 'fr' }) });
    expect(mocks.redirect).toHaveBeenLastCalledWith({ href: '/dashboard', locale: 'fr' });
  });
});

describe('the privacy policy', () => {
  const open = async () => render(await PrivacyPage());
  const items = tPrivacy.raw('dataCollected.items') as string[];

  it('is public, names the BDE and lists every piece of data that is collected', async () => {
    mocks.session.mockResolvedValue(null);
    await open();

    expect(screen.getByRole('heading', { level: 1, name: tPrivacy('title') })).toBeInTheDocument();
    expect(screen.getByText(tPrivacy('intro', { bdeName: 'BDE Test' }))).toBeInTheDocument();
    expect(items.length).toBeGreaterThan(3);
    for (const item of items) expect(screen.getByText(item)).toBeInTheDocument();
    // every section is there, with its title
    for (const section of [
      'dataCollected',
      'purpose',
      'notifications',
      'calendar',
      'retention',
      'rights',
      'cookies',
      'contact',
    ]) {
      expect(
        screen.getByRole('heading', { name: tPrivacy(`${section}.title` as never) }),
      ).toBeInTheDocument();
    }
  });

  it('offers the export of one’s data only to somebody who is signed in', async () => {
    mocks.session.mockResolvedValue(null);
    await open();
    expect(screen.queryByText(tPrivacy('export.button'))).toBeNull();

    cleanup();
    mocks.session.mockResolvedValue({
      user: { login: 'bob', status: 'MEMBER' },
      realStatus: 'MEMBER',
      missingIds: [],
    });
    await open();
    const link = screen.getByText(tPrivacy('export.button')).closest('a');
    expect(link).toHaveAttribute('href', '/api/me/export');
    expect(link).toHaveAttribute('download');
  });

  it('gives the address to write to when the BDE has one, and says so otherwise', async () => {
    mocks.session.mockResolvedValue(null);
    mocks.contactEmail = 'bureau@bde.example.fr';
    await open();
    expect(screen.getByRole('link', { name: 'bureau@bde.example.fr' })).toHaveAttribute(
      'href',
      'mailto:bureau@bde.example.fr',
    );

    cleanup();
    mocks.contactEmail = undefined;
    await open();
    expect(screen.queryByRole('link', { name: /@/ })).toBeNull();
    expect(
      screen.getByText(tPrivacy('contact.description', { bdeName: 'BDE Test' })),
    ).toBeInTheDocument();
  });

  it('writes an address as text, never as markup', async () => {
    mocks.session.mockResolvedValue(null);
    mocks.contactEmail = '"><img src=x onerror=alert(1)>@x.fr';
    const { container } = await open();
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('the page of a database that is down', () => {
  it('says so with the retry button, and needs no data to do it', async () => {
    render(await UnavailablePage());
    const t = createTranslator({ locale: 'fr', messages: fr, namespace: 'unavailable' });
    expect(screen.getByRole('heading', { name: t('title') })).toBeInTheDocument();
    expect(screen.getByText(t('description'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'retry' })).toBeInTheDocument();
    expect(mocks.session).not.toHaveBeenCalled();
  });
});

describe('the privacy policy and the form of the staff', () => {
  it('says what is passed to that site, by its name, and only where the staff has a form', async () => {
    mocks.session.mockResolvedValue(null);
    render(await PrivacyPage());
    expect(screen.queryByText(/par son propre formulaire/)).toBeNull();
    cleanup();

    mocks.events = {
      intraPublication: true,
      staffDelivery: 'form',
      staffForm: { url: 'https://airtable.com/app1/shr1' },
    };
    render(await PrivacyPage());
    expect(screen.getByText(/par son propre formulaire.*airtable\.com\./)).toBeInTheDocument();
  });
});
