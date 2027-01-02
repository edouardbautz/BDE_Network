import { saidFields, type IntraContent, type SaidField } from './staff-content';
import { type Answer, type StaffTemplate, type TemplateField } from './staff-template';

// An invented event for the staff's form, whatever the form asks: what the owners try their form with, what the editor of the notifications
// shows, and the training page of the tutorial.

export interface ExampleEvent {
  title: string;
  description: string;
  location: string;
  login: string;
  start: Date;
  end: Date;
}

/** What the fields every platform starts with are answered, so that an example reads like an event. */
const USUAL: Record<string, Answer> = {
  audience: 'both',
  'max-people': 80,
  'waiting-list': true,
  kind: 'association',
  'unsubscribe-hours': 24,
};

function answerOf(field: TemplateField, login: string, words: readonly string[]): Answer {
  const usual = USUAL[field.id];
  const options = field.options ?? [];
  switch (field.type) {
    case 'choice':
      return options.some(({ id }) => id === usual) ? usual! : (options[0]?.id ?? '');
    case 'choices':
      return options.slice(0, 2).map(({ id }) => id);
    case 'checkbox':
      return typeof usual === 'boolean' ? usual : true;
    case 'number': {
      const wanted = typeof usual === 'number' ? usual : 30;
      return Math.min(Math.max(wanted, field.min ?? -Infinity), field.max ?? Infinity);
    }
    case 'date':
      return '2027-01-31';
    case 'time':
      return '18:30';
    default:
      if (field.format === 'login') return login;
      return field.format === 'list' ? words.join(', ') : field.label;
  }
}

export function exampleContent(
  template: StaffTemplate,
  event: ExampleEvent,
  words: readonly string[] = ['bde'],
): IntraContent {
  const formAnswers = Object.fromEntries(
    template.fields.map((field) => [field.id, answerOf(field, event.login, words)]),
  );
  const fields = saidFields(
    {
      ...event,
      categoryKey: '',
      assignees: [{ login: event.login }],
      authorLogin: event.login,
      formAnswers,
    },
    { template, categoryLabel: () => 'BDE' },
  );
  return {
    title: event.title,
    fields,
    dates: [{ start: event.start.toISOString(), end: event.end.toISOString() }],
  };
}

/** The same event with another answer to one of its numbers, or to its title when the form has none: an event that changed. */
export function changedExample(content: IntraContent, title?: string): IntraContent {
  const number = content.fields.find(({ type, from }) => type === 'number' && !from);
  const fields = content.fields.map((field): SaidField => {
    if (field.id === number?.id) return { ...field, value: Number(field.value) - 20 };
    return field.from === 'title' && (title || !number)
      ? { ...field, value: title ?? `${content.title} 2` }
      : field;
  });
  return { ...content, title: title ?? content.title, fields };
}
