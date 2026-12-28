'use client';

import { useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  IntraAnswers,
  IntraCopyRow,
  IntraRequestRow,
} from '@/components/events/intra-request-parts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { ExampleEvent } from '@/lib/tutorial/examples';
import { practised } from '@/lib/tutorial/signal';
import { PracticeRows } from './practice-rows';

export interface PracticeRequest {
  event: ExampleEvent;
  rows: { field: string; label: string; value: string; kind?: 'long' | 'date' }[];
}

/** The requests of the staff: the list, then one request with what to copy and the two answers. An answer opens the next request. */
export function PracticeIntra({
  requests,
  timeZone,
}: {
  requests: PracticeRequest[];
  timeZone: string;
}) {
  const t = useTranslations('events.intra');
  const [left, setLeft] = useState(requests);
  const [open, setOpen] = useState<string | null>(null);
  const shown = left.find(({ event }) => event.id === open);

  if (!shown)
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t('list.waiting')}</CardTitle>
        </CardHeader>
        <CardContent>
          <PracticeRows onOpen={(href) => setOpen(href.split('/').pop() ?? null)}>
            <ul>
              {left.map(({ event }) => (
                <IntraRequestRow
                  key={event.id}
                  href={`/events/intra/${event.id}`}
                  title={event.title}
                  status="PENDING"
                  date={event}
                  moreDates={0}
                  login={event.login}
                  requestedAt={event.proposedAt}
                  timeZone={timeZone}
                />
              ))}
            </ul>
          </PracticeRows>
        </CardContent>
      </Card>
    );

  const answer = (what: 'published' | 'refuse') => async () => {
    const others = left.filter((request) => request !== shown);
    setLeft(others.length > 0 ? others : requests);
    setOpen(others[0]?.event.id ?? null);
    practised(what);
  };
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{shown.event.title}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-3">
          <IntraAnswers onPublish={answer('published')} onRefuse={answer('refuse')} />
          <Button variant="ghost" onClick={() => setOpen(null)}>
            <ChevronLeft data-icon="inline-start" />
            {t('detail.back')}
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('detail.copyTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="flex flex-col gap-4">
            {shown.rows.map(({ field, ...row }) => (
              <IntraCopyRow key={field} {...row} />
            ))}
          </dl>
        </CardContent>
      </Card>
    </>
  );
}
