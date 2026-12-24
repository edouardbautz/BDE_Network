import { cn } from '@/lib/utils';

/** How many things wait behind an entry: the number for the eye, the sentence for a screen reader. Nothing when there is none. */
export function Counter({
  badge,
  badgeLabel,
  className,
}: {
  badge?: number;
  badgeLabel?: string;
  className?: string;
}) {
  if (badge === undefined || badge <= 0) return null;
  return (
    <>
      <span
        aria-hidden="true"
        className={cn(
          'bg-accent-fill text-accent-on accent-edge text-micro tabular flex h-4.5 min-w-4.5 items-center justify-center rounded-pill px-1 font-extrabold',
          className,
        )}
      >
        {badge}
      </span>
      <span className="sr-only">{badgeLabel}</span>
    </>
  );
}
