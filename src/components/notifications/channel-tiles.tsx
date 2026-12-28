'use client';

import { useEffect, useRef, useState, useTransition, type RefObject } from 'react';
import { Hash, Mail, MessageSquare, type LucideIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ActionFailure } from '@/app/[locale]/setup/actions';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { NO_AUTOFILL } from '@/components/secret-field';
import { Field, fieldError, useFailureText } from '@/components/setup/fields';
import {
  SmtpFields,
  WebhookField,
  type TypedCredentials,
} from '@/components/setup/notification-channels';
import { Badge } from '@/components/ui/badge';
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
import type { NotificationChannel } from '@/config/schema';
import { effectiveMatrix, type Configured } from '@/lib/setup/notification-matrix';
import type { NotificationMatrix } from '@/lib/setup/notifications';
import type { ChannelActions } from './channel-actions';

const CHANNELS: ReadonlyArray<{ id: NotificationChannel; icon: LucideIcon }> = [
  { id: 'discord', icon: Hash },
  { id: 'email', icon: Mail },
  { id: 'slack', icon: MessageSquare },
];

/** What an owner sees of the channels, and nobody else: never an address or a password, only how it ends. */
export interface OwnerChannels {
  tails: { discord: string | null; slack: string | null };
  smtp: { host: string; port: string; user: string; from: string; hasPassword: boolean };
  /** The chat platforms this owner gave no id for: asked with the channel, since everybody is asked for one from then on. */
  idsMissing: { discord: boolean; slack: boolean };
  /** Where the test of the mail server goes. */
  email: string;
}

/** Where the messages go: a tile for each channel. Linking one is for the owners, whose addresses and passwords these are. */
export function ChannelTiles({
  configured,
  matrix,
  owner,
  actions,
  example,
  onChange,
}: {
  configured: Configured;
  /** What is saved: a channel is linked or removed with it, never with what is only on the screen. */
  matrix: NotificationMatrix;
  owner: OwnerChannels | null;
  actions: ChannelActions;
  /** What the address of a chat channel starts with: an invented one, on the training page. */
  example?: string;
  onChange: (channel: NotificationChannel, linked: boolean) => void;
}) {
  const t = useTranslations('templates.home');
  const tChannels = useTranslations('templates.channels');
  const [open, setOpen] = useState<NotificationChannel | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const origin = useRef<HTMLButtonElement | null>(null);

  return (
    <div className="flex flex-col gap-3">
      <ul className="grid gap-3 md:grid-cols-3">
        {CHANNELS.map(({ id, icon: Icon }) => {
          const linked = configured[id];
          const detail = !linked
            ? t('notLinked')
            : owner && id === 'email'
              ? owner.smtp.from || t('linkedDetail')
              : owner && id !== 'email' && owner.tails[id]
                ? t('webhookTail', { tail: owner.tails[id] })
                : t('linkedDetail');
          const inside = (
            <>
              <span
                aria-hidden="true"
                className="bg-surface flex size-10 shrink-0 items-center justify-center rounded-md"
              >
                <Icon className="size-4.5" />
              </span>
              <span className="min-w-0 flex-1 text-start">
                <span className="text-body-strong block">{tChannels(id)}</span>
                <span className="text-muted-foreground text-small block truncate">{detail}</span>
              </span>
              {linked ? (
                <Badge variant="success">{t('linked')}</Badge>
              ) : (
                owner && <span className="text-body-strong text-accent-ink">{t('link')}</span>
              )}
            </>
          );
          const shape = 'bg-surface-2 flex w-full items-center gap-3 rounded-lg p-4';
          return (
            <li key={id} className="min-w-0">
              {owner ? (
                <button
                  type="button"
                  data-tour={`channel:${id}`}
                  className={`${shape} hover:bg-surface-3 cursor-pointer transition-colors`}
                  onClick={(event) => {
                    origin.current = event.currentTarget;
                    setMessage(null);
                    setOpen(id);
                  }}
                >
                  {inside}
                </button>
              ) : (
                <div className={shape}>{inside}</div>
              )}
            </li>
          );
        })}
      </ul>
      {!owner && <p className="text-muted-foreground text-small">{t('ownersLink')}</p>}
      <p role="status" className={message ? 'bg-success-soft text-body rounded-lg p-3' : 'sr-only'}>
        {message}
      </p>
      {owner && open && (
        <LinkDialog
          key={open}
          channel={open}
          owner={owner}
          actions={actions}
          example={example}
          configured={configured}
          matrix={matrix}
          origin={origin}
          onClose={() => setOpen(null)}
          onDone={(linked) => {
            setMessage(t(linked ? 'linkedNow' : 'removedNow', { channel: tChannels(open) }));
            onChange(open, linked);
            setOpen(null);
          }}
        />
      )}
    </div>
  );
}

