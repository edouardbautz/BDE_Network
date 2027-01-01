'use client';

import { CircleCheck, ExternalLink } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ActionButton } from '@/components/action-button';
import { CopyButton } from '@/components/events/copy-button';
import { Button } from '@/components/ui/button';
import type { ActionTarget } from '@/lib/action-target';

export interface Sending {
  /** The start of the date this sending is about, when each date has its own; null for the event as a whole. */
  dateStart: string | null;
  /** The date in words, for a date of an event that repeats. */
  label: string | null;
  url: string;
  /** What did not fit in the address: the texts to copy by hand. */
  toCopy: { label: string; value: string }[];
  /** What changed since this was sent, one line each; none for a first sending. */
  changes: string[];
  /** It was sent once already. */
  again: boolean;
}

/**
 * Opens the staff's form already filled, in another tab, and asks on the way back whether it was sent: the platform cannot know. The link is
 * an ordinary one: nothing is sent to the form before the person follows it.
 */
export function StaffFormSending({
  sending,
  onSent,
}: {
  sending: Sending;
  onSent: (dateStart: string | null) => Promise<ActionTarget>;
}) {
  const t = useTranslations('events.staffForm');
  const tIntra = useTranslations('events.intra');
  const [opened, setOpened] = useState(false);
  const { label, url, toCopy, changes, again, dateStart } = sending;
  // several forms on the page: each button says which one it is about
  const named = (words: string) => (label ? { 'aria-label': `${words} (${label})` } : {});

  return (
    <div className="flex flex-col gap-3">
      {label && <p className="text-body-strong first-letter:uppercase">{label}</p>}
      {changes.length > 0 && (
        <ul className="text-body list-disc pl-5">
          {changes.map((change) => (
            <li key={change}>{change}</li>
          ))}
        </ul>
      )}
      {toCopy.map(({ label: what, value }) => (
        <div key={what} className="flex flex-wrap items-center gap-2">
          <p className="text-body">{t('tooLong', { field: what })}</p>
          <CopyButton
            value={value}
            fieldName={what}
            copyLabel={tIntra('copy')}
            copiedLabel={tIntra('copied')}
            failedLabel={tIntra('copyFailed')}
          />
        </div>
      ))}
      {opened ? (
        <div role="status" className="bg-surface-2 flex flex-col gap-3 rounded-lg p-3.5">
          <p className="text-body-strong">{t('asked.title')}</p>
          <p className="text-body">{t('asked.body')}</p>
          <div className="flex flex-wrap gap-2">
            <ActionButton variant="default" action={() => onSent(dateStart)}>
              <CircleCheck data-icon="inline-start" aria-hidden="true" />
              {t('asked.yes')}
            </ActionButton>
            <Button type="button" variant="outline" size="sm" onClick={() => setOpened(false)}>
              {t('asked.no')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            render={
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                // after the browser has followed the link: the question replaces it
                onClick={() => setTimeout(() => setOpened(true))}
                {...named(t('open'))}
              />
            }
          >
            <ExternalLink data-icon="inline-start" aria-hidden="true" />
            {t('open')}
          </Button>
          <ActionButton action={() => onSent(dateStart)} {...named(t(again ? 'told' : 'already'))}>
            {t(again ? 'told' : 'already')}
          </ActionButton>
        </div>
      )}
    </div>
  );
}
