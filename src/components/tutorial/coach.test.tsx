import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TRACKS } from '@/lib/tutorial/tracks';
import { practised } from '@/lib/tutorial/signal';

/** The guide: what finishes a step, what is remembered, and that nobody is held. (Where it stands is `place.test.ts`; the real pages are the browser's.) */

const nav = vi.hoisted(() => ({ pathname: '/dashboard', push: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push }),
  Link: ({ href, children, ...rest }: { href: string; children?: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('sonner', () => ({ toast: vi.fn() }));

const { Coach } = await import('./coach');
const { TutorialLoader } = await import('./tutorial-loader');

const saved: unknown[] = [];
const props = (track: keyof typeof TRACKS, state: 'NEW' | 'ACTIVE', step = 0) => ({
  who: 'alice',
  track,
  state,
  step,
  words: TRACKS[track].map(({ key }, index) => ({
    what: `what ${key}`,
    go: `go ${key}`,
    progress: `step ${index + 1}`,
  })),
  next: { href: '/events/new', label: 'next' },
  labels: {
    name: 'Tutorial',
    welcome: 'welcome',
    welcomeText: 'welcomeText',
    start: 'start',
    later: 'later',
    kept: 'kept',
    find: 'find',
    skip: 'skip',
    quit: 'quit',
    resume: 'resume',
    done: 'done',
    doneText: 'doneText',
    close: 'close',
  },
});

/** An element of the page under the guide (jsdom lays nothing out: it says it is on screen). */
function onPage(tour: string, tag = 'button') {
  const element = document.createElement(tag);
  element.dataset.tour = tour;
  element.getClientRects = () => [{}] as unknown as DOMRectList;
  element.scrollIntoView = () => undefined;
  document.body.append(element);
  return element;
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  sessionStorage.clear();
  saved.length = 0;
  nav.pathname = '/dashboard';
  nav.push.mockClear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit) => {
      saved.push(JSON.parse(String(init.body)));
      return new Response('{}');
    }),
  );
});
afterEach(() => {
  cleanup();
  document.querySelectorAll('[data-tour]').forEach((element) => element.remove());
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the invitation', () => {
  it('is on the home page only, starts at the first step, and can be left for later', () => {
    nav.pathname = '/events';
    const { rerender } = render(<Coach {...props('proposer', 'NEW')} />);
    expect(screen.queryByText('welcome')).toBeNull();
    nav.pathname = '/dashboard';
    rerender(<Coach {...props('proposer', 'NEW')} />);
    fireEvent.click(screen.getByRole('button', { name: 'start' }));
    expect(screen.getByText('go events')).toBeInTheDocument();
    expect(saved).toEqual([{ state: 'ACTIVE', step: 0 }]);
  });

  it('left for later, is gone and written down', () => {
    render(<Coach {...props('proposer', 'NEW')} />);
    fireEvent.click(screen.getByRole('button', { name: 'later' }));
    expect(screen.queryByRole('region')).toBeNull();
    expect(saved).toEqual([{ state: 'LATER', step: 0 }]);
  });
});

