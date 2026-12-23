'use client';

import { useState, useTransition } from 'react';
import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { addMention, removeMention } from '@/app/[locale]/(app)/notifications/actions';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { MentionView } from '@/lib/notifications/templates/editor-data';
import { mentionKeyFor } from '@/lib/notifications/templates/mention-keys';
import { isMentioned, withMention } from '@/lib/notifications/templates/mention-choice';
import { GROUPS_OF } from '@/lib/notifications/templates/mention-groups';
import { spell, type MentionToken } from '@/lib/notifications/templates/mentions';
import type { TemplateChannel, TemplateType } from '@/lib/notifications/templates/types';

type MentionPlatform = 'discord' | 'slack';

interface MentionChoicesProps {
  type: TemplateType;
  /** The tab: a template for all channels, or for one of them. */
  scope: 'all' | TemplateChannel;
  /** The message above the card: the boxes are what it spells. */
  value: string;
  onChange: (value: string) => void;
  /** The chat platforms this template is sent on. */
  platforms: readonly MentionPlatform[];
  mentions: MentionView[];
  onMentionsChange: (mentions: MentionView[]) => void;
}

const KINDS: Record<MentionPlatform, Array<MentionView['kind']>> = {
  discord: ['role', 'user'],
  slack: ['group', 'user'],
};

interface Choice {
  token: MentionToken;
  label: string;
  hint?: string;
}

/**
 * Whom a message pings, as boxes: the groups of accounts this notification concerns (each person by the id they gave on their profile),
 * everybody, and the roles, groups and people the BDE put in its directory. The directory holds a name and an identifier of the chat
 * platform, and the templates only ever spell the name.
 */
export function MentionChoices({
  type,
  scope,
  value,
  onChange,
  platforms,
  mentions,
  onMentionsChange,
}: MentionChoicesProps) {
  const t = useTranslations('templates.mentions');
  const [open, setOpen] = useState<MentionPlatform | null>(null);

  const directory = new Map<string, Choice>();
  for (const { platform, kind, key, label } of mentions) {
    const token: MentionToken = { kind, key };
    // somebody known on both platforms by one name is one box
    if (platforms.includes(platform) && !directory.has(spell(token))) {
      directory.set(spell(token), {
        token,
        label,
        hint: `${t(`kinds.${kind}`)} · ${t(`platforms.${platform}`)}`,
      });
    }
  }
  const choices: Choice[] = [
    ...GROUPS_OF[type].map((group) => ({
      token: { kind: group },
      label: t(`groups.${group}`),
      hint: t(`groupHints.${type === 'eventConfirmed' && group === 'author' ? 'proposer' : group}`),
    })),
    { token: { kind: 'everyone' }, label: '@everyone', hint: t('everyone') },
    { token: { kind: 'here' }, label: '@here', hint: t('here') },
    ...(scope === 'slack'
      ? [{ token: { kind: 'channel' } as const, label: '@channel', hint: t('channel') }]
      : []),
    ...directory.values(),
  ];

  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="text-title-3 mb-1">{t('who')}</legend>
      <p className="text-muted-foreground text-body">{t('whoHint')}</p>
      <div className="grid gap-x-6">
        {choices.map(({ token, label, hint }) => (
          <label
            key={spell(token)}
            className="text-body flex min-h-11 cursor-pointer items-start gap-3 py-2"
          >
            <input
              type="checkbox"
              checked={isMentioned(value, token)}
              onChange={(event) => onChange(withMention(value, token, event.target.checked))}
            />
            <span className="min-w-0">
              {label}
              {hint && <span className="text-muted-foreground text-small block">{hint}</span>}
            </span>
          </label>
        ))}
      </div>
      {isMentioned(value, { kind: 'everyone' }) && (
        <p role="status" className="bg-warning-soft text-ink text-body rounded-lg p-3">
          {t('everyoneWarning')}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {platforms.map((platform) => (
          <Button
            key={platform}
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setOpen(platform)}
          >
            {t(`manage.${platform}`)}
          </Button>
        ))}
      </div>
      {platforms.map((platform) => (
        <DirectoryDialog
          key={platform}
          open={open === platform}
          onOpenChange={(next) => setOpen(next ? platform : null)}
          platform={platform}
          mentions={mentions}
          onMentionsChange={onMentionsChange}
        />
      ))}
    </fieldset>
  );
}

