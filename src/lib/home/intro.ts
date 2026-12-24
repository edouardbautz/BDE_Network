/**
 * The one sentence of the home page: what the person who signs in can do here. The most that they can do says it, so that nobody
 * reads about a right they do not have. It decides nothing: the rights are those of the session (`lib/permissions`).
 */
export type HomeIntro =
  'owner' | 'validator' | 'proposer' | 'reader' | 'staff' | 'members' | 'menu' | 'nothing';

export interface HomeFacts {
  isOwner: boolean;
  canValidate: boolean;
  canPropose: boolean;
  canView: boolean;
  /** Answers the requests to publish on the intra (the school's staff). */
  canPublishOnIntra: boolean;
  canManageMembers: boolean;
  /** Holds a right that opens another page (the roles, the notifications). */
  hasOtherPages: boolean;
}

export function introFor(facts: HomeFacts): HomeIntro {
  if (facts.isOwner) return 'owner';
  if (facts.canValidate) return 'validator';
  if (facts.canPropose) return 'proposer';
  if (facts.canView) return 'reader';
  if (facts.canPublishOnIntra) return 'staff';
  if (facts.canManageMembers) return 'members';
  return facts.hasOtherPages ? 'menu' : 'nothing';
}
