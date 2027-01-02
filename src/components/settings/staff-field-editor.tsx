'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { Plus, X } from 'lucide-react';
import { NativeSelect } from '@/components/events/field-styles';
import { Field } from '@/components/setup/fields';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  FIELD_SOURCES,
  FIELD_TYPES,
  parseAnswers,
  sourceFits,
  TEMPLATE_LIMITS,
  type Answer,
  type AnswerMode,
  type FieldSource,
  type FieldType,
  type TemplateField,
} from '@/lib/events/staff-template';
import { MoreOptions } from './more-options';
import { isChoice, optionRow, type Row } from './staff-template-rows';

/** Where the answer of a field comes from, as one choice: `event:title`, `prefilled:lastAnswer`, `asked`, `fixed`. */
const wayOf = ({ answer, source }: TemplateField) => (source ? `${answer}:${source}` : answer);

/** What a field always answers, from what is typed; undefined while it is not an answer of this field. */
function fixedValue(field: TemplateField, typed: string): Answer | undefined {
  const asked: TemplateField = { ...field, answer: 'asked', required: true };
  delete asked.source;
  delete asked.value;
  const raw = field.type === 'choices' ? typed.split('\n') : [typed];
  const read = parseAnswers({ fields: [asked] }, { [field.id]: raw });
  return read.ok ? read.answers[field.id] : undefined;
}

const typedValue = (value: Answer | undefined): string => {
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  return Array.isArray(value) ? (value[0] ?? '') : String(value ?? '');
};

/** A box with its words, one line of the page. */
function Box({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: string;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-body">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{children}</span>
    </label>
  );
}

