'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Send, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  askedFields,
  cleanWord,
  inputName,
  LOGIN_MAX_LENGTH,
  TEMPLATE_LIMITS,
  type FieldOption,
  type RawAnswers,
  type StaffTemplate,
  type TemplateField,
} from '@/lib/events/staff-template';
import { cn } from '@/lib/utils';
import { NativeSelect } from './field-styles';

/** Beside the name of a field: it was filled in from the last event. A screen reader hears it with the field (its description), or with the
 * name of the group for a choice, whose legend holds it. */
function Kept({ name }: { name: string }) {
  const t = useTranslations('events.form.staff');
  return <Badge id={`${name}-prefilled`}>{t('prefilled')}</Badge>;
}

interface FieldProps {
  field: TemplateField;
  values: readonly string[];
  error: string | null;
  kept: boolean;
}

const Star = ({ required }: { required: boolean }) =>
  required ? (
    <span aria-hidden className="text-muted-foreground">
      {' '}
      *
    </span>
  ) : null;

const describedBy = (
  name: string,
  { error, kept, field }: Pick<FieldProps, 'error' | 'kept' | 'field'>,
) =>
  [error ? `${name}-error` : field.help && `${name}-help`, kept && `${name}-prefilled`]
    .filter(Boolean)
    .join(' ') || undefined;

function Under({
  name,
  field,
  error,
}: {
  name: string;
  field: TemplateField;
  error: string | null;
}) {
  if (error) {
    return (
      <p id={`${name}-error`} className="text-destructive text-small">
        {error}
      </p>
    );
  }
  return field.help ? (
    <p id={`${name}-help`} className="text-muted-foreground text-small whitespace-pre-wrap">
      {field.help}
    </p>
  ) : null;
}

/** A choice among a few, drawn as pills: radio buttons or boxes underneath, so the keyboard and a screen reader get the group. */
function Pills({
  options,
  multiple = false,
  ...props
}: FieldProps & { options: readonly { id: string; label: string }[]; multiple?: boolean }) {
  const { field, values, error, kept } = props;
  const name = inputName(field.id);
  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5" aria-describedby={describedBy(name, props)}>
      <legend className="mb-1.5 text-body-strong">
        {field.label}
        <Star required={field.required} />
        {kept && (
          <span className="ml-2 inline-flex align-middle">
            <Kept name={name} />
          </span>
        )}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option, index) => (
          <label key={option.id} className="max-w-full cursor-pointer">
            <input
              type={multiple ? 'checkbox' : 'radio'}
              name={name}
              value={option.id}
              defaultChecked={values.includes(option.id)}
              required={!multiple && field.required && index === 0}
              aria-invalid={error && index === 0 ? true : undefined}
              className="peer sr-only"
            />
            <span className="bg-surface-2 hover:bg-surface-3 text-body-strong peer-checked:bg-accent-soft peer-checked:text-accent-ink inline-flex min-h-11 max-w-full items-center rounded-pill px-4 peer-focus-visible:outline-3 peer-focus-visible:outline-solid peer-focus-visible:outline-accent-ink peer-focus-visible:outline-offset-2">
              {option.label}
            </span>
          </label>
        ))}
      </div>
      <Under name={name} field={field} error={error} />
    </fieldset>
  );
}

