import { Info, TriangleAlert } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { ActionButton } from '@/components/action-button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { IntraStatusBadge } from '@/components/events/intra-status-badge';
import { StaffFormSending, type Sending } from '@/components/events/staff-form-sending';
import type { IntraRequestStatus } from '@/generated/prisma/client';
import { ClientMessages } from '@/i18n/client-messages';
import type { ActionTarget } from '@/lib/action-target';
import { formatDateTimeRange, formatLongDate } from '@/lib/events/format';
import { dateText, intraChangeLines } from '@/lib/events/intra-facts';
import type { IntraPageNotice } from '@/lib/events/intra-notice';
import { readContent, type IntraContent, type IntraDate } from '@/lib/events/intra-request';
import { getTranslate } from '@/lib/events/notifications';
import { fillStaffForm, type StaffForm } from '@/lib/events/staff-form';
import { datesState, staffIsUpToDate } from '@/lib/events/staff-form-state';
import { getConfig } from '@/config';

/** How many dates of an event that repeats are offered at once: the next ones come when these are sent. */
const DATES_SHOWN = 5;

/** What the page words the state as: refused before the staff had its form is simply not sent. */
const shownStatus = (upToDate: boolean, sent: boolean): IntraRequestStatus =>
  upToDate ? 'PUBLISHED' : sent ? 'OUTDATED' : 'PENDING';

/**
 * The sending of an event to the staff that has a form of its own, on the page of the event: where it stands, the link that opens the form
 * already filled, and "it is sent". Who only follows the sendings reads it without the buttons.
 */
export async function StaffFormCard({
  form,
  request,
  content,
  canSend,
  notice,
  onSent,
  onAsk,
}: {
  form: StaffForm;
  request: {
    publishedContent: unknown;
    answeredAt: Date | null;
    answeredByLogin: string | null;
  } | null;
  /** The event as it is to be sent, or null: it is not confirmed, or has no date left. */
  content: IntraContent | null;
  canSend: boolean;
  notice: IntraPageNotice | null;
  onSent: (dateStart: string | null) => Promise<ActionTarget>;
  /** Puts an event that was confirmed before the staff had its form among those to send. */
  onAsk: () => Promise<ActionTarget>;
}) {
  const [t, locale] = await Promise.all([getTranslations('events.staffForm'), getLocale()]);
  if (!content) return null;
  const { timezone: timeZone, defaultLocale } = getConfig().bde;
  const now = new Date();
  const sent = request ? readContent(request.publishedContent) : null;
  const upToDate = staffIsUpToDate(sent, content, now);
  const status = shownStatus(upToDate, sent !== null);
  const host = new URL(form.url).hostname.replace(/^www\./, '');

  // The lines of what changed are those of the messages, in the language of the page; what goes in the form is in the language of the BDE.
  const [lines, words] = await Promise.all([getTranslate(locale), getTranslate(defaultLocale)]);
  const sendingOf = (after: IntraContent, before: IntraContent | null, date?: IntraDate) => {
    const filled = fillStaffForm(form, content, {
      timeZone,
      datesTitle: words('staffForm.dates'),
      now,
      date,
    });
    if (!filled) return [];
    return [
      {
        dateStart: date?.start ?? null,
        label: date
          ? formatDateTimeRange(new Date(date.start), new Date(date.end), locale, timeZone)
          : null,
        url: filled.url,
        toCopy: filled.omitted.map((info) => ({
          label: t(`fields.${info === 'description' ? 'description' : 'keywords'}`),
          value: info === 'description' ? filled.description : after.fields.keywords.join(', '),
        })),
        changes: before ? intraChangeLines(before, after, lines, timeZone) : [],
        again: before !== null,
      } satisfies Sending,
    ];
  };

  const eachDate = form.series === 'date' && content.dates.length > 1;
  const state = eachDate ? datesState(sent, content, now) : null;
  const waiting = state
    ? state.toSend
        .slice(0, DATES_SHOWN)
        .flatMap((one) => sendingOf(one.after, one.before, one.date))
    : upToDate
      ? []
      : sendingOf(content, sent);
  // some dates were sent and the others never were: nothing changed, the sending is simply not finished
  const partial =
    state !== null &&
    sent !== null &&
    !upToDate &&
    state.toSend.every((one) => one.before === null) &&
    state.gone.length === 0;
  const later = state ? state.toSend.length - waiting.length : 0;

  return (
    <div className="border-line mt-5 flex flex-col gap-3 border-t pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-small font-semibold">{t('title')}</h3>
        {request ? (
          <IntraStatusBadge status={status} label={t(`status.${partial ? 'PARTIAL' : status}`)} />
        ) : (
          <Badge variant="secondary">{t('status.none')}</Badge>
        )}
        {state && (
          <span className="text-muted-foreground text-small">
            {t('datesSent', {
              sent: state.upToDate,
              total: state.upToDate + state.toSend.length,
            })}
          </span>
        )}
      </div>
      {notice && (
        <Alert>
          <Info />
          <AlertDescription>{t(`notices.${notice}`)}</AlertDescription>
        </Alert>
      )}

      {!request ? (
        <>
          <p className="text-body">{t('none')}</p>
          {canSend && (
            <div>
              <ActionButton action={onAsk}>{t('ask')}</ActionButton>
            </div>
          )}
        </>
      ) : (
        <>
          {sent && request.answeredAt && (
            <p className="text-body">
              {t(upToDate || partial ? 'sent' : 'changed', {
                login: request.answeredByLogin ?? '',
                date: formatLongDate(request.answeredAt, locale, timeZone),
              })}
            </p>
          )}
          {state && state.gone.length > 0 && (
            <Alert>
              <TriangleAlert />
              <AlertDescription>
                {t('gone')}
                <ul className="list-disc pl-5">
                  {state.gone.map((date) => (
                    <li key={date.start}>{dateText(date, timeZone)}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}
          {state && state.gone.length > 0 && state.toSend.length === 0 && canSend && (
            <div>
              <ActionButton action={onSent.bind(null, null)}>{t('told')}</ActionButton>
            </div>
          )}
          {waiting.length > 0 &&
            (canSend ? (
              <ClientMessages of={['events.staffForm', 'events.intra']}>
                {!sent && <p className="text-body">{t('intro')}</p>}
                {waiting.map((sending) => (
                  <StaffFormSending
                    key={sending.dateStart ?? 'event'}
                    sending={sending}
                    onSent={onSent}
                  />
                ))}
                {later > 0 && <p className="text-body">{t('later', { count: later })}</p>}
                <p className="text-muted-foreground text-small">
                  {t.rich('goesTo', { host, strong: (chunks) => <strong>{chunks}</strong> })}
                  {waiting.some((one) => one.again) && ` ${t('newLine')}`}
                </p>
              </ClientMessages>
            ) : (
              <p className="text-muted-foreground text-small">{t('readOnly')}</p>
            ))}
        </>
      )}
    </div>
  );
}
