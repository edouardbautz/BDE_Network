'use client';

import { DEFAULT_ACCENT } from '@/config/names';
import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Plus, Send, Undo2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { UnsavedBadge, useUnsavedSection } from '@/components/unsaved-sections';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { NativeSelect } from '@/components/events/field-styles';
import { Field, fieldError, useFailureText } from '@/components/setup/fields';
import { saveEvents } from '@/app/[locale]/(app)/settings/actions';
import type { ActionFailure } from '@/app/[locale]/setup/actions';
import type { EventsSettingsView } from '@/lib/settings/view';

/** Colours offered to a new category, in turn; the picker accepts any. */
const PALETTE = ['#db2777', '#16a34a', '#ea580c', '#2563eb', '#7c3aed', '#0f766e', '#ca8a04'];
const MAX_CATEGORIES = 30;

interface Row {
  /** A local identifier, for React: a category's `key` is the server's and a new one has none. */
  id: number;
  key?: string;
  label: string;
  color: string;
  removed: boolean;
  /** Where the events of a removed category move to (the `key` of a category that stays). */
  target?: string;
}

/**
 * The categories of the events module and the hour of the reminder. A category is renamed or recoloured freely
 * (its key, which events refer to, never changes). Taking one out is staged until the owner saves, and a category
 * that events still use asks where they go: nothing is ever left without a category.
 */
