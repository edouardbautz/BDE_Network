'use client';

import { useState, type KeyboardEvent } from 'react';
import { useOnDemand, type OnDemand } from './on-demand';

/** What a menu fetched after the page is told of the button that stood in its place. */
export interface MenuStart {
  /** Somebody asked for it before it was there: it opens as soon as it is. */
  defaultOpen: boolean;
  /** The button had the focus: the menu's own button takes it. */
  autoFocus: boolean;
}

/**
 * A menu that is fetched after the page: until it is there, `standIn` makes an ordinary button of the one that will open it. It is not replaced
 * while it is being pressed, since a press that ends on another button is no click.
 */
export function useMenuOnDemand<P extends MenuStart>(part: OnDemand<P>) {
  const [wanted, setWanted] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [focused, setFocused] = useState(false);
  const { Loaded } = useOnDemand(part, wanted);

  /** A pointer over the button, or the focus on it, is somebody going for it. */
  const go = () => void part.fetch().catch(() => undefined);
  const release = () => setPressed(false);
  return {
    Menu: pressed ? null : Loaded,
    start: { defaultOpen: wanted, autoFocus: focused } satisfies MenuStart,
    standIn: {
      type: 'button' as const,
      'aria-haspopup': 'menu' as const,
      'aria-expanded': false,
      onPointerEnter: go,
      onPointerDown: () => setPressed(true),
      onPointerCancel: release,
      onPointerLeave: release,
      onFocus: () => {
        setFocused(true);
        go();
      },
      onBlur: () => setFocused(false),
      onClick: () => {
        setPressed(false);
        setWanted(true);
      },
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault(); // the page does not scroll: the arrows open a menu
        setWanted(true);
      },
    },
  };
}
