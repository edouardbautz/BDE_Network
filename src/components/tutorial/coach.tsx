'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { toast } from 'sonner';
import { pillButton } from '@/components/galets/styles';
import { Button } from '@/components/ui/button';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { phoneSide, placeCard, type Box } from '@/lib/tutorial/place';
import { recallStep, rememberStep, saveProgress } from '@/lib/tutorial/progress';
import { onPractised } from '@/lib/tutorial/signal';
import { sceneHref, TRACKS, type TrackId, type TutorialStep } from '@/lib/tutorial/tracks';
import { cn } from '@/lib/utils';

export interface CoachProps {
  who: string;
  track: TrackId;
  state: 'NEW' | 'ACTIVE';
  step: number;
  words: readonly { what: string; go: string; progress: string }[];
  /** The first thing to do for real, once it is over. */
  next: { href: string; label: string };
  labels: Record<
    | 'name'
    | 'welcome'
    | 'welcomeText'
    | 'start'
    | 'later'
    | 'kept'
    | 'find'
    | 'skip'
    | 'quit'
    | 'resume'
    | 'done'
    | 'doneText'
    | 'close',
    string
  >;
}

const LOOK_MS = 120;
/** A finger that is lifted makes its click a moment later. */
const PRESS_MS = 300;
/** A page that is on its way is not somebody who went elsewhere. */
const AWAY_MS = 1500;
const PHONE = 640;
const CARD_WIDTH = 340;

const marked = (name: string) => `[data-tour="${name}"]`;

/** The element of that name that is on screen: a menu is drawn twice, for a computer and for a phone. */
function visible(name: string): HTMLElement | null {
  return (
    [...document.querySelectorAll<HTMLElement>(marked(name))].find(
      (element) =>
        element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden',
    ) ?? null
  );
}

/** What to show now: the last element of the way once it is there, else the one to go for, else what leads to it. */
function look(step: TutorialStep): HTMLElement | null {
  for (const name of [step.through, ...step.target, step.before]) {
    const element = name && visible(name);
    if (element) return element;
  }
  return null;
}

interface Spot {
  ring: (Box & { over: boolean }) | null;
  card: { top: number; left: number } | null;
  side: 'top' | 'bottom';
}

/**
 * The guide: it circles the real element of the step, says in a sentence what it is for, and goes on when it is used. It never holds
 * anybody: no veil, no trap for the focus, and the page under it works as always.
 */
