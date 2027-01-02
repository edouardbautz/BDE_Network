import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { staffFormPreset, type StaffForm } from '@/lib/events/staff-form';
import { writeFormFile } from '@/lib/events/staff-import';
import type { StaffTemplate } from '@/lib/events/staff-template';
import { airtableTemplate, defaultTemplate } from '@/lib/events/staff-template-default';
import messages from '../../../messages/fr.json';

const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  google: vi.fn(),
  airtable: vi.fn(),
  previous: vi.fn(),
}));
vi.mock('@/app/[locale]/(app)/settings/actions', () => ({
  saveStaffForm: mocks.save,
  readGoogleQuestions: mocks.google,
  readAirtableTables: mocks.airtable,
  previousStaffForms: mocks.previous,
}));

const { StaffFormSection } = await import('./staff-form-section');
const { UnsavedSections } = await import('../unsaved-sections');

const ADDRESS = 'https://airtable.com/app1/shr1';
const AIRTABLE = airtableTemplate('fr');
const USUAL = defaultTemplate('fr');
const saved = (over: Partial<StaffForm> = {}): StaffForm => ({
  ...staffFormPreset('airtable'),
  url: ADDRESS,
  ...over,
});

const show = (form: StaffForm | null, template: StaffTemplate = form ? AIRTABLE : USUAL) =>
  render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <UnsavedSections>
        <StaffFormSection
          settings={{
            delivery: form ? 'form' : 'platform',
            form,
            template,
            locale: 'fr',
            timezone: 'Europe/Paris',
          }}
          login="paula"
        />
      </UnsavedSections>
    </NextIntlClientProvider>,
  );
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () => press('Enregistrer');
interface Sent {
  delivery: string;
  form: StaffForm | null;
  template: StaffTemplate | null;
}
const sent = async () => {
  await waitFor(() => expect(mocks.save).toHaveBeenCalled());
  return mocks.save.mock.calls[0]?.[0] as Sent;
};
const trial = () => screen.queryByRole('button', { name: 'Essayer le formulaire' });
const filled = () => new URL(trial()!.getAttribute('href')!).searchParams;
const fields = () =>
  within(screen.getByRole('list', { name: 'Champs' }))
    .getAllByRole('listitem')
    .filter((item) => item.querySelector('[aria-expanded]'))
    .map((item) => item.querySelector('.text-body-strong')!.textContent);
const open = (name: string) => press(new RegExp(`^${name}`));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.save.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

describe('how the staff receives the events', () => {
  it('asks nothing about a form while the staff works on the platform', () => {
    show(null);
    expect(screen.getByRole('radio', { name: /Sur la plateforme/ })).toBeChecked();
    expect(screen.queryByLabelText('Adresse du formulaire')).toBeNull();
    expect(fields()).toHaveLength(14);
  });

  it('saves the address and the names of Airtable together', async () => {
    show(null);
    fireEvent.click(screen.getByRole('radio', { name: /Par son propre formulaire/ }));
    type('Adresse du formulaire', ADDRESS);
    // the fields have no name in the form of the staff yet
    expect(trial()).toBeNull();
    press('Modèle');
    press('42 Nice (Airtable)');
    expect(trial()).not.toBeNull();
    save();
    expect(await sent()).toEqual({ delivery: 'form', form: saved(), template: AIRTABLE });
  });

  it('going back to the platform keeps the form that was saved', async () => {
    show(saved());
    fireEvent.click(screen.getByRole('radio', { name: /Sur la plateforme/ }));
    save();
    expect(await sent()).toEqual({ delivery: 'platform', form: null, template: null });
  });

  it('tries what is on the screen in another tab, with an invented event in the name of the owner', () => {
    show(saved());
    const link = trial()!;
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(filled().get("prefill_Login de l'organisateur")).toBe('paula');
    open("Login de l'organisateur");
    type('Nom dans le formulaire du staff', 'Qui');
    expect(filled().get('prefill_Qui')).toBe('paula');
  });

  it('reads the fields of a link of Google Forms that is pasted, and keeps the address without them', async () => {
    show(null);
    fireEvent.click(screen.getByRole('radio', { name: /Par son propre formulaire/ }));
    type(
      'Adresse du formulaire',
      'https://docs.google.com/forms/d/e/abc/viewform?usp=pp_url&entry.1=Mon+nom&entry.2=2027-01-31',
    );
    expect(screen.getByText(/2 champs trouvés/)).toBeInTheDocument();
    expect(screen.getByText("Valeur dans l'adresse : Mon nom")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Champ qui correspond à Mon nom'), {
      target: {
        value: [
          ...screen.getByLabelText<HTMLSelectElement>('Champ qui correspond à Mon nom').options,
        ].find(({ text }) => text === 'Nom')!.value,
      },
    });
    save();
    const { form, template } = await sent();
    expect(form).toMatchObject({
      provider: 'google',
      url: 'https://docs.google.com/forms/d/e/abc/viewform?usp=pp_url',
      yes: 'Oui',
    });
    expect(template!.fields.filter(({ externalName }) => externalName)).toEqual([
      expect.objectContaining({ id: 'title', externalName: 'entry.1' }),
    ]);
  });

  it('has the answers the staff may give: the repeated events, and a reminder or none', async () => {
    show(saved());
    type('Événement qui se répète', 'date');
    type('Rappel si oublié', '0');
    save();
    expect((await sent()).form).toMatchObject({ series: 'date', reminderDays: 0 });
    // the fields did not change: they are not sent
    expect((await sent()).template).toBeNull();
  });

  it('shows a refusal at its field and keeps what was typed', async () => {
    mocks.save.mockResolvedValue({ ok: false, code: 'staffFormAddress', field: 'url' });
    show(saved());
    const address = screen.getByLabelText('Adresse du formulaire');
    fireEvent.change(address, { target: { value: 'http://airtable.com/a' } });
    save();
    await waitFor(() => expect(address).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByRole('alert')).toHaveTextContent('https://');
    expect(address).toHaveValue('http://airtable.com/a');
  });
});

