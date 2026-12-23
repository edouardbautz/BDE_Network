'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { BellRing } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { UnsavedBadge, useUnsavedSection } from '@/components/unsaved-sections';
import { useFailureText } from '@/components/setup/fields';
import { saveUpdates } from '@/app/[locale]/(app)/settings/actions';
import type { ActionFailure } from '@/app/[locale]/setup/actions';

/**
 * Whether the owners are told when a newer version of the platform is published. It asks GitHub for the project's
 * latest release (nothing about the BDE goes with the request); turned off, the platform asks nobody.
 */
export function UpdatesSection({ check }: { check: boolean }) {
  const t = useTranslations('settings.updates');
  const text = useFailureText();
  const [enabled, setEnabled] = useState(check);
  const [failure, setFailure] = useState<ActionFailure | null>(null);

  async function save(): Promise<boolean> {
    const result = await saveUpdates({ check: enabled });
    setFailure(result.ok ? null : result);
    return result.ok;
  }
  const changes = enabled !== check ? 1 : 0;
  const page = useUnsavedSection(t('title'), changes, save);

  return (
    <section aria-labelledby="settings-updates" className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <h2 id="settings-updates" className="text-title-3">
            {t('title')}
          </h2>
          <UnsavedBadge changes={changes} />
        </div>
        <p className="text-muted-foreground text-body">{t('description')}</p>
      </div>

      <form
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          page?.saveAll();
        }}
        noValidate
      >
        <div className="bg-surface-2 flex items-start gap-3 rounded-lg p-3.5">
          <div className="bg-accent-soft text-accent-ink flex size-9 shrink-0 items-center justify-center rounded-sm">
            <BellRing className="size-4" aria-hidden="true" />
          </div>
          <div className="flex-1">
            <p id="settings-updates-title" className="text-body-strong">
              {t('checkTitle')}
            </p>
            <p className="text-muted-foreground text-body">{t('checkBody')}</p>
          </div>
          <Switch
            checked={enabled}
            onCheckedChange={setEnabled}
            aria-labelledby="settings-updates-title"
          />
        </div>

        {failure && (
          <p role="alert" className="text-destructive text-body">
            {text(failure)}
          </p>
        )}
      </form>
    </section>
  );
}
