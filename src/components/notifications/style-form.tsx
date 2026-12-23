'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { isOneEmoji } from '@/lib/notifications/templates/one-emoji';
import type { NotificationStyle } from '@/lib/notifications/templates/style';

type Style = NotificationStyle;

const isHex = (color: string | undefined) => color?.startsWith('#') === true;
const isOwnEmoji = (emoji: string | undefined) =>
  emoji !== undefined && emoji !== 'each' && emoji !== 'none';

/** One of a few choices, as a card. The radio button is there for the keyboard and the screen reader; the card is what is seen. */
function Choice({
  name,
  checked,
  onSelect,
  title,
  hint,
}: {
  name: string;
  checked: boolean;
  onSelect: () => void;
  title: ReactNode;
  hint?: string;
}) {
  return (
    <label className="bg-surface-2 has-checked:bg-accent-soft has-checked:border-accent-ink has-focus-visible:ring-accent-ink flex min-h-12 cursor-pointer flex-col justify-center rounded-lg border-2 border-transparent px-4 py-2.5 transition-colors has-focus-visible:ring-2">
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="sr-only" />
      <span className="text-body-strong flex items-center gap-2">{title}</span>
      {hint && <span className="text-muted-foreground text-small">{hint}</span>}
    </label>
  );
}

const Dot = ({ color }: { color: string }) => (
  <span aria-hidden="true" className="size-3.5 rounded-pill" style={{ backgroundColor: color }} />
);

/** The style of the BDE: a few choices, for every notification on every channel. */
export function StyleForm({
  style,
  accent,
  onChange,
}: {
  style: Style;
  accent: string;
  onChange: (style: Style) => void;
}) {
  const t = useTranslations('templates.home.style');
  const set = (patch: Partial<Style>) => onChange({ ...style, ...patch });
  const own = isOwnEmoji(style.emoji);
  const badEmoji = own && !isOneEmoji(style.emoji!);
  const group = 'grid gap-2.5 sm:grid-cols-3';
  const legend = 'text-body-strong mb-2';

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <fieldset className="min-w-0">
        <legend className={legend}>{t('tone')}</legend>
        <div className={group}>
          {(['sober', 'detailed', 'fun'] as const).map((tone) => (
            <Choice
              key={tone}
              name="tone"
              checked={(style.tone ?? 'detailed') === tone}
              onSelect={() => set({ tone })}
              title={t(`tones.${tone}`)}
              hint={t(`toneHints.${tone}`)}
            />
          ))}
        </div>
      </fieldset>

      <fieldset className="min-w-0">
        <legend className={legend}>{t('color')}</legend>
        <div className={group}>
          <Choice
            name="color"
            checked={style.color === 'bde'}
            onSelect={() => set({ color: 'bde' })}
            title={
              <>
                <Dot color={accent} />
                {t('colorBde')}
              </>
            }
          />
          <Choice
            name="color"
            checked={(style.color ?? 'category') === 'category'}
            onSelect={() => set({ color: 'category' })}
            title={t('colorCategory')}
          />
          <Choice
            name="color"
            checked={isHex(style.color)}
            onSelect={() => set({ color: isHex(style.color) ? style.color : accent.toLowerCase() })}
            title={
              <>
                {isHex(style.color) && <Dot color={style.color!} />}
                {t('colorOther')}
              </>
            }
          />
        </div>
        {isHex(style.color) && (
          <input
            type="color"
            value={style.color}
            aria-label={t('colorPick')}
            className="mt-2.5 h-11 w-16 cursor-pointer rounded-md"
            onChange={(event) => set({ color: event.target.value })}
          />
        )}
      </fieldset>

      <fieldset className="min-w-0">
        <legend className={legend}>{t('emoji')}</legend>
        <div className={group}>
          <Choice
            name="emoji"
            checked={(style.emoji ?? 'each') === 'each'}
            onSelect={() => set({ emoji: 'each' })}
            title={t('emojiEach')}
            hint={t('emojiEachHint')}
          />
          <Choice
            name="emoji"
            checked={own}
            onSelect={() => set({ emoji: own ? style.emoji : t('emojiFirst') })}
            title={t('emojiOwn')}
            hint={t('emojiOwnHint')}
          />
          <Choice
            name="emoji"
            checked={style.emoji === 'none'}
            onSelect={() => set({ emoji: 'none' })}
            title={t('emojiNone')}
          />
        </div>
        {own && (
          <div className="mt-2.5 flex flex-col gap-1.5">
            <Input
              value={style.emoji}
              aria-label={t('emojiPick')}
              aria-invalid={badEmoji ? true : undefined}
              aria-describedby={badEmoji ? 'style-emoji-error' : undefined}
              autoComplete="off"
              className="w-24"
              onChange={(event) => set({ emoji: event.target.value.trim() })}
            />
            {badEmoji && (
              <p id="style-emoji-error" role="alert" className="text-destructive text-body">
                {t('emojiInvalid')}
              </p>
            )}
          </div>
        )}
      </fieldset>

      <div className="flex flex-col gap-2">
        <Label htmlFor="style-signature">{t('signature')}</Label>
        <Input
          id="style-signature"
          value={style.signature ?? ''}
          maxLength={200}
          autoComplete="off"
          placeholder={t('signaturePlaceholder')}
          onChange={(event) => {
            const next = { ...style, signature: event.target.value };
            if (next.signature === '') delete (next as Style).signature;
            onChange(next);
          }}
        />
      </div>

      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={style.mention === true}
          onChange={(event) => set({ mention: event.target.checked })}
        />
        <span className="min-w-0">
          <span className="text-body-strong block">{t('mention')}</span>
          <span className="text-muted-foreground text-small block">{t('mentionHint')}</span>
        </span>
      </label>
    </div>
  );
}
