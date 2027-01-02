'use client';

import {
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
} from 'react';
import { LayoutList, ListOrdered } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Link } from '@/i18n/navigation';
import type { EventFormState } from '@/app/[locale]/(app)/events/actions';
import type { EventStatus } from '@/generated/prisma/client';
import {
  DESCRIPTION_MAX_LENGTH,
  LOCATION_MAX_LENGTH,
  TITLE_MAX_LENGTH,
  parseEventInput,
  type EventFormErrors,
  type EventFormField,
  type RawEventInput,
} from '@/lib/events/input';
import { formatDateTimeRange } from '@/lib/events/format';
import {
  errorsUpTo,
  finalStatus,
  firstStepWithError,
  stepsFor,
  type FormStep,
} from '@/lib/events/form-steps';
import { endAfter, fromLocalDateTime, parseLocalInput } from '@/lib/events/time';
import { cn } from '@/lib/utils';
import { DescriptionField } from './description-field';
import { NativeSelect } from './field-styles';
import {
  askedFields,
  inputName,
  readRawAnswers,
  startFromEvent,
  templateVersion,
  type StaffTemplate,
} from '@/lib/events/staff-template';
import { StaffFields } from './staff-fields';
import { FormSteps } from './form-steps';
import { RepeatFields } from './repeat-fields';

export interface FormCategory {
  key: string;
  label: string;
  color?: string | null;
}

export interface FormMember {
  login: string;
  name: string;
}

/** What the form knows of the series when it edits one date of it: it asks "this date only, or this date and the
 * following" before saving. */
export interface SeriesEditing {
  /** The date being edited: its key (start in epoch ms, where the series puts it). */
  occurrence: number;
  /** The first date of the series: "and the following" is then the whole series. */
  isFirst: boolean;
  total: number;
  /** Dates after this one. */
  following: number;
  /** Dates after this one that have values of their own. */
  edited: number;
}

interface EventFormProps {
  action: (state: EventFormState, formData: FormData) => Promise<EventFormState>;
  initial: RawEventInput;
  categories: FormCategory[];
  members: FormMember[];
  timeZone: string;
  cancelHref: ComponentProps<typeof Link>['href'];
  /** The statuses this person may give the event (see lib/events/review.ts): the select offers no other. */
  statusChoices: readonly EventStatus[];
  /** Editing an existing event. */
  isEditing: boolean;
  /** Editing one date of a series (absent for an event that does not repeat). */
  series?: SeriesEditing;
  /** The new event starts from another one: its id (written in the audit log) and how long it lasts, so that the end follows the date
   * chosen until somebody types an end of their own. */
  duplicate?: { id: string; durationMs: number };
  /** What the school's staff asks for each event, when the events are sent to it. */
  template: StaffTemplate | null;
  /** The event lacks some of these answers: they are needed before it can be confirmed. */
  staffMissing?: boolean;
  /** The staff has a form of its own: what is confirmed is then sent there by a member, and the last step says so. */
  byForm?: boolean;
  /** The fields of the staff's form that start from what this person said for their last event. */
  kept?: readonly string[];
  /** A new event is asked in steps, unless the person likes everything on one page: their choice, and how it is kept. Absent when
   * editing, where somebody comes to change one thing and has to find it. */
  view?: { showAll: boolean; save: (showAll: boolean) => Promise<void> };
}

const NONE: readonly string[] = [];

function readRawInput(form: HTMLFormElement): RawEventInput {
  const data = new FormData(form);
  const text = (name: string) => String(data.get(name) ?? '');
  return {
    title: text('title'),
    description: text('description'),
    location: text('location'),
    categoryKey: text('categoryKey'),
    startsAt: text('startsAt'),
    endsAt: text('endsAt'),
    status: text('status'),
    repeat: text('repeat'),
    repeatFreq: text('repeatFreq'),
    repeatInterval: text('repeatInterval'),
    repeatWeekdays: data.getAll('repeatWeekdays').map(String),
    repeatMonthly: text('repeatMonthly'),
    repeatMonthDay: text('repeatMonthDay'),
    repeatEnd: text('repeatEnd'),
    recurrenceUntil: text('recurrenceUntil'),
    repeatCount: text('repeatCount'),
    assigneeLogins: data.getAll('assignees').map(String),
    staffLater: text('staffLater'),
    staffVersion: text('staffVersion'),
    staff: readRawAnswers(data.entries()),
  };
}

