'use client';

import { createContext, Fragment, useContext, type ReactNode } from 'react';
import type { EditableText } from '@/lib/notifications/templates/edit';
import { splitSlots } from '@/lib/notifications/templates/slots';

/** What the page puts in the picture where a text can be changed (`templates/slots.ts`). Nothing, in a picture that is only looked at. */
const SlotContext = createContext<((field: EditableText) => ReactNode) | null>(null);

export const SlotProvider = SlotContext.Provider;

function Slot({ field }: { field: EditableText }) {
  return <>{useContext(SlotContext)?.(field)}</>;
}

/** A text of the picture: as it is, or with the texts that can be changed in place of their marks. */
export function slotted(text: string): ReactNode {
  const pieces = splitSlots(text);
  if (pieces.every((piece) => 'text' in piece)) return text;
  return pieces.map((piece, index) => (
    <Fragment key={index}>{'text' in piece ? piece.text : <Slot field={piece.field} />}</Fragment>
  ));
}
