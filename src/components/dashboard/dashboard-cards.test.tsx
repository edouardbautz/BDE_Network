import type { ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
    expect(screen.getByRole('link', { name: 'Nouvel événement' })).toBeInTheDocument();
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
