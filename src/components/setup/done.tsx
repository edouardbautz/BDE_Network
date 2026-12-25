import type { ReactNode } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { CopyButton } from '@/components/events/copy-button';
import { buttonVariants } from '@/components/ui/button';

/**
 * The end of the installation: what is left to do, in order. The first thing is the command that keeps the platform running, and it is
 * the one of THIS platform (`startCommand`): the other one would start another image. When it is not known, the person is told to use
 * again the command they started with. Signing in is a plain link, not the router: the platform has just changed state (the installer
 * is gone), the next page must be loaded from the server.
 */
export function Done({ locale, command }: { locale: string; command: string | null }) {
  const t = useTranslations('setup.done');
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="bg-success-soft text-success flex size-14 items-center justify-center rounded-xl">
          <CheckCircle2 className="size-7" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1">
          <h2 className="text-title-3">{t('title')}</h2>
          <p className="text-muted-foreground text-body">{t('description')}</p>
        </div>
      </div>
      <ol className="flex flex-col gap-5">
        <Step number={1} title={t('background.title')}>
          <p>{t(command ? 'background.text' : 'background.textUnknown')}</p>
          {command && (
            <div className="flex flex-col items-start gap-2">
              {/* On several lines rather than cut: it is read, or typed, as much as copied. */}
              <code
                id="start-command"
                className="bg-surface-2 text-foreground text-small w-full rounded-lg p-3"
              >
                {command}
              </code>
              <CopyButton
                value={command}
                fieldName={t('background.command')}
                copyLabel={t('copy')}
                copiedLabel={t('copied')}
                failedLabel={t('copyFailed')}
              />
            </div>
          )}
          <p>{t('background.same')}</p>
        </Step>
        <Step number={2} title={t('connect.title')}>
          <p>{t('connect.text')}</p>
          <a
            href={`/${locale}`}
            className={buttonVariants({ size: 'lg', className: 'self-start' })}
          >
            {t('signIn')}
          </a>
        </Step>
        <Step number={3} title={t('backup.title')}>
          <p>{t('backup.text')}</p>
        </Step>
      </ol>
    </div>
  );
}

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden="true"
        className="bg-surface-2 text-body-strong flex size-7 shrink-0 items-center justify-center rounded-pill"
      >
        {number}
      </span>
      <div className="text-body text-muted-foreground flex min-w-0 flex-1 flex-col gap-2">
        <h3 className="text-body-strong text-foreground pt-0.5">{title}</h3>
        {children}
      </div>
    </li>
  );
}
