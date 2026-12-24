import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** What a row of a card holds: a tile with an icon, a title (a link, when the row opens a page) with a line under it, and an action at the end. */
export function IconRow({
  icon: Icon,
  tone = 'accent',
  title,
  detail,
  end,
}: {
  icon: LucideIcon;
  tone?: 'accent' | 'success' | 'warning';
  title: ReactNode;
  detail?: ReactNode;
  end?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className={cn(
          'flex size-10.5 shrink-0 items-center justify-center rounded-md',
          tone === 'success' && 'bg-success-soft text-success',
          tone === 'warning' && 'bg-warning-soft text-warning',
          tone === 'accent' && 'bg-accent-soft text-accent-ink',
        )}
      >
        <Icon className="size-5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="text-body-strong text-ink wrap-anywhere">{title}</div>
        {detail && <p className="text-small text-muted-foreground wrap-anywhere">{detail}</p>}
      </div>
      {end && <div className="shrink-0">{end}</div>}
    </div>
  );
}
