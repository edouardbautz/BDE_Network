'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Check, Languages } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { MenuStart } from '@/components/on-demand/menu-button';
import { SUPPORTED_LOCALES, type SupportedLocale } from '@/config/locales';
import { usePathname, useRouter } from '@/i18n/navigation';

/** Each language is named in itself: someone who cannot read the current one must still find theirs. */
const NAMES: Record<SupportedLocale, string> = { fr: 'Français', en: 'English' };

/** The menu of `LocaleSwitcher`, fetched after the page. */
export function LocaleMenu({ defaultOpen, autoFocus }: MenuStart) {
  const t = useTranslations('language');
  const current = useLocale();
  const pathname = usePathname();
  const router = useRouter();

  function choose(locale: SupportedLocale) {
    if (locale === current) return;
    // Read at the moment of the click: the query is not needed to draw the menu.
    router.replace(`${pathname}${window.location.search}`, { locale });
  }

  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger
        autoFocus={autoFocus}
        render={<Button variant="ghost" size="icon" aria-label={t('label')} />}
      >
        <Languages className="size-5" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {SUPPORTED_LOCALES.map((locale) => (
          <DropdownMenuItem
            key={locale}
            lang={locale}
            onClick={() => choose(locale)}
            aria-current={locale === current ? 'true' : undefined}
          >
            {NAMES[locale]}
            {locale === current && <Check className="ml-auto size-4" aria-hidden="true" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
