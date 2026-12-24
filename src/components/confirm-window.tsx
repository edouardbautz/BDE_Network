'use client';

import { useEffect, useId, useRef, useState, useTransition, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { Textarea } from '@/components/events/field-styles';
import { Spinner } from '@/components/galets/spinner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { isActionTarget } from '@/lib/action-target';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { ConfirmContent } from './confirm-dialog';

/** The window of `ConfirmDialog`, fetched after the page: what it asks, and what happens while the action runs. */
export function ConfirmWindow({
  title,
  description,
  confirmLabel,
  onConfirm,
  choices,
  field,
  tone = 'destructive',
  open: asked,
  setOpen,
  startsOpen,
  onCancel,
  returnFocusRef,
}: ConfirmContent & {
  open: boolean;
  setOpen: (open: boolean) => void;
  startsOpen: boolean;
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const t = useTranslations('confirmDialog');
  // Drawn closed first, then opened: a window that arrives open does not come in the way the others do.
  const [drawn, setDrawn] = useState(startsOpen);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const open = asked && drawn;
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [choice, setChoice] = useState(choices?.[0]?.value ?? '');
  const [text, setText] = useState('');
  const fieldId = useId();
  const [isPendingNow, startTransition] = useTransition();
  // The action answered with an address to load: busy until the browser replaces the page.
  const [leaving, setLeaving] = useState(false);
  const isPending = isPendingNow || leaving;
  const firstChoice = choices?.[0]?.value ?? '';

  // Each time the dialog opens, by its button or by its parent, the narrowest choice is the selected one. (Done while
  // rendering, the way React asks for a state that follows another: an effect would draw the old choice first.)
  const resetKey = open ? firstChoice : null;
  const [seenKey, setSeenKey] = useState(resetKey);
  if (seenKey !== resetKey) {
    setSeenKey(resetKey);
    if (open) {
      setChoice(firstChoice);
      setText('');
    }
  }

  const handleOpenChange = (next: boolean) => {
    if (isPending) return; // the request is on its way: nothing to cancel any more
    if (!next) onCancel?.();
    setOpen(next);
  };

  const missingText = !!field?.required && text.trim() === '';

  const confirm = () => {
    if (isPending || leaving || missingText) return;
    startTransition(async () => {
      try {
        const answer = await onConfirm(choice, text);
        if (isActionTarget(answer)) {
          // The action stays on the page it was asked on, and says where to look next: load it (see
          // lib/action-target.ts). The dialog stays busy until the page is replaced.
          setLeaving(true);
          window.location.assign(answer.href);
          return;
        }
      } catch (error) {
        setOpen(false);
        throw error;
      }
      setOpen(false);
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent initialFocus={cancelRef} finalFocus={returnFocusRef} closeLabel={t('close')}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {choices && choices.length > 0 && (
          <fieldset className="flex flex-col gap-2" disabled={isPending}>
            <legend className="sr-only">{title}</legend>
            {choices.map((option) => (
              <label
                key={option.value}
                className="bg-surface-2 has-checked:bg-accent-soft text-body flex cursor-pointer items-start gap-3 rounded-lg p-3.5 transition-colors duration-(--dur-fast)"
              >
                <input
                  type="radio"
                  name="confirm-choice"
                  value={option.value}
                  checked={choice === option.value}
                  onChange={() => setChoice(option.value)}
                  className="mt-0.5"
                />
                <span className="flex flex-col gap-0.5">
                  <span className="text-body-strong">{option.label}</span>
                  {option.hint && (
                    <span className="text-small text-muted-foreground">{option.hint}</span>
                  )}
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {field && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={fieldId}>{field.label}</Label>
            {field.hint && <p className="text-small text-muted-foreground">{field.hint}</p>}
            <Textarea
              id={fieldId}
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={field.maxLength}
              required={field.required}
              disabled={isPending}
              rows={4}
            />
          </div>
        )}
        <DialogFooter>
          <DialogClose render={<Button ref={cancelRef} variant="secondary" disabled={isPending} />}>
            {t('cancel')}
          </DialogClose>
          <Button
            variant={tone === 'destructive' ? 'confirm' : 'default'}
            onClick={confirm}
            disabled={isPending || missingText}
            focusableWhenDisabled
            aria-busy={isPending || undefined}
          >
            {isPending && <Spinner />}
            {confirmLabel}
            {isPending && <span className="sr-only"> — {t('working')}</span>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
