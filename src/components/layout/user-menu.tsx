import { getTranslations } from 'next-intl/server';
import { signOut } from '@/lib/auth';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { initialsOf } from '@/lib/initials';
import { AccountButton, type AccountMenuProps } from './account-button';

interface UserMenuProps extends Pick<
  AccountMenuProps,
  'name' | 'login' | 'roleLabel' | 'placement'
> {
  image: string | null;
}

async function signOutAction() {
  'use server';
  await signOut({ redirectTo: '/' });
}

/** The account menu (spec 5.4): the avatar of the signed-in person, which opens profile, theme, language and sign-out. */
export async function UserMenu({ name, login, image, roleLabel, placement }: UserMenuProps) {
  const t = await getTranslations();
  return (
    <AccountButton
      name={name}
      login={login}
      roleLabel={roleLabel}
      placement={placement}
      labels={{ profile: t('nav.profile'), logout: t('auth.logout') }}
      signOut={signOutAction}
    >
      <Avatar className="size-full after:hidden">
        {image ? <AvatarImage src={image} alt="" /> : null}
        <AvatarFallback
          aria-hidden="true"
          className="bg-surface-2 text-small text-ink font-extrabold"
        >
          {initialsOf(name)}
        </AvatarFallback>
      </Avatar>
    </AccountButton>
  );
}
