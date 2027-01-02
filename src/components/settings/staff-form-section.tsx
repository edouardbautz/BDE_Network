'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown, ExternalLink, Plus, X } from 'lucide-react';
import { saveStaffForm } from '@/app/[locale]/(app)/settings/actions';
import type { ActionFailure } from '@/app/[locale]/setup/actions';
import { NativeSelect } from '@/components/events/field-styles';
import { Field, fieldError, useFailureText } from '@/components/setup/fields';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { UnsavedBadge, useUnsavedSection } from '@/components/unsaved-sections';
import { INTRA_AUDIENCES, INTRA_KINDS } from '@/lib/events/intra';
import {
  checkStaffForm,
  exampleContent,
  fillStaffForm,
  readFilledAddress,
  STAFF_FORM_DATES,
  STAFF_FORM_INFOS,
  STAFF_FORM_MAX_FIELDS,
  STAFF_FORM_MAX_TEXT,
  STAFF_FORM_PROVIDERS,
  staffFormPreset,
  type StaffForm,
  type StaffFormInfo,
  type StaffFormProvider,
} from '@/lib/events/staff-form';
import { cn } from '@/lib/utils';

export interface StaffFormSettings {
  delivery: 'platform' | 'form';
  form: StaffForm | null;
  timezone: string;
}

interface Row {
  /** A local identifier, for React. */
  id: number;
  name: string;
  /** Blank: the field is known and the platform puts nothing in it. */
  info: StaffFormInfo | '';
  /** The value the pasted link had for it: what tells one `entry.123` from another. */
  example?: string;
}

