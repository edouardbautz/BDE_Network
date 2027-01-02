import { describe, expect, it } from 'vitest';
import { changedExample, exampleContent } from './staff-example';
import type { StaffTemplate, TemplateField } from './staff-template';
import { defaultTemplate } from './staff-template-default';

const EVENT = {
  title: 'Soirée jeux',
  description: 'Venez',
  location: 'Foyer',
  login: 'paula',
  start: new Date('2027-01-31T17:30:00Z'),
  end: new Date('2027-01-31T20:00:00Z'),
};
const field = (id: string, over: Partial<TemplateField>): TemplateField => ({
  id,
  label: id,
  type: 'shortText',
  required: true,
  answer: 'asked',
  ...over,
});
const options = [
  { id: 'a', label: 'Amphi' },
  { id: 'b', label: 'Bocal' },
  { id: 'c', label: 'Cour' },
];
const said = (template: StaffTemplate) =>
  Object.fromEntries(
    exampleContent(template, EVENT, ['jeux', 'bde']).fields.map(({ id, value, text }) => [
      id,
      text ?? value,
    ]),
  );

describe('an invented event for the form of the staff', () => {
  it('answers the usual form like an event of a BDE', () => {
    expect(said(defaultTemplate('fr'))).toMatchObject({
      organizer: 'paula',
      title: 'Soirée jeux',
      audience: 'Les deux',
      'max-people': 80,
      'waiting-list': true,
      keywords: 'jeux, bde',
    });
  });

  it('has an answer to every type of field, whatever the form asks', () => {
    const template = {
      fields: [
        field('words', {}),
        field('login', { format: 'login' }),
        field('one', { type: 'choice', options }),
        field('several', { type: 'choices', options }),
        field('box', { type: 'checkbox' }),
        field('few', { type: 'number', max: 5 }),
        field('many', { type: 'number', min: 100 }),
        field('day', { type: 'date' }),
        field('hour', { type: 'time' }),
        field('always', { answer: 'fixed', value: 'Nice' }),
        field('category', { answer: 'event', source: 'category' }),
        field('people', { answer: 'event', source: 'assignees' }),
        field('author', { answer: 'event', source: 'authorLogin' }),
      ],
    };
    expect(said(template)).toEqual({
      words: 'words',
      login: 'paula',
      one: 'Amphi',
      several: 'Amphi, Bocal',
      box: true,
      few: 5,
      many: 100,
      day: '31/01/2027',
      hour: '18:30',
      always: 'Nice',
      category: 'BDE',
      people: 'paula',
      author: 'paula',
    });
  });

  it('changes a number, or the title when the form asks for none', () => {
    const usual = exampleContent(defaultTemplate('fr'), EVENT);
    const people = (content: typeof usual) =>
      content.fields.find(({ id }) => id === 'max-people')!.value;
    expect(people(changedExample(usual))).toBe(60);
    const title = exampleContent(
      { fields: [field('title', { answer: 'event', source: 'title' })] },
      EVENT,
    );
    expect(changedExample(title).fields[0]!.value).toBe('Soirée jeux 2');
    expect(changedExample(usual, 'Autre')).toMatchObject({ title: 'Autre' });
  });
});