describe('a step', () => {
  it('is done by a click on its element, not on another, and not with a key that opens a tab', () => {
    const other = onPage('nav:members');
    const events = onPage('nav:events');
    render(<Coach {...props('proposer', 'ACTIVE')} />);
    fireEvent.click(other);
    fireEvent.click(events, { ctrlKey: true });
    expect(screen.getByText('go events')).toBeInTheDocument();
    fireEvent.click(events);
    expect(sessionStorage.getItem('bde-tutorial')).toBe('alice 1');
    // the click is already on its way there: no second navigation
    expect(nav.push).not.toHaveBeenCalled();
  });

  it('does not move its card between the press and the release of a button, and follows its element afterwards', () => {
    render(<Coach {...props('proposer', 'ACTIVE')} />);
    act(() => vi.advanceTimersByTime(200));
    const card = screen.getByRole('region');
    const corner = card.style.cssText;
    expect(corner).not.toBe('');

    fireEvent.pointerDown(screen.getByRole('button', { name: 'quit' }));
    // the page arrives under the finger
    const events = onPage('nav:events');
    events.getBoundingClientRect = () => new DOMRect(10, 80, 100, 50);
    act(() => vi.advanceTimersByTime(1000));
    expect(card.style.cssText).toBe(corner);

    fireEvent.pointerUp(document.body);
    act(() => vi.advanceTimersByTime(100));
    expect(card.style.cssText, 'the click of a finger is still on its way').toBe(corner);
    act(() => vi.advanceTimersByTime(500));
    expect(card.style.cssText).not.toBe(corner);
  });

  it('leads to a training page in place of the real one, before the link is followed', () => {
    nav.pathname = '/events';
    const create = onPage('create', 'a');
    render(<Coach {...props('proposer', 'ACTIVE', 1)} />);
    const followed = fireEvent.click(create);
    expect(followed, 'the click was stopped').toBe(false);
    expect(nav.push).toHaveBeenCalledExactlyOnceWith('/tutorial/event');
  });

  it('is done when what it waits for shows up', () => {
    nav.pathname = '/tutorial/event';
    onPage('form-next');
    render(<Coach {...props('proposer', 'ACTIVE', 2)} />);
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByText('go formNext')).toBeInTheDocument();
    onPage('form-send');
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByText('go send')).toBeInTheDocument();
  });

  it('is done by what the training page says, in either order', () => {
    nav.pathname = '/tutorial/review';
    render(<Coach {...props('validator', 'ACTIVE', 2)} />);
    act(() => practised('refuse'));
    expect(screen.getByText('go approve')).toBeInTheDocument();
    act(() => practised('approve'));
    act(() => vi.advanceTimersByTime(10));
    // refused already: the next step is the one after it, on its page
    expect(sessionStorage.getItem('bde-tutorial')).toBe('alice 4');
    expect(nav.push).toHaveBeenCalledWith('/events');
  });

  it('can be skipped, and the page of the next one opens', () => {
    render(<Coach {...props('proposer', 'ACTIVE')} />);
    fireEvent.click(screen.getByRole('button', { name: 'skip' }));
    expect(nav.push).toHaveBeenCalledExactlyOnceWith('/events');
  });

  it('is not shown on another page: a link brings back to it', () => {
    nav.pathname = '/members';
    render(<Coach {...props('proposer', 'ACTIVE', 1)} />);
    expect(screen.queryByRole('region')).toBeNull();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByRole('link', { name: 'resume · 2/6' })).toHaveAttribute('href', '/events');
  });
});

describe('leaving', () => {
  it('keeps the step for later, and forgets the tab', () => {
    sessionStorage.setItem('bde-tutorial', 'alice 0');
    render(<Coach {...props('proposer', 'ACTIVE', 4)} />);
    fireEvent.click(screen.getByRole('button', { name: 'quit' }));
    expect(saved).toEqual([{ state: 'LATER', step: 0 }]);
    expect(sessionStorage.getItem('bde-tutorial')).toBeNull();
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('is over once the last screen is closed, and not when the last step is done', () => {
    const { unmount } = render(<Coach {...props('proposer', 'ACTIVE', 5)} />);
    fireEvent.click(screen.getByRole('button', { name: 'skip' }));
    expect(screen.getByText('done')).toBeInTheDocument();
    expect(saved).toEqual([]);
    unmount();
    render(<Coach {...props('proposer', 'ACTIVE', 5)} />);
    fireEvent.click(screen.getByRole('link', { name: 'next' }));
    expect(saved).toEqual([{ state: 'DONE', step: 0 }]);
  });

  it('does not take the step of somebody else who used this browser', () => {
    sessionStorage.setItem('bde-tutorial', 'bob 3');
    render(<Coach {...props('proposer', 'ACTIVE')} />);
    expect(screen.getByText('go events')).toBeInTheDocument();
  });
});

describe('the code of the guide', () => {
  it('is not fetched for somebody who was never asked, away from their home page', async () => {
    nav.pathname = '/events';
    const { rerender } = render(<TutorialLoader {...props('proposer', 'NEW')} />);
    await act(async () => vi.advanceTimersByTimeAsync(50));
    expect(screen.queryByRole('region')).toBeNull();
    nav.pathname = '/dashboard';
    rerender(<TutorialLoader {...props('proposer', 'NEW')} />);
    expect(await screen.findByText('welcome')).toBeInTheDocument();
  });

  it('is there on a page that loads before the first step was written in the account', async () => {
    nav.pathname = '/events';
    sessionStorage.setItem('bde-tutorial', 'alice 1');
    render(<TutorialLoader {...props('proposer', 'NEW')} />);
    expect(await screen.findByText('go propose')).toBeInTheDocument();
  });
});
