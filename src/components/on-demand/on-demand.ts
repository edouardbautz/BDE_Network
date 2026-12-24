'use client';

import { useEffect, useState, useSyncExternalStore, type ComponentType } from 'react';

/**
 * What opens on a click (a confirmation, a menu) is not needed to draw a page, and weighed on the scripts every page loads first. It is fetched
 * once the page is at rest, or at once when somebody goes for it (docs/architecture.md, "What opens is fetched after the page").
 */
export interface OnDemand<P> {
  /** The component, or null while it has not been fetched. */
  get: () => ComponentType<P> | null;
  fetch: () => Promise<void>;
  /** Fetches it once the page is at rest, whatever the number of buttons that ask. */
  inAdvance: () => void;
  subscribe: (listener: () => void) => () => void;
}

/** How long after the page has loaded what opens is fetched: its own scripts, pictures and fonts come first on a slow network. */
const REST_MS = 500;

export function onDemand<P>(load: () => Promise<ComponentType<P>>): OnDemand<P> {
  let loaded: ComponentType<P> | null = null;
  let running: Promise<void> | null = null;
  let planned = false;
  const listeners = new Set<() => void>();

  const fetch = () =>
    (running ??= load().then(
      (component) => {
        loaded = component;
        for (const listener of listeners) listener();
      },
      (error: unknown) => {
        running = null; // the next one tries again
        throw error;
      },
    ));

  return {
    get: () => loaded,
    fetch,
    inAdvance: () => {
      if (planned) return;
      planned = true;
      const atRest = () =>
        void window.setTimeout(() => void fetch().catch(() => undefined), REST_MS);
      if (document.readyState === 'complete') atRest();
      else window.addEventListener('load', atRest, { once: true });
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const nothing = () => null;

/**
 * The component once it is there. `wanted` says that somebody asked for it: a failure to fetch it is then the page's (its error screen offers to
 * try again), where one met in advance is silent. A button nobody goes for (`near` false) is not drawn again when it arrives: a page can hold
 * hundreds of them.
 */
export function useOnDemand<P>(
  part: OnDemand<P>,
  wanted: boolean,
  near = true,
): { Loaded: ComponentType<P> | null } {
  const Loaded = useSyncExternalStore(part.subscribe, near || wanted ? part.get : nothing, nothing);
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  if (failure) throw failure.error;

  useEffect(() => part.inAdvance(), [part]);

  useEffect(() => {
    if (!wanted || part.get()) return;
    let here = true;
    part.fetch().catch((error: unknown) => {
      if (here) setFailure({ error });
    });
    return () => {
      here = false;
    };
  }, [part, wanted]);

  return { Loaded };
}