/** Everything about one field of the staff's form. `byForm`: the staff has a form of its own, whose names are asked too. */
export function StaffFieldEditor({
  row,
  byForm,
  google,
  onChange,
}: {
  row: Row;
  byForm: boolean;
  google: boolean;
  onChange: (row: Row) => void;
}) {
  const t = useTranslations('settings.staffForm.editor');
  const id = useId();
  const { field, options } = row;
  const patch = (change: Partial<TemplateField>) =>
    onChange({ ...row, field: { ...field, ...change }, unsure: false });

  function chooseType(type: FieldType) {
    const changed: TemplateField = { ...field, type };
    if (type !== 'shortText') delete changed.format;
    if (type !== 'number') {
      delete changed.min;
      delete changed.max;
    }
    if (type !== 'checkbox') delete changed.externalAlways;
    // what answered a field of the old type may not answer this one
    if (changed.source && !sourceFits(changed.source, type, changed.answer)) {
      delete changed.source;
      changed.answer = 'asked';
    }
    if (changed.answer === 'fixed') {
      delete changed.value;
      changed.answer = 'asked';
    }
    onChange({
      ...row,
      field: changed,
      unsure: false,
      options:
        isChoice(type) && options.length === 0 ? [optionRow({ id: '', label: '' })] : options,
    });
  }

  function chooseWay(way: string) {
    const [answer, source] = way.split(':') as [AnswerMode, FieldSource | undefined];
    const changed: TemplateField = { ...field, answer };
    delete changed.source;
    delete changed.value;
    if (source) changed.source = source;
    onChange({ ...row, field: changed, unsure: false });
  }

  const setOption = (key: string, change: Partial<Row['options'][number]>) =>
    onChange({
      ...row,
      unsure: false,
      options: options.map((option) => (option.key === key ? { ...option, ...change } : option)),
    });

  /** Several lines pasted in a choice are several choices. */
  function pasteOptions(key: string, text: string) {
    const lines = text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, TEMPLATE_LIMITS.options);
    const at = options.findIndex((option) => option.key === key);
    const added = lines.map((label) => optionRow({ id: '', label }));
    const keep = options[at]!.label.trim() === '' ? [] : [options[at]!];
    onChange({
      ...row,
      unsure: false,
      options: [...options.slice(0, at), ...keep, ...added, ...options.slice(at + 1)].slice(
        0,
        TEMPLATE_LIMITS.options,
      ),
    });
  }

  const sourcesFor = (answer: 'event' | 'prefilled') =>
    FIELD_SOURCES.filter((source) => sourceFits(source, field.type, answer));
  const numberOf = (text: string) => (/^-?\d{1,9}$/.test(text) ? Number(text) : undefined);

  return (
    <div className="bg-surface-2 flex flex-col gap-4 rounded-lg p-3.5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-label`} label={t('label')}>
          <Input
            id={`${id}-label`}
            value={field.label}
            onChange={(event) => patch({ label: event.target.value })}
            maxLength={TEMPLATE_LIMITS.label}
            autoComplete="off"
            className="bg-surface"
          />
        </Field>
        <Field id={`${id}-type`} label={t('type')}>
          <NativeSelect
            id={`${id}-type`}
            value={field.type}
            onChange={(event) => chooseType(event.target.value as FieldType)}
            className="bg-surface"
          >
            {FIELD_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`types.${type}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>

      <Field id={`${id}-way`} label={t('answer')}>
        <NativeSelect
          id={`${id}-way`}
          value={wayOf(field)}
          onChange={(event) => chooseWay(event.target.value)}
          className="bg-surface"
        >
          <option value="asked">{t('ways.asked')}</option>
          {(['event', 'prefilled'] as const).map((answer) => {
            const sources = sourcesFor(answer);
            return (
              sources.length > 0 && (
                <optgroup key={answer} label={t(`ways.${answer}`)}>
                  {sources.map((source) => (
                    <option key={source} value={`${answer}:${source}`}>
                      {t(`sources.${source}`)}
                    </option>
                  ))}
                </optgroup>
              )
            );
          })}
          <option value="fixed">{t('ways.fixed')}</option>
        </NativeSelect>
      </Field>

      {field.answer === 'fixed' && (
        <Field id={`${id}-value`} label={t('value')}>
          {isChoice(field.type) || field.type === 'checkbox' ? (
            <NativeSelect
              id={`${id}-value`}
              value={typedValue(field.value)}
              onChange={(event) => {
                const { value } = event.target;
                if (field.type === 'checkbox') patch({ value: value === 'yes' });
                else patch({ value: field.type === 'choices' ? [value] : value });
              }}
              className="bg-surface"
            >
              <option value="">{t('choose')}</option>
              {field.type === 'checkbox'
                ? (['yes', 'no'] as const).map((value) => (
                    <option key={value} value={value}>
                      {t(value)}
                    </option>
                  ))
                : options
                    .filter((option) => option.id && option.label)
                    .map((option) => (
                      <option key={option.key} value={option.id}>
                        {option.label}
                      </option>
                    ))}
            </NativeSelect>
          ) : (
            <Input
              id={`${id}-value`}
              key={field.type}
              type={
                field.type === 'number' || field.type === 'date' || field.type === 'time'
                  ? field.type
                  : 'text'
              }
              defaultValue={typedValue(field.value)}
              onChange={(event) => {
                const changed: TemplateField = { ...field };
                const value = fixedValue(field, event.target.value);
                if (value === undefined) delete changed.value;
                else changed.value = value;
                onChange({ ...row, field: changed, unsure: false });
              }}
              maxLength={TEMPLATE_LIMITS.shortText}
              autoComplete="off"
              className="bg-surface"
            />
          )}
        </Field>
      )}

      {isChoice(field.type) && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-body-strong">{t('options')}</legend>
          <p className="text-muted-foreground text-small">
            {t(byForm ? 'optionsHintForm' : 'optionsHint')}
          </p>
          <ul className="flex flex-col gap-2">
            {options.map((option, index) => (
              <li key={option.key} className="flex items-start gap-2">
                <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(0,1fr))]">
                  <Input
                    value={option.label}
                    onChange={(event) => setOption(option.key, { label: event.target.value })}
                    onPaste={(event) => {
                      const text = event.clipboardData.getData('text');
                      if (!text.trim().includes('\n')) return;
                      event.preventDefault();
                      pasteOptions(option.key, text);
                    }}
                    aria-label={t('optionOf', { position: index + 1 })}
                    maxLength={TEMPLATE_LIMITS.label}
                    autoComplete="off"
                    className="bg-surface"
                  />
                  {byForm && (
                    <Input
                      value={option.externalName}
                      onChange={(event) =>
                        setOption(option.key, { externalName: event.target.value })
                      }
                      aria-label={t('optionNameOf', { name: option.label || String(index + 1) })}
                      placeholder={option.label}
                      maxLength={TEMPLATE_LIMITS.label}
                      autoComplete="off"
                      className="bg-surface"
                    />
                  )}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('optionRemove', { name: option.label || String(index + 1) })}
                  onClick={() =>
                    onChange({
                      ...row,
                      unsure: false,
                      options: options.filter((one) => one.key !== option.key),
                    })
                  }
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={options.length >= TEMPLATE_LIMITS.options}
              onClick={() =>
                onChange({ ...row, options: [...options, optionRow({ id: '', label: '' })] })
              }
            >
              <Plus data-icon="inline-start" aria-hidden="true" />
              {t('optionAdd')}
            </Button>
          </div>
        </fieldset>
      )}

      {byForm && (
        <Field
          id={`${id}-external`}
          label={t('external')}
          hint={t(google ? 'externalHintGoogle' : 'externalHint')}
        >
          <Input
            id={`${id}-external`}
            value={field.externalName ?? ''}
            onChange={(event) => patch({ externalName: event.target.value })}
            maxLength={TEMPLATE_LIMITS.label}
            placeholder={google ? 'entry.123456789' : undefined}
            autoComplete="off"
            aria-describedby={`${id}-external-hint`}
            className="bg-surface"
          />
        </Field>
      )}

      <div className="flex flex-col">
        <Box checked={field.required} onChange={(required) => patch({ required })}>
          {t('required')}
        </Box>
        {byForm && field.type === 'checkbox' && (
          <Box
            checked={field.externalAlways ?? false}
            onChange={(always) => {
              const changed: TemplateField = { ...field };
              delete changed.externalAlways;
              if (always) changed.externalAlways = true;
              onChange({ ...row, field: changed, unsure: false });
            }}
          >
            {t('always')}
          </Box>
        )}
      </div>

      <MoreOptions
        label={t('more')}
        open={Boolean(
          field.help || field.format || field.min !== undefined || field.max !== undefined,
        )}
      >
        {field.type === 'shortText' && field.answer !== 'event' && (
          <Field id={`${id}-format`} label={t('format')}>
            <NativeSelect
              id={`${id}-format`}
              value={field.format ?? ''}
              onChange={(event) => {
                const changed: TemplateField = { ...field };
                delete changed.format;
                if (event.target.value) changed.format = event.target.value as 'login' | 'list';
                onChange({ ...row, field: changed, unsure: false });
              }}
              className="bg-surface"
            >
              <option value="">{t('formats.free')}</option>
              <option value="login">{t('formats.login')}</option>
              <option value="list">{t('formats.list')}</option>
            </NativeSelect>
          </Field>
        )}
        {field.type === 'number' && (
          <div className="grid grid-cols-2 gap-4">
            {(['min', 'max'] as const).map((bound) => (
              <Field key={bound} id={`${id}-${bound}`} label={t(bound)}>
                <Input
                  id={`${id}-${bound}`}
                  type="number"
                  inputMode="numeric"
                  defaultValue={field[bound] ?? ''}
                  onChange={(event) => patch({ [bound]: numberOf(event.target.value) })}
                  className="bg-surface"
                />
              </Field>
            ))}
          </div>
        )}

        <Field id={`${id}-help`} label={t('help')} hint={t('helpHint')}>
          <Textarea
            id={`${id}-help`}
            value={field.help ?? ''}
            onChange={(event) => patch({ help: event.target.value })}
            maxLength={TEMPLATE_LIMITS.help}
            rows={2}
            aria-describedby={`${id}-help-hint`}
            className="bg-surface"
          />
        </Field>
      </MoreOptions>
    </div>
  );
}
