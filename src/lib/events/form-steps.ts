import type { EventStatus } from '@/generated/prisma/client';
import type { EventFormErrors, EventFormField } from './input';

/**
 * The form of a new event, cut in steps (docs/architecture.md, "The form in steps"): what and when, then what most events do without
 * (repeat, the members in charge), then what the school's staff copies on the intra when the platform publishes there. Pure: the
 * form asks which step holds what, and nothing else decides it.
 */
export const FORM_STEPS = ['what', 'more', 'intra'] as const;
export type FormStep = (typeof FORM_STEPS)[number];

const WHAT: readonly EventFormField[] = [
  'title',
  'categoryKey',
  'startsAt',
  'endsAt',
  'location',
  'description',
  'status',
];

/** The step a field is asked in. */
export function stepOf(field: EventFormField): FormStep {
  if (field.startsWith('intra')) return 'intra';
  return WHAT.includes(field) ? 'what' : 'more';
}

export const stepsFor = (intra: boolean): readonly FormStep[] =>
  intra ? FORM_STEPS : FORM_STEPS.filter((step) => step !== 'intra');

/** The errors of the steps up to this one: nobody is told about a field they have not been asked yet. */
export function errorsUpTo(errors: EventFormErrors, step: FormStep): EventFormErrors {
  const last = FORM_STEPS.indexOf(step);
  return Object.fromEntries(
    Object.entries(errors).filter(
      ([field]) => FORM_STEPS.indexOf(stepOf(field as EventFormField)) <= last,
    ),
  );
}

/** The first step that has something to correct, or null. */
export function firstStepWithError(errors: EventFormErrors): FormStep | null {
  const steps = Object.keys(errors).map((field) => stepOf(field as EventFormField));
  return FORM_STEPS.find((step) => steps.includes(step)) ?? null;
}

/** What the last button does with a new event: the furthest this person may take it. The other button keeps a draft. */
export function finalStatus(choices: readonly EventStatus[]): EventStatus {
  if (choices.includes('CONFIRMED')) return 'CONFIRMED';
  return choices.includes('PROPOSED') ? 'PROPOSED' : 'DRAFT';
}
