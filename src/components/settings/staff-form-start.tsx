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
import { Textarea } from '@/components/ui/textarea';
import {
  FILE_MAX_BYTES,
  kindOfText,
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

/** The other ways to start, for who has no form of the staff at hand. */
const WAYS = ['model', 'file', 'history'] as const;
type Way = (typeof WAYS)[number];
type Problem = ImportProblem | 'file' | 'pasted' | 'copy' | 'failed';
/** What the questions copied from the page would solve. */
const COPY_INSTEAD: readonly Problem[] = ['address', 'private', 'format', 'tooBig', 'token'];

/**
 * Where a form can start from. One box takes what the owner has of the staff's form, its address or its questions copied from the page, and
 * the page finds out which; a model, the file of another BDE and a form that was replaced are under it. Each gives the page fields to read
 * (`onPropose`) and saves nothing.
 */
export function StaffFormStart({
  saved,
  now,
  locale,
  suggested,
  onPropose,
}: {
  saved: StaffTemplate;
  /** The form on the screen, for the file. */
  now: StaffTemplate;
  locale: string;
  /** An address already given on the page, which can be read: nobody types it twice. */
  suggested: string;
  /** `url`: the whole address of the form that was read. */
  onPropose: (rows: Row[], from: Way | 'google' | 'airtable' | 'paste', url?: string) => void;
}) {
  const t = useTranslations('settings.staffForm.start');
  const language = useLocale();
  const [way, setWay] = useState<Way | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [token, setToken] = useState('');
  const [tables, setTables] = useState<ReadTable[]>([]);
  const [previous, setPrevious] = useState<PreviousForm[] | null>(null);
  const text = typed ?? suggested;
  const kind = kindOfText(text);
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

  const propose: typeof onPropose = (rows, from, url) => {
    onPropose(rows, from, url);
    setWay(null);
    setTables([]);
    setProblem(null);
  };
  const proposeRead = (
    fields: readonly ReadField[],
    from: 'google' | 'airtable' | 'paste',
    url?: string,
  ) =>
    propose(
      proposeFields(fields, saved, locale).map(({ field, unsure }) => rowOf(field, unsure)),
      from,
      url,
    );
  const proposeTemplate = (template: StaffTemplate, from: Way) =>
    propose(
      template.fields.map((field) => rowOf(field)),
      from,
    );

  /** Reads what is in the box, whatever it is. */
  function read() {
    if (kind === 'questions') {
      const fields = readPasted(
        text,
        [...saved.fields, ...defaultTemplate(locale).fields].map(({ label }) => label),
      );
      if (fields.length > 0) proposeRead(fields, 'paste');
      else setProblem('pasted');
    } else if (kind === 'google') {
      void run(async () => {
        const answer = await readGoogleQuestions(text);
        if (answer.ok) proposeRead(answer.fields, 'google', answer.url);
        else setProblem(answer.problem);
      });
    } else if (kind === 'airtable' && token.trim() !== '') {
      void run(async () => {
        const answer = await readAirtableTables(text, token);
        setToken(''); // used once
        if (!answer.ok) setProblem(answer.problem);
        else if (answer.tables.length === 1) proposeRead(answer.tables[0]!.fields, 'airtable');
        else setTables(answer.tables);
      });
    } else setProblem('copy');
  }

  async function openFile(chosen: File | undefined) {
    if (!chosen) return;
    const template = chosen.size > FILE_MAX_BYTES ? null : readFormFile(await chosen.text());
    if (template) proposeTemplate(template, 'file');
    else setProblem('file');
  }

  return (
    <section aria-labelledby="staff-form-start" className="flex flex-col gap-4">
      <h2 id="staff-form-start" className="text-title-3">
        {t('title')}
      </h2>
      <Field id="staff-form-source" label={t('source')} hint={t('sourceHint')}>
        <Textarea
          id="staff-form-source"
          value={text}
          onChange={(event) => {
            setTyped(event.target.value);
            setProblem(null);
            setTables([]);
          }}
          rows={3}
          maxLength={50_000}
          autoComplete="off"
          spellCheck={false}
          aria-describedby="staff-form-source-hint"
        />
      </Field>
      {kind === 'airtable' && (
        <Field id="staff-form-token" label={t('airtable.token')} hint={t('airtable.tokenHint')}>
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
        <Button type="button" disabled={busy || text.trim() === ''} onClick={read}>
          {busy && way === null && (
            <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden="true" />
          )}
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
      {problem && (
        <Alert variant="destructive">
          <AlertTitle>{t('problems.title')}</AlertTitle>
          <AlertDescription>
            {t(`problems.${problem}`)}
            {COPY_INSTEAD.includes(problem) && ` ${t('problems.copyInstead')}`}
          </AlertDescription>
        </Alert>
      )}

      <p className="text-body-strong">{t('otherwise')}</p>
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
      </div>
    </section>
  );
}
