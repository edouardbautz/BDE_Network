import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { staffFormPreset, type StaffForm } from '@/lib/events/staff-form';
import messages from '../../../messages/fr.json';

const mocks = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock('@/app/[locale]/(app)/settings/actions', () => ({ saveStaffForm: mocks.save }));

const { StaffFormSection } = await import('./staff-form-section');
const { UnsavedSections } = await import('../unsaved-sections');

const AIRTABLE = 'https://airtable.com/app1/shr1';
const saved = (over: Partial<StaffForm> = {}): StaffForm => ({
  ...staffFormPreset('airtable'),
  url: AIRTABLE,
  ...over,
});

const show = (form: StaffForm | null, delivery: 'platform' | 'form' = form ? 'form' : 'platform') =>
  render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <UnsavedSections>
        <StaffFormSection settings={{ delivery, form, timezone: 'Europe/Paris' }} login="paula" />
      </UnsavedSections>
    </NextIntlClientProvider>,
  );
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
const sent = () => mocks.save.mock.calls[0]?.[0] as { delivery: string; form: StaffForm | null };
const trial = () => screen.queryByRole('button', { name: 'Essayer le formulaire' });

beforeEach(() => mocks.save.mockReset().mockResolvedValue({ ok: true }));
afterEach(cleanup);

describe('how the staff receives the events', () => {
  it('asks nothing about a form while the staff works on the platform', () => {
    show(null);
    expect(screen.getByRole('radio', { name: /Sur la plateforme/ })).toBeChecked();
    expect(screen.queryByLabelText('Adresse du formulaire')).toBeNull();
  });

  it('starts from the fields of Airtable, and saves the form with its address', async () => {
    show(null);
    fireEvent.click(screen.getByRole('radio', { name: /Par son propre formulaire/ }));
    expect(trial()).toBeNull();
    fireEvent.change(screen.getByLabelText('Adresse du formulaire'), {
      target: { value: AIRTABLE },
    });
    save();
    await waitFor(() => expect(mocks.save).toHaveBeenCalled());
    expect(sent()).toEqual({ delivery: 'form', form: saved() });
  });

  it('going back to the platform keeps the form that was saved', async () => {
    show(saved());
    fireEvent.click(screen.getByRole('radio', { name: /Sur la plateforme/ }));
    save();
    await waitFor(() => expect(mocks.save).toHaveBeenCalled());
    expect(sent()).toEqual({ delivery: 'platform', form: null });
  });

  it('tries what is on the screen in another tab, with an invented event in the name of the owner', () => {
    show(saved());
    const link = trial()!;
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    const values = () => new URL(trial()!.getAttribute('href')!).searchParams;
    expect(values().get("prefill_Login de l'organisateur")).toBe('paula');
    fireEvent.change(screen.getByLabelText('Nom du champ 1'), { target: { value: 'Qui' } });
    expect(values().get('prefill_Qui')).toBe('paula');
  });

  it('reads the fields of a link of Google Forms that is pasted, and keeps the address without them', async () => {
    show(null);
    fireEvent.click(screen.getByRole('radio', { name: /Par son propre formulaire/ }));
    fireEvent.change(screen.getByLabelText('Adresse du formulaire'), {
      target: {
        value:
          'https://docs.google.com/forms/d/e/abc/viewform?usp=pp_url&entry.1=Mon+nom&entry.2=2027-01-31',
      },
    });
    expect(screen.getByLabelText('Modèle')).toHaveValue('google');
    expect(screen.getByText(/2 champs trouvés/)).toBeInTheDocument();
    expect(screen.getByText("Dans l'adresse collée : Mon nom")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Ce que la plateforme met dans entry.1'), {
      target: { value: 'title' },
    });
    save();
    await waitFor(() => expect(mocks.save).toHaveBeenCalled());
    expect(sent().form).toMatchObject({
      provider: 'google',
      url: 'https://docs.google.com/forms/d/e/abc/viewform?usp=pp_url',
      fields: [{ info: 'title', name: 'entry.1' }],
      yes: 'Oui',
    });
  });

  it('lets the choices be written as in the form, and says when one is missing', () => {
    show(saved());
    fireEvent.click(screen.getByRole('button', { name: 'Choix Disponible pour ?' }));
    fireEvent.change(screen.getByLabelText('Les deux'), { target: { value: '' } });
    expect(trial()).toBeNull();
    expect(screen.getByText(/Il manque un choix/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Les deux'), { target: { value: 'Tous' } });
    expect(
      new URL(trial()!.getAttribute('href')!).searchParams.get('prefill_Disponible pour ?'),
    ).toBe('Tous');
  });

  it('has the two answers the staff may give: the repeated events, and the box that must be ticked', async () => {
    show(saved());
    fireEvent.change(screen.getByLabelText('Événement qui se répète'), {
      target: { value: 'date' },
    });
    fireEvent.change(screen.getByLabelText("Case « Liste d'attente »"), {
      target: { value: 'always' },
    });
    fireEvent.change(screen.getByLabelText('Rappel si oublié'), { target: { value: '0' } });
    save();
    await waitFor(() => expect(mocks.save).toHaveBeenCalled());
    expect(sent().form).toMatchObject({ series: 'date', waitingList: 'always', reminderDays: 0 });
  });

  it('shows a refusal at its field and keeps what was typed', async () => {
    mocks.save.mockResolvedValue({ ok: false, code: 'staffFormAddress', field: 'url' });
    show(null);
    fireEvent.click(screen.getByRole('radio', { name: /Par son propre formulaire/ }));
    const address = screen.getByLabelText('Adresse du formulaire');
    fireEvent.change(address, { target: { value: 'http://airtable.com/a' } });
    save();
    await waitFor(() => expect(address).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByRole('alert')).toHaveTextContent('https://');
    expect(address).toHaveValue('http://airtable.com/a');
  });

  it('adds and removes a field', () => {
    show(saved());
    const list = screen.getByRole('list', { name: 'Champs du formulaire' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(14);
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le champ Genre' }));
    expect(new URL(trial()!.getAttribute('href')!).searchParams.has('prefill_Genre')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un champ' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(14);
  });
});
