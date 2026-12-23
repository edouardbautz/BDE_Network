'use client';

import type { FormEvent, ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ActionFailure } from '@/app/[locale]/setup/actions';
import { useFrameMode } from './api';
import { UnsavedBadge, useUnsavedSection } from '@/components/unsaved-sections';
import { useFailureText } from './fields';

export interface StepProps {
  /** Runs an action: a "session ended" answer sends the person back to the code. */
  run: <T>(promise: Promise<T>) => Promise<T>;
  /** The step is done: go on. */
  onNext: () => void;
  onBack?: () => void;
}

/**
 * The title, the content and the buttons shared by every step. The form validates with Enter. On the settings page (`section`) it has no
 * button of its own: it tells the bar of the page what changed and how to save it.
 */
export function StepFrame({
  title,
  description,
  onSubmit,
  save,
  changes = 0,
  onBack,
  pending,
  nextLabel,
  nextDisabled,
  failure,
  children,
}: {
  title: string;
  description: string;
  onSubmit: () => void;
  /** What the settings page needs of a form it shows: how to save it, and how many of its values are not saved. */
  save?: () => Promise<boolean>;
  changes?: number;
  onBack?: () => void;
  pending: boolean;
  nextLabel?: string;
  nextDisabled?: boolean;
  /** An error that belongs to no field. */
  failure?: ActionFailure | null;
  children: ReactNode;
}) {
  const t = useTranslations('setup.nav');
  const mode = useFrameMode();
  const failureText = useFailureText();
  const page = useUnsavedSection(title, changes, save);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (page) page.saveAll();
    else if (!pending) onSubmit();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-title-3">{title}</h2>
          <UnsavedBadge changes={changes} />
        </div>
        <p className="text-muted-foreground text-body">{description}</p>
      </div>

      <div className="flex flex-col gap-4">{children}</div>

      {failure && !failure.field && (
        <p role="alert" className="text-destructive text-body">
          {failureText(failure)}
        </p>
      )}

      {mode === 'wizard' && (
        <div className="flex items-center justify-between gap-2">
          {onBack ? (
            <Button type="button" variant="ghost" onClick={onBack} disabled={pending}>
              <ArrowLeft data-icon="inline-start" />
              {t('back')}
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" disabled={pending || nextDisabled}>
            {pending ? t('saving') : (nextLabel ?? t('next'))}
          </Button>
        </div>
      )}
    </form>
  );
}
