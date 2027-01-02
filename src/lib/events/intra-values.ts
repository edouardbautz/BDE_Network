import type { IntraAudience } from '@/generated/prisma/client';

// The choices of the form of 42 Nice, the one a platform starts from (`staff-template.ts`).

export const INTRA_AUDIENCES: readonly IntraAudience[] = ['STUDENTS', 'PISCINERS', 'BOTH'];

/** The kinds the intra offers, written as the intra writes them (they are copied as they are). Checked here and not
 * by the database: a kind the intra adds is one line and no migration. */
export const INTRA_KINDS = [
  'Pedago/Rush',
  'Pedago/Piscine',
  'Pedago/Partnership',
  'Meet/Conference',
  'Meet/meet_up',
  'Meet/event',
  'Association',
  'Speed working/Hackathon',
  'Speed working/Workshop',
  'Speed working/Challenge',
  'Extern',
] as const;
