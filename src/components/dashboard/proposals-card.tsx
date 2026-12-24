import { Check, Clock, MessageSquareWarning } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { IconRow } from '@/components/galets/icon-row';
import { linkRow, rowAction, RowLink } from '@/components/galets/link-row';
import { cardSurface, pillButton } from '@/components/galets/styles';
import { Badge } from '@/components/ui/badge';
import { Link } from '@/i18n/navigation';
import { formatShortDate } from '@/lib/events/format';
import type { OwnProposal } from '@/lib/events/queries';
import { daysFromToday } from '@/lib/events/relative';
import { cn } from '@/lib/utils';

const LOOK = {
  refused: { icon: MessageSquareWarning, tone: 'warning' },
  waiting: { icon: Clock, tone: 'accent' },
  approved: { icon: Check, tone: 'success' },
} as const;

/** Where the proposals of this person stand, so that nobody has to look for their event in the calendar to know. */
export async function ProposalsCard({
  proposals,
  now,
  timeZone,
}: {
  proposals: readonly OwnProposal[];
  now: Date;
  timeZone: string;
}) {
  const [t, locale] = await Promise.all([getTranslations('dashboard.proposals'), getLocale()]);
  const ago = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });

  const detailOf = (proposal: OwnProposal): string => {
    if (proposal.state === 'refused' && proposal.refusalComment) {
      return t('refusedDetail', {
        comment: proposal.refusalComment,
        login: proposal.refusedByLogin ?? '',
      });
    }
    const date = proposal.start && formatShortDate(proposal.start, locale, timeZone);
    const state =
      proposal.state === 'approved'
        ? t('approvedDetail')
        : proposal.proposedAt &&
          t('sent', { when: ago.format(daysFromToday(proposal.proposedAt, now, timeZone), 'day') });
    return [date, state].filter(Boolean).join(' · ');
  };

  return (
    <section aria-labelledby="proposals-title" className={cardSurface}>
      <h2 id="proposals-title" className="text-card-title text-ink mb-1.5">
        {t('title')}
      </h2>
      <ul>
        {proposals.map((proposal) => (
          <li key={proposal.id} className="border-line border-t first:border-t-0">
            <div className={linkRow}>
              <IconRow
                {...LOOK[proposal.state]}
                title={
                  <RowLink href={`/events/${proposal.id}`} className="rounded-xs">
                    {proposal.title}
                  </RowLink>
                }
                detail={<span className="line-clamp-3">{detailOf(proposal)}</span>}
                end={
                  proposal.state === 'refused' ? (
                    <Link
                      href={`/events/${proposal.id}/edit`}
                      className={cn(rowAction, pillButton({ size: 'sm' }), 'max-sm:h-11')}
                    >
                      {t('correct')} <span className="sr-only">{proposal.title}</span>
                    </Link>
                  ) : (
                    <Badge variant={proposal.state === 'approved' ? 'success' : 'warning'}>
                      {t(proposal.state)}
                    </Badge>
                  )
                }
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
