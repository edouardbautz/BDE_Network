import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

/** What most people never touch: one line to open. `open`: something in it is already set, so it is shown from the start. */
export function MoreOptions({
  label,
  open = false,
  children,
}: {
  label: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="group/more" open={open || undefined}>
      <summary className="text-body-strong flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
        <ChevronDown
          aria-hidden="true"
          className="size-4 transition-transform group-open/more:rotate-180"
        />
        {label}
      </summary>
      <div className="flex flex-col gap-4 pt-2">{children}</div>
    </details>
  );
}