/** The days offered for the reminder; another number written in a file is kept and shown. */
const REMINDER_DAYS = [0, 1, 2, 3, 5, 7, 10, 14, 21, 30];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * How the staff receives the events: on the platform, or through a form of its own that a member opens already filled. Everything about the
 * form is here: its address, which of its fields holds what, the words of its choices, and what happens when an event repeats or is
 * forgotten. "Try" opens it with an invented event, from what is on the screen, saved or not.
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
  const nextId = useRef(saved.fields.length);
  const [rows, setRows] = useState<Row[]>(() =>
    saved.fields.map((field, index) => ({ ...field, id: index })),
  );
  const [open, setOpen] = useState<number | null>(null);
  const [read, setRead] = useState(0);
  const [failure, setFailure] = useState<ActionFailure | null>(null);

  const typed: StaffForm = {
    ...form,
    fields: rows.flatMap(({ name, info }) =>
      info && name.trim() ? [{ info, name: name.trim() }] : [],
    ),
  };
  const patch = (change: Partial<StaffForm>) => setForm((now) => ({ ...now, ...change }));
  const patchRow = (id: number, change: Partial<Row>) =>
    setRows((all) => all.map((row) => (row.id === id ? { ...row, ...change } : row)));

  async function save(): Promise<boolean> {
    const result = await saveStaffForm({ delivery, form: delivery === 'form' ? typed : null });
    setFailure(result.ok ? null : result);
    return result.ok;
  }

  const changes =
    (delivery !== settings.delivery ? 1 : 0) +
    (delivery === 'form' && !same(typed, settings.form)
      ? Math.max(
          1,
          (Object.keys(typed) as (keyof StaffForm)[]).filter(
            (key) => !same(typed[key], settings.form?.[key]),
          ).length,
        )
      : 0);
  useUnsavedSection(t('title'), changes, save);

  /** Another kind of form starts from its own names and words; the address, the reminder and the choices about the dates stay. */
  function choose(provider: StaffFormProvider) {
    const preset = staffFormPreset(provider);
    patch({
      provider,
      audiences: preset.audiences,
      kinds: preset.kinds,
      yes: preset.yes,
      no: preset.no,
    });
    setRows(preset.fields.map((field) => ({ ...field, id: nextId.current++ })));
    setRead(0);
  }

  /** An address that is already filled says the names of the fields: they are read, and the address is kept without them. */
  function typeAddress(value: string) {
    const filled = readFilledAddress(value);
    if (!filled) {
      patch({ url: value });
      setRead(0);
      return;
    }
    const google = filled.fields.some(({ name }) => name.startsWith('entry.'));
    const known = new Map(rows.map((row) => [row.name, row.info]));
    if (google && form.provider !== 'google') choose('google');
    patch({ url: filled.url });
    setRows(
      filled.fields.map(({ name, example }) => ({
        id: nextId.current++,
        name,
        example,
        info: known.get(name) ?? '',
      })),
    );
    setRead(filled.fields.length);
  }

  const problem = checkStaffForm(typed);
  const now = new Date();
  const trial = problem
    ? null
    : fillStaffForm(typed, exampleContent(now, login), {
        timeZone: settings.timezone,
        datesTitle: t('datesTitle'),
        now,
      });

  const choiceInput = (key: string, label: string, value: string, set: (value: string) => void) => (
    <div key={key} className="grid items-center gap-1 sm:grid-cols-[11rem_1fr] sm:gap-3">
      <label htmlFor={`staff-form-choice-${key}`} className="text-small">
        {label}
      </label>
      <Input
        id={`staff-form-choice-${key}`}
        value={value}
        onChange={(event) => set(event.target.value)}
        maxLength={STAFF_FORM_MAX_TEXT}
        autoComplete="off"
        className="bg-surface"
      />
    </div>
  );

  /** The words of a field that is a choice in the form, or null for a field that takes what is written. */
  const choices = (info: Row['info']) => {
    switch (info) {
      case 'audience':
        return INTRA_AUDIENCES.map((audience) =>
          choiceInput(audience, t(`audiences.${audience}`), form.audiences[audience], (value) =>
            patch({ audiences: { ...form.audiences, [audience]: value } }),
          ),
        );
      case 'kind':
        return INTRA_KINDS.map((kind, index) =>
          choiceInput(`kind-${index}`, kind, form.kinds[kind] ?? '', (value) =>
            patch({ kinds: { ...form.kinds, [kind]: value } }),
          ),
        );
      case 'waitingList':
        return [
          choiceInput('yes', t('yes'), form.yes, (yes) => patch({ yes })),
          choiceInput('no', t('no'), form.no, (no) => patch({ no })),
        ];
      default:
        return null;
    }
  };

  return (
    <section aria-labelledby="settings-staff-form" className="flex flex-col gap-6">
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

      {delivery === 'form' && (
        <>
          <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
            <Field
              id="staff-form-url"
              label={t('address')}
              hint={t(form.provider === 'google' ? 'addressHintGoogle' : 'addressHint')}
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
          </div>
          <p role="status" className={cn('text-body', read === 0 && 'sr-only')}>
            {read > 0 && t('read', { count: read })}
          </p>

          <div className="flex flex-col gap-2">
            <p id="staff-form-fields" className="text-body-strong">
              {t('fields')}
            </p>
            <p className="text-muted-foreground text-small">{t('fieldsHint')}</p>
            <ul aria-labelledby="staff-form-fields" className="flex flex-col">
              {rows.map((row, index) => {
                const words = choices(row.info);
                const shown = open === row.id;
                return (
                  <li key={row.id} className="border-line flex flex-col gap-2 border-t py-3">
                    <div className="grid grid-cols-[1fr_auto] items-center gap-2 sm:grid-cols-[1fr_1fr_6.5rem_auto]">
                      <Input
                        value={row.name}
                        onChange={(event) => patchRow(row.id, { name: event.target.value })}
                        aria-label={t('nameOf', { position: index + 1 })}
                        placeholder={form.provider === 'google' ? 'entry.123456789' : t('name')}
                        maxLength={STAFF_FORM_MAX_TEXT}
                        autoComplete="off"
                        className="max-sm:col-span-2"
                      />
                      <NativeSelect
                        value={row.info}
                        onChange={(event) =>
                          patchRow(row.id, { info: event.target.value as Row['info'] })
                        }
                        aria-label={t('infoOf', { name: row.name || String(index + 1) })}
                      >
                        <option value="">{t('nothing')}</option>
                        {STAFF_FORM_INFOS.map((info) => (
                          <option key={info} value={info}>
                            {t(`infos.${info}`)}
                          </option>
                        ))}
                      </NativeSelect>
                      <div className="max-sm:order-last max-sm:col-span-2">
                        {words && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-expanded={shown}
                            aria-label={`${t('words')} ${row.name}`}
                            onClick={() => setOpen(shown ? null : row.id)}
                          >
                            {t('words')}
                            <ChevronDown
                              data-icon="inline-end"
                              aria-hidden="true"
                              className={cn(shown && 'rotate-180')}
                            />
                          </Button>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('remove', { name: row.name || String(index + 1) })}
                        onClick={() => setRows((all) => all.filter((one) => one.id !== row.id))}
                      >
                        <X aria-hidden="true" />
                      </Button>
                    </div>
                    {row.example && (
                      <p className="text-muted-foreground text-small">
                        {t('example', { value: row.example })}
                      </p>
                    )}
                    {words && shown && (
                      <div className="bg-surface-2 flex flex-col gap-2 rounded-lg p-3.5">
                        <p className="text-small">{t('wordsHint')}</p>
                        {words}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {failure?.field === 'fields' && (
              <p role="alert" className="text-destructive text-body">
                {text(failure)}
              </p>
            )}
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={rows.length >= STAFF_FORM_MAX_FIELDS}
                onClick={() =>
                  setRows((all) => [...all, { id: nextId.current++, name: '', info: '' }])
                }
              >
                <Plus data-icon="inline-start" aria-hidden="true" />
                {t('add')}
              </Button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="staff-form-dates" label={t('dates')} hint={t('datesHint')}>
              <NativeSelect
                id="staff-form-dates"
                value={form.dates}
                onChange={(event) => patch({ dates: event.target.value as StaffForm['dates'] })}
              >
                {STAFF_FORM_DATES.map((format) => (
                  <option key={format} value={format}>
                    {t(`dateFormats.${format}`)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field id="staff-form-waiting" label={t('waitingList')} hint={t('waitingListHint')}>
              <NativeSelect
                id="staff-form-waiting"
                value={form.waitingList}
                onChange={(event) =>
                  patch({ waitingList: event.target.value as StaffForm['waitingList'] })
                }
              >
                <option value="event">{t('waitingListEvent')}</option>
                <option value="always">{t('waitingListAlways')}</option>
              </NativeSelect>
            </Field>
            <Field id="staff-form-series" label={t('series')} hint={t('seriesHint')}>
              <NativeSelect
                id="staff-form-series"
                value={form.series}
                onChange={(event) => patch({ series: event.target.value as StaffForm['series'] })}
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

          <div className="bg-surface-2 flex flex-col items-start gap-3 rounded-lg p-3.5">
            <p className="text-body-strong">{t('tryTitle')}</p>
            <p className="text-muted-foreground text-body">{t('tryBody')}</p>
            {trial ? (
              <Button render={<a href={trial.url} target="_blank" rel="noopener noreferrer" />}>
                <ExternalLink data-icon="inline-start" aria-hidden="true" />
                {t('try')}
              </Button>
            ) : (
              <p className="text-body">{problem && text({ code: problem })}</p>
            )}
          </div>
        </>
      )}

      {failure && !failure.field && (
        <p role="alert" className="text-destructive text-body">
          {text(failure)}
        </p>
      )}
    </section>
  );
}
