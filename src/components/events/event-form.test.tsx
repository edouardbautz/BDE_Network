import type { ComponentProps, ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventFormState } from '@/app/[locale]/(app)/events/actions';
import type { RawEventInput } from '@/lib/events/input';
import { NO_REPEAT } from '@/lib/events/repeat-input';
import type { TemplateField } from '@/lib/events/staff-template';
import { defaultTemplate } from '@/lib/events/staff-template-default';

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key}${JSON.stringify(values)}` : key,
  useLocale: () => 'fr',
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children?: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const { EventForm } = await import('./event-form');

const categories = [
  { key: 'soiree', label: 'Soirée' },
  { key: 'sport', label: 'Sport' },
];
const members = [{ login: 'alice', name: 'Alice A' }];

const empty: RawEventInput = {
  title: '',
  description: '',
  location: '',
  categoryKey: 'soiree',
  startsAt: '',
  endsAt: '',
  ...NO_REPEAT,
  status: 'DRAFT',
  assigneeLogins: [],
  staff: { organizer: ['alice'] },
};
const complete: RawEventInput = {
  ...empty,
  title: 'Soirée de rentrée',
  description: 'Venez nombreux',
  location: 'Salle B',
  startsAt: '2026-10-10T20:00',
  endsAt: '2026-10-10T23:00',
};

const FORM = defaultTemplate('fr');
const action = vi.fn(async (): Promise<EventFormState> => ({}));

describe('a copy of another event', () => {
  const start = () => document.querySelector<HTMLInputElement>('#startsAt')!;
  const end = () => document.querySelector<HTMLInputElement>('#endsAt')!;
  const renderCopy = () =>
    render(
      <EventForm
        action={action}
        initial={{ ...complete, startsAt: '', endsAt: '' }}
        duplicate={{ id: 'evt1', durationMs: 3 * 3_600_000 }}
        categories={categories}
        members={members}
        timeZone="Europe/Paris"
        cancelHref="/events/evt1"
        statusChoices={['DRAFT', 'CONFIRMED']}
        isEditing={false}
        template={null}
      />,
    );

  it('cannot be sent before a date is chosen', () => {
    action.mockClear();
    renderCopy();
    fireEvent.click(screen.getByRole('button', { name: 'form.submit.DRAFT' }));
    expect(start()).toHaveAttribute('aria-invalid', 'true');
    expect(action).not.toHaveBeenCalled();
  });

  it('gives the end the duration of the original, until somebody types an end', () => {
    renderCopy();
    fireEvent.change(start(), { target: { value: '2026-11-07T20:00' } });
    expect(end().value).toBe('2026-11-07T23:00');
    fireEvent.change(start(), { target: { value: '2026-11-14T22:30' } });
    expect(end().value).toBe('2026-11-15T01:30');
    fireEvent.change(end(), { target: { value: '2026-11-15T03:00' } });
    fireEvent.change(start(), { target: { value: '2026-11-14T21:00' } });
    expect(end().value).toBe('2026-11-15T03:00');
  });

  it('says which event it comes from; a new event says nothing', () => {
    renderCopy();
    expect(document.querySelector('[name=duplicatedFrom]')).toHaveValue('evt1');
    cleanup();
    renderForm(complete);
    expect(document.querySelector('[name=duplicatedFrom]')).toBeNull();
    fireEvent.change(start(), { target: { value: '2026-11-07T20:00' } });
    // nobody typed an end: the event keeps its length
    expect(end().value).toBe('2026-11-07T23:00');
  });
});

function renderForm(
  initial: RawEventInput,
  statusChoices: ComponentProps<typeof EventForm>['statusChoices'] = ['DRAFT', 'CONFIRMED'],
  intra = false,
) {
  const view = render(
    <EventForm
      action={action}
      initial={initial}
      categories={categories}
      members={members}
      timeZone="Europe/Paris"
      cancelHref="/events"
      statusChoices={statusChoices}
      isEditing={false}
      template={intra ? FORM : null}
    />,
  );
  return { ...view, form: view.container.querySelector('form') as HTMLFormElement };
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(new RegExp(label)), { target: { value } });

beforeEach(() => {
  action.mockClear();
});
afterEach(cleanup);

describe('EventForm — required fields', () => {
  it('flags the six required fields, and only those, with a quiet asterisk and aria-required', () => {
    renderForm(empty);

    for (const label of [
      'form.title',
      'form.startsAt',
      'form.endsAt',
      'form.location',
      'form.description',
    ]) {
      const input = screen.getByLabelText(new RegExp(label));
      expect(input).toBeRequired();
      expect(input).toHaveAttribute('aria-required', 'true');
    }
    // the category is a group of choices: one of them is required, and the first is chosen from the start
    expect(screen.getByRole('radio', { name: 'Soirée' })).toBeRequired();
    expect(screen.getByRole('radio', { name: 'Soirée' })).toBeChecked();
    // 6 asterisks, decorative (hidden from assistive technology)
    const marks = screen.getAllByText('*', { selector: 'span' });
    expect(marks).toHaveLength(6);
    marks.forEach((mark) => expect(mark).toHaveAttribute('aria-hidden', 'true'));
    expect(screen.getByText('form.requiredLegend')).toBeInTheDocument();
  });

  it('keeps the members in charge, status and repetition optional', () => {
    renderForm(empty);
    expect(screen.getByLabelText(/form.status/)).not.toBeRequired();
    expect(screen.getByLabelText('label')).not.toBeRequired();
    expect(screen.getByRole('checkbox', { name: /Alice A/ })).not.toBeRequired();
    expect(screen.getByText('(form.optional)')).toBeInTheDocument();
  });

  it('asks how the series ends only once a repetition is chosen, and requires the date by default', () => {
    renderForm(complete);
    expect(screen.queryByLabelText('untilLabel')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('label'), { target: { value: 'WEEKLY' } });
    expect(screen.getByLabelText('untilLabel')).toBeEnabled();
    expect(screen.getByLabelText('countLabel')).toBeDisabled();
  });
});

describe('EventForm — validation before sending', () => {
  it('shows an error under every empty required field and does not submit', () => {
    const { form } = renderForm(empty);
    fireEvent.submit(form);

    expect(action).not.toHaveBeenCalled();
    for (const id of ['title', 'description', 'location', 'startsAt', 'endsAt']) {
      const input = document.getElementById(id) as HTMLElement;
      expect(input).toHaveAttribute('aria-invalid', 'true');
      // the description also says what it accepts (the help under the field is part of its description)
      expect(input).toHaveAccessibleDescription(
        id === 'description' ? 'form.errors.required help' : 'form.errors.required',
      );
    }
    // the optional/valid ones are not flagged
    expect(screen.getByRole('radio', { name: 'Soirée' })).not.toHaveAttribute('aria-invalid');
  });

  it('moves the focus to the first field to fix', () => {
    const { form } = renderForm(empty);
    fireEvent.submit(form);
    expect(document.activeElement).toBe(document.getElementById('title'));
  });

  it('treats whitespace-only text as empty', () => {
    const { form } = renderForm({ ...complete, description: '   ', location: '  ' });
    fireEvent.submit(form);

    expect(action).not.toHaveBeenCalled();
    expect(document.getElementById('description')).toHaveAttribute('aria-invalid', 'true');
    expect(document.getElementById('location')).toHaveAttribute('aria-invalid', 'true');
  });

  it('explains an end that is not after the start', () => {
    const { form } = renderForm({ ...complete, endsAt: '2026-10-10T19:00' });
    fireEvent.submit(form);
    expect(document.getElementById('endsAt')).toHaveAccessibleDescription(
      'form.errors.endBeforeStart',
    );
  });

  it('clears each message as soon as the field is fixed', () => {
    const { form } = renderForm(empty);
    fireEvent.submit(form);
    expect(document.getElementById('title')).toHaveAttribute('aria-invalid', 'true');

    type('form.title', 'Soirée');
    expect(document.getElementById('title')).not.toHaveAttribute('aria-invalid');
    expect(document.getElementById('description')).toHaveAttribute('aria-invalid', 'true');
  });

  it('submits once everything required is filled in', () => {
    const { form } = renderForm(complete);
    fireEvent.submit(form);
    expect(document.querySelector('[aria-invalid="true"]')).toBeNull();
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('allows submitting without any member in charge', () => {
    const { form } = renderForm({ ...complete, assigneeLogins: [] });
    fireEvent.submit(form);
    expect(action).toHaveBeenCalledTimes(1);
  });
});

describe('EventForm — the statuses a person may choose', () => {
  const options = () =>
    [...screen.getByLabelText(/form.status/).querySelectorAll('option')].map((o) => o.value);

  it('offers a validator draft and confirmed, with the help that says confirming notifies', () => {
    renderForm(complete);
    expect(options()).toEqual(['DRAFT', 'CONFIRMED']);
    expect(screen.getByText('form.statusHelp')).toBeTruthy();
  });

  it('offers somebody who only proposes draft and proposed, never confirmed, with its own help', () => {
    renderForm({ ...complete, status: 'PROPOSED' }, ['DRAFT', 'PROPOSED']);
    expect(options()).toEqual(['DRAFT', 'PROPOSED']);
    expect((screen.getByLabelText(/form.status/) as HTMLSelectElement).value).toBe('PROPOSED');
    expect(screen.getByText('form.statusHelpProposer')).toBeTruthy();
    expect(screen.queryByText('form.statusHelp')).toBeNull();
  });
});

describe('EventForm — the intra fields', () => {
  const filled: RawEventInput = {
    ...complete,
    staff: {
      organizer: ['alice'],
      audience: ['both'],
      'max-people': ['60'],
      'waiting-list': ['yes'],
      kind: ['meet-meet-up'],
      'unsubscribe-hours': ['24'],
      keywords: ['bde'],
    },
  };

  it('are not in the form unless the events are sent to the staff', () => {
    renderForm(complete);
    expect(document.getElementById('staff-kind')).toBeNull();
    expect(screen.queryByText('title')).toBeNull();
  });

  it('asks for all of them, each marked required, with the author as organizer', () => {
    renderForm(complete, undefined, true);
    expect(screen.getByText('title')).toBeInTheDocument();
    expect(screen.getByLabelText(/Login de l'organisateur/)).toHaveValue('alice');
    for (const id of [
      'staff-organizer',
      'staff-max-people',
      'staff-kind',
      'staff-unsubscribe-hours',
      'staff-keywords',
    ]) {
      expect(document.getElementById(id)).toHaveAttribute('aria-required', 'true');
    }
    expect(document.querySelectorAll('input[type=radio][name^=staff-]')).toHaveLength(5);
  });

  it('refuses to submit without them and puts the focus on the first one that is missing', () => {
    const { form } = renderForm(complete, undefined, true);
    fireEvent.submit(form);
    expect(action).not.toHaveBeenCalled();
    expect(document.getElementById('staff-max-people')).toHaveAccessibleDescription(
      'form.errors.required',
    );
    expect(document.getElementById('staff-kind')).toHaveAccessibleDescription(
      'form.errors.required',
    );
    expect(document.querySelector('input[name="staff-audience"]')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  it('submits when they are there', () => {
    const { form } = renderForm(filled, undefined, true);
    fireEvent.submit(form);
    expect(document.querySelector('[aria-invalid="true"]')).toBeNull();
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('offers the kinds of the intra, grouped, and the audience and waiting list as choices', () => {
    renderForm(filled, undefined, true);
    const select = document.getElementById('staff-kind') as HTMLSelectElement;
    expect([...select.options].map((option) => option.value)).toContain('speed-working-hackathon');
    expect([...select.querySelectorAll('optgroup')].map((group) => group.label)).toEqual([
      'Pedago',
      'Meet',
      'Speed working',
    ]);
    expect(screen.getByRole('radio', { name: 'Les deux' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'yes' })).toBeChecked();
  });

  it('adds a keyword with Enter or a comma, once, and removes it with its button', () => {
    renderForm({ ...filled, staff: { ...filled.staff, keywords: [] } }, undefined, true);
    const input = document.getElementById('staff-keywords') as HTMLInputElement;
    const hidden = () =>
      [
        ...document.querySelectorAll<HTMLInputElement>(
          'input[name="staff-keywords"][type="hidden"]',
        ),
      ].map((field) => field.value);

    fireEvent.change(input, { target: { value: 'jeux' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.change(input, { target: { value: 'Jeux' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.change(input, { target: { value: 'soirée' } });
    fireEvent.keyDown(input, { key: ',' });
    expect(hidden()).toEqual(['jeux', 'soirée']);

    fireEvent.click(screen.getByRole('button', { name: 'wordRemove{"word":"jeux"}' }));
    expect(hidden()).toEqual(['soirée']);
  });

  it('tells an event written before them that they are asked now', () => {
    renderForm({ ...complete }, undefined, true);
    expect(screen.queryByText('missing')).toBeNull();
    cleanup();
    render(
      <EventForm
        action={action}
        initial={complete}
        categories={categories}
        members={members}
        timeZone="Europe/Paris"
        cancelHref="/events"
        statusChoices={['DRAFT']}
        isEditing
        template={FORM}
        staffMissing
      />,
    );
    expect(screen.getByText('missing')).toBeInTheDocument();
  });
});

describe('EventForm — what is prefilled for the staff', () => {
  const last = {
    ...complete,
    staff: {
      organizer: ['bob'],
      audience: ['both'],
      kind: ['meet-meet-up'],
      'unsubscribe-hours': ['24'],
    },
  };
  const open = (kept: string[]) =>
    render(
      <EventForm
        action={action}
        initial={last}
        categories={categories}
        members={members}
        timeZone="Europe/Paris"
        cancelHref="/events"
        statusChoices={['DRAFT', 'CONFIRMED']}
        isEditing={false}
        template={FORM}
        kept={kept}
      />,
    );
  const marks = () =>
    [...document.querySelectorAll('[id$="-prefilled"]')].map((mark) => mark.id).sort();

  it('marks each field that comes from the last event, and only those, for the eye and a screen reader', () => {
    open(['organizer', 'audience', 'kind', 'unsubscribe-hours']);
    expect(screen.getByText('descriptionPrefilled')).toBeInTheDocument();
    expect(marks()).toEqual([
      'staff-audience-prefilled',
      'staff-kind-prefilled',
      'staff-organizer-prefilled',
      'staff-unsubscribe-hours-prefilled',
    ]);
    expect(document.getElementById('staff-kind')).toHaveAccessibleDescription('prefilled');
    expect(document.getElementById('staff-max-people')).not.toHaveAccessibleDescription();
  });

  it('takes the mark off a field once the person changes it', () => {
    open(['organizer', 'audience', 'kind', 'unsubscribe-hours']);
    fireEvent.change(document.getElementById('staff-kind') as HTMLElement, {
      target: { value: 'association' },
    });
    fireEvent.click(document.querySelector('input[name="staff-audience"]') as HTMLElement);
    expect(marks()).toEqual(['staff-organizer-prefilled', 'staff-unsubscribe-hours-prefilled']);
  });

  it('marks nothing on a first event', () => {
    open([]);
    expect(screen.getByText('description')).toBeInTheDocument();
    expect(marks()).toEqual([]);
  });
});

describe('EventForm — the form the staff asks', () => {
  const field = (over: Partial<TemplateField>): TemplateField => ({
    id: 'room',
    label: 'Salle',
    type: 'shortText',
    required: false,
    answer: 'asked',
    ...over,
  });
  const show = (fields: TemplateField[], staff: RawEventInput['staff'] = {}) =>
    render(
      <EventForm
        action={action}
        initial={{ ...complete, staff }}
        categories={categories}
        members={members}
        timeZone="Europe/Paris"
        cancelHref="/events"
        statusChoices={['DRAFT', 'CONFIRMED']}
        isEditing={false}
        template={{ fields }}
      />,
    );
  const options = [
    { id: 'a', label: 'Amphi' },
    { id: 'b', label: 'Bocal' },
  ];

  it('draws each type of answer with the control it needs, and its help', () => {
    show(
      [
        field({ help: 'Laquelle ?' }),
        field({ id: 'text', label: 'Texte', type: 'longText' }),
        field({ id: 'size', label: 'Places', type: 'number', min: 1, max: 9 }),
        field({ id: 'day', label: 'Jour', type: 'date' }),
        field({ id: 'hour', label: 'Heure', type: 'time' }),
        field({ id: 'loud', label: 'Bruit', type: 'checkbox' }),
        field({ id: 'one', label: 'Une', type: 'choice', options }),
        field({ id: 'many', label: 'Plusieurs', type: 'choices', options }),
      ],
      { many: ['b'], loud: ['yes'] },
    );
    expect(screen.getByLabelText('Salle')).toHaveAccessibleDescription('Laquelle ?');
    expect(screen.getByLabelText('Texte').tagName).toBe('TEXTAREA');
    expect(screen.getByLabelText('Places')).toHaveAttribute('max', '9');
    expect(screen.getByLabelText('Jour')).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText('Heure')).toHaveAttribute('type', 'time');
    expect(screen.getByRole('checkbox', { name: 'Bruit' })).toBeChecked();
    // a choice that may be left out has a way back to none
    const choices = [...document.querySelectorAll<HTMLInputElement>('[name=staff-one]')];
    expect(choices.map(({ value }) => value)).toEqual(['', 'a', 'b']);
    expect(screen.getByRole('checkbox', { name: 'Bocal' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Amphi' })).not.toBeChecked();
  });

  it('asks nothing when everything is taken from the event', () => {
    show([field({ id: 'name', answer: 'event', source: 'title' })]);
    expect(screen.queryByText('title')).toBeNull();
  });

  it('starts an answer from what is typed in the event, until somebody writes there', () => {
    show([field({ id: 'name', label: 'Affiche', answer: 'prefilled', source: 'title' })]);
    const poster = () => screen.getByLabelText('Affiche') as HTMLInputElement;
    type('form.title', 'Nouveau titre');
    expect(poster().value).toBe('Nouveau titre');
    fireEvent.change(poster(), { target: { value: 'Le mien' } });
    type('form.title', 'Encore un autre');
    expect(poster().value).toBe('Le mien');
  });

  it('keeps what was typed when the form changed meanwhile, says so, and asks the new fields', async () => {
    action.mockResolvedValueOnce({
      formError: 'formChanged',
      values: { ...complete, staff: { room: ['B12'] } },
      template: { fields: [field({ label: 'Salle ?' }), field({ id: 'budget', label: 'Budget' })] },
    } as EventFormState);
    const view = show([field({ required: true })]);
    fireEvent.change(screen.getByLabelText(/Salle/), { target: { value: 'B12' } });
    fireEvent.submit(view.container.querySelector('form')!);
    expect(await screen.findByLabelText('Budget')).toBeInTheDocument();
    expect(screen.getByLabelText('Salle ?')).toHaveValue('B12');
    expect(screen.getByText('form.formErrors.formChanged')).toBeInTheDocument();
  });
});

describe('EventForm — the button says what the choice does', () => {
  const button = (name: string) => screen.getByRole('button', { name });
  const choose = (status: string) =>
    fireEvent.change(document.querySelector('#status')!, { target: { value: status } });

  it('for somebody who can confirm: keeps the draft, or creates and confirms', () => {
    renderForm({ ...complete, status: 'DRAFT' });
    expect(button('form.submit.DRAFT')).toHaveAttribute('type', 'submit');
    choose('CONFIRMED');
    expect(button('form.submit.CONFIRMED')).toHaveAttribute('type', 'submit');
    expect(screen.queryByRole('button', { name: 'form.submit.DRAFT' })).toBeNull();
  });

  it('for somebody who proposes: sends the proposal, or keeps the draft', () => {
    renderForm({ ...complete, status: 'PROPOSED' }, ['DRAFT', 'PROPOSED']);
    expect(button('form.submit.PROPOSED')).toHaveAttribute('type', 'submit');
    choose('DRAFT');
    expect(button('form.submit.DRAFT')).toHaveAttribute('type', 'submit');
  });

  it('explains each choice in the list itself', () => {
    renderForm({ ...complete, status: 'PROPOSED' }, ['DRAFT', 'PROPOSED']);
    const options = [...document.querySelectorAll('#status option')].map((o) => o.textContent);
    expect(options).toEqual(['form.statusOptions.DRAFT', 'form.statusOptions.PROPOSED']);
  });

  it('is "Save" for an event that exists, whatever its status', () => {
    render(
      <EventForm
        action={action}
        initial={{ ...complete, status: 'CONFIRMED' }}
        categories={categories}
        members={members}
        timeZone="Europe/Paris"
        cancelHref="/events"
        statusChoices={['DRAFT', 'CONFIRMED']}
        isEditing
        template={null}
      />,
    );
    expect(button('form.save')).toHaveAttribute('type', 'submit');
    choose('DRAFT');
    expect(button('form.save')).toHaveAttribute('type', 'submit');
  });
});

describe('EventForm — the description in Markdown', () => {
  it('previews what is typed as the pages will show it, and keeps the text as typed', () => {
    renderForm({ ...complete, description: '## Titre\n\nUn **mot**' });
    const preview = screen.getByRole('region', { name: 'preview' });
    expect(preview.querySelector('h4')?.textContent).toBe('Titre');
    expect(preview.querySelector('strong')?.textContent).toBe('mot');
    expect(document.getElementById('description')).toHaveValue('## Titre\n\nUn **mot**');

    fireEvent.change(document.getElementById('description') as HTMLElement, {
      target: { value: '<script>x</script>' },
    });
    expect(preview.querySelector('script')).toBeNull();
    expect(preview.textContent).toContain('<script>x</script>');
  });
});

describe('EventForm — in steps', () => {
  const save = vi.fn(async () => undefined);
  const start = (
    initial: RawEventInput,
    {
      statusChoices = ['DRAFT', 'CONFIRMED'],
      intra = false,
      showAll = false,
    }: {
      statusChoices?: ComponentProps<typeof EventForm>['statusChoices'];
      intra?: boolean;
      showAll?: boolean;
    } = {},
  ) =>
    render(
      <EventForm
        action={action}
        initial={initial}
        categories={categories}
        members={members}
        timeZone="Europe/Paris"
        cancelHref="/events"
        statusChoices={statusChoices}
        isEditing={false}
        template={intra ? FORM : null}
        view={{ showAll, save }}
      />,
    );
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const onScreen = (id: string) => !document.getElementById(id)?.closest('[hidden]');
  const sent = () => (action.mock.calls[0] as unknown as [unknown, FormData])[1];
  const current = () => document.querySelector('[aria-current="step"]')?.textContent;

  beforeEach(() => save.mockClear());

  it('asks one thing at a time, and says where one is', () => {
    start(complete, { intra: true });
    expect(current()).toBe('1. form.steps.what');
    expect(document.querySelectorAll('ol li')).toHaveLength(3);
    expect([onScreen('title'), onScreen('repeat'), onScreen('staff-kind')]).toEqual([
      true,
      false,
      false,
    ]);
    // the choice of a status is what the buttons do
    expect(document.querySelector('select#status')).toBeNull();
    press('form.steps.next');
    expect(current()).toBe('2. form.steps.more');
    expect(onScreen('title')).toBe(false);
    expect(document.activeElement?.textContent).toContain('form.steps.progress');
    press('form.steps.next');
    expect(current()).toBe('3. form.steps.staff');
    expect(action).not.toHaveBeenCalled();
  });

  it('has two steps when the platform sends nothing to the staff', () => {
    start(complete);
    expect(document.querySelectorAll('ol li')).toHaveLength(2);
    press('form.steps.next');
    press('form.submit.CONFIRMED');
    expect(action).toHaveBeenCalledTimes(1);
    expect(sent().get('status')).toBe('CONFIRMED');
  });

  it('holds back a step that is not right, and says nothing of the steps to come', () => {
    start({ ...complete, title: '' }, { intra: true });
    press('form.steps.next');
    expect(current()).toBe('1. form.steps.what');
    expect(document.activeElement?.id).toBe('title');
    expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(1);
    type('form.title', 'Soirée');
    expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0);
    press('form.steps.next');
    expect(current()).toBe('2. form.steps.more');
    expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0);
  });

  it('tells in its own step what is wrong with a repetition', () => {
    start(
      { ...complete, repeat: 'DAILY', repeatEnd: 'until', recurrenceUntil: '2030-01-01' },
      {
        intra: true,
      },
    );
    press('form.steps.next');
    press('form.steps.next');
    expect(current()).toBe('2. form.steps.more');
    expect(document.querySelector('[aria-invalid="true"]')).not.toBeNull();
  });

  it('keeps what was typed when going back, with the button or with the name of the step', () => {
    start(complete);
    type('form.title', 'Autre titre');
    press('form.steps.next');
    expect(screen.getByText('Autre titre')).toBeInTheDocument();
    press('1. form.steps.what');
    expect(document.getElementById('title')).toHaveValue('Autre titre');
    press('form.steps.next');
    press('form.steps.back');
    expect(current()).toBe('1. form.steps.what');
  });

  it('keeps a draft from the first step, with the form of the staff left for later', () => {
    start(complete, { intra: true });
    press('form.steps.keepDraft');
    expect(action).toHaveBeenCalledTimes(1);
    expect(sent().get('status')).toBe('DRAFT');
    expect(sent().get('staffLater')).toBe('1');
  });

  it('does not leave for later what somebody began to fill in for the staff', () => {
    start(complete, { intra: true });
    press('form.steps.next');
    press('form.steps.next');
    fireEvent.change(document.getElementById('staff-max-people') as HTMLElement, {
      target: { value: '40' },
    });
    press('form.steps.keepDraft');
    expect(action).not.toHaveBeenCalled();
    expect(current()).toBe('3. form.steps.staff');
  });

  it('never confirms without the form of the staff', () => {
    start(complete, { intra: true });
    press('form.steps.next');
    press('form.steps.next');
    press('form.submit.CONFIRMED');
    expect(action).not.toHaveBeenCalled();
    expect(document.querySelectorAll('[aria-invalid="true"]').length).toBeGreaterThan(0);
  });

  it('sends a proposal for somebody who proposes', () => {
    start({ ...complete, status: 'PROPOSED' }, { statusChoices: ['DRAFT', 'PROPOSED'] });
    press('form.steps.next');
    expect(screen.getByText('form.steps.then.PROPOSED')).toBeInTheDocument();
    press('form.submit.PROPOSED');
    expect(sent().get('status')).toBe('PROPOSED');
  });

  it('shows everything at once for whoever asks, keeps what was typed, and keeps the choice', () => {
    start(complete, { intra: true });
    type('form.title', 'Autre titre');
    press('form.steps.showAll');
    expect(save).toHaveBeenCalledWith(true);
    expect([onScreen('title'), onScreen('repeat'), onScreen('staff-kind')]).toEqual([
      true,
      true,
      true,
    ]);
    expect(document.getElementById('title')).toHaveValue('Autre titre');
    expect(document.querySelector('select#status')).not.toBeNull();
    press('form.steps.inSteps');
    expect(save).toHaveBeenLastCalledWith(false);
    expect(onScreen('repeat')).toBe(false);
  });

  it('opens on one page for whoever chose it, and always when editing', () => {
    start(complete, { showAll: true });
    expect(onScreen('repeat')).toBe(true);
    expect(document.querySelector('ol[class] [aria-current]')).toBeNull();
    cleanup();
    renderForm(complete);
    expect(onScreen('repeat')).toBe(true);
    expect(screen.queryByRole('button', { name: 'form.steps.showAll' })).toBeNull();
  });
});
