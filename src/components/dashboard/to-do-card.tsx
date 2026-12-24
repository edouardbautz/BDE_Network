import { BellOff, CalendarCheck, Send, UserPlus, type LucideIcon } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { IconRow } from '@/components/galets/icon-row';
import { linkRow, RowAction, RowLink } from '@/components/galets/link-row';
import { cardSurface } from '@/components/galets/styles';

export interface ToDo {
  id: 'proposals' | 'access' | 'intra' | 'channel';
  href: string;
  title: string;
  detail: string;
}

const LOOK: Record<ToDo['id'], { icon: LucideIcon; variant: 'primary' | 'secondary' }> = {
  proposals: { icon: CalendarCheck, variant: 'primary' },
  access: { icon: UserPlus, variant: 'primary' },
  intra: { icon: Send, variant: 'primary' },
  // Nobody waits for this one: it is advice, so its button is quieter.
  channel: { icon: BellOff, variant: 'secondary' },
};

/** What waits for an answer of this person, each line opening the page where it is given. Not shown when nothing waits. */
export async function ToDoCard({ items }: { items: readonly ToDo[] }) {
  const t = await getTranslations('dashboard.toDo');
  return (
    <section aria-labelledby="to-do-title" className={cardSurface}>
      <h2 id="to-do-title" className="text-card-title text-ink mb-1.5">
        {t('title')}
      </h2>
      <ul>
        {items.map((item) => (
          <li key={item.id} className="border-line border-t first:border-t-0">
            <div className={linkRow}>
              <IconRow
                icon={LOOK[item.id].icon}
                title={
                  <RowLink href={item.href} className="rounded-xs">
                    {item.title}
                  </RowLink>
                }
                detail={item.detail}
                end={<RowAction label={t(`${item.id}.action`)} variant={LOOK[item.id].variant} />}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
