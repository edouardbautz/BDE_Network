'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowDown, ArrowUp, ChevronDown, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { saveStaffForm } from '@/app/[locale]/(app)/settings/actions';
import type { ActionFailure } from '@/app/[locale]/setup/actions';
import { NativeSelect } from '@/components/events/field-styles';
import { Field, fieldError, useFailureText } from '@/components/setup/fields';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { UnsavedBadge, useUnsavedSection } from '@/components/unsaved-sections';
import { exampleContent } from '@/lib/events/staff-example';
import {
  checkStaffForm,
  fillStaffForm,
  parseFormAddress,
  providerOf,
  readFilledAddress,
  STAFF_FORM_DATES,
  STAFF_FORM_MAX_TEXT,
  STAFF_FORM_PROVIDERS,
  staffFormPreset,
  type StaffForm,
  type StaffFormProvider,
} from '@/lib/events/staff-form';
import { changeOfForm, googleFormAddress } from '@/lib/events/staff-import';
import {
  checkTemplate,
  TEMPLATE_LIMITS,
  type StaffTemplate,
  type TemplateField,
} from '@/lib/events/staff-template';
import { cn } from '@/lib/utils';
import { MoreOptions } from './more-options';
import { StaffFieldEditor } from './staff-field-editor';
import { StaffFormStart } from './staff-form-start';
import { countChanges, rowOf, templateOf, type Row } from './staff-template-rows';

export interface StaffFormSettings {
  delivery: 'platform' | 'form';
  form: StaffForm | null;
  /** What the staff asks, as it is saved (or as every platform starts). */
  template: StaffTemplate;
  /** The language of the BDE: that of the words a form starts with. */
  locale: string;
  timezone: string;
}

/** The days offered for the reminder; another number written in a file is kept and shown. */
const REMINDER_DAYS = [0, 1, 2, 3, 5, 7, 10, 14, 21, 30];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const NEW_FIELD: TemplateField = {
  id: '',
  label: '',
  type: 'shortText',
  required: false,
  answer: 'asked',
};

/**
 * What the school's staff asks for each event, and how it receives it: on the platform, or through a form of its own that a member opens
 * already filled. The fields are the BDE's own; everything is saved together, and "Try" opens the staff's form with an invented event, from
 * what is on the screen.
 */