describe('the fields of the form', () => {
  it('are added, moved and removed, and said to a screen reader', async () => {
    show(null);
    press('Ajouter un champ');
    type('Question', 'Budget prévu');
    press('Monter Budget prévu');
    expect(screen.getByText('Budget prévu : place 14 sur 15.')).toBeInTheDocument();
    open('Genre');
    press('Retirer le champ Genre');
    expect(screen.getByText('Genre retiré.')).toBeInTheDocument();
    save();
    const ids = (await sent()).template!.fields.map(({ id }) => id);
    expect(ids).toHaveLength(14);
    expect(ids).not.toContain('kind');
    expect(ids.slice(-2)).toEqual(['budget-prevu', 'keywords']);
  });

  it('keep their identifier under another name, and get another one when their answers could not be read', async () => {
    show(null);
    open('Nombre max de personnes');
    type('Question', 'Places');
    type('Type de réponse', 'longText');
    open('Disponible pour');
    type('Question', 'Public');
    save();
    const { template } = await sent();
    expect(template!.fields.find(({ label }) => label === 'Places')!.id).not.toBe('max-people');
    expect(template!.fields.find(({ label }) => label === 'Public')!.id).toBe('audience');
  });

  it('are not saved with something missing: the field opens and says what', async () => {
    show(null);
    press('Ajouter un champ');
    save();
    expect(await screen.findByText('Donnez un nom à ce champ.')).toBeInTheDocument();
    expect(mocks.save).not.toHaveBeenCalled();
  });
});

