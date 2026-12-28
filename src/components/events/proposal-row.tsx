import { CalendarCheck, CircleCheck, CircleX, Repeat } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ComponentProps } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { CategoryBadge } from '@/components/events/category-badge';
import { linkRow, rowAction, RowDetails, RowLink } from '@/components/galets/link-row';
import type { CategoryView } from '@/lib/events/categories';
import { formatDateTimeRange, formatLongDate } from '@/lib/events/format';
import { REFUSAL_COMMENT_MAX_LENGTH } from '@/lib/events/review';
import { cn } from '@/lib/utils';

/**
 * A proposal that waits for a validator, with its two answers. Drawn by the page "To validate" (the answers are its server actions) and by the
 * training page of the tutorial (functions of the browser): it does not know what an answer does.
 */
export function ProposalRow({
  href,
  title,
  category,
  date,
  repeats,
  author,
  proposedAt,
  timeZone,
  notice,
  onApprove,
  onRefuse,
}: {
  href: ComponentProps<typeof RowLink>['href'];
  title: string;
  category: CategoryView;
  /** The first date, unless every one was cancelled. */
  date: { start: Date; end: Date } | null;
  /** The rule of a series, as a sentence. */
  repeats: string | null;
  author: string;
  proposedAt: Date;
  timeZone: string;
  /** Whom validating will tell, as a sentence. */
  notice: string | null;
  onApprove: () => Promise<unknown>;
  onRefuse: (choice: string, comment: string) => Promise<unknown>;
}) {
  const t = useTranslations('events');
  const locale = useLocale();
  return (
    <li className="border-line border-t first:border-t-0">
      <div
        className={cn(linkRow, 'flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between')}
      >
        <div className="flex min-w-0 flex-col gap-1.5">
          <RowLink href={href} className="text-body-strong w-fit rounded-xs">
            {title}
          </RowLink>
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-small">
            <CategoryBadge category={category} />
            {date && (
              <span className="inline-flex items-center gap-1">
                <CalendarCheck className="size-3.5 shrink-0" aria-hidden />
                <span className="first-letter:uppercase">
                  {formatDateTimeRange(date.start, date.end, locale, timeZone)}
                </span>
              </span>
            )}
            {repeats && (
              <span className="inline-flex items-center gap-1">
                <Repeat className="size-3.5 shrink-0" aria-hidden />
                {repeats}
              </span>
            )}
          </div>
          <p className="text-muted-foreground text-small">
            {t('review.proposedBy', {
              author,
              date: formatLongDate(proposedAt, locale, timeZone),
            })}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 max-sm:w-full">
          <RowDetails label={t('viewDetails')} className="max-sm:w-full" />
          <div
            className={cn(
              rowAction,
              'flex flex-wrap items-center gap-2 max-sm:w-full max-sm:*:flex-1',
            )}
          >
            <ConfirmDialog
              tone="destructive"
              triggerVariant="destructive"
              triggerTour="refuse"
              title={t('detail.review.refuseDialog.title')}
              description={t('detail.review.refuseDialog.body')}
              confirmLabel={t('detail.review.refuseDialog.confirm')}
              field={{
                label: t('detail.review.refuseDialog.comment'),
                hint: t('detail.review.refuseDialog.commentHint'),
                maxLength: REFUSAL_COMMENT_MAX_LENGTH,
                required: true,
              }}
              onConfirm={onRefuse}
            >
              <CircleX data-icon="inline-start" />
              {t('detail.review.refuse')}
            </ConfirmDialog>
            <ConfirmDialog
              tone="default"
              triggerVariant="default"
              triggerTour="approve"
              title={t('detail.review.approveDialog.title')}
              description={[t('detail.confirmDialog.body'), notice].filter(Boolean).join(' ')}
              confirmLabel={t('detail.review.approveDialog.confirm')}
              onConfirm={onApprove}
            >
              <CircleCheck data-icon="inline-start" />
              {t('detail.review.approve')}
            </ConfirmDialog>
          </div>
        </div>
      </div>
    </li>
  );
}
