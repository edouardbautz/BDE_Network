/**
 * "Getting started", on the home page: the few steps of a person who arrives (an owner sets the BDE up, a member joins it). Each step
 * ticks itself, from what the platform already knows: nobody says "done", and nothing is recorded for it. The list goes away
 * with the last step, or when the person hides it (`User.homeStepsHidden`).
 */

export type OwnerStep = 'identity' | 'role' | 'member' | 'channel' | 'event';
export type MemberStep = 'approved' | 'ids' | 'calendar';

export interface Step<Id extends string = OwnerStep | MemberStep> {
  id: Id;
  done: boolean;
}

export interface OwnerFacts {
  /** A logo or a colour of its own. */
  hasIdentity: boolean;
  /** A role besides the two every platform starts with. */
  hasRole: boolean;
  /** Somebody was approved. */
  hasMember: boolean;
  /** Discord, Slack or the mail server is linked. */
  hasChannel: boolean;
  /** An event was created, or null while the events are turned off: there is then no such step. */
  hasEvent: boolean | null;
}

export function ownerSteps(facts: OwnerFacts): Step<OwnerStep>[] {
  const steps: Step<OwnerStep>[] = [
    { id: 'identity', done: facts.hasIdentity },
    { id: 'role', done: facts.hasRole },
    { id: 'member', done: facts.hasMember },
    { id: 'channel', done: facts.hasChannel },
  ];
  if (facts.hasEvent !== null) steps.push({ id: 'event', done: facts.hasEvent });
  return steps;
}

export interface MemberFacts {
  /** The BDE posts on Discord or Slack and asks for an id (an account that owes one does not see this page). */
  idsAsked: boolean;
  /** They opened their own calendar link once (it is made at that moment). */
  hasCalendarLink: boolean;
}

export function memberSteps(facts: MemberFacts): Step<MemberStep>[] {
  const steps: Step<MemberStep>[] = [{ id: 'approved', done: true }];
  if (facts.idsAsked) steps.push({ id: 'ids', done: true });
  steps.push({ id: 'calendar', done: facts.hasCalendarLink });
  return steps;
}

/** The steps to show: none once they are all done. */
export function stepsLeft<S extends Step>(steps: readonly S[]): readonly S[] {
  return steps.every((step) => step.done) ? [] : steps;
}
