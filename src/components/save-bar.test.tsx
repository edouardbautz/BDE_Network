// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import messages from '../../messages/fr.json';
import { SaveBar } from './save-bar';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const bar = (count: number) => (
  <NextIntlClientProvider locale="fr" messages={messages}>
    <SaveBar count={count} saving={false} onSave={() => {}} onDiscard={() => {}} />
  </NextIntlClientProvider>
);
const room = () => document.documentElement.style.getPropertyValue('--save-bar');

describe('the room of the bar, that the passing messages stand over', () => {
  it('is measured, follows the page as it scrolls, and goes with the bar', () => {
    let top = window.innerHeight - 76;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ top }) as DOMRect,
    );
    const { rerender } = render(bar(0));
    expect(room()).toBe('');
    rerender(bar(1));
    expect(room()).toBe('76px');
    top = window.innerHeight - 140;
    window.dispatchEvent(new Event('scroll'));
    expect(room()).toBe('140px');
    rerender(bar(0));
    expect(room()).toBe('');
  });
});