/** Label of a required field: a quiet asterisk, hidden from screen readers
 * (the input itself carries `required`), explained by the legend above the form. */
function FieldLabel({
  htmlFor,
  required = false,
  children,
}: {
  htmlFor: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <Label htmlFor={htmlFor}>
      {children}
      {required && (
        <span aria-hidden className="text-muted-foreground -ml-1">
          *
        </span>
      )}
    </Label>
  );
}

/** The date and time typed, as one sentence, or nothing while one of them is not a date. */
function whenOf(startsAt: string, endsAt: string, timeZone: string, locale: string): string {
  const [start, end] = [parseLocalInput(startsAt), parseLocalInput(endsAt)];
  if (!start || !end) return '';
  return formatDateTimeRange(
    fromLocalDateTime(start, timeZone),
    fromLocalDateTime(end, timeZone),
    locale,
    timeZone,
  );
}

function lengthOf(values: RawEventInput, timeZone: string): number | null {
  const [start, end] = [parseLocalInput(values.startsAt), parseLocalInput(values.endsAt)];
  if (!start || !end) return null;
  const length =
    fromLocalDateTime(end, timeZone).getTime() - fromLocalDateTime(start, timeZone).getTime();
  return length > 0 ? length : null;
}

/** The categories as pills, each with its colour: radio buttons underneath, so the keyboard and a screen reader get the group. */
function CategoryChoice({
  legend,
  categories,
  value,
  error,
}: {
  legend: string;
  categories: readonly FormCategory[];
  value: string;
  error: string | null;
}) {
  return (
    <fieldset
      className="flex flex-col gap-1.5 sm:col-span-2"
      aria-describedby={error ? 'categoryKey-error' : undefined}
    >
      <legend className="mb-1.5 text-body-strong">
        {legend}
        <span aria-hidden className="text-muted-foreground">
          {' '}
          *
        </span>
      </legend>
      <div className="flex flex-wrap gap-2">
        {categories.map((category, index) => (
          <label key={category.key} className="max-w-full cursor-pointer">
            <input
              type="radio"
              name="categoryKey"
              value={category.key}
              defaultChecked={value === category.key}
              required={index === 0}
              aria-invalid={error && index === 0 ? true : undefined}
              className="peer sr-only"
            />
            <span className="bg-surface-2 hover:bg-surface-3 text-body-strong peer-checked:bg-accent-soft peer-checked:text-accent-ink inline-flex min-h-11 max-w-full items-center gap-2 rounded-pill px-4 peer-focus-visible:outline-3 peer-focus-visible:outline-solid peer-focus-visible:outline-accent-ink peer-focus-visible:outline-offset-2">
              <span
                aria-hidden="true"
                className={cn('size-2 shrink-0 rounded-pill', !category.color && 'bg-muted')}
                style={category.color ? { backgroundColor: category.color } : undefined}
              />
              <span className="truncate">{category.label}</span>
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p id="categoryKey-error" className="text-destructive text-small">
          {error}
        </p>
      )}
    </fieldset>
  );
}

export function EventForm({
  action,
  initial,
  categories,
  members,
  timeZone,
  cancelHref,
  statusChoices,
  isEditing,
  series,
  duplicate,
  template: drawnWith,
  staffMissing = false,
  byForm = false,
  kept = NONE,
  view,
}: EventFormProps) {
  const t = useTranslations('events');
  const locale = useLocale();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, isPending] = useActionState(action, {});
  const values = state.values ?? initial;
  // The owners changed the staff's form meanwhile: the one of now takes its place, with what was typed.
  const template = state.template ?? drawnWith;
  const asked = template !== null && askedFields(template).length > 0;
  // The first date and the end typed: the repeat choices are worded from them.
  const [startsAt, setStartsAt] = useState(values.startsAt);
  const [endsAt, setEndsAt] = useState(values.endsAt);
  // A new event keeps its length when its start moves, until somebody types an end of their own.
  const [endFollows, setEndFollows] = useState(!isEditing);
  const duration = useMemo(
    () => duplicate?.durationMs ?? lengthOf(initial, timeZone),
    [duplicate, initial, timeZone],
  );
  // A new event: the button says what the choice above does (keep a draft, send a proposal, confirm).
  const [status, setStatus] = useState(values.status as EventStatus);
  const submitLabel = isEditing ? t('form.save') : t(`form.submit.${status}`);
  // Errors found in the browser before sending; null until a first failed attempt.
  const [clientErrors, setClientErrors] = useState<EventFormErrors | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Editing a date of a series: the dialog that asks which dates the change is for, and the answer sent with it.
  const [asking, setAsking] = useState(false);
  const scopeInput = useRef<HTMLInputElement>(null);
  const scopeChosen = useRef(false);

  // In steps: every field is in the page all along (what is typed is never lost), and only the step on screen is shown.
  const steps = stepsFor(asked);
  const [stepped, setStepped] = useState(view !== undefined && !view.showAll);
  const [step, setStep] = useState<FormStep>('what');
  const [reached, setReached] = useState<FormStep>('what');
  const last = steps[steps.length - 1] ?? 'what';
  const position = steps.indexOf(step);
  const final = finalStatus(statusChoices);
  const statusInput = useRef<HTMLInputElement>(null);
  const staffLaterInput = useRef<HTMLInputElement>(null);
  const asDraft = useRef(false);
  const staffTouched = useRef(false);
  const answered = useRef(new Set<string>());
  const heading = useRef<HTMLHeadingElement>(null);
  const [typed, setTyped] = useState({ title: '', location: '' });

  // The server refused: back to the step that holds the first thing to correct.
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    const wrong = firstStepWithError(state.errors ?? {});
    if (wrong) {
      setStep(wrong);
      setAttempt((count) => count + 1);
    }
  }

  const validate = (form: HTMLFormElement, withStaff = asked): EventFormErrors => {
    const result = parseEventInput(readRawInput(form), {
      timeZone,
      categoryKeys: categories.map((category) => category.key),
      template: withStaff ? template : null,
      draftWithoutStaff: !isEditing,
    });
    return result.ok ? {} : result.errors;
  };

  /** What the staff's form starts from the event itself, kept in step with it until somebody writes there. */
  const startFields = (form: HTMLFormElement) => {
    if (isEditing || !template) return;
    const raw = readRawInput(form);
    const typedEvent = {
      ...raw,
      category: categories.find(({ key }) => key === raw.categoryKey)?.label ?? '',
      assignees: raw.assigneeLogins.join(', '),
    };
    for (const field of askedFields(template)) {
      const start = startFromEvent(field, typedEvent);
      const input = form.elements.namedItem(inputName(field.id));
      if (start === null || answered.current.has(inputName(field.id))) continue;
      if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
        input.value = start;
      }
    }
  };

  const refuse = (errors: EventFormErrors) => {
    setClientErrors(errors);
    setAttempt((count) => count + 1);
  };

  const showStep = (next: FormStep) => {
    const form = formRef.current;
    if (form) {
      const { title, location } = readRawInput(form);
      setTyped({ title: title.trim(), location: location.trim() });
    }
    setClientErrors(null);
    setStep(next);
    if (steps.indexOf(next) > steps.indexOf(reached)) setReached(next);
  };

  /** "Continue", or Enter in a field: on to the next step once this one is right. */
  const goOn = (form: HTMLFormElement) => {
    // without the staff's form while their step is ahead: a rule that is only checked once the rest is right must be told here
    const errors = errorsUpTo(validate(form, asked && step === 'staff'), step);
    if (Object.keys(errors).length > 0) refuse(errors);
    else showStep(steps[position + 1] ?? last);
  };

  // Same rules as the server (which re-checks everything): stop here if invalid.
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    const form = event.currentTarget;
    if (stepped) {
      const draft = asDraft.current;
      asDraft.current = false;
      if (!draft && step !== last) {
        event.preventDefault();
        goOn(form);
        return;
      }
      if (statusInput.current) statusInput.current.value = draft ? 'DRAFT' : final;
      // A draft kept before the staff's step, or on it with nothing changed and something missing, leaves this form for later.
      if (staffLaterInput.current) {
        staffLaterInput.current.value = '';
        const missing = Object.keys(validate(form)).some((name) => name.startsWith('staff-'));
        const later = draft && asked && (reached !== 'staff' || (missing && !staffTouched.current));
        staffLaterInput.current.value = later ? '1' : '';
      }
    }
    const errors = validate(form);
    if (Object.keys(errors).length > 0) {
      event.preventDefault();
      const wrong = stepped ? firstStepWithError(errors) : null;
      if (wrong) setStep(wrong);
      refuse(errors);
    } else {
      setClientErrors(null);
      if (series && !scopeChosen.current) {
        event.preventDefault();
        setAsking(true);
      }
      scopeChosen.current = false;
    }
  };

  const keepDraft = () => {
    asDraft.current = true;
    formRef.current?.requestSubmit();
  };

  const changeView = () => {
    const showAll = stepped;
    setStepped(!showAll);
    setClientErrors(null);
    setStep('what');
    // Kept for the next time; the page follows at once, and a choice that could not be kept is asked again, no more.
    void view?.save(showAll).catch(() => undefined);
  };

  const saveFor = (scope: string) => {
    if (scopeInput.current) scopeInput.current.value = scope;
    scopeChosen.current = true;
    formRef.current?.requestSubmit();
  };

  // The dates a new event starts with are there before anything is typed.
  useEffect(() => {
    if (formRef.current) startFields(formRef.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // After a refused submit, put the cursor on the first field to fix.
  useEffect(() => {
    if (attempt > 0) {
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }
  }, [attempt]);

  // Another step: the page starts again from its title, for the eye and for a screen reader.
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    if (formRef.current?.querySelector('[aria-invalid="true"]')) return;
    heading.current?.focus();
  }, [step]);

  const errors = clientErrors ?? state.errors ?? {};

  const error = (field: EventFormField) => {
    const code = errors[field];
    return code ? t(`form.errors.${code}`) : null;
  };

  const field = (name: EventFormField, required = false) => {
    const message = error(name);
    return {
      required,
      'aria-required': required || undefined,
      'aria-invalid': message ? true : undefined,
      'aria-describedby': message ? `${name}-error` : undefined,
    };
  };

  const fieldError = (name: EventFormField) => {
    const message = error(name);
    return message ? (
      <p id={`${name}-error`} className="text-destructive text-small">
        {message}
      </p>
    ) : null;
  };

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={onSubmit}
      // Once a first attempt failed, keep the messages in step with what is typed.
      onChange={(event) => {
        const target = event.target as Partial<HTMLInputElement>;
        if (target.name?.startsWith('staff-')) {
          staffTouched.current = true;
          answered.current.add(target.name);
        }
        startFields(event.currentTarget);
        if (!clientErrors) return;
        const errors = validate(event.currentTarget, stepped ? asked && step === 'staff' : asked);
        setClientErrors(stepped ? errorsUpTo(errors, step) : errors);
      }}
      className="flex flex-col gap-6"
      noValidate
    >
      {series && (
        <>
          <input type="hidden" name="occurrence" value={series.occurrence} />
          <input ref={scopeInput} type="hidden" name="scope" defaultValue="occurrence" />
        </>
      )}

      {duplicate && <input type="hidden" name="duplicatedFrom" value={duplicate.id} />}

      {state.formError && (
        <Alert variant="destructive">
          <AlertDescription>{t(`form.formErrors.${state.formError}`)}</AlertDescription>
        </Alert>
      )}

      {view && (
        <div className="-mb-2 flex justify-end">
          <Button type="button" variant="ghost" size="sm" onClick={changeView}>
            {stepped ? <LayoutList aria-hidden /> : <ListOrdered aria-hidden />}
            {t(stepped ? 'form.steps.showAll' : 'form.steps.inSteps')}
          </Button>
        </div>
      )}

      <Card>
        <CardContent className="flex flex-col gap-6">
          {stepped ? (
            <>
              <FormSteps
                steps={steps.map((key) => ({ key, label: t(`form.steps.${key}`) }))}
                current={step}
                onBack={showStep}
                progress={t('form.steps.progress', { step: position + 1, total: steps.length })}
                headingRef={heading}
              />
              <input ref={statusInput} type="hidden" name="status" defaultValue={final} />
              {asked && <input ref={staffLaterInput} type="hidden" name="staffLater" />}
            </>
          ) : null}
          <p className="text-muted-foreground text-small">{t('form.requiredLegend')}</p>

          <div hidden={stepped && step !== 'what'} className="grid gap-5 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <FieldLabel htmlFor="title" required>
                {t('form.title')}
              </FieldLabel>
              <Input
                id="title"
                name="title"
                defaultValue={values.title}
                maxLength={TITLE_MAX_LENGTH}
                {...field('title', true)}
              />
              {fieldError('title')}
            </div>

            <CategoryChoice
              legend={t('form.category')}
              categories={categories}
              value={values.categoryKey}
              error={error('categoryKey')}
            />

            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor="startsAt" required>
                {t('form.startsAt')}
              </FieldLabel>
              <Input
                id="startsAt"
                name="startsAt"
                type="datetime-local"
                value={startsAt}
                onChange={(event) => {
                  setStartsAt(event.target.value);
                  if (endFollows && duration !== null) {
                    setEndsAt(endAfter(event.target.value, duration, timeZone));
                  }
                }}
                {...field('startsAt', true)}
              />
              {fieldError('startsAt')}
            </div>

            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor="endsAt" required>
                {t('form.endsAt')}
              </FieldLabel>
              <Input
                id="endsAt"
                name="endsAt"
                type="datetime-local"
                value={endsAt}
                onChange={(event) => {
                  setEndsAt(event.target.value);
                  setEndFollows(false);
                }}
                {...field('endsAt', true)}
              />
              {fieldError('endsAt')}
            </div>
            <p className="text-muted-foreground text-small sm:col-span-2">
              {t('form.timeZoneHelp', { timeZone })}
            </p>

            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <FieldLabel htmlFor="location" required>
                {t('form.location')}
              </FieldLabel>
              <Input
                id="location"
                name="location"
                defaultValue={values.location}
                maxLength={LOCATION_MAX_LENGTH}
                {...field('location', true)}
              />
              {fieldError('location')}
            </div>

            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <FieldLabel htmlFor="description" required>
                {t('form.description')}
              </FieldLabel>
              <DescriptionField
                defaultValue={values.description}
                maxLength={DESCRIPTION_MAX_LENGTH}
                {...field('description', true)}
              />
              {fieldError('description')}
            </div>
          </div>

          <div hidden={stepped && step !== 'more'} className="grid gap-5 sm:grid-cols-2">
            <RepeatFields
              values={values}
              startsAt={startsAt}
              endsAt={endsAt}
              timeZone={timeZone}
              onStartChange={(start, end) => {
                setStartsAt(start);
                setEndsAt(end);
              }}
              error={error}
            />
            {isEditing && values.repeat !== 'NONE' && (
              <p className="text-muted-foreground text-small sm:col-span-2">
                {t('form.seriesHelp')}
              </p>
            )}

            <fieldset className="flex flex-col gap-2 sm:col-span-2">
              <legend className="mb-1.5 text-body-strong">
                {t('form.inCharge')}{' '}
                <span className="text-muted-foreground font-normal">({t('form.optional')})</span>
              </legend>
              <p className="text-muted-foreground text-small">{t('form.inChargeHelp')}</p>
              <ul className="grid max-h-56 gap-1 overflow-y-auto rounded-lg bg-surface-2 p-2 sm:grid-cols-2">
                {members.map((member) => (
                  <li key={member.login}>
                    <label className="hover:bg-surface-3 flex min-h-10 cursor-pointer items-center gap-3 rounded-sm px-2 py-1.5 text-body">
                      <input
                        type="checkbox"
                        name="assignees"
                        value={member.login}
                        defaultChecked={values.assigneeLogins.includes(member.login)}
                      />
                      <span className="truncate" title={member.name}>
                        {member.name}
                      </span>
                      <span
                        className="text-muted-foreground truncate text-small"
                        title={member.login}
                      >
                        {member.login}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          </div>

          {asked && (
            <div hidden={stepped && step !== 'staff'}>
              <input type="hidden" name="staffVersion" value={templateVersion(template)} />
              <StaffFields
                key={state.template ? 'changed' : 'first'}
                template={template}
                values={values.staff}
                error={(id) => error(inputName(id))}
                onChange={() => {
                  staffTouched.current = true;
                  if (clientErrors && formRef.current) setClientErrors(validate(formRef.current));
                }}
                missing={staffMissing}
                inSeries={!!series}
                kept={kept}
              />
            </div>
          )}

          {stepped ? (
            step === last && (
              <div className="flex flex-col gap-1 rounded-lg bg-surface-2 p-4">
                <p className="text-body-strong">{typed.title}</p>
                <p className="text-muted-foreground text-small">
                  {[whenOf(startsAt, endsAt, timeZone, locale), typed.location]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <p className="text-body">
                  {t(
                    `form.steps.then.${final !== 'CONFIRMED' || !template ? final : byForm ? 'CONFIRMED_FORM' : 'CONFIRMED_INTRA'}`,
                  )}
                </p>
              </div>
            )
          ) : (
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <FieldLabel htmlFor="status">{t('form.status')}</FieldLabel>
                <NativeSelect
                  id="status"
                  name="status"
                  value={status}
                  onChange={(event) => setStatus(event.target.value as EventStatus)}
                  {...field('status')}
                >
                  {statusChoices.map((choice) => (
                    <option key={choice} value={choice}>
                      {t(`form.statusOptions.${choice}`)}
                    </option>
                  ))}
                </NativeSelect>
                <p className="text-muted-foreground text-small">
                  {statusChoices.includes('CONFIRMED')
                    ? t('form.statusHelp')
                    : t('form.statusHelpProposer')}
                </p>
                {fieldError('status')}
              </div>
            </div>
          )}

          {stepped && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1">
                {position > 0 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => showStep(steps[position - 1] ?? 'what')}
                  >
                    {t('form.steps.back')}
                  </Button>
                ) : (
                  <Button variant="ghost" render={<Link href={cancelHref} />}>
                    {t('form.cancel')}
                  </Button>
                )}
                {final !== 'DRAFT' && (
                  <Button type="button" variant="ghost" disabled={isPending} onClick={keepDraft}>
                    {t('form.steps.keepDraft')}
                  </Button>
                )}
              </div>
              <Button
                type="submit"
                data-tour={step === last ? 'form-send' : 'form-next'}
                disabled={isPending}
                className="max-sm:w-full"
              >
                {isPending
                  ? t('form.saving')
                  : step === last
                    ? t(`form.submit.${final}`)
                    : t('form.steps.next')}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {!stepped && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" data-tour="form-send" disabled={isPending}>
            {isPending ? t('form.saving') : submitLabel}
          </Button>
          <Button variant="ghost" render={<Link href={cancelHref} />}>
            {t('form.cancel')}
          </Button>
        </div>
      )}

      {series && (
        <ConfirmDialog
          tone="default"
          open={asking}
          onOpenChange={setAsking}
          title={t('scope.edit.title')}
          description={t('scope.edit.description')}
          confirmLabel={t('scope.edit.confirm')}
          choices={[
            {
              value: 'occurrence',
              label: t('scope.occurrence'),
              hint: t('scope.edit.occurrenceHint'),
            },
            {
              value: 'following',
              label: series.isFirst ? t('scope.followingFirst') : t('scope.following'),
              hint: [
                series.isFirst
                  ? t('scope.followingFirstHint', { count: series.total })
                  : t('scope.followingHint', { count: series.following }),
                series.edited > 0 ? t('scope.alignedNote', { count: series.edited }) : null,
              ]
                .filter(Boolean)
                .join(' '),
            },
          ]}
          onConfirm={saveFor}
        />
      )}
    </form>
  );
}
