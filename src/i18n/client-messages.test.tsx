import { render, screen } from '@testing-library/react';
import { useTranslations } from 'next-intl';
import { expect, it, vi } from 'vitest';
import fr from '../../messages/fr.json';

vi.unmock('@/i18n/client-messages');
vi.mock('next-intl/server', () => ({ getMessages: async () => fr }));
vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  // on the server the language is found by itself; a test says it
  const Provider = actual.NextIntlClientProvider;
  return {
    ...actual,
    NextIntlClientProvider: (props: Parameters<typeof Provider>[0]) => (
      <Provider {...props} locale="fr" timeZone="Europe/Paris" onError={() => {}} />
    ),
  };
});

const { ClientMessages } = await import('./client-messages');

function Words() {
  const t = useTranslations();
  return (
    <p>
      {t('saveBar.discard')} / {t('confirmDialog.cancel')} / {t('profile.title')}
    </p>
  );
}

it('gives the words asked for and those of the shell, and only them', async () => {
  render(await ClientMessages({ of: ['saveBar'], children: <Words /> }));
  expect(screen.getByRole('paragraph')).toHaveTextContent(
    `${fr.saveBar.discard} / ${fr.confirmDialog.cancel} / profile.title`,
  );
});
