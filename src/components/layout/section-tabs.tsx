'use client';

import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { Counter } from './counter';
import { useShell } from './shell-context';

/**
 * The pages of a section as tabs under its title (Events: the calendar, what waits for an answer, the intra). They are links to pages of
 * their own, not panels of one page: the address of each can be kept and sent. Drawn on the pages the tabs name, and not deeper (an event).
 */
export function SectionTabs() {
  const { sections } = useShell();
  const pathname = usePathname();
  if (!sections?.tabs.some((tab) => tab.href === pathname)) return null;
  return (
    <nav aria-label={sections.label} className="mb-4 max-w-full overflow-x-auto sm:mb-6">
      <ul className="bg-surface elev-1 flex w-fit items-center gap-1 rounded-pill p-1">
        {sections.tabs.map((tab) => {
          const current = tab.href === pathname;
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                data-tour={`tab:${tab.href}`}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'text-small flex h-9 items-center gap-1.5 rounded-pill px-4 whitespace-nowrap focus-visible:-outline-offset-2 max-sm:h-11',
                  'transition-colors duration-(--dur-fast) ease-(--ease-standard)',
                  current
                    ? 'bg-accent-soft text-accent-ink font-bold'
                    : 'text-muted-foreground hover:text-ink',
                )}
              >
                {tab.label}
                <Counter badge={tab.badge} badgeLabel={tab.badgeLabel} />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
