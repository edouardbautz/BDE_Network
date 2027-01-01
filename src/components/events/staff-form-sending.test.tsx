import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import messages from '../../../messages/fr.json';

const { StaffFormSending } = await import('./staff-form-sending');
type Sending = import('./staff-form-sending').Sending;

const URL_OF_FORM = 'https://airtable.com/a/b?prefill_Nom=Jeux';
const show = (over: Partial<Sending> = {}, onSent = vi.fn(async () => ({ href: '#sent' }))) => {
  render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <StaffFormSending
        sending={{
          dateStart: null,
          label: null,
          url: URL_OF_FORM,
          toCopy: [],
          changes: [],
          again: false,
          ...over,
        }}
        onSent={onSent}
      />
    </NextIntlClientProvider>,
  );
  return onSent;
};

afterEach(() => {
  cleanup();
});

describe('sending an event by the staff’s form', () => {
  it('is an ordinary link to another tab, and says nothing is sent until the person says so', async () => {
    const onSent = show();
    const link = screen.getByRole('button', { name: 'Ouvrir le formulaire rempli' });
    expect(link).toHaveAttribute('href', URL_OF_FORM);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');

    link.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(link);
    await waitFor(() => expect(screen.getByText('Avez-vous envoyé le formulaire ?')).toBeVisible());
    expect(onSent).not.toHaveBeenCalled();

    // not yet: the form can be opened again
    fireEvent.click(screen.getByRole('button', { name: 'Pas encore' }));
    expect(screen.getByRole('button', { name: 'Ouvrir le formulaire rempli' })).toBeVisible();
    expect(onSent).not.toHaveBeenCalled();
  });

  it('says it is sent, for the date it is about', async () => {
    const onSent = show({ dateStart: '2027-02-05T17:30:00.000Z', label: 'vendredi 5 février' });
    const link = screen.getByRole('button', {
      name: 'Ouvrir le formulaire rempli (vendredi 5 février)',
    });
    link.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(link);
    const yes = await screen.findByRole('button', { name: "Oui, c'est envoyé" });
    await act(async () => fireEvent.click(yes));
    expect(onSent).toHaveBeenCalledWith('2027-02-05T17:30:00.000Z');
  });

  it('lists what changed and offers the staff that was told otherwise', async () => {
    const onSent = show({ again: true, changes: ['Lieu : Salle B → Foyer'] });
    expect(screen.getByText('Lieu : Salle B → Foyer')).toBeVisible();
    expect(screen.queryByRole('button', { name: "Je l'ai déjà envoyé" })).toBeNull();
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Le staff est déjà prévenu' })),
    );
    expect(onSent).toHaveBeenCalledWith(null);
  });

  it('gives what did not fit to be copied by hand', () => {
    show({ toCopy: [{ label: 'la description', value: 'Un long texte' }] });
    expect(screen.getByText(/Trop long pour être rempli d'avance/)).toBeVisible();
    expect(screen.getByRole('button', { name: /Copier/ })).toBeVisible();
  });
});