/** Words as removable chips, added with Enter or a comma (or by leaving the field); one hidden input each. */
function Words({ onChange, ...props }: FieldProps & { onChange: () => void }) {
  const { field, values, error } = props;
  const t = useTranslations('events.form.staff');
  const name = inputName(field.id);
  const [list, setList] = useState<string[]>(() =>
    values
      .flatMap((value) => value.split(','))
      .map(cleanWord)
      .filter(Boolean),
  );
  const [draft, setDraft] = useState('');
  const first = useRef(true);

  // The form re-checks itself when what it holds changes (hidden inputs raise no event of their own).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    onChange();
  }, [list]); // eslint-disable-line react-hooks/exhaustive-deps

  function add(text: string) {
    const pieces = text.split(/[,\n]/).map(cleanWord).filter(Boolean);
    if (pieces.length === 0) return;
    setList((current) => {
      const next = [...current];
      for (const piece of pieces) {
        const known = next.some((word) => word.toLocaleLowerCase() === piece.toLocaleLowerCase());
        if (!known && next.length < TEMPLATE_LIMITS.listWords) next.push(piece);
      }
      return next;
    });
    setDraft('');
  }

  return (
    <div className="flex flex-col gap-2">
      {list.map((word) => (
        <input key={word} type="hidden" name={name} value={word} />
      ))}
      {list.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={field.label}>
          {list.map((word) => (
            <li
              key={word}
              className="bg-surface-2 text-body-strong inline-flex items-center gap-1 rounded-pill py-0.5 pr-1 pl-3"
            >
              {word}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t('wordRemove', { word })}
                onClick={() => setList((current) => current.filter((w) => w !== word))}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Input
        id={name}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ',') {
            event.preventDefault();
            add(draft);
          } else if (event.key === 'Backspace' && draft === '' && list.length > 0) {
            setList((current) => current.slice(0, -1));
          }
        }}
        onBlur={() => add(draft)}
        onPaste={(event) => {
          const text = event.clipboardData.getData('text');
          if (/[,\n]/.test(text)) {
            event.preventDefault();
            add(draft + text);
          }
        }}
        maxLength={TEMPLATE_LIMITS.listWord * 4}
        disabled={list.length >= TEMPLATE_LIMITS.listWords}
        placeholder={t('wordPlaceholder')}
        autoComplete="off"
        aria-required={field.required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={[describedBy(name, props), `${name}-words`].filter(Boolean).join(' ')}
      />
      <p id={`${name}-words`} className="text-muted-foreground text-small">
        {t('wordsHelp', { max: TEMPLATE_LIMITS.listWords })}
      </p>
      <Under name={name} field={field} error={error} />
    </div>
  );
}

/** The choices of a list, in the groups their names give: `Meet/meet_up` is "meet_up" under "Meet"; one with no slash stands alone. */
function groupsOf(options: readonly FieldOption[]) {
  const groups: { group: string | null; options: FieldOption[] }[] = [];
  for (const option of options) {
    const slash = option.label.indexOf('/');
    const group = slash > 0 ? option.label.slice(0, slash).trim() : null;
    const shown = group === null ? option : { ...option, label: option.label.slice(slash + 1) };
    const last = groups[groups.length - 1];
    if (group !== null && last?.group === group) last.options.push(shown);
    else groups.push({ group, options: [shown] });
  }
  return groups;
}

const INPUT_TYPES: Partial<Record<TemplateField['type'], string>> = {
  number: 'number',
  date: 'date',
  time: 'time',
};

/** More choices than this are a list to unfold. */
const PILLS_MAX = 5;

function Answer({ onChange, ...props }: FieldProps & { onChange: () => void }) {
  const { field, values, error, kept } = props;
  const t = useTranslations('events.form.staff');
  const name = inputName(field.id);
  const options = field.options ?? [];
  if (field.type === 'choices') return <Pills {...props} options={options} multiple />;
  if (field.type === 'choice' && options.length <= PILLS_MAX) {
    // a choice that may be left out needs a way back to none
    const none = field.required ? [] : [{ id: '', label: t('none') }];
    return (
      <Pills
        {...props}
        values={!field.required && values.length === 0 ? [''] : values}
        options={[...none, ...options]}
      />
    );
  }
  if (field.type === 'checkbox' && field.required) {
    return (
      <Pills
        {...props}
        options={[
          { id: 'yes', label: t('yes') },
          { id: 'no', label: t('no') },
        ]}
      />
    );
  }
  const shared = {
    id: name,
    name,
    defaultValue: values[0] ?? '',
    'aria-required': field.required || undefined,
    'aria-invalid': error ? (true as const) : undefined,
    'aria-describedby': describedBy(name, props),
  };
  if (field.type === 'checkbox') {
    return (
      <div className="flex flex-col gap-1.5">
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-body">
          <input
            type="checkbox"
            name={name}
            value="yes"
            defaultChecked={values[0] === 'yes'}
            aria-describedby={shared['aria-describedby']}
          />
          <span className="min-w-0">{field.label}</span>
          {kept && <Kept name={name} />}
        </label>
        <Under name={name} field={field} error={error} />
      </div>
    );
  }

  let control: ReactNode;
  if (field.format === 'list') return <WordsField {...props} onChange={onChange} />;
  if (field.type === 'choice') {
    control = (
      <NativeSelect {...shared}>
        <option value="">{t('choose')}</option>
        {groupsOf(options).map(({ group, options: items }) => {
          const list = items.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ));
          return group === null ? (
            list
          ) : (
            <optgroup key={`${group}-${items[0]?.id}`} label={group}>
              {list}
            </optgroup>
          );
        })}
      </NativeSelect>
    );
  } else if (field.type === 'longText') {
    control = <Textarea {...shared} rows={4} maxLength={TEMPLATE_LIMITS.longText} />;
  } else {
    const type = INPUT_TYPES[field.type];
    control = (
      <Input
        {...shared}
        type={type}
        className={cn(type && 'w-44')}
        {...(type === 'number' && { inputMode: 'numeric', min: field.min, max: field.max })}
        {...(!type && {
          maxLength: field.format === 'login' ? LOGIN_MAX_LENGTH : TEMPLATE_LIMITS.shortText,
          autoComplete: 'off',
        })}
        {...(field.format === 'login' && { autoCapitalize: 'none', spellCheck: false })}
      />
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-x-2">
        <Label htmlFor={name}>
          <span className="min-w-0">
            {field.label}
            <Star required={field.required} />
          </span>
        </Label>
        {kept && <Kept name={name} />}
      </div>
      {control}
      <Under name={name} field={field} error={error} />
    </div>
  );
}

