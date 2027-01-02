'use client';

import { useRef, useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { Download, FileUp, LoaderCircle } from 'lucide-react';
import {
  previousStaffForms,
  readAirtableTables,
  readGoogleQuestions,
} from '@/app/[locale]/(app)/settings/actions';
import { NativeSelect } from '@/components/events/field-styles';
import { MaskedInput } from '@/components/secret-field';
import { Field } from '@/components/setup/fields';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  FILE_MAX_BYTES,
  proposeFields,
  readFormFile,
  readPasted,
  writeFormFile,
  type ImportProblem,
  type ReadField,
  type ReadTable,
} from '@/lib/events/staff-import';
import { checkTemplate, type StaffTemplate } from '@/lib/events/staff-template';
import { airtableTemplate, defaultTemplate } from '@/lib/events/staff-template-default';
import type { PreviousForm } from '@/lib/settings/staff-form-history';
import { rowOf, type Row } from './staff-template-rows';

const WAYS = ['model', 'paste', 'google', 'airtable', 'file', 'history'] as const;
type Way = (typeof WAYS)[number];

/** A file of another BDE, read by the browser: only the shape that is needed to draw it, the server checks the rest when it is saved. */
const shaped = (value: unknown): StaffTemplate | null => {
  const fields = (value as { fields?: unknown }).fields;
  if (!Array.isArray(fields)) return null;
  const ok = fields.every(
    (field: unknown) =>
      typeof field === 'object' &&
      field !== null &&
      typeof (field as { id?: unknown }).id === 'string' &&
      typeof (field as { label?: unknown }).label === 'string' &&
      typeof (field as { type?: unknown }).type === 'string' &&
      typeof (field as { required?: unknown }).required === 'boolean' &&
      typeof (field as { answer?: unknown }).answer === 'string' &&
      ['help', 'externalName', 'source', 'format'].every((key) =>
        ['string', 'undefined'].includes(typeof (field as Record<string, unknown>)[key]),
      ) &&
      ((field as { options?: unknown }).options === undefined ||
        (Array.isArray((field as { options?: unknown }).options) &&
          (field as { options: unknown[] }).options.every(
            (option) =>
              typeof option === 'object' &&
              option !== null &&
              typeof (option as { id?: unknown }).id === 'string' &&
              typeof (option as { label?: unknown }).label === 'string',
          ))),
  );
  return ok ? (value as StaffTemplate) : null;
};

/**
 * Where a form can start from: a model, what the staff's own form says, the file of another BDE, or a form that was replaced. Each gives the
 * page fields to read (`onPropose`) and saves nothing.
 */
