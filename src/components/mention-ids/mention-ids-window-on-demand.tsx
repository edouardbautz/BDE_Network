'use client';

import dynamic from 'next/dynamic';

/** The layout holds the window for whoever still owes an id: fetched when it is drawn, it does not weigh on the pages of everybody else. */
export const MentionIdsWindowOnDemand = dynamic(
  () => import('./mention-ids-window').then((module) => module.MentionIdsWindow),
  { ssr: false },
);
