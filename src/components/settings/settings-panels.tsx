'use client';

import { Fragment, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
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
import type { FormSection } from '@/lib/settings/sections';
import type { SettingsExtras } from '@/lib/settings/view';
import { EventsSection } from './events-section';
import { LogoSection } from './logo-section';
import { OwnersSection } from './owners-section';
import { UpdatesSection } from './updates-section';

/** An editor as large as all the other panels together: only its own page loads it. */
const StaffFormSection = dynamic(() =>
  import('./staff-form-section').then((module) => module.StaffFormSection),
);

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
 * The forms of a subject of the settings, with one bar that says what is not saved and saves it. Each form still goes through its own action,
 * and only if it changed here: nothing overwrites what somebody else has just changed.
 */
export function SettingsPanels({
  sections,
  view,
  extras,
  actorLogin,
}: {
  sections: readonly FormSection[];
  view: DraftView;
  extras: SettingsExtras;
  actorLogin: string;
}) {
  const common = { api, view, run, onNext: noop, onSaved: noop };

  const forms: Record<FormSection, ReactNode> = {
    identity: (
      <>
        <Panel>
          <StepIdentity {...common} />
        </Panel>
        <Panel>
          <LogoSection logoPath={extras.logo.path} custom={extras.logo.custom} />
        </Panel>
      </>
    ),
    // while the events are off, the one thing to do is to turn them on
    events: extras.events ? (
      <Panel>
        {/* Remounted when what is saved changes, so that the form shows what the server holds (new keys...). */}
        <EventsSection key={JSON.stringify(extras.events)} settings={extras.events} />
      </Panel>
    ) : (
      <Panel>
        <StepModules {...common} />
      </Panel>
    ),
    staff: extras.events?.intraPublication ? (
      <StaffFormSection
        key={JSON.stringify(extras.events.staffForm)}
        settings={extras.events.staffForm}
        login={actorLogin}
      />
    ) : extras.events ? (
      // nobody publishes the events for the BDE: that is the first thing to say
      <Panel>
        <EventsSection settings={extras.events} />
      </Panel>
    ) : (
      <Panel>
        <StepModules {...common} />
      </Panel>
    ),
    owners: (
      <Panel>
        <OwnersSection owners={view.owners} actorLogin={actorLogin} />
      </Panel>
    ),
    campuses: (
      <Panel>
        <StepCampuses {...common} />
      </Panel>
    ),
    connection: (
      <>
        <Panel>
          <StepAddress {...common} />
        </Panel>
        <Panel>
          <StepFortyTwo {...common} />
        </Panel>
      </>
    ),
    features: (
      <>
        <Panel>
          <StepModules {...common} />
        </Panel>
        <Panel>
          <UpdatesSection check={extras.updates.check} />
        </Panel>
      </>
    ),
  };

  return (
    <FrameModeContext.Provider value="section">
      <UnsavedSections>
        {sections.map((section) => (
          <Fragment key={section}>{forms[section]}</Fragment>
        ))}
      </UnsavedSections>
    </FrameModeContext.Provider>
  );
}
