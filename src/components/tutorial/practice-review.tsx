'use client';

import { useState } from 'react';
import { ProposalRow } from '@/components/events/proposal-row';
import { Card, CardContent } from '@/components/ui/card';
import type { CategoryView } from '@/lib/events/categories';
import type { ExampleEvent } from '@/lib/tutorial/examples';
import { practised } from '@/lib/tutorial/signal';
import { PracticeRows } from './practice-rows';

/** Two proposals to answer. The answers stay in this page, in either order, and there is always one left to answer. */
export function PracticeReview({
  events,
  category,
  timeZone,
}: {
  events: ExampleEvent[];
  category: CategoryView;
  timeZone: string;
}) {
  const [left, setLeft] = useState(events);
  const answer = (id: string, what: 'approve' | 'refuse') => async () => {
    const others = left.filter((event) => event.id !== id);
    setLeft(others.length > 0 ? others : events);
    practised(what);
  };
  return (
    <Card>
      <CardContent>
        <PracticeRows>
          <ul>
            {left.map((event) => (
              <ProposalRow
                key={event.id}
                href={`/events/${event.id}`}
                title={event.title}
                category={category}
                date={event}
                repeats={null}
                author={event.author}
                proposedAt={event.proposedAt}
                timeZone={timeZone}
                notice={null}
                onApprove={answer(event.id, 'approve')}
                onRefuse={answer(event.id, 'refuse')}
              />
            ))}
          </ul>
        </PracticeRows>
      </CardContent>
    </Card>
  );
}
