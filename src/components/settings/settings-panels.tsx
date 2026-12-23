'use client';

import type { ReactNode } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import * as settingsActions from '@/app/[locale]/(app)/settings/actions';
import { UnsavedSections } from '@/components/unsaved-sections';
import { FrameModeContext, type StepApi } from '@/components/setup/api';
import { StepAddress } from '@/components/setup/step-address';
import { StepCampuses } from '@/components/setup/step-campuses';
import { StepFortyTwo } from '@/components/setup/step-fortytwo';
import { StepIdentity } from '@/components/setup/step-identity';
import { StepModules } from '@/components/setup/step-modules';
import type { DraftView } from '@/lib/setup/draft';
import type { SettingsExtras } from '@/lib/settings/view';
import { EventsSection } from './events-section';
import { NotificationsLink } from './notifications-link';
import { LogoSection } from './logo-section';
import { OwnersSection } from './owners-section';
import { UpdatesSection } from './updates-section';

const api: StepApi = settingsActions;

/** The forms are the installer's, in "section" mode: no button of their own, nothing takes the focus. */
const noop = () => undefined;
const run = <T,>(promise: Promise<T>): Promise<T> => promise;

function Panel({ children }: { children: ReactNode }) {
  return (
    <Card>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/**
 * Every section of the settings page, with one bar that says what is not saved and saves it. Each section still goes through its own action,
 * and only if it changed here: nothing overwrites a section somebody else has just changed.
 */
export function SettingsPanels({
  view,
  extras,
  actorLogin,
}: {
  view: DraftView;
  extras: SettingsExtras;
  actorLogin: string;
}) {
  const common = { api, view, run, onNext: noop, onSaved: noop };

  return (
    <FrameModeContext.Provider value="section">
      <UnsavedSections>
        <Panel>
          <StepIdentity {...common} />
        </Panel>
        <Panel>
          <LogoSection logoPath={extras.logo.path} custom={extras.logo.custom} />
        </Panel>
        <Panel>
          <StepAddress {...common} />
        </Panel>
        <Panel>
          <StepFortyTwo {...common} />
        </Panel>
        <Panel>
          <StepCampuses {...common} />
        </Panel>
        <Panel>
          <OwnersSection owners={view.owners} actorLogin={actorLogin} />
        </Panel>
        <Panel>
          <StepModules {...common} />
        </Panel>
        {extras.events && (
          <Panel>
            {/* Remounted when what is saved changes, so that the form shows what the server holds (new keys...). */}
            <EventsSection key={JSON.stringify(extras.events)} settings={extras.events} />
          </Panel>
        )}
        <Panel>
          <NotificationsLink />
        </Panel>
        <Panel>
          <UpdatesSection check={extras.updates.check} />
        </Panel>
      </UnsavedSections>
    </FrameModeContext.Provider>
  );
}
