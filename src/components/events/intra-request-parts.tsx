import { CalendarCheck, CircleCheck, CircleX } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { CopyButton } from '@/components/events/copy-button';
import { IntraStatusBadge } from '@/components/events/intra-status-badge';
import { linkRow, RowDetails, RowLink } from '@/components/galets/link-row';
import type { IntraRequestStatus } from '@/generated/prisma/client';
import { formatDateTimeRange, formatLongDate } from '@/lib/events/format';
import { REFUSAL_COMMENT_MAX_LENGTH } from '@/lib/events/review';
import { cn } from '@/lib/utils';

/**
 * The parts of the requests to publish on the intra that the real pages and the training page of the tutorial both draw. None knows what an
 * answer does: the real pages give their server actions, the training page functions of the browser.
 */

/** One request of the list. */
export function IntraRequestRow({
  href,
  title,
  status,
  date,
  moreDates,
  login,
  requestedAt,
  timeZone,
  byForm = false,
  children,
}: {
  href: string;
  title: string;
  status: IntraRequestStatus;
  date: { start: Date; end: Date } | null;
  /** How many dates there are after this one. */
  moreDates: number;
  login: string;
  requestedAt: Date;
  timeZone: string;
  /** The staff has a form of its own: the event is sent, not published. */
  byForm?: boolean;
  /** What else has to be known of it, under the line. */
  children?: ReactNode;
}) {
  const t = useTranslations('events.intra');
  const locale = useLocale();
  return (
    <li className="border-line border-t first:border-t-0">
      <div
        data-tour="request"
        className={cn(
          linkRow,
          'flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between',
        )}
      >
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <RowLink href={href} className="text-body-strong w-fit rounded-xs">
              {title}
            </RowLink>
            <IntraStatusBadge
              status={status}
              label={t(byForm ? `formList.status.${status}` : `status.${status}`)}
            />
          </div>
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-small">
            {date && (
              <span className="inline-flex items-center gap-1">
                <CalendarCheck className="size-3.5 shrink-0" aria-hidden />
                <span className="first-letter:uppercase">
                  {formatDateTimeRange(date.start, date.end, locale, timeZone)}
                </span>
                {moreDates > 0 && <span>{t('list.moreDates', { count: moreDates })}</span>}
              </span>
            )}
            <span>
              {t(byForm ? 'formList.askedBy' : 'list.sentBy', {
                login,
                date: formatLongDate(requestedAt, locale, timeZone),
              })}
            </span>
          </div>
          {children}
        </div>
        <RowDetails label={t('list.viewDetails')} className="self-start sm:self-center" />
      </div>
    </li>
  );
}

/** The two answers of the staff to a request that waits. */
export function IntraAnswers({
  onPublish,
  onRefuse,
}: {
  onPublish: (choice: string, url: string) => Promise<unknown>;
  onRefuse: (choice: string, comment: string) => Promise<unknown>;
}) {
  const t = useTranslations('events.intra');
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ConfirmDialog
        tone="default"
        triggerVariant="default"
        triggerTour="published"
        title={t('detail.publishDialog.title')}
        description={t('detail.publishDialog.body')}
        confirmLabel={t('detail.publishDialog.confirm')}
        field={{
          label: t('detail.publishDialog.address'),
          hint: t('detail.publishDialog.addressHint'),
          maxLength: 300,
        }}
        onConfirm={onPublish}
      >
        <CircleCheck data-icon="inline-start" />
        {t('detail.publish')}
      </ConfirmDialog>
      <ConfirmDialog
        tone="destructive"
        triggerVariant="destructive"
        triggerTour="refuse"
        title={t('detail.refuseDialog.title')}
        description={t('detail.refuseDialog.body')}
        confirmLabel={t('detail.refuseDialog.confirm')}
        field={{
          label: t('detail.refuseDialog.comment'),
          hint: t('detail.refuseDialog.commentHint'),
          maxLength: REFUSAL_COMMENT_MAX_LENGTH,
          required: true,
        }}
        onConfirm={onRefuse}
      >
        <CircleX data-icon="inline-start" />
        {t('detail.refuse')}
      </ConfirmDialog>
    </div>
  );
}

/** One value to copy into the form of the intra, with its button. */
export function IntraCopyRow({
  label,
  value,
  kind,
}: {
  label: string;
  value: string;
  /** A long text keeps its lines and scrolls; the numbers of a date line up. */
  kind?: 'long' | 'date';
}) {
  const t = useTranslations('events.intra');
  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-4">
      <dt className="text-muted-foreground text-small sm:w-56 sm:shrink-0 sm:pt-2">{label}</dt>
      <dd className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <span
          className={cn(
            'text-body min-w-0',
            kind === 'long' && 'max-h-72 overflow-auto whitespace-pre-wrap',
            kind === 'date' && 'tabular',
          )}
        >
          {value === '' ? <span className="text-muted-foreground">—</span> : value}
        </span>
        {value !== '' && (
          <span className="shrink-0">
            <CopyButton
              value={value}
              fieldName={label}
              copyLabel={t('copy')}
              copiedLabel={t('copied')}
              failedLabel={t('copyFailed')}
            />
          </span>
        )}
      </dd>
    </div>
  );
}
