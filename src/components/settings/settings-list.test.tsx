import type { ReactNode } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { createTranslator } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import fr from '../../../messages/fr.json';
import { FORM_SECTIONS, readSection } from '@/lib/settings/sections';

vi.mock('next-intl/server', () => ({
  getTranslations: async (namespace: string) =>
    createTranslator({ locale: 'fr', messages: fr, namespace: namespace as never }),
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children?: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { SettingsList } = await import('./settings-list');
type States = Parameters<typeof SettingsList>[0]['states'];

const all: States = Object.fromEntries(
  Object.keys(fr.settings.list.lines).map((id) => [id, { detail: `${id} today` }]),
);
const show = async (states: States) => render(await SettingsList({ states }));
afterEach(cleanup);

describe('the list of the settings', () => {
  it('leads to every subject, in three groups', async () => {
    await show(all);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Le BDE',
      'Les personnes',
      'La plateforme',
    ]);
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href')!);
    expect(hrefs).toHaveLength(10);
    // every form of the page has its line, and every line that is a form opens one that exists
    for (const section of [...FORM_SECTIONS, 'backups']) {
      expect(hrefs).toContain(`/settings?section=${section}`);
    }
    for (const href of hrefs.filter((one) => one.startsWith('/settings'))) {
      expect(readSection(new URL(href, 'http://x').searchParams.get('section')!)).not.toBeNull();
    }
    expect(hrefs).toEqual(expect.arrayContaining(['/notifications', '/audit-log']));
  });

  it('says what is set, and in words what works or needs a look', async () => {
    await show({
      ...all,
      backups: { detail: 'La dernière cette nuit', health: 'ok' },
      connection: { detail: 'bde.exemple.fr', health: 'attention' },
    });
    const rows = screen.getAllByRole('listitem');
    const row = (name: string) => rows.find((one) => within(one).queryByRole('link', { name }))!;
    expect(row('Sauvegardes')).toHaveTextContent('La dernière cette nuit');
    expect(row('Sauvegardes')).toHaveTextContent('En ordre');
    expect(row('Adresse et connexion avec 42')).toHaveTextContent('À voir');
    expect(row('Propriétaires')).not.toHaveTextContent(/En ordre|À voir/);
  });

  it('leaves out a line with no state, and a group with no line', async () => {
    await show({ backups: { detail: 'x' } });
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getAllByRole('heading')).toHaveLength(1);
  });
});
