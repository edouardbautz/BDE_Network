import { Clock } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { signOut } from '@/lib/auth';
import { homeFor } from '@/lib/auth/home';
import { getEffectiveSession } from '@/lib/auth/session';
import { getConfig } from '@/config';
import { channelsFor } from '@/config/schema';
import { Link, redirect } from '@/i18n/navigation';
import { LocaleSwitcher } from '@/components/locale-switcher';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { pillButton } from '@/components/galets/styles';
import { pageTitle } from '@/lib/page-title';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('pending', 'title');

export default async function PendingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const session = await getEffectiveSession();

  if (!session?.user) {
    redirect({ href: '/', locale });
    return null;
  }

  // The page of an account that waits, once it has given the ids the BDE needs: before that, the step that asks them (`homeFor`).
  if (homeFor(session) !== '/pending') {
    redirect({ href: homeFor(session), locale });
    return null;
  }

  const t = await getTranslations('pending');
  const tAuth = await getTranslations('auth');
  const config = getConfig();
  // The person is told by e-mail only where the BDE turned that notification on: never promise a message that will not come.
  const toldByEmail = channelsFor(config, 'memberApproved').includes('email') && session.user.email;

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="fixed top-3 right-3 z-10">
        <LocaleSwitcher />
      </div>
      <Card className="w-full max-w-sm text-center">
        <CardHeader className="items-center gap-1">
          <div className="bg-accent-soft text-accent-ink mb-2 flex size-14 items-center justify-center rounded-xl">
            <Clock className="size-7" />
          </div>
          <CardTitle role="heading" aria-level={1} className="text-title-2">
            {t('title')}
          </CardTitle>
          <CardDescription>{t('description')}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="bg-surface-2 text-body flex flex-col gap-2 rounded-lg p-3.5 text-left">
            <p>{toldByEmail ? t('byEmail', { email: session.user.email! }) : t('comeBack')}</p>
            <p>{t('next')}</p>
          </div>
          {/* A link to the page itself: it is loaded again, and an account that was approved meanwhile lands on its home page. */}
          <Link href="/pending" className={cn(pillButton({ size: 'lg' }), 'w-full')}>
            {t('check')}
          </Link>
          {config.bde.contactEmail && (
            <p className="text-muted-foreground text-small">
              {t('contact')}{' '}
              <a href={`mailto:${config.bde.contactEmail}`} className="text-foreground underline">
                {config.bde.contactEmail}
              </a>
            </p>
          )}
          <p className="text-muted-foreground text-small">
            {t('signedInAs', {
              name: session.user.name ?? session.user.login,
              login: session.user.login,
            })}
          </p>
          <form
            action={async () => {
              'use server';
              await signOut({ redirectTo: '/' });
            }}
          >
            <Button type="submit" variant="outline" className="w-full">
              {tAuth('logout')}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
