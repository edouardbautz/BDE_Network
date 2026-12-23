'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { renderSegments } from '@/lib/notifications/templates/text';
import { fromDisplay, type VariableNames } from '@/lib/notifications/templates/variable-names';
import { cn } from '@/lib/utils';

export interface Information {
  id: string;
  /** What the pill says ("Place"). */
  label: string;
  /** What it stands for in the example. */
  sample: string;
}

const VARIABLE = /\{([a-z][a-z0-9_]*)\}/g;
const PILL =
  'bg-accent-soft text-accent-ink mx-0.5 inline-block rounded-pill px-2 align-baseline font-medium select-all';

function pill(information: Information): HTMLSpanElement {
  const element = document.createElement('span');
  element.setAttribute('contenteditable', 'false');
  element.dataset.variable = information.id;
  element.className = PILL;
  element.textContent = information.label;
  return element;
}

/** A character that takes no room: Firefox writes nothing where the cursor has no text to stand in, next to a pill. Never stored. */
const FOOTHOLD = String.fromCharCode(0x200b);
const foothold = () => document.createTextNode(FOOTHOLD);

/** The stored text as what is edited: words, and a pill for each piece of information. */
function nodesOf(text: string, informations: readonly Information[]): Node[] {
  const nodes: Node[] = [];
  let last = 0;
  for (const match of text.matchAll(VARIABLE)) {
    const information = informations.find((one) => one.id === match[1]);
    // a doubled brace is a brace; what is not one of the pieces of information stays as it was typed
    if (!information || text[match.index - 1] === '{') continue;
    nodes.push(
      match.index > last ? document.createTextNode(text.slice(last, match.index)) : foothold(),
      pill(information),
    );
    last = match.index + match[0].length;
  }
  nodes.push(last < text.length ? document.createTextNode(text.slice(last)) : foothold());
  return nodes;
}

/** What is edited as the stored text. */
export function textOfNode(node: Node, names: VariableNames): string {
  let text = '';
  for (const child of node.childNodes) {
    if (child instanceof HTMLElement && child.dataset.variable) {
      text += `{${child.dataset.variable}}`;
    } else if (child instanceof HTMLElement) text += textOfNode(child, names);
    else text += fromDisplay(child.textContent ?? '', names);
  }
  // a browser writes a space at the end of a line as a space that does not break
  return text.replaceAll(String.fromCharCode(160), ' ').replaceAll(FOOTHOLD, '');
}

/**
 * A text of the picture of a notification, changed where it is: it shows what the example says, a click (or Enter) makes it a field in which
 * the pieces of information are pills, with the ones that can be added under it. Escape, Enter or a click elsewhere ends it.
 */
export function EditableText({
  name,
  value,
  placeholder,
  informations,
  names,
  problem,
  className,
  onChange,
}: {
  /** What this text is ("the title"). */
  name: string;
  value: string;
  /** What is shown when there is no text. */
  placeholder?: string;
  informations: readonly Information[];
  names: VariableNames;
  problem?: string | null;
  className?: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations('templates.edit');
  const [editing, setEditing] = useState(false);
  const wrapper = useRef<HTMLSpanElement>(null);
  const field = useRef<HTMLSpanElement | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const caret = useRef<Range | null>(null);
  const giveBack = useRef(false);

  // The field is written once, when it opens: from then on it is the person's, and React never draws over what is being typed.
  const open = useCallback(
    (element: HTMLSpanElement | null) => {
      field.current = element;
      if (!element || element.dataset.ready) return;
      element.dataset.ready = 'true';
      element.replaceChildren(...nodesOf(value, informations));
      element.focus();
      const end = document.createRange();
      end.selectNodeContents(element.lastChild ?? element);
      end.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(end);
      caret.current = end;
    },
    [value, informations],
  );

  useEffect(() => {
    if (!editing && giveBack.current) {
      giveBack.current = false;
      button.current?.focus();
    }
  }, [editing]);

  const written = () => field.current && onChange(textOfNode(field.current, names));

  const remember = () => {
    const selection = window.getSelection();
    if (selection?.rangeCount && field.current?.contains(selection.anchorNode)) {
      caret.current = selection.getRangeAt(0).cloneRange();
    }
  };

  const insert = (node: Node) => {
    const element = field.current;
    if (!element) return;
    let range = caret.current;
    if (!range || !element.contains(range.commonAncestorContainer)) {
      range = document.createRange();
      range.selectNodeContents(element);
      range.collapse(false);
    }
    range.deleteContents();
    const after = foothold();
    range.insertNode(after);
    range.insertNode(node);
    range.setStart(after, after.length);
    range.collapse(true);
    element.focus();
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    caret.current = range.cloneRange();
    written();
  };

  const finish = (focus: boolean) => {
    giveBack.current = focus;
    setEditing(false);
  };

  if (!editing) {
    const samples = Object.fromEntries(informations.map((one) => [one.id, one.sample]));
    const shown = renderSegments(value, samples);
    return (
      <span
        className={cn('inline-flex max-w-full flex-col items-start gap-1 align-middle', className)}
      >
        <button
          ref={button}
          type="button"
          onClick={() => setEditing(true)}
          className="hover:bg-surface-2 border-muted-foreground min-h-8 max-w-full cursor-text rounded-md border border-dashed px-1.5 text-start"
        >
          <span className="sr-only">{t('change', { name })} </span>
          {value.trim() === '' ? (
            <span className="text-muted-foreground italic">{placeholder}</span>
          ) : (
            shown.map((segment, index) => (
              <span
                key={index}
                className={cn(segment.bold && 'font-bold', segment.italic && 'italic')}
              >
                {segment.text}
              </span>
            ))
          )}
        </button>
        {problem && (
          <span role="alert" className="text-destructive text-body">
            {problem}
          </span>
        )}
      </span>
    );
  }

  return (
    <span
      ref={wrapper}
      className={cn('relative flex w-full flex-col gap-2', className)}
      onBlur={(event) => {
        if (!wrapper.current?.contains(event.relatedTarget)) finish(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        finish(true);
      }}
    >
      <span
        ref={open}
        role="textbox"
        aria-label={name}
        aria-invalid={problem ? true : undefined}
        tabIndex={0}
        contentEditable
        suppressContentEditableWarning
        spellCheck
        className="bg-surface text-ink min-h-8 rounded-md px-1.5 py-0.5 whitespace-pre-wrap"
        onInput={() => {
          remember();
          written();
        }}
        onKeyUp={remember}
        onMouseUp={remember}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          finish(true);
        }}
        onPaste={(event) => {
          event.preventDefault();
          remember();
          const text = event.clipboardData.getData('text/plain').replace(/\s+/g, ' ');
          if (text) insert(document.createTextNode(text));
        }}
        onDrop={(event) => event.preventDefault()}
      />
      {problem && (
        <span role="alert" className="text-destructive text-body">
          {problem}
        </span>
      )}
      <span
        role="group"
        aria-label={t('insert')}
        className="bg-surface elev-2 text-ink flex flex-col gap-2 rounded-lg p-3"
      >
        <span className="text-muted-foreground text-small">{t('insert')}</span>
        <span className="flex flex-wrap gap-1.5">
          {informations.map((information) => (
            <button
              key={information.id}
              type="button"
              // the cursor stays in the text
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => insert(pill(information))}
              className="bg-accent-soft text-accent-ink text-small min-h-9 rounded-pill px-3 font-medium max-sm:min-h-11"
            >
              {information.label}
            </button>
          ))}
        </span>
      </span>
    </span>
  );
}
