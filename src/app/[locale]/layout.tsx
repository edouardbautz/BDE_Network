import type { CSSProperties } from 'react';
import type { Metadata } from 'next';
import { Manrope } from 'next/font/google';
import { NextIntlClientProvider, hasLocale } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { getConfig } from '@/config';
import { brandMetadata } from '@/lib/branding/icon-links';
import { logoVersionOf } from '@/lib/branding/storage';
import { registeredAddress } from '@/lib/public-address';
import { pickMessages, SHELL_MESSAGES } from '@/i18n/browser-messages';
import { routing } from '@/i18n/routing';
import { ThemeProvider } from '@/components/theme-provider';
import { LazyToaster } from '@/components/layout/lazy-toaster';
import { ImpersonationBanner } from '@/components/dev/impersonation-banner';
import { buildAccentStyle } from '@/lib/color';
import '../globals.css';

// One typeface for the whole interface (spec 2.3): Manrope, variable 200 to 800, served by the platform itself.
const manrope = Manrope({
  variable: '--font-manrope',
  subsets: ['latin', 'latin-ext'],
});

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

/**
 * Every page sets its own title (see lib/page-title.ts); this is the frame around it and the title of a page that sets none:
 * "Members · BDE name". It also says what the tab, the home screen of a phone and the readers of a link see (`brandMetadata`): the
 * BDE's name, its logo and one generic sentence, the same on every page and never anything a page shows to a member.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const { bde } = getConfig();
  const t = await getTranslations({ locale, namespace: 'metadata' });
  return brandMetadata({
    name: bde.name,
    description: t('description', { name: bde.name }),
    locale: locale === 'en' ? 'en_US' : 'fr_FR',
    logoVersion: logoVersionOf(bde.logoPath),
    origin: registeredAddress(),
  });
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);
  // Only what is drawn around every page: each page gives its own components the rest (i18n/client-messages.tsx).
  const messages = pickMessages(await getMessages(), SHELL_MESSAGES);
  const config = getConfig();
  const accentStyle = buildAccentStyle(config.bde.accentColor) as CSSProperties;

  return (
    // The accent is on <html>, where the theme class is too: globals.css picks the tokens of the theme without a script.
    <html lang={locale} suppressHydrationWarning style={accentStyle}>
      <body className={`${manrope.variable} min-h-screen font-sans antialiased`}>
        <NextIntlClientProvider messages={messages}>
          <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
            <ImpersonationBanner />
            {children}
            <LazyToaster />
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
