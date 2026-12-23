'use client';

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
} from 'react';
import { useTranslations } from 'next-intl';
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
import { endAfter } from '@/lib/events/time';
import { DescriptionField } from './description-field';
import { NativeSelect } from './field-styles';
import { IntraFields } from './intra-fields';
import { RepeatFields } from './repeat-fields';

export interface FormCategory {
  key: string;
  label: string;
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
  /** The platform publishes the events on the intra: the form asks for the fields of the intra's form. */
  intra: boolean;
}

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
    intraOrganizerLogin: text('intraOrganizerLogin'),
    intraAudience: text('intraAudience'),
    intraMaxPeople: text('intraMaxPeople'),
    intraWaitingList: text('intraWaitingList'),
    intraKind: text('intraKind'),
    intraUnsubscribeHours: text('intraUnsubscribeHours'),
    intraKeywords: data.getAll('intraKeywords').map(String),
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
  intra,
}: EventFormProps) {
  const t = useTranslations('events');
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, isPending] = useActionState(action, {});
  const values = state.values ?? initial;
  // The first date and the end typed: the repeat choices are worded from them.
  const [startsAt, setStartsAt] = useState(values.startsAt);
  const [endsAt, setEndsAt] = useState(values.endsAt);
  const [endFollows, setEndFollows] = useState(duplicate !== undefined);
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

  const validate = (form: HTMLFormElement): EventFormErrors => {
    const result = parseEventInput(readRawInput(form), {
      timeZone,
      categoryKeys: categories.map((category) => category.key),
      intra,
    });
    return result.ok ? {} : result.errors;
  };

  // Same rules as the server (which re-checks everything): stop here if invalid.
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    const errors = validate(event.currentTarget);
    if (Object.keys(errors).length > 0) {
      event.preventDefault();
      setClientErrors(errors);
      setAttempt((count) => count + 1);
    } else {
      setClientErrors(null);
      if (series && !scopeChosen.current) {
        event.preventDefault();
        setAsking(true);
      }
      scopeChosen.current = false;
    }
  };

  const saveFor = (scope: string) => {
    if (scopeInput.current) scopeInput.current.value = scope;
    scopeChosen.current = true;
    formRef.current?.requestSubmit();
  };

  // After a refused submit, put the cursor on the first field to fix.
  useEffect(() => {
    if (attempt > 0) {
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }
  }, [attempt]);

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
      onChange={(event) => clientErrors && setClientErrors(validate(event.currentTarget))}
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

      <p className="text-muted-foreground text-small">{t('form.requiredLegend')}</p>

      <Card>
        <CardContent className="grid gap-5 sm:grid-cols-2">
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

          <div className="flex flex-col gap-1.5">
            <FieldLabel htmlFor="categoryKey" required>
              {t('form.category')}
            </FieldLabel>
            <NativeSelect
              id="categoryKey"
              name="categoryKey"
              defaultValue={values.categoryKey}
              {...field('categoryKey', true)}
            >
              {categories.map((category) => (
                <option key={category.key} value={category.key}>
                  {category.label}
                </option>
              ))}
            </NativeSelect>
            {fieldError('categoryKey')}
          </div>

          <div className="flex flex-col gap-1.5">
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
                if (duplicate && endFollows) {
                  setEndsAt(endAfter(event.target.value, duplicate.durationMs, timeZone));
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
            <p className="text-muted-foreground text-small sm:col-span-2">{t('form.seriesHelp')}</p>
          )}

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
        </CardContent>
      </Card>

      {intra && (
        <Card>
          <CardContent>
            <IntraFields
              values={values}
              error={error}
              onChange={() =>
                clientErrors && formRef.current && setClientErrors(validate(formRef.current))
              }
              legacy={isEditing && initial.intraAudience === ''}
              inSeries={!!series}
            />
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={isPending}>
          {isPending ? t('form.saving') : submitLabel}
        </Button>
        <Button variant="ghost" render={<Link href={cancelHref} />}>
          {t('form.cancel')}
        </Button>
      </div>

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
