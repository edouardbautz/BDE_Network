'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { CalendarDays } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import type { ActionFailure } from '@/app/[locale]/setup/actions';
import { useFrameMode, type StepApi } from './api';
import type { DraftView } from '@/lib/setup/draft';
import { StepFrame, type StepProps } from './step-frame';

export function StepModules({
  api,
  view,
  onSaved,
  run,
  onNext,
  onBack,
}: StepProps & { api: StepApi; view: DraftView; onSaved: (patch: Partial<DraftView>) => void }) {
  const mode = useFrameMode();
  const t = useTranslations('setup.modules');
  const [events, setEvents] = useState(view.events);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [pending, start] = useTransition();

  async function save(): Promise<boolean> {
    const result = await run(api.saveModules({ events }));
    if (!result.ok) {
      setFailure(result);
      return false;
    }
    setFailure(null);
    onSaved({ events });
    onNext();
    return true;
  }

  const changes = events !== view.events ? 1 : 0;

  return (
    <StepFrame
      title={t('title')}
      description={t(mode === 'section' ? 'descriptionSettings' : 'description')}
      onSubmit={() =>
        start(async () => {
          await save();
        })
      }
      save={save}
      changes={changes}
      onBack={onBack}
      pending={pending}
      failure={failure}
    >
      <div className="bg-surface-2 flex items-start gap-3 rounded-lg p-3.5">
        <div className="bg-accent-soft text-accent-ink flex size-9 shrink-0 items-center justify-center rounded-sm">
          <CalendarDays className="size-4" aria-hidden="true" />
        </div>
        <div className="flex-1">
          <p id="setup-events-title" className="text-body-strong">
            {t('eventsTitle')}
          </p>
          <p className="text-muted-foreground text-body">{t('eventsBody')}</p>
        </div>
        <Switch checked={events} onCheckedChange={setEvents} aria-labelledby="setup-events-title" />
      </div>
    </StepFrame>
  );
}
