import { vi } from 'vitest';
import '@testing-library/jest-dom/vitest';

// `TZ=Pacific/Auckland npm run test` plays the tests in another time zone (CI does, see "Conventions" in docs/architecture.md). Node
// on Windows ignores a TZ given at launch and only honours one assigned while it runs: assigning it again here makes the command
// work on every system, and changes nothing where it already worked.
if (process.env.TZ) process.env.TZ = process.env.TZ;

// The windows and the menus are fetched when somebody goes for them (src/components/on-demand/): on a machine that runs every test at once, that
// can take more than the second a `findBy` waits by default.
if (typeof window !== 'undefined') {
  const { configure } = await import('@testing-library/react');
  configure({ asyncUtilTimeout: 4000 });
}

// jsdom draws nothing, so it has no ResizeObserver: nothing ever changes size there.
if (typeof window !== 'undefined') {
  window.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// Gives the browser's components of a page their words (src/i18n/client-messages.tsx). The tests of the pages mock the translations and look at
// what a page draws: here it is what it holds. `client-messages.test.tsx` tests the real one, `browser-messages.test.ts` what each page gives.
vi.mock('@/i18n/client-messages', () => ({
  ClientMessages: ({ children }: { children: unknown }) => children,
}));
