'use client';

import type { ReactNode } from 'react';

/** The rows of a training page lead nowhere: what they show does not exist. `onOpen` says which one was asked for (its address). */
export function PracticeRows({
  onOpen,
  children,
}: {
  onOpen?: (href: string) => void;
  children: ReactNode;
}) {
  return (
    <div
      onClickCapture={(event) => {
        const link = (event.target as Element).closest('a[data-row-link]');
        if (!link) return;
        event.preventDefault();
        onOpen?.(link.getAttribute('href') ?? '');
      }}
    >
      {children}
    </div>
  );
}
