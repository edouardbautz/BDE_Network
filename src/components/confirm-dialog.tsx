'use client';

import { useRef, useState, type ComponentProps, type ReactNode, type RefObject } from 'react';
import { onDemand, useOnDemand } from '@/components/on-demand/on-demand';
import { Button } from '@/components/ui/button';

type ButtonProps = ComponentProps<typeof Button>;

/** One of the ways the action can apply (for a series of events: this date only, or this date and the following). */
export interface ConfirmChoice {
  value: string;
  label: string;
  /** What this choice does, in one short sentence under the label. */
  hint?: ReactNode;
}

/** A text the person writes before confirming (the reason of a refusal). */
export interface ConfirmField {
  label: string;
  /** What to write, in one short sentence under the label. */
  hint?: ReactNode;
  maxLength: number;
  /** The confirm button stays disabled until something other than spaces is written. */
  required?: boolean;
}

/** What the window asks and does. */
export interface ConfirmContent {
  /** A short question or statement: "Retirer ce membre ?". */
  title: string;
  /** One sentence on what happens, and what cannot be undone. */
  description: ReactNode;
  /** The action button: a verb ("Retirer", "Supprimer définitivement"), never "OK". */
  confirmLabel: string;
  /** Runs when the person confirms. The dialog stays open, with the button busy, until it
   * settles (including the navigation of a server action that redirects). `text` is what was written in the
   * `field` (an empty string when there is none). */
  onConfirm: (choice: string, text: string) => unknown | Promise<unknown>;
  /** Asks for a text between the sentence and the buttons, empty each time the dialog opens. */
  field?: ConfirmField;
  /** Asks which way the action applies, with radio buttons between the sentence and the buttons. The first one is
   * selected each time the dialog opens, so the narrowest choice is the default; `onConfirm` receives its value
   * (an empty string when there are no choices). */
  choices?: readonly ConfirmChoice[];
  /** `destructive` (default) for what cannot be undone; `default` for a change that can. */
  tone?: 'destructive' | 'default';
  /** Called when the dialog is dismissed without confirming (Cancel, Escape, a click outside). */
  onCancel?: () => void;
}

interface ConfirmDialogProps extends ConfirmContent {
  /** The content of the button that opens the dialog. Omit it to control the dialog yourself. */
  children?: ReactNode;
  triggerVariant?: ButtonProps['variant'];
  triggerSize?: ButtonProps['size'];
  triggerClassName?: string;
  triggerLabel?: string;
  /** The mark of the button for the tutorial (`data-tour`, see lib/tutorial/tracks.ts). */
  triggerTour?: string;

  /** Controlled mode (a menu, a select: there is no button to click). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Where focus goes back on close when there is no trigger button (controlled mode). */
  returnFocusRef?: RefObject<HTMLElement | null>;
}

export const confirmWindow = onDemand(() =>
  import('./confirm-window').then((module) => module.ConfirmWindow),
);

/**
 * The one confirmation for every destructive or irreversible action (docs/design.md,
 * "Confirmations"): a dialog centered over the page, so the question is never out of view.
 * Focus starts on Cancel, is trapped inside, and returns to where it was on close; Escape and a
 * click outside cancel; while the action runs the confirm button is busy and cannot be pressed
 * twice, and the dialog cannot be dismissed (the request is on its way).
 *
 * This file is what a page loads first: the button. The window is fetched after the page (`confirm-window.tsx`).
 */
export function ConfirmDialog({
  children,
  triggerVariant = 'destructive',
  triggerSize = 'sm',
  triggerClassName,
  triggerLabel,
  triggerTour,
  open: controlledOpen,
  onOpenChange,
  returnFocusRef,
  ...content
}: ConfirmDialogProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const hasTrigger = children !== undefined;
  // The window exists once somebody goes for its button (a pointer over it, the focus on it) or opens it: a list of members has hundreds.
  const [near, setNear] = useState(false);
  if (open && !near) setNear(true); // and stays, closed, once it was opened
  // Written open by its page, it is there at once; opened by somebody, it comes in.
  const [startsOpen] = useState(open);
  const { Loaded } = useOnDemand(confirmWindow, open, near);

  const go = () => {
    setNear(true);
    void confirmWindow.fetch().catch(() => undefined);
  };

  const setOpen = (next: boolean) => {
    setLocalOpen(next);
    onOpenChange?.(next);
  };

  return (
    <>
      {hasTrigger && (
        <Button
          ref={triggerRef}
          type="button"
          variant={triggerVariant}
          size={triggerSize}
          className={triggerClassName}
          aria-label={triggerLabel}
          data-tour={triggerTour}
          aria-haspopup="dialog"
          aria-expanded={open}
          onPointerEnter={go}
          onFocus={go}
          onClick={() => setOpen(true)}
        >
          {children}
        </Button>
      )}
      {Loaded && (
        <Loaded
          {...content}
          open={open}
          setOpen={setOpen}
          startsOpen={startsOpen}
          returnFocusRef={returnFocusRef ?? (hasTrigger ? triggerRef : undefined)}
        />
      )}
    </>
  );
}
