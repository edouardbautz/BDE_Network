import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { StaffTemplate, TemplateField } from '@/lib/events/staff-template';
import messages from '../../../messages/fr.json';
import { StaffFieldEditor } from './staff-field-editor';
import { countChanges, rowOf, templateOf, type Row } from './staff-template-rows';

// One field of the form of the staff, changed on the page: what is on the screen and the field that would be saved.

const field = (over: Partial<TemplateField> = {}): TemplateField => ({
  id: 'room',
  label: 'Salle',
  type: 'shortText',
  required: true,
  answer: 'asked',
  ...over,
});
const options = [
  { id: 'a', label: 'Amphi' },
  { id: 'b', label: 'Bocal' },
];

/** Shows a field, and gives what it would be saved as at any moment. */
function edit(start: TemplateField, { byForm = false, google = false } = {}) {
  let row: Row = rowOf(start, true);
  function Editor() {
    const [current, setCurrent] = useState(row);
    return (
      <StaffFieldEditor
        row={current}
        byForm={byForm}
        google={google}
        onChange={(next) => {
          row = next;
          setCurrent(next);
        }}
      />
    );
  }
  render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <Editor />
    </NextIntlClientProvider>,
  );
  const saved: StaffTemplate = { fields: [start] };
  return { saved: () => templateOf([row], saved).fields[0]!, unsure: () => row.unsure };
}
const words = messages.settings.staffForm.editor;
const set = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const tick = (label: string) => fireEvent.click(screen.getByLabelText(label));
afterEach(cleanup);