function DirectoryDialog({
  open,
  onOpenChange,
  platform,
  mentions,
  onMentionsChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  platform: MentionPlatform;
  mentions: MentionView[];
  onMentionsChange: (mentions: MentionView[]) => void;
}) {
  const t = useTranslations('templates.mentions');
  const tCodes = useTranslations('templates.codes');
  const [kind, setKind] = useState<MentionView['kind']>(KINDS[platform][0]!);
  const [label, setLabel] = useState('');
  const [externalId, setExternalId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const entries = mentions.filter((mention) => mention.platform === platform);

  const add = () =>
    startTransition(async () => {
      setError(null);
      const key = mentionKeyFor(label, new Set(entries.map((entry) => entry.key)));
      const result = await addMention({ platform, kind, key, label: label.trim(), externalId });
      if (!result.ok) {
        // a refusal of the fields names the field's own problem; any other, the code
        const code = result.issues?.[0]?.code ?? result.code;
        setError(tCodes.has(code) ? tCodes(code) : tCodes('unknown'));
        return;
      }
      onMentionsChange([
        ...mentions,
        { id: result.id, key, platform, kind, label: label.trim(), externalId: externalId.trim() },
      ]);
      setLabel('');
      setExternalId('');
      toast.success(t('added'));
    });

  const remove = (entry: MentionView) =>
    startTransition(async () => {
      setError(null);
      const result = await removeMention({ id: entry.id });
      if (!result.ok) {
        setError(
          result.code === 'mentionInUse'
            ? t('inUse', { where: result.detail ?? '' })
            : tCodes.has(result.code)
              ? tCodes(result.code)
              : tCodes('unknown'),
        );
        return;
      }
      onMentionsChange(mentions.filter((mention) => mention.id !== entry.id));
      toast.success(t('removed'));
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t('close')}>
        <DialogHeader>
          <DialogTitle>{t('title', { platform: t(`platforms.${platform}`) })}</DialogTitle>
          <DialogDescription>{t(`help.${platform}`)}</DialogDescription>
        </DialogHeader>

        {entries.length === 0 ? (
          <p className="text-muted-foreground text-body">{t('empty')}</p>
        ) : (
          <ul className="flex flex-col gap-2" aria-label={t('listLabel')}>
            {entries.map((entry) => (
              <li
                key={entry.id}
                className="bg-surface-2 flex items-center justify-between gap-3 rounded-lg p-3"
              >
                <div className="min-w-0">
                  <div className="text-body-strong truncate" title={entry.label}>
                    {entry.label}
                  </div>
                  <div className="text-muted-foreground text-small">
                    {t(`kinds.${entry.kind}`)} · {entry.externalId}
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={pending}
                  aria-label={t('remove', { name: entry.label })}
                  onClick={() => remove(entry)}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}

        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
        >
          <fieldset className="flex flex-wrap gap-2">
            <legend className="text-body-strong mb-1.5">{t('kindLabel')}</legend>
            {KINDS[platform].map((value) => (
              <label
                key={value}
                className="bg-surface-2 has-checked:bg-accent-soft text-body flex cursor-pointer items-center gap-2 rounded-pill px-4 py-2.5"
              >
                <input
                  type="radio"
                  name="mention-kind"
                  value={value}
                  checked={kind === value}
                  onChange={() => setKind(value)}
                />
                {t(`kinds.${value}`)}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mention-label">{t('nameLabel')}</Label>
            <Input
              id="mention-label"
              value={label}
              maxLength={60}
              autoComplete="off"
              onChange={(event) => setLabel(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mention-id">{t('idLabel')}</Label>
            <Input
              id="mention-id"
              value={externalId}
              inputMode={platform === 'discord' ? 'numeric' : 'text'}
              autoComplete="off"
              aria-describedby="mention-id-hint"
              onChange={(event) => setExternalId(event.target.value)}
            />
            <p id="mention-id-hint" className="text-muted-foreground text-small">
              {t(`idHint.${platform}`)}
            </p>
          </div>
          {error && (
            <p role="alert" className="text-destructive text-body">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('close')}
            </Button>
            <Button type="submit" disabled={pending || !label.trim() || !externalId.trim()}>
              {t('add')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
