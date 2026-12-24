import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { pickMessages, SHELL_MESSAGES } from './browser-messages';

/** Gives the components of the browser inside it the words they ask for, besides those of the shell (see browser-messages.ts). */
export async function ClientMessages({
  of,
  children,
}: {
  of: readonly string[];
  children: ReactNode;
}) {
  const messages = await getMessages();
  return (
    <NextIntlClientProvider messages={pickMessages(messages, [...SHELL_MESSAGES, ...of])}>
      {children}
    </NextIntlClientProvider>
  );
}
