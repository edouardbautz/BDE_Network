'use client';

import { useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { acknowledgeConversion } from '@/app/[locale]/(app)/notifications/actions';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { ConversionReport } from '@/lib/notifications/templates/convert';
import type { TemplateType } from '@/lib/notifications/templates/types';

/** What became of the templates written before the BDE had a style, said once: until somebody says they have read it. */
export function ConversionNotice({ report }: { report: ConversionReport }) {
  const t = useTranslations('templates.conversion');
  const tTypes = useTranslations('templates');
  const format = useFormatter();
  const [read, setRead] = useState(false);
  const [open, setOpen] = useState(false);
  if (read) return null;

  const list = (types: readonly TemplateType[]) =>
    format.list(
      types.map((type) => tTypes(`types.${type}.name`)),
      { type: 'conjunction' },
    );
  const styled = Object.keys(report.style) as Array<keyof ConversionReport['style']>;

  return (
    <section
      aria-labelledby="conversion-title"
      className="bg-success-soft text-ink flex flex-wrap items-center justify-between gap-3 rounded-xl p-4"
    >
      <div className="min-w-0 flex-1 basis-60">
        <h2 id="conversion-title" className="text-title-3">
          {t('title')}
        </h2>
        <p className="text-body">
          {styled.length > 0 && `${t('style', { count: report.styleTypes })} `}
          {t('same')}
          {report.own.length > 0 && ` ${t('own', { count: report.own.length })}`}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
          {t('detail')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            setRead(true);
            // not worth an error on the screen: it comes back at the next visit
            void acknowledgeConversion().catch(() => undefined);
          }}
        >
          {t('read')}
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent closeLabel={t('close')}>
          <DialogHeader>
            <DialogTitle>{t('detailTitle')}</DialogTitle>
            <DialogDescription>{t('same')}</DialogDescription>
          </DialogHeader>
          <dl className="flex flex-col gap-3">
            {[
              styled.length > 0 && {
                title: t('becameStyle', { count: report.styleTypes }),
                text: format.list(
                  styled.map((key) => t(`parts.${key}`)),
                  { type: 'conjunction' },
                ),
              },
              report.merged.length > 0 && { title: t('merged'), text: list(report.merged) },
              report.own.length > 0 && {
                title: t('keptOwn'),
                text: report.own
                  .map(
                    ({ type, channel }) =>
                      `${tTypes(`types.${type}.name`)} (${tTypes(`channels.${channel}`)})`,
                  )
                  .join(', '),
              },
              report.kept.length > 0 && { title: t('kept'), text: list(report.kept) },
            ]
              .filter((entry) => entry !== false)
              .map(({ title, text }) => (
                <div key={title} className="bg-surface-2 rounded-lg p-3">
                  <dt className="text-body-strong">{title}</dt>
                  <dd className="text-muted-foreground text-body">{text}</dd>
                </div>
              ))}
          </dl>
          <p className="text-muted-foreground text-small">{t('history')}</p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t('close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
