'use client';

import { useEffect, useState, type ComponentType } from 'react';
import { usePathname } from '@/i18n/navigation';
import { recallStep } from '@/lib/tutorial/progress';
import type { CoachProps } from './coach';

/** Fetches the tutorial for whoever is in it, or is on their home page and was never asked. Nobody else loads a line of it. */
export function TutorialLoader(props: CoachProps) {
  const wanted = usePathname() === '/dashboard' || props.state === 'ACTIVE';
  const { who, words } = props;
  const steps = words.length;
  const [Coach, setCoach] = useState<ComponentType<CoachProps> | null>(null);

  useEffect(() => {
    // (the tab knows before the account does, when a page loads right after the first click)
    if (!wanted && recallStep(who, steps) === null) return;
    let here = true;
    import('./coach').then(
      (module) => here && setCoach(() => module.Coach),
      () => undefined, // a file that does not come is a page without the tutorial, not a page in error
    );
    return () => {
      here = false;
    };
  }, [wanted, who, steps]);

  return Coach && <Coach {...props} />;
}
