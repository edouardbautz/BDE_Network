'use client';

import type { CSSProperties } from 'react';
import type { EmailModel } from '@/lib/notifications/email-layout';
import { useTranslations } from 'next-intl';
import { slotted } from './slots';

/**
 * An e-mail as a picture whose texts can be changed. The real e-mail is shown in a frame that lets nothing be clicked; this one is drawn from the
 * very model the e-mail is written from (`drawEmail`), in the same order.
 */
export function MailPicture({ model, subject }: { model: EmailModel; subject?: string }) {
  const t = useTranslations('templates.edit');
  return (
    <div className="bg-surface-2 rounded-lg p-3" data-testid="preview-email">
      <div
        className="bg-surface flex flex-col gap-3 rounded-lg border-t-4 p-4 sm:p-5"
        style={{ borderTopColor: model.accent } as CSSProperties}
      >
        {subject && (
          <p className="text-muted-foreground text-small border-line border-b pb-3">
            {t('subject')} <span className="text-ink font-semibold">{subject}</span>
          </p>
        )}
        <p className="text-body-strong">{model.brand.name}</p>
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-small uppercase">{model.eyebrow}</p>
          <div className="text-title-2">{slotted(model.heading)}</div>
        </div>
        {model.paragraphs?.map((paragraph, index) => (
          <div key={index} className="text-body">
            {paragraph.map((segment, i) => (
              <span
                key={i}
                className={`${segment.bold ? 'font-bold' : ''} ${segment.italic ? 'italic' : ''}`}
              >
                {slotted(segment.text)}
              </span>
            ))}
          </div>
        ))}
        {model.lead && <p className="text-body whitespace-pre-wrap">{model.lead}</p>}
        {model.fields.length > 0 && (
          <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
            {model.fields.map((field, index) => (
              <div key={index} className="contents">
                <dt className="text-muted-foreground text-body">{field.label}</dt>
                <dd className="text-body-strong break-words whitespace-pre-wrap">{field.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {model.action && (
          <span className="bg-accent-fill text-accent-on text-body-strong w-fit rounded-pill px-5 py-2.5">
            {model.action.label}
          </span>
        )}
        {model.note && <p className="text-muted-foreground text-small">{model.note}</p>}
        <div className="border-line text-muted-foreground text-small border-t pt-3">
          {slotted(model.footer)}
        </div>
      </div>
    </div>
  );
}