export function EventsSection({ settings }: { settings: EventsSettingsView }) {
  const t = useTranslations('settings.events');
  const text = useFailureText();
  const nextId = useRef(settings.categories.length);
  const [rows, setRows] = useState<Row[]>(() =>
    settings.categories.map((category, index) => ({ ...category, id: index, removed: false })),
  );
  const [hour, setHour] = useState(String(settings.reminderHour));
  const [intra, setIntra] = useState(settings.intraPublication);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [confirming, setConfirming] = useState(false);
  // what the save of the page waits for while the dialog asks about the categories that go
  const waiting = useRef<{ answer: (saved: boolean) => void; fail: (error: unknown) => void }>(
    null,
  );

  const active = rows.filter((row) => !row.removed);
  const removed = rows.filter((row) => row.removed && row.key !== undefined);
  const keptKeys = active.filter((row) => row.key !== undefined);
  const used = (row: Row) => (row.key ? (settings.usage[row.key] ?? 0) : 0);

  const update = (id: number, patch: Partial<Row>) =>
    setRows((all) => all.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  function add() {
    const color = PALETTE[rows.length % PALETTE.length] ?? PALETTE[0] ?? DEFAULT_ACCENT;
    setRows((all) => [...all, { id: nextId.current++, label: '', color, removed: false }]);
  }

  function take(row: Row) {
    // A category that was never saved just disappears; a saved one waits for the owner's confirmation.
    if (row.key === undefined) setRows((all) => all.filter((r) => r.id !== row.id));
    else update(row.id, { removed: true, target: keptKeys.find((r) => r.id !== row.id)?.key });
  }

  async function send(): Promise<boolean> {
    const reassign: Record<string, string> = {};
    for (const row of removed) {
      const target = row.target ?? keptKeys[0]?.key;
      if (row.key && used(row) > 0 && target) reassign[row.key] = target;
    }
    const result = await saveEvents({
      categories: active.map(({ key, label, color }) => ({ key, label, color })),
      reminderHour: Number(hour),
      intraPublication: intra,
      reassign,
    });
    setFailure(result.ok ? null : result);
    return result.ok;
  }

  function save(): Promise<boolean> {
    if (removed.length === 0) return send();
    setConfirming(true);
    return new Promise((answer, fail) => {
      waiting.current = { answer, fail };
    });
  }

  const changes =
    removed.length +
    active.filter((row) => {
      const before = settings.categories.find((one) => one.key === row.key);
      return !before || before.label !== row.label.trim() || before.color !== row.color;
    }).length +
    (Number(hour) !== settings.reminderHour ? 1 : 0) +
    (intra !== settings.intraPublication ? 1 : 0);
  const page = useUnsavedSection(t('title'), changes, save);

  const movedEvents = removed.reduce((sum, row) => sum + used(row), 0);

  return (
    <section aria-labelledby="settings-events" className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <h2 id="settings-events" className="text-title-3">
            {t('title')}
          </h2>
          <UnsavedBadge changes={changes} />
        </div>
        <p className="text-muted-foreground text-body">{t('description')}</p>
      </div>

      <form
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          page?.saveAll();
        }}
        noValidate
      >
        <div className="flex flex-col gap-2">
          <p id="settings-events-categories" className="text-body-strong">
            {t('categories')}
          </p>
          <ul aria-labelledby="settings-events-categories" className="flex flex-col gap-2">
            {active.map((row, index) => (
              <li key={row.id} className="flex flex-wrap items-center gap-2">
                <input
                  type="color"
                  aria-label={t('colorOf', { label: row.label || t('newCategory') })}
                  value={/^#[0-9a-f]{6}$/i.test(row.color) ? row.color : DEFAULT_ACCENT}
                  onChange={(event) => update(row.id, { color: event.target.value })}
                  className="size-9 shrink-0 cursor-pointer rounded-pill bg-surface-2 p-1"
                />
                <Input
                  value={row.label}
                  onChange={(event) => update(row.id, { label: event.target.value })}
                  placeholder={t('labelPlaceholder')}
                  aria-label={t('labelOf', { position: index + 1 })}
                  maxLength={40}
                  autoComplete="off"
                  className="flex-1"
                />
                {used(row) > 0 && (
                  <span className="text-muted-foreground shrink-0 text-small whitespace-nowrap max-sm:order-last max-sm:w-full max-sm:pl-11">
                    {t('usage', { count: used(row) })}
                  </span>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={active.length <= 1}
                  onClick={() => take(row)}
                  aria-label={t('remove', { label: row.label || t('newCategory') })}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
          {active.length <= 1 && <p className="text-muted-foreground text-small">{t('keepOne')}</p>}
          {failure?.field === 'categories' && (
            <p role="alert" className="text-destructive text-body">
              {text(failure)}
            </p>
          )}
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={add}
              disabled={active.length >= MAX_CATEGORIES}
            >
              <Plus data-icon="inline-start" aria-hidden="true" />
              {t('add')}
            </Button>
          </div>
        </div>

        {removed.length > 0 && (
          <div className="flex flex-col gap-3 rounded-lg bg-surface-2 p-3.5">
            <p className="text-body-strong">{t('pendingTitle')}</p>
            <ul className="flex flex-col gap-3">
              {removed.map((row) => (
                <li key={row.id} className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-body line-through">{row.label}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => update(row.id, { removed: false, target: undefined })}
                    >
                      <Undo2 data-icon="inline-start" aria-hidden="true" />
                      {t('keep')}
                    </Button>
                  </div>
                  {used(row) > 0 && (
                    <Field
                      id={`settings-events-target-${row.id}`}
                      label={t('moveTo', { count: used(row) })}
                    >
                      <NativeSelect
                        id={`settings-events-target-${row.id}`}
                        value={row.target ?? ''}
                        onChange={(event) => update(row.id, { target: event.target.value })}
                      >
                        {keptKeys.map((kept) => (
                          <option key={kept.id} value={kept.key}>
                            {kept.label || t('newCategory')}
                          </option>
                        ))}
                      </NativeSelect>
                    </Field>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        <Field
          id="settings-events-hour"
          label={t('reminderLabel')}
          hint={t('reminderHelp', { timezone: settings.timezone })}
          error={fieldError(failure, 'reminderHour', text)}
        >
          <NativeSelect
            id="settings-events-hour"
            value={hour}
            onChange={(event) => setHour(event.target.value)}
            className="w-32"
          >
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>
                {String(h).padStart(2, '0')}:00
              </option>
            ))}
          </NativeSelect>
        </Field>

        <div className="bg-surface-2 flex items-start gap-3 rounded-lg p-3.5">
          <div className="bg-accent-soft text-accent-ink flex size-9 shrink-0 items-center justify-center rounded-sm">
            <Send className="size-4" aria-hidden="true" />
          </div>
          <div className="flex-1">
            <p id="settings-events-intra-title" className="text-body-strong">
              {t('intraTitle')}
            </p>
            <p className="text-muted-foreground text-body">{t('intraBody')}</p>
          </div>
          <Switch
            checked={intra}
            onCheckedChange={setIntra}
            aria-labelledby="settings-events-intra-title"
          />
        </div>

        {failure && !failure.field && (
          <p role="alert" className="text-destructive text-body">
            {text(failure)}
          </p>
        )}
      </form>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t('removeTitle', { count: removed.length })}
        description={
          movedEvents > 0
            ? t('removeBodyMoved', { count: movedEvents })
            : t('removeBodyUnused', { count: removed.length })
        }
        confirmLabel={t('removeConfirm')}
        onCancel={() => waiting.current?.answer(false)}
        onConfirm={() => send().then(waiting.current?.answer, waiting.current?.fail)}
      />
    </section>
  );
}
