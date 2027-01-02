'use client';

import { useState, type ComponentProps } from 'react';
import { CircleCheck } from 'lucide-react';
import { EventForm } from '@/components/events/event-form';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { practised } from '@/lib/tutorial/signal';

type FormProps = ComponentProps<typeof EventForm>;

/** The real form of a new event, whose button sends nothing. */
export function PracticeEvent({
  done,
  ...form
}: Omit<FormProps, 'action' | 'view' | 'isEditing' | 'template'> & { done: string }) {
  const [sent, setSent] = useState(false);
  if (sent)
    return (
      <Alert variant="success">
        <CircleCheck />
        <AlertDescription>{done}</AlertDescription>
      </Alert>
    );
  return (
    <EventForm
      {...form}
      template={null}
      isEditing={false}
      view={{ showAll: false, save: async () => undefined }}
      action={async () => {
        setSent(true);
        practised('event');
        return {};
      }}
    />
  );
}