describe('a field of the form of the staff', () => {
  it('takes its words, and is no longer to check once somebody changed it', () => {
    const now = edit(field());
    expect(now.unsure()).toBe(true);
    set(words.label, '  Salle   du soir ');
    fireEvent.change(screen.getByLabelText(words.help), {
      target: { value: ' Au rez-de-chaussée ' },
    });
    tick(words.required);
    expect(now.saved()).toEqual(
      field({ label: 'Salle du soir', help: 'Au rez-de-chaussée', required: false }),
    );
    expect(now.unsure()).toBe(false);
  });

  it('forgets what its new type cannot have', () => {
    const now = edit(field({ type: 'number', min: 1, max: 9 }));
    set(words.min, '2');
    set(words.max, '');
    expect(now.saved()).toMatchObject({ min: 2 });
    expect(now.saved()).not.toHaveProperty('max');
    set(words.type, 'shortText');
    expect(now.saved()).not.toHaveProperty('min');
    set(words.format, 'list');
    expect(now.saved()).toMatchObject({ format: 'list' });
    set(words.format, '');
    expect(now.saved()).not.toHaveProperty('format');
    set(words.format, 'login');
    set(words.type, 'longText');
    expect(now.saved()).not.toHaveProperty('format');
  });

  it('is asked again when the event cannot answer its new type', () => {
    const now = edit(field({ answer: 'event', source: 'title' }));
    set(words.type, 'date');
    expect(now.saved()).toMatchObject({ type: 'date', answer: 'asked' });
    expect(now.saved()).not.toHaveProperty('source');
    set(words.answer, 'event:startDate');
    expect(now.saved()).toMatchObject({ answer: 'event', source: 'startDate' });
  });

  it('has the same answer for every event, of its own type', () => {
    const now = edit(field());
    set(words.answer, 'fixed');
    expect(now.saved()).not.toHaveProperty('value');
    set(words.value, 'Nice');
    expect(now.saved()).toMatchObject({ answer: 'fixed', value: 'Nice' });
    set(words.value, '');
    expect(now.saved()).not.toHaveProperty('value');

    // another type: what was written is not an answer any more
    set(words.type, 'number');
    expect(now.saved().answer).toBe('asked');
    set(words.answer, 'fixed');
    set(words.value, '12');
    expect(now.saved().value).toBe(12);
    set(words.type, 'checkbox');
    set(words.answer, 'fixed');
    set(words.value, 'no');
    expect(now.saved().value).toBe(false);
  });

  it('always chooses the same thing of its list', () => {
    const now = edit(field({ type: 'choice', options }));
    set(words.answer, 'fixed');
    set(words.value, 'b');
    expect(now.saved().value).toBe('b');
    set(words.type, 'choices');
    set(words.answer, 'fixed');
    set(words.value, 'a');
    expect(now.saved().value).toEqual(['a']);
  });

  it('takes choices one by one, or many pasted at once, and keeps the identifier of those it had', () => {
    const now = edit(field({ type: 'choice', options }));
    fireEvent.click(screen.getByRole('button', { name: words.optionAdd }));
    const third = screen.getByLabelText('Choix 3');
    fireEvent.paste(third, { clipboardData: { getData: () => 'Cour\n\n Toit \nAmphi 2\n' } });
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le choix Bocal' }));
    fireEvent.change(screen.getByLabelText('Choix 1'), { target: { value: 'Grand amphi' } });
    expect(now.saved().options).toEqual([
      { id: 'a', label: 'Grand amphi' },
      { id: 'cour', label: 'Cour' },
      { id: 'toit', label: 'Toit' },
      { id: 'amphi-2', label: 'Amphi 2' },
    ]);
    // one line is typed as it is
    fireEvent.paste(screen.getByLabelText('Choix 2'), { clipboardData: { getData: () => 'x\n' } });
    expect(now.saved().options).toHaveLength(4);
  });

  it('pasted over a choice that has words comes after it, and never makes more than a list can hold', () => {
    const now = edit(field({ type: 'choice', options }));
    const text = Array.from({ length: 300 }, (_, i) => `C${i}`).join('\n');
    fireEvent.paste(screen.getByLabelText('Choix 1'), { clipboardData: { getData: () => text } });
    const labels = now.saved().options!.map(({ label }) => label);
    expect(labels.slice(0, 2)).toEqual(['Amphi', 'C0']);
    expect(labels.length).toBeLessThanOrEqual(100);
    expect(screen.getByRole('button', { name: words.optionAdd })).toBeDisabled();
  });

  it('has the names of the form of the staff, only when there is one', () => {
    const now = edit(field({ type: 'checkbox' }), { byForm: true });
    set(words.external, ' Salle demandée ');
    tick(words.always);
    expect(now.saved()).toMatchObject({ externalName: 'Salle demandée', externalAlways: true });
    tick(words.always);
    expect(now.saved()).not.toHaveProperty('externalAlways');
    cleanup();
    const list = edit(field({ type: 'choice', options }), { byForm: true, google: true });
    fireEvent.change(screen.getByLabelText(words.optionNameOf.replace('{name}', 'Bocal')), {
      target: { value: 'Le bocal' },
    });
    expect(screen.getByPlaceholderText('entry.123456789')).toBeInTheDocument();
    expect(list.saved().options![1]).toEqual({ id: 'b', label: 'Bocal', externalName: 'Le bocal' });
    cleanup();
    edit(field());
    expect(screen.queryByLabelText(words.external)).toBeNull();
  });
});

describe('what is not saved yet', () => {
  const two = { fields: [field(), field({ id: 'other', label: 'Autre' })] };
  const count = (rows: Row[]) => countChanges(two, templateOf(rows, two));

  it('is nothing for the form that was saved, whatever the order of its keys', () => {
    expect(count(two.fields.map((one) => rowOf(one)))).toBe(0);
    const turned = {
      fields: two.fields.map((one) => Object.fromEntries(Object.entries(one).reverse())),
    };
    expect(countChanges(two, turned as unknown as StaffTemplate)).toBe(0);
  });

  it('is each field that was added, changed or taken out, and one for a new order', () => {
    const [first, second] = two.fields as [TemplateField, TemplateField];
    expect(count([rowOf(second), rowOf(first)])).toBe(1);
    expect(count([rowOf(first)])).toBe(1);
    expect(count([rowOf(first), rowOf(second), rowOf(field({ id: '', label: 'Neuf' }))])).toBe(1);
    // another type that cannot keep the answers: one field less, one more
    expect(count([rowOf(field({ type: 'date' })), rowOf(second)])).toBe(2);
  });
});
