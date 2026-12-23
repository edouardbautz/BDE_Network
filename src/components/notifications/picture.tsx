'use client';

import { useTranslations } from 'next-intl';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { PreviewPane } from './preview-pane';
import type { PreviewState } from './use-preview';

/** The picture of a notification with what there is to say about it: being drawn, not valid, not possible. */
export function Picture({
  state,
  ...pane
}: { state: PreviewState } & Omit<Parameters<typeof PreviewPane>[0], 'preview'>) {
  const t = useTranslations('templates.preview');
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <p role="status" className="sr-only">
        {state.status === 'ok' ? t('updated') : state.status === 'loading' ? t('updating') : ''}
      </p>
      {(state.status === 'invalid' || state.status === 'failed') && (
        <Alert variant="destructive">
          <AlertDescription>{t(state.status)}</AlertDescription>
        </Alert>
      )}
      {state.preview ? (
        <PreviewPane {...pane} preview={state.preview} />
      ) : (
        <p className="bg-surface-2 text-muted-foreground text-body min-h-80 rounded-lg p-4">
          {t('loading')}
        </p>
      )}
    </div>
  );
}