describe('a form to start from', () => {
  const SOURCE = 'Son adresse, ou ses questions copiées';
  const byItsForm = () =>
    fireEvent.click(screen.getByRole('radio', { name: /Par son propre formulaire/ }));
  const GOOGLE = `https://docs.google.com/forms/d/e/${'a'.repeat(30)}/viewform`;
  const room = { label: 'Salle', type: 'shortText', required: true, externalName: 'entry.5' };

  it('is read from the pasted questions, opens the one to check and saves nothing', () => {
    show(null);
    type(SOURCE, "Nom de l'event *\nBudget *\nEnvoyer");
    press('Lire les questions');
    expect(fields()).toEqual(["Nom de l'event *", 'Budget *']);
    expect(screen.getByText('À vérifier')).toBeInTheDocument();
    expect(screen.getByLabelText('Question')).toHaveValue('Budget');
    expect(screen.getByText(/2 champs proposés/)).toBeInTheDocument();
    expect(screen.getByText(/Ne seront plus demandés/)).toHaveTextContent('Genre');
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('takes the questions of an Airtable for the names of its fields, and says so', async () => {
    show(null);
    byItsForm();
    type('Adresse du formulaire', ADDRESS);
    type(SOURCE, "Nom de l'event *\nDate de début *");
    press('Lire les questions');
    expect(screen.getByText(/supposés porter le nom de leurs questions/)).toBeInTheDocument();
    expect(filled().get("prefill_Nom de l'event")).toBe('Essai du formulaire');
    save();
    expect((await sent()).template!.fields.map(({ externalName }) => externalName)).toEqual([
      "Nom de l'event",
      'Date de début',
    ]);
  });

  it('is read from the address of a Google form that was given once, which also says its kind', async () => {
    mocks.google.mockResolvedValue({ ok: true, url: GOOGLE, fields: [room] });
    show(null);
    byItsForm();
    type('Adresse du formulaire', 'https://forms.gle/abcde');
    expect(screen.getByLabelText(SOURCE)).toHaveValue('https://forms.gle/abcde');
    press('Lire les questions');
    await waitFor(() => expect(fields()).toEqual(['Salle *']));
    expect(mocks.google).toHaveBeenCalledWith('https://forms.gle/abcde');
    save();
    // a short address does not pass on what the form is filled with: the whole one is kept
    expect((await sent()).form).toMatchObject({ provider: 'google', url: GOOGLE, yes: 'Oui' });
  });

  it('says why a form was not read, and what works instead', async () => {
    mocks.google.mockResolvedValue({ ok: false, problem: 'private' });
    show(null);
    type(SOURCE, 'https://forms.gle/abcde');
    press('Lire les questions');
    expect(await screen.findByText(/demande de se connecter/)).toHaveTextContent(
      'copiez plutôt ses questions',
    );
    type(SOURCE, 'https://airtable.com/shrOnlyTheForm');
    expect(screen.queryByRole('alert')).toBeNull();
    press('Lire les questions');
    expect(screen.getByRole('alert')).toHaveTextContent('ne peut pas être lue');
    expect(mocks.airtable).not.toHaveBeenCalled();
  });

  it('is read from Airtable with a token that is used once and never kept', async () => {
    mocks.airtable.mockResolvedValue({ ok: false, problem: 'token' });
    show(null);
    type(SOURCE, 'https://airtable.com/appABCDEFGHIJKLMN');
    press('Lire les questions');
    expect(mocks.airtable).not.toHaveBeenCalled();
    type('Jeton Airtable (facultatif)', 'pat.secret');
    press('Lire les questions');
    expect(await screen.findByText(/Airtable refuse ce jeton/)).toBeInTheDocument();
    expect(mocks.airtable).toHaveBeenCalledWith(
      'https://airtable.com/appABCDEFGHIJKLMN',
      'pat.secret',
    );
    expect(screen.getByLabelText('Jeton Airtable (facultatif)')).toHaveValue('');
  });

  it('is the file of another BDE, or nothing when the file is something else', async () => {
    const { container } = show(null);
    press('Fichier');
    const give = (text: string) =>
      fireEvent.change(container.querySelector('input[type=file]')!, {
        target: { files: [new File([text], 'f.json', { type: 'application/json' })] },
      });
    give('{"fields":[]}');
    await screen.findByText(/n'est pas un formulaire de BDE Network/);
    give(
      writeFormFile({
        fields: [{ ...AIRTABLE.fields[0]!, source: '__proto__' as never }],
      }),
    );
    expect(await screen.findByText(/n'est pas un formulaire de BDE Network/)).toBeInTheDocument();
    give(writeFormFile({ fields: AIRTABLE.fields.slice(0, 2) }));
    await waitFor(() => expect(fields()).toHaveLength(2));
  });

  it('is a version that was replaced', async () => {
    mocks.previous.mockResolvedValue([
      {
        at: '2027-01-01T10:00:00.000Z',
        login: 'bob',
        template: { fields: AIRTABLE.fields.slice(0, 3) },
      },
    ]);
    show(null);
    press('Versions précédentes');
    expect(await screen.findByText(/par bob/)).toHaveTextContent('3 champs');
    press(/Reprendre/);
    await waitFor(() => expect(fields()).toHaveLength(3));
  });
});