/** What a channel needs, tried before it is kept: a channel that is linked is a channel that works. */
function LinkDialog({
  channel,
  owner,
  actions,
  example = '',
  configured,
  matrix,
  origin,
  onClose,
  onDone,
}: {
  channel: NotificationChannel;
  owner: OwnerChannels;
  actions: ChannelActions;
  example?: string;
  configured: Configured;
  matrix: NotificationMatrix;
  origin: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onDone: (linked: boolean) => void;
}) {
  const t = useTranslations('templates.home');
  const tErrors = useTranslations('mentionIds.errors');
  const name = useTranslations('templates.channels')(channel);
  const locale = useLocale();
  const text = useFailureText();
  const linked = configured[channel];
  const [typed, setTyped] = useState<TypedCredentials>({
    discord: example,
    slack: example,
    smtp: { ...owner.smtp, password: '' },
    testTo: owner.email,
  });
  const [myId, setMyId] = useState('');
  const [idError, setIdError] = useState<string | null>(null);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [removing, setRemoving] = useState(false);
  const [pending, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  // What was refused gets the focus, which the button lost while it was busy (and with it, Escape would no longer close the dialog).
  useEffect(() => {
    if (pending || (!failure && !idError)) return;
    const target =
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      form.current?.querySelector<HTMLElement>('[type="submit"]');
    target?.focus();
  }, [pending, failure, idError]);
  const asksId = channel !== 'email' && owner.idsMissing[channel];

  const payload = {
    matrix: effectiveMatrix(matrix, configured),
    discordWebhook: channel === 'discord' ? typed.discord : '',
    slackWebhook: channel === 'slack' ? typed.slack : '',
    ...(channel === 'email' && { smtp: typed.smtp }),
    removed: [] as NotificationChannel[],
  };

  const link = () =>
    start(async () => {
      setFailure(null);
      setIdError(null);
      const sent = await actions.testNotification(payload, { locale, channel, to: typed.testTo });
      if (!sent.ok) return setFailure(sent);
      // The id first: as soon as the channel is saved, everybody is asked for one, this owner too.
      if (channel !== 'email' && myId.trim() !== '') {
        const field = channel === 'discord' ? 'discordUserId' : 'slackUserId';
        const answers = new FormData();
        answers.set(field, myId);
        answers.append('linking', channel);
        const answer = await actions.saveMentionIds({}, answers);
        const code = answer.errors?.[field];
        if (code) return setIdError(tErrors(code === 'invalid' ? channel : code));
      }
      const saved = await actions.saveNotifications(payload);
      if (!saved.ok) return setFailure(saved);
      onDone(true);
    });

  const remove = async () => {
    const saved = await actions.saveNotifications({
      ...payload,
      matrix: effectiveMatrix(matrix, { ...configured, [channel]: false }),
      discordWebhook: '',
      slackWebhook: '',
      smtp: undefined,
      removed: [channel],
    });
    if (saved.ok) return onDone(false);
    setRemoving(false);
    setFailure(saved);
  };

  if (removing) {
    return (
      <ConfirmDialog
        open
        onOpenChange={(open) => !open && setRemoving(false)}
        returnFocusRef={origin}
        title={t('removeTitle', { channel: name })}
        description={t('removeDescription')}
        confirmLabel={t('remove')}
        onConfirm={remove}
      />
    );
  }

  const general = failure && (!failure.field || failure.field === 'matrix');
  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent closeLabel={t('close')} finalFocus={origin}>
        <DialogHeader>
          <DialogTitle>{t(linked ? 'editTitle' : 'linkTitle', { channel: name })}</DialogTitle>
          <DialogDescription>{t(`how.${channel}`)}</DialogDescription>
        </DialogHeader>
        <form
          ref={form}
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending) link();
          }}
        >
          {channel === 'email' ? (
            <>
              <SmtpFields
                value={typed.smtp}
                onChange={(smtp) => setTyped({ ...typed, smtp })}
                hasPassword={owner.smtp.hasPassword}
                failure={failure}
              />
              <Field
                id="link-test-to"
                label={t('testTo')}
                error={fieldError(failure, 'testTo', text)}
              >
                <Input
                  id="link-test-to"
                  type="email"
                  autoComplete="off"
                  value={typed.testTo}
                  aria-invalid={failure?.field === 'testTo' ? true : undefined}
                  onChange={(event) => setTyped({ ...typed, testTo: event.target.value })}
                />
              </Field>
            </>
          ) : (
            <WebhookField
              channel={channel}
              value={typed[channel]}
              onChange={(value) => setTyped({ ...typed, [channel]: value })}
              saved={linked}
              tail={owner.tails[channel]}
              failure={failure}
            />
          )}
          {asksId && (
            <Field
              id="link-my-id"
              label={t('myId', { channel: name })}
              hint={t(`myIdHint.${channel}`)}
              error={idError}
            >
              <Input
                id="link-my-id"
                value={myId}
                {...NO_AUTOFILL}
                inputMode={channel === 'discord' ? 'numeric' : 'text'}
                aria-invalid={idError ? true : undefined}
                aria-describedby="link-my-id-hint"
                onChange={(event) => setMyId(event.target.value)}
              />
            </Field>
          )}
          {general && (
            <p role="alert" className="text-destructive text-body">
              {text(failure)}
            </p>
          )}
          <DialogFooter>
            {linked && (
              <Button
                type="button"
                variant="ghost"
                className="sm:me-auto"
                disabled={pending}
                onClick={() => setRemoving(true)}
              >
                {t('remove')}
              </Button>
            )}
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? t('trying') : t(linked ? 'tryAndSave' : 'tryAndLink')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
