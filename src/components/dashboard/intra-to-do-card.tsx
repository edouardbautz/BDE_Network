import { CircleCheck, Send } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { EmptyState } from '@/components/galets/empty-state';
import { cardSurface, pillButton } from '@/components/galets/styles';

/** The home page of the school's staff: how many events wait to be announced on the intra, and the way to them. */
export async function IntraToDoCard({ count }: { count: number }) {
  const t = await getTranslations('dashboard.staff');
  return (
    <section className={cardSurface}>
      <EmptyState
        icon={count > 0 ? Send : CircleCheck}
        title={count > 0 ? t('toDo', { count }) : t('done')}
        description={count > 0 ? t('toDoHint') : t('doneHint')}
        action={
          <Link
            href="/events/intra"
            className={pillButton({ variant: count > 0 ? 'primary' : 'secondary', size: 'md' })}
          >
            {t('open')}
          </Link>
        }
      />
    </section>
  );
}
