'use client';

import { useTheme } from 'next-themes';
import { useLocale, useTranslations } from 'next-intl';
import {
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from '@/components/ui/dropdown-menu';
import { SUPPORTED_LOCALES, type SupportedLocale } from '@/config/locales';
import { usePathname, useRouter } from '@/i18n/navigation';

/** Each language is named in itself: someone who cannot read the current one must still find theirs. */
const LANGUAGE_NAMES: Record<SupportedLocale, string> = { fr: 'Français', en: 'English' };
const THEMES = ['light', 'dark', 'system'] as const;
type ThemeChoice = (typeof THEMES)[number];

/** The theme and the language: what is chosen and how to change it. */
function usePreferences() {
  const { theme, setTheme } = useTheme();
  const locale = useLocale() as SupportedLocale;
  const pathname = usePathname();
  const router = useRouter();
  return {
    theme: (theme ?? 'system') as ThemeChoice,
    setTheme,
    locale,
    // Read at the moment of the click: the query is not needed to draw the menu. The path and the query are kept.
    setLocale: (next: SupportedLocale) => {
      if (next !== locale) router.replace(`${pathname}${window.location.search}`, { locale: next });
    },
  };
}

/** Theme and language as two groups of choices at the foot of the account menu (spec 5.4). */
export function AccountPreferenceGroups() {
  const tTheme = useTranslations('theme');
  const tLanguage = useTranslations('language');
  const preferences = usePreferences();
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel className="text-small text-muted-foreground">
          {tTheme('label')}
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup value={preferences.theme} onValueChange={preferences.setTheme}>
          {THEMES.map((theme) => (
            <DropdownMenuRadioItem key={theme} value={theme} closeOnClick>
              {tTheme(theme)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuGroup>
      <DropdownMenuGroup>
        <DropdownMenuLabel className="text-small text-muted-foreground">
          {tLanguage('label')}
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={preferences.locale}
          onValueChange={(value) => preferences.setLocale(value as SupportedLocale)}
        >
          {SUPPORTED_LOCALES.map((locale) => (
            <DropdownMenuRadioItem key={locale} value={locale} lang={locale} closeOnClick>
              {LANGUAGE_NAMES[locale]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuGroup>
    </>
  );
}
