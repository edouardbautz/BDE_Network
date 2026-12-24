'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { NavTab } from './app-shell';

interface Shell {
  /** The account menu as the header of a page shows it on a phone (the rail carries it on a larger screen). */
  userMenu: ReactNode;
  /** The pages of the section on screen, when it has several (`SectionTabs`). */
  sections: { label: string; tabs: NavTab[] } | null;
}

export const ShellContext = createContext<Shell>({ userMenu: null, sections: null });

export const useShell = (): Shell => useContext(ShellContext);
