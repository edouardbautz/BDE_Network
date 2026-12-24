import { describe, expect, it } from 'vitest';
import { memberSteps, ownerSteps, stepsLeft } from './steps';

const facts = {
  hasIdentity: true,
  hasRole: true,
  hasMember: true,
  hasChannel: true,
  hasEvent: true,
} as const;

describe('the first steps', () => {
  it('go away with the last one', () => {
    expect(stepsLeft(ownerSteps(facts))).toEqual([]);
    expect(stepsLeft(ownerSteps({ ...facts, hasRole: false }))).toHaveLength(5);
  });

  it('have no event to create while the events are turned off', () => {
    expect(ownerSteps({ ...facts, hasEvent: null }).map((step) => step.id)).not.toContain('event');
  });

  it('ask a member for an id only where the BDE posts messages', () => {
    const ids = (idsAsked: boolean) =>
      memberSteps({ idsAsked, hasCalendarLink: false }).map((step) => step.id);
    expect(ids(true)).toEqual(['approved', 'ids', 'calendar']);
    expect(ids(false)).toEqual(['approved', 'calendar']);
    expect(stepsLeft(memberSteps({ idsAsked: true, hasCalendarLink: true }))).toEqual([]);
  });
});
