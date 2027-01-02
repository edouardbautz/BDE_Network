import { describe, expect, it } from 'vitest';
import { errorsUpTo, finalStatus, firstStepWithError, stepOf, stepsFor } from './form-steps';

describe('the steps of the form of a new event', () => {
  it('has the step of the staff only when its form is asked', () => {
    expect(stepsFor(true)).toEqual(['what', 'more', 'staff']);
    expect(stepsFor(false)).toEqual(['what', 'more']);
  });

  it('knows the step of each field', () => {
    expect(stepOf('location')).toBe('what');
    expect(stepOf('recurrenceUntil')).toBe('more');
    expect(stepOf('repeatWeekdays')).toBe('more');
    expect(stepOf('staff-keywords')).toBe('staff');
  });

  it('tells the errors of the steps already asked, and the first step to correct', () => {
    const errors = {
      'staff-kind': 'required',
      repeatCount: 'countInvalid',
      title: 'required',
    } as const;
    expect(Object.keys(errorsUpTo(errors, 'what'))).toEqual(['title']);
    expect(Object.keys(errorsUpTo(errors, 'more')).sort()).toEqual(['repeatCount', 'title']);
    expect(Object.keys(errorsUpTo(errors, 'staff'))).toHaveLength(3);
    expect(firstStepWithError(errors)).toBe('what');
    expect(firstStepWithError({ 'staff-kind': 'required', repeatCount: 'countInvalid' })).toBe(
      'more',
    );
    expect(firstStepWithError({})).toBeNull();
  });

  it('ends on the furthest a person may take the event', () => {
    expect(finalStatus(['DRAFT', 'CONFIRMED'])).toBe('CONFIRMED');
    expect(finalStatus(['DRAFT', 'PROPOSED'])).toBe('PROPOSED');
    expect(finalStatus(['DRAFT'])).toBe('DRAFT');
  });
});