export function StaffFormStart({
  saved,
  now,
  locale,
  onPropose,
}: {
  saved: StaffTemplate;
  /** The form on the screen, for the file. */
  now: StaffTemplate;
  locale: string;
  onPropose: (rows: Row[], from: Way) => void;
}) {
  const t = useTranslations('settings.staffForm.start');
  const language = useLocale();
  const [way, setWay] = useState<Way | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ImportProblem | 'file' | 'pasted' | 'failed' | null>(null);
  const [text, setText] = useState('');
  const [address, setAddress] = useState('');
  const [token, setToken] = useState('');
  const [tables, setTables] = useState<ReadTable[]>([]);
  const [previous, setPrevious] = useState<PreviousForm[] | null>(null);
  const file = useRef<HTMLInputElement>(null);

  function open(next: Way) {
    setWay(way === next ? null : next);
    setProblem(null);
    setTables([]);
    if (next === 'history' && previous === null) {
      void run(async () => setPrevious(await previousStaffForms()));
    }
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch {
      setProblem('failed');
    } finally {
      setBusy(false);
    }
  }

  function propose(rows: Row[], from: Way) {
    onPropose(rows, from);
    setWay(null);
    setTables([]);
  }
  const proposeRead = (fields: readonly ReadField[], from: Way) =>
    propose(
      proposeFields(fields, saved, locale).map(({ field, unsure }) => rowOf(field, unsure)),
      from,
    );
  const proposeTemplate = (template: StaffTemplate, from: Way) =>
    propose(
      template.fields.map((field) => rowOf(field)),
      from,
    );

  const google = () =>
    run(async () => {
      const read = await readGoogleQuestions(address);
      if (read.ok) proposeRead(read.fields, 'google');
      else setProblem(read.problem);
    });
  const airtable = () =>
    run(async () => {
      const read = await readAirtableTables(address, token);
      setToken(''); // used once
      if (!read.ok) setProblem(read.problem);
      else if (read.tables.length === 1) proposeRead(read.tables[0]!.fields, 'airtable');
      else setTables(read.tables);
    });

  async function openFile(chosen: File | undefined) {
    if (!chosen) return;
    const template =
      chosen.size > FILE_MAX_BYTES ? null : readFormFile(await chosen.text(), shaped);
    if (template) proposeTemplate(template, 'file');
    else setProblem('file');
  }

  const wait = busy && (
    <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden="true" />
  );

  return (
    <section aria-labelledby="staff-form-start" className="flex flex-col gap-4">
      <h2 id="staff-form-start" className="text-title-3">
        {t('title')}
      </h2>
      <p className="text-muted-foreground text-body">{t('body')}</p>
      <div className="flex flex-wrap gap-2">
        {WAYS.map((one) => (
          <Button
            key={one}
            type="button"
            variant={way === one ? 'secondary' : 'outline'}
            size="sm"
            aria-expanded={way === one}
            aria-controls="staff-form-way"
            onClick={() => open(one)}
          >
            {t(`ways.${one}`)}
          </Button>
        ))}
      </div>

      <div id="staff-form-way" className="flex flex-col gap-4 empty:hidden">
        {way === 'model' && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => proposeTemplate(defaultTemplate(locale), 'model')}>
              {t('model.usual')}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => proposeTemplate(airtableTemplate(locale), 'model')}
            >
              {t('model.airtable')}
            </Button>
            <Button type="button" variant="outline" onClick={() => propose([], 'model')}>
              {t('model.empty')}
            </Button>
          </div>
        )}

        {way === 'paste' && (
          <>
            <ol className="text-body list-decimal pl-5">
              <li>{t('paste.open')}</li>
              <li>{t('paste.copy')}</li>
              <li>{t('paste.paste')}</li>
            </ol>
            <Field id="staff-form-paste" label={t('paste.label')} hint={t('paste.hint')}>
              <Textarea
                id="staff-form-paste"
                value={text}
                onChange={(event) => setText(event.target.value)}
                rows={6}
                maxLength={50_000}
                aria-describedby="staff-form-paste-hint"
              />
            </Field>
            <div>
              <Button
                type="button"
                disabled={text.trim() === ''}
                onClick={() => {
                  const read = readPasted(text);
                  if (read.length > 0) proposeRead(read, 'paste');
                  else setProblem('pasted');
                }}
              >
                {t('read')}
              </Button>
            </div>
          </>
        )}

        {(way === 'google' || way === 'airtable') && (
          <>
            <Field id="staff-form-source" label={t(`${way}.address`)} hint={t(`${way}.hint`)}>
              <Input
                id="staff-form-source"
                type="url"
                inputMode="url"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder="https://"
                maxLength={500}
                autoComplete="off"
                spellCheck={false}
                aria-describedby="staff-form-source-hint"
              />
            </Field>
            {way === 'airtable' && (
              <Field
                id="staff-form-token"
                label={t('airtable.token')}
                hint={t('airtable.tokenHint')}
              >
                <MaskedInput
                  id="staff-form-token"
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  maxLength={300}
                  aria-describedby="staff-form-token-hint"
                />
              </Field>
            )}
            <div>
              <Button
                type="button"
                disabled={
                  busy || address.trim() === '' || (way === 'airtable' && token.trim() === '')
                }
                onClick={() => void (way === 'google' ? google() : airtable())}
              >
                {wait}
                {t('read')}
              </Button>
            </div>
            {tables.length > 0 && (
              <Field id="staff-form-table" label={t('airtable.table')}>
                <NativeSelect
                  id="staff-form-table"
                  value=""
                  onChange={(event) =>
                    proposeRead(tables[Number(event.target.value)]!.fields, 'airtable')
                  }
                >
                  <option value="" disabled>
                    {t('airtable.choose')}
                  </option>
                  {tables.map((table, index) => (
                    <option key={index} value={index}>
                      {table.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            )}
          </>
        )}

        {way === 'file' && (
          <div className="flex flex-col items-start gap-3">
            <p className="text-body">{t('file.body')}</p>
            <div className="flex flex-wrap gap-2">
              <input
                ref={file}
                type="file"
                accept=".json,application/json"
                className="sr-only"
                tabIndex={-1}
                aria-label={t('file.open')}
                onChange={(event) => {
                  void openFile(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
              <Button type="button" variant="outline" onClick={() => file.current?.click()}>
                <FileUp data-icon="inline-start" aria-hidden="true" />
                {t('file.open')}
              </Button>
              {checkTemplate(now) === null && (
                <Button
                  variant="outline"
                  render={
                    <a
                      href={`data:application/json;charset=utf-8,${encodeURIComponent(writeFormFile(now))}`}
                      download="staff-form.json"
                    />
                  }
                >
                  <Download data-icon="inline-start" aria-hidden="true" />
                  {t('file.save')}
                </Button>
              )}
            </div>
          </div>
        )}

        {way === 'history' && previous !== null && previous.length === 0 && (
          <p className="text-body">{t('history.none')}</p>
        )}
        {way === 'history' && previous !== null && previous.length > 0 && (
          <ul aria-label={t('ways.history')} className="flex flex-col">
            {previous.map((form) => (
              <li
                key={form.at}
                className="border-line flex flex-wrap items-center justify-between gap-3 border-t py-3"
              >
                <span className="text-body min-w-0">
                  {t('history.line', {
                    date: new Intl.DateTimeFormat(language, {
                      dateStyle: 'long',
                      timeStyle: 'short',
                    }).format(new Date(form.at)),
                    login: form.login,
                    count: form.template.fields.length,
                  })}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => proposeTemplate(form.template, 'history')}
                >
                  {t('history.take')}
                </Button>
              </li>
            ))}
          </ul>
        )}

        {problem && (
          <Alert variant="destructive">
            <AlertTitle>{t('problems.title')}</AlertTitle>
            <AlertDescription>
              {t(`problems.${problem}`)}
              {(way === 'google' || way === 'airtable') && (
                <Button
                  type="button"
                  variant="link"
                  className="mt-2 h-auto p-0"
                  onClick={() => open('paste')}
                >
                  {t('problems.paste')}
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )}
      </div>
    </section>
  );
}
