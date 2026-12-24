'use client';

import type { Ref } from 'react';
import type { FormStep } from '@/lib/events/form-steps';
import { cn } from '@/lib/utils';

/**
 * Where one is in a form cut in steps (docs/design.md, "A form in steps"): a bar for each, filled up to the one on screen, its name under
 * it. A step already done is a button that goes back to it; one that is ahead is only read, "Continue" leads there. The heading holds
 * the place for a screen reader ("Step 2 of 3"), and takes the focus when the step changes.
 */
export function FormSteps({
  steps,
  current,
  onBack,
  progress,
  headingRef,
}: {
  steps: readonly { key: FormStep; label: string }[];
  current: FormStep;
  onBack: (step: FormStep) => void;
  progress: string;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const position = steps.findIndex((step) => step.key === current);
  return (
    <div>
      <h2 ref={headingRef} tabIndex={-1} className="sr-only">
        {progress}
        {' · '}
        {steps[position]?.label}
      </h2>
      <ol className="flex gap-2.5">
        {steps.map((step, index) => {
          const label = `${index + 1}. ${step.label}`;
          return (
            <li
              key={step.key}
              aria-current={index === position ? 'step' : undefined}
              className={cn(
                'border-t-surface-3 text-small min-w-0 flex-1 border-t-4 pt-2 font-bold',
                index <= position ? 'border-t-accent-fill text-ink' : 'text-muted-foreground',
              )}
            >
              {index < position ? (
                <button
                  type="button"
                  onClick={() => onBack(step.key)}
                  className="rounded-xs text-left underline-offset-3 hover:underline max-sm:min-h-11"
                >
                  {label}
                </button>
              ) : (
                label
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