export function StaffFormSection({
  settings,
  login,
}: {
  settings: StaffFormSettings;
  /** The owner's own login: the organizer of the invented event. */
  login: string;
}) {
  const t = useTranslations('settings.staffForm');
  const text = useFailureText();
  const saved = settings.form ?? staffFormPreset('airtable');
  const [delivery, setDelivery] = useState(settings.delivery);
  const [form, setForm] = useState<StaffForm>(saved);
  const [rows, setRows] = useState<Row[]>(() => settings.template.fields.map((one) => rowOf(one)));
  const [open, setOpen] = useState<string | null>(null);
  /** The names an already filled address gave, with the value each held. */
  const [read, setRead] = useState<{ name: string; example: string }[]>([]);
  const [proposed, setProposed] = useState(false);
  /** The names of the fields over there are their questions: nobody checked them yet. */
  const [named, setNamed] = useState(false);
  const [said, setSaid] = useState('');
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const notice = useRef<HTMLDivElement>(null);

  const byForm = delivery === 'form';
  const google = form.provider === 'google';
  const template = templateOf(rows, settings.template);
  const fieldChanges = countChanges(settings.template, template);
  const patch = (change: Partial<StaffForm>) => setForm((now) => ({ ...now, ...change }));
  const patchRow = (row: Row) =>
    setRows((all) => all.map((one) => (one.key === row.key ? row : one)));

  const wrong = checkTemplate(template);
  // the fields are in the order of the rows, so the one that is wrong is found by its place
  const wrongRow = wrong?.field
    ? rows[template.fields.findIndex(({ id }) => id === wrong.field)]
    : undefined;
  const problemText = wrong && t(`problems.${wrong.problem}`);
  const [checked, setChecked] = useState(false);

  async function save(): Promise<boolean> {
    if (wrong) {
      setChecked(true);
      if (wrongRow) setOpen(wrongRow.key);
      // after the field is drawn open
      setTimeout(() => notice.current?.focus());
      return false;
    }
    const result = await saveStaffForm({
      delivery,
      form: byForm ? form : null,
      template: fieldChanges > 0 ? template : null,
    });
    setFailure(result.ok ? null : result);
    return result.ok;
  }

  const changes =
    (delivery !== settings.delivery ? 1 : 0) +
    fieldChanges +
    (byForm && !same(form, settings.form)
      ? Math.max(
          1,
          (Object.keys(form) as (keyof StaffForm)[]).filter(
            (key) => !same(form[key], settings.form?.[key]),
          ).length,
        )
      : 0);
  useUnsavedSection(t('title'), changes, save);

  /** Another kind of form has its own words for a ticked box; the rest stays. */
  function choose(provider: StaffFormProvider) {
    if (provider === form.provider) return;
    const { yes, no } = staffFormPreset(provider);
    patch({ provider, yes, no });
  }

  /** The address says what kind of form it is: nobody has to. */
  function setAddress(url: string) {
    const parsed = parseFormAddress(url);
    if (parsed) choose(providerOf(parsed));
    patch({ url });
  }

  /** An address that is already filled says the names of the fields: they are read, and the address is kept without them. */
  function typeAddress(value: string) {
    const filled = readFilledAddress(value);
    if (!filled) {
      setAddress(value);
      setRead([]);
      return;
    }
    setAddress(filled.url);
    setRead(filled.fields);
  }

  /** Which field of the BDE one name of the staff's form belongs to. */
  const assign = (name: string, key: string) =>
    setRows((all) =>
      all.map((row) => {
        const field: TemplateField = { ...row.field };
        if (row.key === key) field.externalName = name;
        else if (field.externalName === name) delete field.externalName;
        else return row;
        return { ...row, field };
      }),
    );

  function move(index: number, by: -1 | 1) {
    const row = rows[index]!;
    const next = [...rows];
    next.splice(index, 1);
    next.splice(index + by, 0, row);
    setRows(next);
    setSaid(t('moved', { name: row.field.label, position: index + by + 1, total: rows.length }));
  }

  const now = new Date();
  const problem = wrong ? null : checkStaffForm(form, template);
  const trial =
    wrong || problem
      ? null
      : fillStaffForm(
          form,
          template,
          exampleContent(template, {
            title: t('example.title'),
            description: t('example.description'),
            location: t('example.location'),
            login,
            start: new Date(now.getTime() + 7 * 86_400_000),
            end: new Date(now.getTime() + 7 * 86_400_000 + 7_200_000),
          }),
          { timeZone: settings.timezone, datesTitle: t('datesTitle'), now },
        );

  const unsure = rows.filter((row) => row.unsure).length;
  const change = changeOfForm(settings.template, template);

  return (
    <>
      <Card>
        <CardContent className="flex flex-col gap-6">
          <div className="flex items-center justify-between gap-3">
            <h2 id="settings-staff-form" className="text-title-3">
              {t('title')}
            </h2>
            <UnsavedBadge changes={changes} />
          </div>

          <div
            role="radiogroup"
            aria-labelledby="settings-staff-form"
            className="grid gap-2 sm:grid-cols-2"
          >
            {(['platform', 'form'] as const).map((way) => (
              <label
                key={way}
                className={cn(
                  'bg-surface-2 flex cursor-pointer items-start gap-3 rounded-lg p-3.5',
                  delivery === way && 'ring-accent-ink bg-surface ring-2',
                )}
              >
                <input
                  type="radio"
                  name="staff-delivery"
                  value={way}
                  checked={delivery === way}
                  onChange={() => setDelivery(way)}
                />
                <span className="flex flex-col gap-0.5">
                  <span className="text-body-strong">{t(`ways.${way}.title`)}</span>
                  <span className="text-muted-foreground text-small">{t(`ways.${way}.body`)}</span>
                </span>
              </label>
            ))}
          </div>

          {byForm && (
            <>
              <Field
                id="staff-form-url"
                label={t('address')}
                hint={t(google ? 'addressHintGoogle' : 'addressHint')}
                error={fieldError(failure, 'url', text)}
              >
                <Input
                  id="staff-form-url"
                  type="url"
                  inputMode="url"
                  value={form.url}
                  onChange={(event) => typeAddress(event.target.value)}
                  placeholder="https://"
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={failure?.field === 'url' || undefined}
                  aria-describedby="staff-form-url-hint"
                />
              </Field>

              <div role="status" className={cn(read.length === 0 && 'sr-only')}>
                {read.length > 0 && (
                  <p className="text-body">{t('read', { count: read.length })}</p>
                )}
              </div>
              {read.length > 0 && (
                <ul className="flex flex-col gap-3">
                  {read.map(({ name, example }) => (
                    <li key={name} className="grid items-center gap-1 sm:grid-cols-2 sm:gap-3">
                      <span className="text-small min-w-0">
                        {example ? t('example.value', { value: example }) : name}
                      </span>
                      <NativeSelect
                        aria-label={t('infoOf', { name: example || name })}
                        value={rows.find((row) => row.field.externalName === name)?.key ?? ''}
                        onChange={(event) => assign(name, event.target.value)}
                      >
                        <option value="">{t('nothing')}</option>
                        {rows.map((row) => (
                          <option key={row.key} value={row.key}>
                            {row.field.label}
                          </option>
                        ))}
                      </NativeSelect>
                    </li>
                  ))}
                </ul>
              )}

              <MoreOptions label={t('options')}>
                {' '}
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="staff-form-provider" label={t('provider')}>
                    <NativeSelect
                      id="staff-form-provider"
                      value={form.provider}
                      onChange={(event) => choose(event.target.value as StaffFormProvider)}
                    >
                      {STAFF_FORM_PROVIDERS.map((provider) => (
                        <option key={provider} value={provider}>
                          {t(`providers.${provider}`)}
                        </option>
                      ))}
                    </NativeSelect>
                  </Field>
                  <Field id="staff-form-dates" label={t('dates')} hint={t('datesHint')}>
                    <NativeSelect
                      id="staff-form-dates"
                      value={form.dates}
                      onChange={(event) =>
                        patch({ dates: event.target.value as StaffForm['dates'] })
                      }
                    >
                      {STAFF_FORM_DATES.map((format) => (
                        <option key={format} value={format}>
                          {t(`dateFormats.${format}`)}
                        </option>
                      ))}
                    </NativeSelect>
                  </Field>
                  <div className="grid grid-cols-2 gap-4">
                    {(['yes', 'no'] as const).map((word) => (
                      <Field key={word} id={`staff-form-${word}`} label={t(word)}>
                        <Input
                          id={`staff-form-${word}`}
                          value={form[word]}
                          onChange={(event) => patch({ [word]: event.target.value })}
                          maxLength={STAFF_FORM_MAX_TEXT}
                          autoComplete="off"
                        />
                      </Field>
                    ))}
                  </div>
                  <Field id="staff-form-series" label={t('series')} hint={t('seriesHint')}>
                    <NativeSelect
                      id="staff-form-series"
                      value={form.series}
                      onChange={(event) =>
                        patch({ series: event.target.value as StaffForm['series'] })
                      }
                    >
                      <option value="series">{t('seriesOnce')}</option>
                      <option value="date">{t('seriesEach')}</option>
                    </NativeSelect>
                  </Field>
                  <Field id="staff-form-reminder" label={t('reminder')} hint={t('reminderHint')}>
                    <NativeSelect
                      id="staff-form-reminder"
                      value={form.reminderDays}
                      onChange={(event) => patch({ reminderDays: Number(event.target.value) })}
                    >
                      {[...new Set([...REMINDER_DAYS, saved.reminderDays])]
                        .sort((a, b) => a - b)
                        .map((days) => (
                          <option key={days} value={days}>
                            {t('reminderDays', { count: days })}
                          </option>
                        ))}
                    </NativeSelect>
                  </Field>
                </div>
              </MoreOptions>
            </>
          )}

          {failure && failure.field !== 'url' && (
            <p role="alert" className="text-destructive text-body">
              {text(failure)}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <StaffFormStart
            saved={settings.template}
            now={template}
            locale={settings.locale}
            suggested={byForm && googleFormAddress(form.url) ? form.url : ''}
            onPropose={(next, from, url) => {
              // Airtable fills a field by the name of its column, which is nearly always its question
              const named = from === 'paste' && byForm && form.provider === 'airtable';
              setNamed(named);
              setRows(
                named
                  ? next.map((row) => ({
                      ...row,
                      field: { externalName: row.field.label, ...row.field },
                    }))
                  : next,
              );
              // the address that was read is the one to fill, when no other was given
              if (url && byForm && (form.url.trim() === '' || googleFormAddress(form.url)))
                setAddress(url);
              setOpen(next.find((row) => row.unsure)?.key ?? null);
              setProposed(true);
              setChecked(false);
              setTimeout(() => notice.current?.focus());
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <h2 id="staff-form-fields" className="text-title-3">
              {t('fields')}
            </h2>
            <Badge variant="secondary">{rows.length}</Badge>
          </div>
          <p className="text-muted-foreground text-body">{t('fieldsHint')}</p>

          <div
            ref={notice}
            tabIndex={-1}
            className="flex flex-col gap-3 outline-offset-4 empty:hidden"
          >
            {checked && problemText && (
              <Alert variant="destructive">
                <AlertDescription>
                  {wrongRow?.field.label ? `${wrongRow.field.label} : ${problemText}` : problemText}
                </AlertDescription>
              </Alert>
            )}
            {proposed && fieldChanges > 0 && (
              <Alert>
                <AlertTitle>{t('proposed.title', { count: rows.length })}</AlertTitle>
                <AlertDescription>
                  {unsure > 0 && <p>{t('proposed.unsure', { count: unsure })}</p>}
                  {named && <p>{t('proposed.named')}</p>}
                  {change.added.length > 0 && (
                    <p>{t('proposed.added', { names: change.added.join(', ') })}</p>
                  )}
                  {change.removed.length > 0 && (
                    <p>{t('proposed.removed', { names: change.removed.join(', ') })}</p>
                  )}
                </AlertDescription>
              </Alert>
            )}
          </div>
          <p role="status" className="sr-only">
            {said}
          </p>

          <ul ref={list} aria-labelledby="staff-form-fields" className="flex flex-col">
            {rows.map((row, index) => {
              const { field } = row;
              const shown = open === row.key;
              const name = field.label || t('unnamed');
              return (
                <li key={row.key} className="border-line flex flex-col gap-3 border-t py-3">
                  <div className="flex items-center gap-1 sm:gap-2">
                    <button
                      type="button"
                      aria-expanded={shown}
                      onClick={() => setOpen(shown ? null : row.key)}
                      className="hover:bg-surface-2 -mx-2 flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-left"
                    >
                      <ChevronDown
                        aria-hidden="true"
                        className={cn('size-4 shrink-0', shown && 'rotate-180')}
                      />
                      <span className="flex min-w-0 flex-col">
                        <span className="text-body-strong">
                          {name}
                          {field.required && ' *'}
                        </span>
                        <span className="text-muted-foreground text-small">
                          {t(`editor.types.${field.type}`)} · {t(`answers.${field.answer}`)}
                          {field.source && ` (${t(`editor.sources.${field.source}`)})`}
                          {byForm &&
                            ` · ${field.externalName ? t('sentAs', { name: field.externalName }) : t('notSent')}`}
                        </span>
                      </span>
                    </button>
                    {row.unsure && <Badge variant="warning">{t('toCheck')}</Badge>}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={index === 0}
                      aria-label={t('up', { name })}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={index === rows.length - 1}
                      aria-label={t('down', { name })}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown aria-hidden="true" />
                    </Button>
                  </div>
                  {shown && (
                    <>
                      <StaffFieldEditor
                        row={row}
                        byForm={byForm}
                        google={google}
                        onChange={patchRow}
                      />
                      <div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={t('remove', { name })}
                          onClick={() => {
                            setRows((all) => all.filter((one) => one.key !== row.key));
                            setSaid(t('removed', { name }));
                            list.current?.querySelectorAll('button')[0]?.focus();
                          }}
                        >
                          <Trash2 data-icon="inline-start" aria-hidden="true" />
                          {t('removeShort')}
                        </Button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={rows.length >= TEMPLATE_LIMITS.fields}
              onClick={() => {
                const row = rowOf(NEW_FIELD);
                setRows((all) => [...all, row]);
                setOpen(row.key);
                // its name is the first thing to write, once it is drawn
                setTimeout(() =>
                  list.current?.querySelector<HTMLInputElement>('li:last-child input')?.focus(),
                );
              }}
            >
              <Plus data-icon="inline-start" aria-hidden="true" />
              {t('add')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {byForm && (
        <Card>
          <CardContent className="flex flex-col items-start gap-3">
            <h2 className="text-title-3">{t('tryTitle')}</h2>
            <p className="text-muted-foreground text-body">{t('tryBody')}</p>
            {trial ? (
              <Button render={<a href={trial.url} target="_blank" rel="noopener noreferrer" />}>
                <ExternalLink data-icon="inline-start" aria-hidden="true" />
                {t('try')}
              </Button>
            ) : (
              <p className="text-body">{problemText ?? (problem && text({ code: problem }))}</p>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