export function Coach({ who, track, state, step: drawn, words, next, labels }: CoachProps) {
  const steps = TRACKS[track];
  const router = useRouter();
  const pathname = usePathname();
  const [index, setIndex] = useState<number | null>(
    () => recallStep(who, steps.length) ?? (state === 'NEW' ? null : drawn),
  );
  const [closed, setClosed] = useState(false);
  const [away, setAway] = useState(false);
  const [spot, setSpot] = useState<Spot>({ ring: null, card: null, side: 'bottom' });
  const card = useRef<HTMLElement>(null);
  const practised = useRef(new Set<string>());
  const pressed = useRef(false);

  const step = index === null || closed ? undefined : steps[index];
  const finished = !closed && index === steps.length;
  const here = !step?.at || step.at === pathname;

  const goTo = useCallback(
    (target: number) => {
      setIndex(target);
      rememberStep(who, target);
      // the last screen is only over once it is closed: a page that loads again finds it
      if (target < steps.length) void saveProgress({ state: 'ACTIVE', step: target });
    },
    [who, steps.length],
  );

  /** On to the next step, and to its page unless the click that finished this one is already leading there. */
  const goOn = useCallback(
    (leading: boolean) => {
      if (index === null) return;
      goTo(index + 1);
      const at = steps[index + 1]?.at;
      if (!leading && at && at !== pathname) router.push(at);
    },
    [goTo, index, pathname, router, steps],
  );

  const leave = (saved: 'LATER' | 'DONE') => {
    setClosed(true);
    rememberStep(who, null);
    void saveProgress({ state: saved, step: saved === 'DONE' ? 0 : (index ?? 0) });
    if (saved === 'LATER') toast(labels.kept);
  };

  // The step is done: by a click on its element, by something that shows up, or by what a training page says.
  useEffect(() => {
    if (!step || !here) return;
    const { done } = step;
    if (typeof done === 'object' && 'practice' in done) {
      const heard = (what: string) => {
        practised.current.add(what);
        if (what === done.practice) goOn(false);
      };
      // answered before it was asked (a refusal first, then the approval)
      if (practised.current.has(done.practice)) {
        const soon = window.setTimeout(() => goOn(false));
        return () => window.clearTimeout(soon);
      }
      return onPractised(heard);
    }
    if (done !== 'click') return;
    const names = step.through ? [step.through] : step.target;
    const onClick = (event: MouseEvent) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || !(event.target instanceof Element))
        return;
      if (!event.target.closest(names.map(marked).join(','))) return;
      if (step.opens) {
        // before the link sees it: the training page takes the place of the real one
        event.preventDefault();
        router.push(sceneHref(step.opens));
      }
      goOn(true);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [step, here, goOn, router]);

  // A button that moves between the press and the release gets no click from the browser: the card stays where it is meanwhile.
  useEffect(() => {
    let timer: number | undefined;
    const press = (event: PointerEvent) => {
      window.clearTimeout(timer);
      pressed.current = event.target instanceof Node && !!card.current?.contains(event.target);
    };
    const release = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => (pressed.current = false), PRESS_MS);
    };
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
    };
  }, []);

  // Where the element is: looked at a few times a second, since a page moves under it (a menu, a picture that arrives, a scroll).
  useEffect(() => {
    if (!step || !here) return;
    let shown = false;
    let last = '';
    let over = false;
    const watch = () => {
      if (over || pressed.current) return;
      const { done } = step;
      if (typeof done === 'object' && 'appears' in done && visible(done.appears)) {
        over = true;
        goOn(false);
        return;
      }
      const element = look(step);
      const phone = window.innerWidth < PHONE;
      const height = window.innerHeight;
      let rect = element?.getBoundingClientRect();
      if (element && rect && !shown) {
        shown = true;
        if (rect.top < 70 || rect.bottom > height - 90) {
          element.scrollIntoView({ block: 'center' });
          rect = element.getBoundingClientRect();
        }
      }
      const ring = rect
        ? {
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
            over: element?.dataset.tour === step.through,
          }
        : null;
      const found: Spot = {
        ring,
        card: phone
          ? null
          : placeCard(
              ring,
              { width: CARD_WIDTH, height: card.current?.offsetHeight ?? 200 },
              // (without the room kept for the scroll bar)
              { width: document.body.getBoundingClientRect().right, height },
            ),
        side: phoneSide(ring, height),
      };
      const written = JSON.stringify(found);
      if (written === last) return;
      last = written;
      setSpot(found);
    };
    const first = requestAnimationFrame(watch);
    const timer = window.setInterval(watch, LOOK_MS);
    window.addEventListener('scroll', watch, { passive: true, capture: true });
    window.addEventListener('resize', watch);
    return () => {
      cancelAnimationFrame(first);
      window.clearInterval(timer);
      window.removeEventListener('scroll', watch, { capture: true });
      window.removeEventListener('resize', watch);
    };
  }, [step, here, goOn]);

  // Somebody who goes elsewhere is not followed: a button brings them back.
  useEffect(() => {
    if (here) return;
    const timer = window.setTimeout(() => setAway(true), AWAY_MS);
    return () => {
      window.clearTimeout(timer);
      setAway(false);
    };
  }, [here]);

  // The button that was pressed is gone: the keyboard goes on from the card.
  const focusCard = () => requestAnimationFrame(() => card.current?.focus());
  useEffect(() => {
    if (finished) focusCard();
  }, [finished]);

  if (closed) return null;

  if (index === null) {
    if (pathname !== '/dashboard') return null;
    return (
      <Middle label={labels.name}>
        <h2 className="text-title-2">{labels.welcome}</h2>
        <p className="text-body text-muted-foreground">{labels.welcomeText}</p>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <Button variant="secondary" size="lg" onClick={() => leave('LATER')}>
            {labels.later}
          </Button>
          <Button
            size="lg"
            onClick={() => {
              goTo(0);
              focusCard();
            }}
          >
            {labels.start}
          </Button>
        </div>
      </Middle>
    );
  }

  if (finished) {
    return (
      <Middle label={labels.name} ref={card}>
        <span
          aria-hidden="true"
          className="bg-success-soft text-success flex size-14 items-center justify-center rounded-pill"
        >
          <Check className="size-7" />
        </span>
        <h2 className="text-title-2">{labels.done}</h2>
        <p className="text-body text-muted-foreground">{labels.doneText}</p>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <Button variant="secondary" size="lg" onClick={() => leave('DONE')}>
            {labels.close}
          </Button>
          <Link href={next.href} className={pillButton()} onClick={() => leave('DONE')}>
            {next.label}
          </Link>
        </div>
      </Middle>
    );
  }

  const text = words[index];
  if (!step || !text) return null;

  if (!here) {
    if (!away) return null;
    return (
      <section
        aria-label={labels.name}
        className="fixed end-4 bottom-[calc(var(--tabbar-height)+var(--tabbar-gap)+16px)] z-40 sm:bottom-5"
      >
        <Link
          href={step.at ?? '/dashboard'}
          className={cn(pillButton({ variant: 'secondary' }), 'bg-surface elev-3')}
        >
          {labels.resume} · {index + 1}/{steps.length}
        </Link>
      </section>
    );
  }

  return (
    <>
      {spot.ring && (
        <div
          aria-hidden="true"
          data-tutorial-ring=""
          className={cn(
            'border-accent-ink ring-accent-soft pointer-events-none fixed rounded-lg border-3 ring-6',
            'transition-[top,left,width,height] duration-(--dur-base) motion-reduce:transition-none',
            spot.ring.over ? 'z-[60]' : 'z-40',
          )}
          style={{
            top: spot.ring.top - 5,
            left: spot.ring.left - 5,
            width: spot.ring.width + 10,
            height: spot.ring.height + 10,
          }}
        />
      )}
      <section
        ref={card}
        tabIndex={-1}
        aria-label={labels.name}
        style={spot.card ?? undefined}
        className={cn(
          'bg-surface elev-3 fixed z-40 rounded-xl p-4.5',
          'max-sm:inset-x-3 sm:w-85',
          spot.side === 'top'
            ? 'max-sm:top-3'
            : 'max-sm:bottom-[calc(var(--tabbar-height)+var(--tabbar-gap)+16px)]',
          !spot.card && 'sm:end-5 sm:bottom-5',
        )}
      >
        <div aria-hidden="true" className="flex gap-1">
          {steps.map(({ key }, position) => (
            <span
              key={key}
              className={cn(
                'h-1.25 flex-1 rounded-pill',
                position <= index ? 'bg-accent-ink' : 'bg-surface-3',
              )}
            />
          ))}
        </div>
        <div aria-live="polite" className="mt-2 flex flex-col gap-1">
          <p className="text-small text-muted-foreground">{text.progress}</p>
          <p className="text-body">{text.what}</p>
          <p className="text-title-3">{text.go}</p>
        </div>
        <button
          type="button"
          className="text-small text-accent-ink sr-only rounded-xs font-bold focus-visible:not-sr-only"
          onClick={() => {
            const element = look(step);
            (element?.matches('a, button')
              ? element
              : element?.querySelector<HTMLElement>('a, button')
            )?.focus();
          }}
        >
          {labels.find}
        </button>
        <div className="-mx-2 mt-2 -mb-1 flex justify-between gap-2">
          <Button variant="ghost" size="lg" className="px-2" onClick={() => leave('LATER')}>
            {labels.quit}
          </Button>
          <Button variant="ghost" size="lg" className="px-2" onClick={() => goOn(false)}>
            {labels.skip}
          </Button>
        </div>
      </section>
    </>
  );
}

function Middle({
  label,
  children,
  ref,
}: {
  label: string;
  children: React.ReactNode;
  ref?: React.Ref<HTMLElement>;
}) {
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label={label}
      className="bg-surface elev-3 fixed top-1/2 left-1/2 z-40 flex w-[min(420px,calc(100%-24px))] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2.5 rounded-2xl p-7 text-center"
    >
      {children}
    </section>
  );
}
