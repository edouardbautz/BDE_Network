'use client';

import { useTranslations } from 'next-intl';
import { Languages } from 'lucide-react';
import { useMenuOnDemand } from '@/components/on-demand/menu-button';
import { onDemand } from '@/components/on-demand/on-demand';
import { Button } from '@/components/ui/button';

export const localeMenu = onDemand(() =>
  import('./locale-menu').then((module) => module.LocaleMenu),
);

/**
 * Switches the language of the interface, staying on the same page (the path and the query are kept). The choice
 * is also remembered by the language routing (a cookie), so the next visit starts in it.
 */
export function LocaleSwitcher() {
  const t = useTranslations('language');
  const { Menu, start, standIn } = useMenuOnDemand(localeMenu);
  if (Menu) return <Menu {...start} />;
  return (
    <Button {...standIn} variant="ghost" size="icon" aria-label={t('label')}>
      <Languages className="size-5" aria-hidden="true" />
    </Button>
  );
}
