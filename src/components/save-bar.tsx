'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';

/**
 * What is not saved yet, always in view (docs/design.md, "Unsaved changes"): how many changes, Cancel and Save. While it is there, leaving the
 * page asks first: through the browser for a reload or a closed tab, through a dialog for a link of the platform.
 */
export function SaveBar({
  count,
  detail,
  saving,
  onSave,
  onDiscard,
}: {
  count: number;
  /** Where the changes are, after the count. */
  detail?: ReactNode;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  const t = useTranslations('saveBar');
  const [leaving, setLeaving] = useState<string | null>(null);
  const left = useRef(false);
  const origin = useRef<HTMLElement | null>(null);
  const dirty = count > 0;

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (!left.current) event.preventDefault();
    };
    const ask = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a[href]');
      if (!(link instanceof HTMLAnchorElement) || left.current) return;
      const elsewhere = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
      if (elsewhere || event.button !== 0 || link.target === '_blank' || link.download) return;
      if (link.origin !== window.location.origin || link.getAttribute('href')!.startsWith('#')) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      origin.current = link;
      setLeaving(link.href);
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', ask, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', ask, true);
    };
  }, [dirty]);

  return (
    <>
      <p role="status" className="sr-only">
        {dirty ? t('count', { count }) : ''}
      </p>
      {dirty && (
        <section
          data-save-bar
          aria-label={t('label')}
          className="bg-surface elev-3 sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl px-4 py-3 max-sm:bottom-24"
        >
          <p className="text-body-strong flex min-w-0 items-center gap-2">
            <span aria-hidden="true" className="bg-warning size-2 shrink-0 rounded-pill" />
            <span>
              {t('count', { count })}
              {detail && <span className="text-muted-foreground text-body"> · {detail}</span>}
            </span>
          </p>
          <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-end">
            <Button type="button" variant="ghost" disabled={saving} onClick={onDiscard}>
              {t('discard')}
            </Button>
            <Button type="button" disabled={saving} onClick={onSave}>
              {saving ? t('saving') : t('save')}
            </Button>
          </div>
        </section>
      )}
      <ConfirmDialog
        open={leaving !== null}
        onOpenChange={(open) => !open && setLeaving(null)}
        returnFocusRef={origin}
        title={t('leaveTitle')}
        description={t('leaveDescription', { count })}
        confirmLabel={t('leave')}
        onConfirm={() => {
          left.current = true;
          window.location.assign(leaving!);
        }}
      />
    </>
  );
}
