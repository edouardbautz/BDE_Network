import {
  CalendarPlus,
  Check,
  MessagesSquare,
  Palette,
  ShieldPlus,
  UserCheck,
  AtSign,
  type LucideIcon,
} from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '@/components/action-button';
import { IconRow } from '@/components/galets/icon-row';
import { linkRow, RowAction, RowLink } from '@/components/galets/link-row';
import { cardSurface } from '@/components/galets/styles';
import type { ActionTarget } from '@/lib/action-target';
import type { Step } from '@/lib/home/steps';
import { cn } from '@/lib/utils';

const LOOK: Record<Step['id'], { icon: LucideIcon; href: string }> = {
  identity: { icon: Palette, href: '/settings?section=identity' },
  role: { icon: ShieldPlus, href: '/roles/new' },
  member: { icon: UserCheck, href: '/members' },
  channel: { icon: MessagesSquare, href: '/notifications' },
  event: { icon: CalendarPlus, href: '/events/new' },
  approved: { icon: UserCheck, href: '/profile' },
  ids: { icon: AtSign, href: '/profile' },
  calendar: { icon: CalendarPlus, href: '/profile#calendar' },
};

/** "Getting started" (lib/home/steps.ts): the steps of a person who arrives, ticked by themselves, with the way to each one that is left. */
export async function StepsCard({
  steps,
  hide,
  className,
}: {
  steps: readonly Step[];
  hide: () => Promise<ActionTarget>;
  className?: string;
}) {
  const t = await getTranslations('dashboard.steps');
  const done = steps.filter((step) => step.done).length;
  const next = steps.find((step) => !step.done)?.id;
  return (
    <section aria-labelledby="steps-title" className={cn(cardSurface, className)}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="steps-title" className="text-card-title text-ink">
          {t('title')}
        </h2>
        <div className="-my-1 -mr-3">
          <ActionButton action={hide} variant="ghost">
            {t('hide')}
          </ActionButton>
        </div>
      </div>
      {/* The bar says what the line under it says: a picture. */}
      <div aria-hidden="true" className="bg-surface-2 mt-2 h-2 overflow-hidden rounded-pill">
        <div
          className="bg-accent-fill h-full rounded-pill"
          style={{ width: `${(done / steps.length) * 100}%` }}
        />
      </div>
      <p className="text-small text-muted-foreground mt-1.5 mb-1">
        {t('progress', { done, total: steps.length })}
      </p>
      <ul>
        {steps.map((step) => (
          <li key={step.id} className="border-line border-t">
            {step.done ? (
              <div className="py-3.5">
                <IconRow
                  icon={Check}
                  tone="success"
                  title={
                    <span className="text-muted-foreground">
                      {t(`${step.id}.done`)}
                      <span className="sr-only"> ({t('doneLabel')})</span>
                    </span>
                  }
                />
              </div>
            ) : (
              <div className={linkRow}>
                <IconRow
                  icon={LOOK[step.id].icon}
                  title={
                    <RowLink href={LOOK[step.id].href} className="rounded-xs">
                      {t(`${step.id}.toDo`)}
                    </RowLink>
                  }
                  detail={t(`${step.id}.hint`)}
                  end={
                    <RowAction
                      label={t(`${step.id}.action`)}
                      variant={step.id === next ? 'primary' : 'secondary'}
                    />
                  }
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
