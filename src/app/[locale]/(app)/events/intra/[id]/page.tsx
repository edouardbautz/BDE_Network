import { Fragment } from 'react';
import { CircleX, ExternalLink, RefreshCw, Send } from 'lucide-react';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { getConfig } from '@/config';
import { ActionButton } from '@/components/action-button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { CopyButton } from '@/components/events/copy-button';
import { IntraAnswers, IntraCopyRow } from '@/components/events/intra-request-parts';
import { IntraNoticeAlert } from '@/components/events/intra-notice';
import { IntraStatusBadge } from '@/components/events/intra-status-badge';
import { PageHeader } from '@/components/layout/page-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { redirect } from '@/i18n/navigation';
import { getIntraAccess } from '@/lib/events/access';
import { staffContext, staffForm } from '@/lib/events/intra-config';
import { formatLongDate } from '@/lib/events/format';
import { readIntraNotice } from '@/lib/events/intra-notice';
import { getIntraRequest } from '@/lib/events/intra-queries';
import {
  dateSourceOf,
  dateValues,
  diffContent,
  fieldText,
  hashContent,
  intraReadiness,
  isEmptyChange,
  OWN_TEXTS,
  readContent,
  type IntraContent,
  type SaidField,
} from '@/lib/events/intra-request';
import { pageTitle } from '@/lib/page-title';
import { markIntraUpdated, publishOnIntra, refuseOnIntra, requestOnIntra } from '../actions';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('events', 'intra.detail.title');

/**
 * One request for the intra: the event as the staff copies it into the intra's form, field by field (each with its Copy button),
 * and the answers: published, refused, or, for an event that changed after it was published, what changed and "Intra updated".
 * A person who only follows the publications reads it without the buttons.
 */
