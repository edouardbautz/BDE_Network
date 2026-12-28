import type { ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import fr from '../../../messages/fr.json';
import type { OccurrenceView } from '@/lib/events/occurrences';

/** The cards of the home page with the real French messages: what they say when there is nothing, and of an event that is not confirmed. */

vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  const messages = (await import('../../../messages/fr.json')).default;
  return {
    getTranslations: async (namespace: string) =>
      createTranslator({ locale: 'fr', messages, namespace } as never),
    getLocale: async () => 'fr',
  };
});
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: unknown; children?: ReactNode }) => (
    <a href={typeof href === 'string' ? href : '/event'}>{children}</a>
  ),
}));

const { UpcomingList } = await import('./upcoming-list');
const { NextEventCard } = await import('./next-event-card');
const { ToDoCard } = await import('./to-do-card');
const { ProposalsCard } = await import('./proposals-card');
const { StepsCard } = await import('./steps-card');
const { IntraToDoCard } = await import('./intra-to-do-card');

afterEach(cleanup);

const occurrence = (status: OccurrenceView['status']) =>
  ({
    key: 'a',
    eventId: 'a',
    title: 'Soirée jeux',
    status,
    start: new Date('2026-10-23T16:00:00Z'),
    end: new Date('2026-10-23T18:00:00Z'),
    originalStart: new Date('2026-10-23T16:00:00Z'),
    categoryKey: 'soiree',
    location: 'Cluster 3',
    assignees: [],
  }) as unknown as OccurrenceView;

const list = async (
  occurrences: OccurrenceView[],
  rights: { canCreate: boolean; canValidate: boolean },
) =>
  render(await UpcomingList({ occurrences, categories: [], timeZone: 'Europe/Paris', ...rights }));

describe('the next events, when there is none', () => {
  it('tells a member when something will show', async () => {
    await list([], { canCreate: false, canValidate: false });
    expect(
      screen.getByText("Quand le BDE confirme un événement, il s'affiche ici."),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Nouvel événement' })).toBeNull();
  });

  it('offers the next step to whoever can take it, in the words of their right', async () => {
    await list([], { canCreate: true, canValidate: false });
    expect(screen.getByText(/^Proposez le premier/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Proposer un événement' })).toBeInTheDocument();
    cleanup();
    await list([], { canCreate: true, canValidate: true });
    expect(screen.getByText(/^Créez le premier/)).toBeInTheDocument();
  });
});

describe('an event that is not confirmed', () => {
  const now = new Date('2026-10-20T10:00:00Z');

  it('says so in the list and on the card, for a confirmed one there is nothing to say', async () => {
    const rights = { canCreate: true, canValidate: false };
    await list([occurrence('PROPOSED')], rights);
    expect(screen.getByText(/En attente de validation/)).toBeInTheDocument();
    cleanup();
    await list([occurrence('CONFIRMED')], rights);
    expect(screen.queryByText(/Confirmé|En attente/)).toBeNull();
    cleanup();

    render(
      await NextEventCard({ occurrence: occurrence('PROPOSED'), now, timeZone: 'Europe/Paris' }),
    );
    expect(screen.getByText(/En attente de validation/)).toBeInTheDocument();
    cleanup();
    render(
      await NextEventCard({ occurrence: occurrence('CONFIRMED'), now, timeZone: 'Europe/Paris' }),
    );
    expect(screen.queryByText(/Confirmé|En attente/)).toBeNull();
  });
});

describe('what the staff of the school finds', () => {
  it('counts the events to announce, or says that all is done, with the way to the list', async () => {
    render(await IntraToDoCard({ count: 2 }));
    expect(screen.getByText("2 événements à annoncer sur l'intra")).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/events/intra');
    cleanup();
    render(await IntraToDoCard({ count: 0 }));
    expect(screen.getByText("Tout est à jour sur l'intra")).toBeInTheDocument();
  });
});

describe('what waits for an answer', () => {
  it('is one link per line, the button being a picture of the same one', async () => {
    render(
      await ToDoCard({
        items: [{ id: 'access', href: '/members', title: '2 personnes', detail: 'Priya, Noé' }],
      }),
    );
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link', { name: '2 personnes' })).toHaveAttribute('href', '/members');
    expect(screen.getByText('Approuver')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('where one stands with a proposal', () => {
  const now = new Date('2026-10-20T10:00:00Z');
  const proposal = {
    id: 'a',
    title: 'Atelier crêpes',
    start: new Date('2026-10-23T16:00:00Z'),
    proposedAt: new Date('2026-10-19T10:00:00Z'),
    refusalComment: null,
    refusedByLogin: null,
  };
  const show = async (own: Record<string, unknown>) =>
    render(
      <NextIntlClientProvider locale="fr" messages={fr}>
        <ProposalsCard
          proposals={[{ ...proposal, ...own } as never]}
          now={now}
          timeZone="Europe/Paris"
        />
      </NextIntlClientProvider>,
    );

  it('says that it waits, and since when', async () => {
    await show({ state: 'waiting' });
    expect(screen.getByText('En attente')).toBeInTheDocument();
    expect(screen.getByText(/ven\. 23 oct\. · envoyée hier/)).toBeInTheDocument();
    expect(screen.queryByText('Corriger')).toBeNull();
  });

  it('gives the reason of a refusal and the way to correct it', async () => {
    await show({ state: 'refused', refusalComment: 'Il manque le lieu.', refusedByLogin: 'bob' });
    expect(screen.getByText('« Il manque le lieu. » · bob')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Corriger\s+Atelier crêpes$/ })).toHaveAttribute(
      'href',
      '/events/a/edit',
    );
  });

  it('says that an approved one is seen by everybody', async () => {
    await show({ state: 'approved' });
    expect(screen.getByText('Validée')).toBeInTheDocument();
    expect(screen.getByText(/visible par tous/)).toBeInTheDocument();
  });
});

describe('the first steps', () => {
  it('say how far one is, tick what is done, and lead to what is left', async () => {
    const card = await StepsCard({
      steps: [
        { id: 'approved', done: true },
        { id: 'calendar', done: false },
      ],
      hide: async () => ({ href: '/fr/dashboard' }),
    });
    render(
      <NextIntlClientProvider locale="fr" messages={{}}>
        {card}
      </NextIntlClientProvider>,
    );
    expect(screen.getByText('1 sur 2')).toBeInTheDocument();
    // done is a word, not only a colour
    expect(screen.getByText('Compte approuvé')).toHaveTextContent('(fait)');
    expect(
      screen.getByRole('link', { name: 'Avoir les événements dans mon téléphone' }),
    ).toHaveAttribute('href', '/profile#calendar');
    expect(screen.getByRole('button', { name: 'Masquer' })).toBeEnabled();
  });
});
