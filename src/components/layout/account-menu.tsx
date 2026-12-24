'use client';

import { LogOut, UserRound } from 'lucide-react';
import type { MenuStart } from '@/components/on-demand/menu-button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Link } from '@/i18n/navigation';
import { AccountPreferenceGroups } from './account-preferences';
import { ACCOUNT_BUTTON, type AccountMenuProps } from './account-button';

/** The menu of `AccountButton`, fetched after the page: who is signed in, the profile, the theme, the language, the way out. */
export function AccountMenu({
  name,
  login,
  roleLabel,
  placement,
  labels,
  signOut,
  defaultOpen,
  autoFocus,
}: AccountMenuProps & MenuStart) {
  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger autoFocus={autoFocus} className={ACCOUNT_BUTTON}>
        <span className="sr-only">{name}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        side={placement === 'rail' ? 'right' : 'bottom'}
        className="w-60 rounded-lg p-1.5"
      >
        {/* A menu label belongs to a group: Base UI throws when the menu opens if it does not (it did, for everybody). */}
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-1 font-normal">
            <span className="text-body-strong text-ink">{name}</span>
            <span className="text-small text-muted-foreground">{login}</span>
            <Badge variant="secondary" className="w-fit">
              {roleLabel}
            </Badge>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/profile" />}>
          <UserRound className="size-4" />
          {labels.profile}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <AccountPreferenceGroups />
        <DropdownMenuSeparator />
        <form action={signOut}>
          <DropdownMenuItem render={<button type="submit" className="w-full" />}>
            <LogOut className="size-4" />
            {labels.logout}
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