export default async function IntraRequestPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  const access = await getIntraAccess();
  if (!access) {
    notFound();
  }

  const [{ id }, raw, t, tEvents, locale] = await Promise.all([
    params,
    searchParams,
    getTranslations('events.intra'),
    getTranslations('events'),
    getLocale(),
  ]);
  const request = await getIntraRequest(id);
  if (!request) {
    notFound();
  }
  // Sent by the staff's own form: everything is on the page of the event.
  if (staffForm()) return redirect({ href: `/events/${id}`, locale });

  const timeZone = getConfig().bde.timezone;
  const readiness = intraReadiness(request.event, staffContext());
  if (!readiness.ok) {
    // The request outlived what it was made of (never meant to happen: the sync removes it): nothing to copy.
    notFound();
  }
  const { content } = readiness;
  const hash = hashContent(content);
  const published = request.status === 'OUTDATED' ? readContent(request.publishedContent) : null;

  const words = { yes: tEvents('form.staff.yes'), no: tEvents('form.staff.no') };
  const change = published ? diffContent(published, content, words) : null;
  const dateText = (date: IntraContent['dates'][number]) => {
    const v = dateValues(date, timeZone);
    return `${v.startDate} ${v.startTime} → ${v.endDate} ${v.endTime}`;
  };

  const copy = (value: string, label: string) => (
    <CopyButton
      value={value}
      fieldName={label}
      copyLabel={t('copy')}
      copiedLabel={t('copied')}
      failedLabel={t('copyFailed')}
    />
  );

  /** The fields of a date, which an event that repeats has once for each, where the form has the first of them. */
  const dateFields = content.fields.flatMap((field) => {
    const source = dateSourceOf(field);
    return source ? [{ ...field, source }] : [];
  });
  const row = (field: SaidField) => {
    const source = dateSourceOf(field);
    if (source && content.dates.length > 1) {
      return field.id === dateFields[0]?.id ? (
        <Fragment key={field.id}>{datesList()}</Fragment>
      ) : null;
    }
    return (
      <IntraCopyRow
        key={field.id}
        label={field.label}
        value={source ? dateValues(content.dates[0]!, timeZone)[source] : fieldText(field, words)}
        kind={source ? 'date' : field.type === 'longText' ? 'long' : undefined}
      />
    );
  };

  const datesList = () => (
    <div className="flex flex-col gap-2">
      <dt className="text-muted-foreground text-small">
        {t('detail.dates', { count: content.dates.length })}
      </dt>
      <dd>
        <ol className="flex flex-col">
          {content.dates.map((date, index) => {
            const values = dateValues(date, timeZone);
            const extra = customTexts(date);
            return (
              <li
                key={`${date.start}|${date.end}`}
                className="border-line flex flex-col gap-2 border-t py-3 first:border-t-0 first:pt-0"
              >
                <p className="text-small font-semibold">
                  {t('detail.dateNumber', { number: index + 1 })}
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {dateFields.map(({ id, label, source }) => (
                    <div key={id} className="flex items-center justify-between gap-2">
                      <span className="min-w-0">
                        <span className="text-muted-foreground text-small block">{label}</span>
                        <span className="text-body tabular">{values[source]}</span>
                      </span>
                      {copy(values[source], label)}
                    </div>
                  ))}
                </div>
                {extra.length > 0 && (
                  <p className="text-muted-foreground text-small">
                    {t('detail.ownValues')} {extra.join(' · ')}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      </dd>
    </div>
  );

  const customTexts = (date: IntraContent['dates'][number]) =>
    OWN_TEXTS.flatMap((key) => {
      const label = content.fields.find(({ from }) => from === key)?.label;
      return label && date[key] !== undefined ? [`${label} : ${date[key]}`] : [];
    });

  const showAnswers = access.canPublish;

  return (
    <>
      <PageHeader
        title={request.event.title}
        back={{ href: '/events/intra', label: t('detail.back') }}
      />
      <div className="flex flex-col gap-3 sm:gap-4">
        <IntraNoticeAlert notice={readIntraNotice(raw.notice)} />

        <Card>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <IntraStatusBadge status={request.status} label={t(`status.${request.status}`)} />
              <span className="text-muted-foreground text-small">
                {t('list.sentBy', {
                  login: request.requestedByLogin,
                  date: formatLongDate(request.requestedAt, locale, timeZone),
                })}
              </span>
            </div>
            {request.status === 'REFUSED' && request.refusalComment && (
              <Alert variant="destructive">
                <CircleX />
                <AlertDescription>
                  <span className="font-semibold">
                    {t('detail.refusedBy', { login: request.answeredByLogin ?? '' })}
                  </span>
                  <span className="block whitespace-pre-wrap">{request.refusalComment}</span>
                </AlertDescription>
              </Alert>
            )}
            {(request.status === 'PUBLISHED' || request.status === 'OUTDATED') &&
              request.answeredAt && (
                <p className="text-body">
                  {t('detail.publishedBy', {
                    login: request.answeredByLogin ?? '',
                    date: formatLongDate(request.answeredAt, locale, timeZone),
                  })}
                  {request.intraUrl && (
                    <>
                      {' '}
                      <a
                        href={request.intraUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-accent-ink inline-flex items-center gap-1 underline underline-offset-3"
                      >
                        {t('detail.openOnIntra')}
                        <ExternalLink className="size-3.5" aria-hidden />
                      </a>
                    </>
                  )}
                </p>
              )}

            {showAnswers && request.status === 'PENDING' && (
              <IntraAnswers
                onPublish={async (_choice, url) => {
                  'use server';
                  return publishOnIntra(request.eventId, hash, url);
                }}
                onRefuse={async (_choice, comment) => {
                  'use server';
                  return refuseOnIntra(request.eventId, comment);
                }}
              />
            )}
            {showAnswers && request.status === 'OUTDATED' && (
              <div>
                <ConfirmDialog
                  tone="default"
                  triggerVariant="default"
                  title={t('detail.updatedDialog.title')}
                  description={t('detail.updatedDialog.body')}
                  confirmLabel={t('detail.updatedDialog.confirm')}
                  onConfirm={async () => {
                    'use server';
                    return markIntraUpdated(request.eventId, hash);
                  }}
                >
                  <RefreshCw data-icon="inline-start" />
                  {t('detail.updated')}
                </ConfirmDialog>
              </div>
            )}
            {access.canRequest && request.status === 'REFUSED' && (
              <div>
                <ActionButton
                  variant="default"
                  action={async () => {
                    'use server';
                    return requestOnIntra(request.eventId, 'intra');
                  }}
                >
                  <Send data-icon="inline-start" />
                  {t('detail.sendAgain')}
                </ActionButton>
              </div>
            )}
            {!showAnswers && (
              <p className="text-muted-foreground text-small">{t('detail.readOnly')}</p>
            )}
          </CardContent>
        </Card>

        {change && !isEmptyChange(change) && (
          <Card>
            <CardHeader>
              <CardTitle>{t('detail.changes.title')}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <p className="text-muted-foreground text-body">{t('detail.changes.intro')}</p>
              {change.fields.length > 0 && (
                <dl className="flex flex-col gap-3">
                  {change.fields.map(({ field, before, after }) => (
                    <div key={field.id} className="flex flex-col gap-1">
                      <dt className="text-small font-semibold">{field.label}</dt>
                      <dd className="grid gap-1 text-body sm:grid-cols-2 sm:gap-4">
                        <span className="min-w-0 whitespace-pre-wrap">
                          <span className="text-muted-foreground text-small block">
                            {t('detail.changes.before')}
                          </span>
                          {before === '' ? '—' : before}
                        </span>
                        <span className="min-w-0 whitespace-pre-wrap">
                          <span className="text-muted-foreground text-small block">
                            {t('detail.changes.after')}
                          </span>
                          {after === '' ? '—' : after}
                        </span>
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              {change.removed.length > 0 && (
                <div>
                  <p className="text-small font-semibold">{t('detail.changes.removed')}</p>
                  <ul className="text-body list-disc pl-5">
                    {change.removed.map((date) => (
                      <li key={`${date.start}|${date.end}`}>{dateText(date)}</li>
                    ))}
                  </ul>
                </div>
              )}
              {change.added.length > 0 && (
                <div>
                  <p className="text-small font-semibold">{t('detail.changes.added')}</p>
                  <ul className="text-body list-disc pl-5">
                    {change.added.map((date) => (
                      <li key={`${date.start}|${date.end}`}>{dateText(date)}</li>
                    ))}
                  </ul>
                </div>
              )}
              {change.edited.length > 0 && (
                <div>
                  <p className="text-small font-semibold">{t('detail.changes.edited')}</p>
                  <ul className="text-body list-disc pl-5">
                    {change.edited.map(({ after }) => (
                      <li key={`${after.start}|${after.end}`}>
                        {dateText(after)}
                        {customTexts(after).map((text) => (
                          <span key={text} className="block">
                            {text}
                          </span>
                        ))}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>{t('detail.copyTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-muted-foreground text-body">{t('detail.copyIntro')}</p>
            <dl className="flex flex-col gap-4">{content.fields.map(row)}</dl>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
