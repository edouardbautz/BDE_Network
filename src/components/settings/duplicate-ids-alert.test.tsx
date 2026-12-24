import { cleanup, render, screen } from '@testing-library/react';
import { createTranslator } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import messages from '../../../messages/fr.json';
import { DuplicateIdsAlert } from './duplicate-ids-alert';

vi.mock('next-intl/server', () => ({
  getLocale: async () => 'fr',
  getTranslations: async (namespace: 'settings.duplicateIds') =>
    createTranslator({ locale: 'fr', messages, namespace }),
}));
afterEach(cleanup);

describe('DuplicateIdsAlert', () => {
  it('names the people who gave the same id, by platform, and says what to do', async () => {
    const camille = { login: 'camille', fullName: 'Camille Martin' };
    const bob = { login: 'bob', fullName: 'Bob Leroy' };
    render(
      await DuplicateIdsAlert({
        duplicates: [
          { platform: 'discord', people: [bob, camille] },
          { platform: 'slack', people: [bob, camille] },
        ],
      }),
    );
    expect(screen.getByText('Des membres ont donné le même identifiant')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Discord : Bob Leroy (bob) et Camille Martin (camille)',
      'Slack : Bob Leroy (bob) et Camille Martin (camille)',
    ]);
    expect(screen.getByText(/Demandez-leur de vérifier leur identifiant/)).toBeInTheDocument();
  });
});