function WordsField(props: FieldProps & { onChange: () => void }) {
  const { field, kept } = props;
  const name = inputName(field.id);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-x-2">
        <Label htmlFor={name}>
          <span className="min-w-0">
            {field.label}
            <Star required={field.required} />
          </span>
        </Label>
        {kept && <Kept name={name} />}
      </div>
      <Words {...props} />
    </div>
  );
}

const isWide = ({ type, format, options = [] }: TemplateField) =>
  type === 'longText' || format === 'list' || (type === 'choices' && options.length > PILLS_MAX);

/**
 * The form of the school's staff, as the owners wrote it (`lib/events/staff-template.ts`): what it asks that the event does not say by itself.
 * The answers belong to the whole series, so a person editing one date of a series is told they are saved with "this date and the following".
 */
export function StaffFields({
  template,
  values,
  error,
  onChange,
  missing,
  inSeries,
  kept: keptAtFirst,
}: {
  template: StaffTemplate;
  values: RawAnswers;
  error: (id: string) => string | null;
  onChange: () => void;
  /** An event that lacks some answers: they are asked at this edit, and before it can be confirmed. */
  missing: boolean;
  inSeries: boolean;
  /** The fields a new event takes from what the same person said last time. */
  kept: readonly string[];
}) {
  const t = useTranslations('events.form.staff');
  const fields = askedFields(template);
  // What came from the last event, until the person changes it: then it is their answer.
  const [kept, setKept] = useState(keptAtFirst);

  return (
    <section
      aria-labelledby="staff-title"
      className="flex flex-col gap-5 sm:col-span-2"
      onChange={(event) => {
        const { name } = event.target as Partial<HTMLInputElement>;
        setKept((current) =>
          current.some((id) => inputName(id) === name)
            ? current.filter((id) => inputName(id) !== name)
            : current,
        );
      }}
    >
      <div className="flex items-start gap-3">
        <div className="bg-accent-soft text-accent-ink flex size-9 shrink-0 items-center justify-center rounded-sm">
          <Send className="size-4" aria-hidden="true" />
        </div>
        <div>
          <h2 id="staff-title" className="text-card-title">
            {t('title')}
          </h2>
          <p className="text-muted-foreground text-small">
            {t(keptAtFirst.length > 0 ? 'descriptionPrefilled' : 'description')}
          </p>
        </div>
      </div>

      {missing && (
        <Alert>
          <AlertDescription>{t('missing')}</AlertDescription>
        </Alert>
      )}
      {inSeries && <p className="text-muted-foreground text-small">{t('seriesHint')}</p>}

      <div className="grid gap-5 sm:grid-cols-2">
        {fields.map((field) => (
          <div key={field.id} className={cn('min-w-0', isWide(field) && 'sm:col-span-2')}>
            <Answer
              field={field}
              values={values[field.id] ?? []}
              error={error(field.id)}
              kept={kept.includes(field.id)}
              onChange={onChange}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
