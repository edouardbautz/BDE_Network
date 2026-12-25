import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Card, CardContent } from '@/components/ui/card';
import { startCommand } from '@/config/rebuild';
import { Link } from '@/i18n/navigation';
import { CodeForm } from '@/components/setup/code-form';
import { SetupWizard } from '@/components/setup/wizard';
import { toView } from '@/lib/setup/draft';
import { isSetupMode } from '@/lib/setup/guard';
import { getSetupSession, requestOrigin } from '@/lib/setup/session';
import { ClientMessages } from '@/i18n/client-messages';

export const dynamic = 'force-dynamic';

/** Its own title: the platform has no name yet, the one the layout would add is the template's. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'setup' });
  return { title: { absolute: `${t('title')} · BDE_Network` }, robots: { index: false } };
}

/**
 * The installer. It exists only while the platform is not installed (404 afterwards, for good), shows nothing
 * but the code form until the code of the server's logs is given, and then walks through the steps.
 */
export default async function SetupPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!isSetupMode()) notFound();

  const t = await getTranslations('setup');
  const session = await getSetupSession();
  const other = locale === 'fr' ? 'en' : 'fr';

  const brand = (
    <p className="text-body-strong">
      BDE_Network <span className="text-muted-foreground font-normal">· {t('heading')}</span>
    </p>
  );
  const switcher = (
    <Link
      href="/setup"
      locale={other}
      lang={other}
      className="text-muted-foreground hover:text-foreground rounded-sm text-body underline underline-offset-4"
    >
      {other === 'en' ? 'English' : 'Français'}
    </Link>
  );

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6">
      <Card className="w-full max-w-xl">
        <CardContent className="flex flex-col gap-6">
          {session ? (
            <ClientMessages
              of={[
                'setup',
                'profile.calendar.copied',
                'profile.calendar.copy',
                'saveBar',
                'secretField',
              ]}
            >
              <SetupWizard
                initial={toView(session.draft, { addressUrl: await requestOrigin() })}
                locale={locale}
                brand={brand}
                switcher={switcher}
                startCommand={startCommand()}
              />
            </ClientMessages>
          ) : (
            <>
              <header className="flex items-center justify-between gap-4">
                {brand}
                {switcher}
              </header>
              <ClientMessages of={['setup.code', 'setup.errors']}>
                <CodeForm />
              </ClientMessages>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
