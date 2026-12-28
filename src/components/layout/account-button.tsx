'use client';

import type { ReactNode } from 'react';
import { useMenuOnDemand } from '@/components/on-demand/menu-button';
import { onDemand } from '@/components/on-demand/on-demand';
import { cn } from '@/lib/utils';

export interface AccountMenuProps {
  name: string;
  login: string;
  /** The owner/pending label, or the name of the member's role. */
  roleLabel: string;
  /** At the foot of the rail (the menu opens beside it) or in the header of a page on a phone (it opens under it). */
  placement: 'rail' | 'header';
  labels: { profile: string; logout: string; tutorial: string | null };
  signOut: () => Promise<void>;
}

export const accountMenu = onDemand(() =>
  import('./account-menu').then((module) => module.AccountMenu),
);

/** The button is a layer over the picture: the menu brings its own when it arrives, and the picture is not drawn again. */
export const ACCOUNT_BUTTON = 'absolute inset-0 rounded-pill focus-visible:outline-offset-2';

/** The picture of the signed-in person, and the button over it that opens their menu. */
export function AccountButton({
  children,
  ...account
}: AccountMenuProps & { children: ReactNode }) {
  const { Menu, start, standIn } = useMenuOnDemand(accountMenu);
  return (
    <span
      data-tour="account"
      className={cn(
        'bg-surface elev-1 relative block shrink-0 rounded-pill',
        account.placement === 'rail' ? 'size-10.5' : 'size-11',
      )}
    >
      {children}
      {Menu ? (
        <Menu {...account} {...start} />
      ) : (
        <button {...standIn} className={ACCOUNT_BUTTON}>
          {/* The name is text, not an aria-label, like the initials it stands for. */}
          <span className="sr-only">{account.name}</span>
        </button>
      )}
    </span>
  );
}
