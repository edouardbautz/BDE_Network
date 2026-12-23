'use client';

import { useMemo, useState, useTransition } from 'react';
import { AlertTriangle, ChevronDown, History, RotateCcw, Send } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  acknowledgeRevision,
  saveNotification,
  sendTemplateTestMessage,
} from '@/app/[locale]/(app)/notifications/actions';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { PageHeader } from '@/components/layout/page-header';
import { SaveBar } from '@/components/save-bar';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { isActionTarget } from '@/lib/action-target';
import { cascade } from '@/lib/notifications/templates/apply';
import { buttonShown, isBlank, tidy, withButton } from '@/lib/notifications/templates/draft';
import {
  inheritedAbove,
  sealed,
  shownFacts,
  shownText,
  withAbove,
  withFact,
  withShownText,
  type EditableText as Field,
} from '@/lib/notifications/templates/edit';
import type { EditorData, MentionView } from '@/lib/notifications/templates/editor-data';
import type { Notice } from '@/lib/notifications/templates/notice';
import type { TemplateIssue, TemplateScope } from '@/lib/notifications/templates/schema';
import type { TemplateChannel, TemplateContent } from '@/lib/notifications/templates/types';
import { ChannelSwitch } from './channel-switch';
import { EditableText, type Information } from './editable-text';
import { HistoryDialog } from './history-dialog';
import { MentionChoices } from './mention-tools';
import { Picture } from './picture';
import { rootOf, useIssueText, useMentionLabels, useTestText } from './problems';
import { SlotProvider } from './slots';
import { usePreview } from './use-preview';

type Contents = Record<TemplateScope, TemplateContent | null>;

const SCOPES: readonly TemplateScope[] = ['all', 'discord', 'slack', 'email'];

const recordOf = <T,>(make: (scope: TemplateScope) => T) =>
  Object.fromEntries(SCOPES.map((scope) => [scope, make(scope)])) as Record<TemplateScope, T>;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What the platform recorded about a send that could not use the template (`path:code`, or `render:failed`), as a sentence of the messages. */
const fallbackKind = (reason: string): 'invalid' | 'render' | 'unknown' =>
  reason === 'render:failed' ? 'render' : /^[\w.]*:[A-Za-z]+$/.test(reason) ? 'invalid' : 'unknown';

/** The parts of the notification a change touched, in one scope: the subject follows the title and is not counted. */
function changedParts(before: TemplateContent | null, after: TemplateContent | null): string[] {
  const a = tidy(before ?? {}) as Record<string, unknown>;
  const b = tidy(after ?? {}) as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (key) => key !== 'subject' && !same(a[key], b[key]),
  );
}

/**
 * One notification: its picture, whose texts are changed where they are, whom it mentions and what it shows. What is written goes to every
 * channel; a text that a channel already had of its own stays that channel's until somebody takes the common one. Nothing is saved before Save.
 */
export function NotificationEditor({
  data,
  notice,
  testable,
}: {
  data: EditorData;
  notice: Notice | null;
  /** Which channels the platform can send a test on. */
  testable: Record<TemplateChannel, boolean>;
}) {
  const t = useTranslations('templates');
  const tEdit = useTranslations('templates.edit');
  const tVariables = useTranslations('templates.variables');
  const tCodes = useTranslations('templates.codes');
  const format = useFormatter();
  const testText = useTestText();
  const { type } = data;

  const [drafts, setDrafts] = useState<Contents>(recordOf((scope) => data.scopes[scope].content));
  const [saved, setSaved] = useState<Contents>(recordOf((scope) => data.scopes[scope].content));
  const [versions, setVersions] = useState(recordOf((scope) => data.scopes[scope].version));
  const [mentions, setMentions] = useState<MentionView[]>(data.mentions);
  const [channel, setChannel] = useState<TemplateChannel>(
    data.channels.find((one) => data.ticked.includes(one)) ?? data.channels[0]!,
  );
  const [refused, setRefused] = useState<TemplateIssue[]>([]);
  const [conflict, setConflict] = useState(false);
  const [history, setHistory] = useState<TemplateScope | null>(null);
  const [live, setLive] = useState(false);
  const [askLive, setAskLive] = useState(false);
  const [tested, setTested] = useState<Array<{ ok: boolean; text: string }>>([]);
  const [saving, startSaving] = useTransition();
  const [testing, startTesting] = useTransition();

  // ---- the words --------------------------------------------------------------------------------------------------------
  const names = useMemo(
    () => Object.fromEntries(data.variables.map((one) => [one.id, tVariables(`${one.id}.name`)])),
    [data.variables, tVariables],
  );
  const informations: Information[] = useMemo(
    () =>
      data.variables.map((one) => ({
        id: one.id,
        label: tVariables(`${one.id}.label`),
        sample: one.sample,
      })),
    [data.variables, tVariables],
  );
  const issueText = useIssueText(names);
  const mentionLabels = useMentionLabels(mentions);

  // ---- where a change is written ----------------------------------------------------------------------------------------
  /** The scope a channel reads first after its own: the common one, or its own when its message is another one. */
  const baseOf = (on: TemplateChannel): TemplateScope => (data.shared.includes(on) ? 'all' : on);
  const scopeFor = (on: TemplateChannel, field: keyof TemplateContent): TemplateScope =>
    drafts[on]?.[field] !== undefined ? on : baseOf(on);
  /** What a scope says when it says nothing: the style, and for a channel's own the common message over it. */
  const under = (on: TemplateChannel, scope: TemplateScope) =>
    scope === on && baseOf(on) === 'all'
      ? cascade(data.inherited[on], drafts.all ?? undefined)
      : data.inherited[on];
  const contentOf = (on: TemplateChannel): TemplateContent =>
    (baseOf(on) === 'all'
      ? cascade(drafts.all ?? undefined, drafts[on] ?? undefined)
      : drafts[on]) ?? {};

  const write = (scope: TemplateScope, change: (content: TemplateContent) => TemplateContent) => {
    setRefused([]);
    setDrafts((current) => {
      const next = tidy(change(current[scope] ?? {}));
      return { ...current, [scope]: isBlank(next) ? null : next };
    });
  };

  // ---- whom it mentions -------------------------------------------------------------------------------------------------
  const chats = data.channels.filter((one) => one !== 'email') as Array<'discord' | 'slack'>;
  const chat = chats.find((one) => one === channel) ?? chats[0] ?? null;
  const aboveByItself = (on: TemplateChannel, written: boolean) =>
    inheritedAbove(type, on, { mention: data.styleMentions }, data.inherited[on], written);
  const aboveOf = (on: TemplateChannel): string => {
    const own = contentOf(on).above;
    if (own !== undefined) return own;
    const written = (contents: Contents) => !isBlank(contents.all) || !isBlank(contents[on]);
    return aboveByItself(on, written(drafts) && written(saved));
  };
  const setAbove = (value: string) => {
    if (!chat) return;
    const scope = scopeFor(chat, 'above');
    const common = scope === chat && baseOf(chat) === 'all' ? drafts.all?.above : undefined;
    write(scope, (content) =>
      withAbove(content, value, {
        alone: common ?? aboveByItself(chat, false),
        written: common ?? aboveByItself(chat, true),
      }),
    );
  };

  // ---- the texts and the facts ------------------------------------------------------------------------------------------
  const defaultsOf = (on: TemplateChannel) => data.defaults[on] ?? data.defaults.all;
  const setText = (field: Field, value: string) => {
    const scope = scopeFor(channel, field);
    const reachesMail = scope === 'email' || (scope === 'all' && data.shared.includes('email'));
    write(scope, (content) =>
      withShownText(
        content,
        field,
        value,
        under(channel, scope),
        defaultsOf(channel),
        reachesMail ? data.defaults.email : undefined,
      ),
    );
  };
  const factOrder =
    baseOf(channel) === 'all' ? data.items : (data.nativeOrder[channel] ?? data.items);
  const facts = shownFacts(contentOf(channel), data.inherited[channel], factOrder);
  const setFact = (id: (typeof facts)[number]['id'], shown: boolean) => {
    const scope = scopeFor(channel, 'items');
    write(scope, (content) => withFact(content, id, shown, under(channel, scope), factOrder));
  };

  const buttonScope = scopeFor(channel, 'button');
  const buttonDefaults = buttonScope === 'all' ? data.defaults.all : defaultsOf(channel);
  const button = drafts[buttonScope] ?? {};
  const setButton = (patch: Parameters<typeof withButton>[1]) =>
    write(buttonScope, (content) => withButton(content, patch, buttonDefaults));

  // ---- the picture ------------------------------------------------------------------------------------------------------
  const draftsFor = (on: TemplateChannel) => {
    const above = on === 'email' ? undefined : aboveOf(on);
    const base = baseOf(on);
    const withMention = (content: TemplateContent | null) =>
      above === undefined ? content : { ...content, above };
    return base === 'all'
      ? { all: withMention(drafts.all), own: drafts[on] }
      : { own: withMention(drafts[on]) };
  };
  const state = usePreview({ type, channel, drafts: draftsFor(channel), slots: true });
  const issues: TemplateIssue[] = refused.length > 0 ? refused : state.issues;
  const problem = (root: string): string | null => {
    const issue = issues.find((one) => rootOf(one.path) === root);
    return issue ? issueText(issue) : null;
  };

  // ---- saving -----------------------------------------------------------------------------------------------------------
  const changed = SCOPES.filter((scope) => changedParts(saved[scope], drafts[scope]).length > 0);
  const count = changed.reduce(
    (total, scope) => total + changedParts(saved[scope], drafts[scope]).length,
    0,
  );

  const save = () =>
    startSaving(async () => {
      setConflict(false);
      const contents: Contents = { ...drafts };
      if (contents.all && chat) {
        contents.all = sealed(type, contents.all, {
          shown: aboveOf(chat),
          afterSaving: aboveByItself(chat, true),
        });
      }
      const result = await saveNotification({
        type,
        changes: changed.map((scope) => ({
          scope,
          content: contents[scope],
          expectedVersion: versions[scope],
        })),
      });
      // what was saved is saved, even when the next one was refused
      const done = changed.filter((scope) => result.versions[scope] !== undefined);
      setVersions((current) => ({ ...current, ...result.versions }));
      const landed = Object.fromEntries(done.map((scope) => [scope, contents[scope]]));
      setSaved((current) => ({ ...current, ...landed }));
      setDrafts((current) => ({ ...current, ...landed }));
      if (result.ok) {
        toast.success(tEdit('saved'));
        return;
      }
      if (result.code === 'conflict') setConflict(true);
      else if (result.issues) setRefused(result.issues);
      else
        toast.error(
          result.code && tCodes.has(result.code) ? tCodes(result.code) : tCodes('unknown'),
        );
    });

  // ---- the test ---------------------------------------------------------------------------------------------------------
  const sentOn = data.channels.filter((one) => data.ticked.includes(one) && testable[one]);
  const testOn = sentOn.length > 0 ? sentOn : testable[channel] ? [channel] : [];
  const listOf = (channels: readonly TemplateChannel[]) =>
    format.list(
      channels.map((one) => t(`channels.${one}`)),
      { type: 'conjunction' },
    );
  const test = () =>
    startTesting(async () => {
      setTested([]);
      const results = await Promise.all(
        testOn.map(async (on) => ({
          on,
          result: await sendTemplateTestMessage({
            type,
            channel: on,
            drafts: draftsFor(on),
            withMentions: live,
          }),
        })),
      );
      const sent = results.filter(({ result }) => result.ok).map(({ on }) => on);
      setTested([
        ...(sent.length > 0
          ? [{ ok: true, text: tEdit(live ? 'testedLive' : 'tested', { channels: listOf(sent) }) }]
          : []),
        ...results.flatMap(({ on, result }) => {
          const text = testText(t(`channels.${on}`), result);
          return text ? [{ ok: false, text: `${t(`channels.${on}`)} : ${text}` }] : [];
        }),
      ]);
    });

  const ownParts = data.shared.includes(channel)
    ? Object.keys(drafts[channel] ?? {}).filter((key) => key !== 'subject')
    : [];
  const written = SCOPES.some((scope) => !isBlank(drafts[scope]));
  const troubled = SCOPES.filter((scope) => data.scopes[scope].fallback);
  const outdated = SCOPES.filter((scope) => data.scopes[scope].outdated.length > 0);
  // the same improvement can reach several channels: it is said once
  const improvements = [...new Set(outdated.flatMap((scope) => data.scopes[scope].outdated))];

  const testButton = (
    <Button
      type="button"
      variant="outline"
      disabled={testing || testOn.length === 0}
      onClick={test}
    >
      <Send aria-hidden="true" />
      {testing ? t('test.sending') : tEdit('test')}
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <div>
        <PageHeader
          title={t(`types.${type}.name`)}
          back={{ href: '/notifications', label: t('page.title') }}
          actions={testButton}
        />
        <p className="text-muted-foreground text-body -mt-3 max-w-[68ch]">
          {t(`types.${type}.when`)} {tEdit('howTo')}
        </p>
        <div className="mt-3 sm:hidden">{testButton}</div>
      </div>

      {testOn.length === 0 && (
        <p className="text-muted-foreground text-body">{tEdit('nothingToTest')}</p>
      )}
      <div role="status" className="contents">
        {tested.map((one) => (
          <p
            key={one.text}
            className={
              one.ok
                ? 'bg-success-soft text-ink text-body rounded-lg p-3'
                : 'bg-danger-soft text-ink text-body rounded-lg p-3'
            }
          >
            {one.text}
          </p>
        ))}
      </div>

      {notice && (
        <Alert variant="success">
          <AlertDescription>{t(`notices.${notice}`)}</AlertDescription>
        </Alert>
      )}
      {troubled.map((scope) => {
        const fallback = data.scopes[scope].fallback!;
        return (
          <Alert key={scope} variant="warning">
            <AlertTriangle aria-hidden="true" />
            <AlertTitle>{t('banners.fallbackTitle')}</AlertTitle>
            <AlertDescription>
              {t('banners.fallback', {
                date: format.dateTime(new Date(fallback.at), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
                reason: t(`fallbackReasons.${fallbackKind(fallback.reason)}`),
              })}
            </AlertDescription>
          </Alert>
        );
      })}
      {outdated.length > 0 && (
        <Alert>
          <AlertTitle>{t('banners.outdatedTitle')}</AlertTitle>
          <AlertDescription>
            <ul className="list-disc ps-5">
              {improvements.map((note) => (
                <li key={note}>{t.has(`revisions.${note}`) ? t(`revisions.${note}`) : note}</li>
              ))}
            </ul>
            <div className="mt-3">
              <ConfirmDialog
                tone="default"
                triggerVariant="outline"
                triggerSize="sm"
                title={t('banners.acknowledgeTitle')}
                description={t('banners.acknowledgeDescription')}
                confirmLabel={t('banners.acknowledge')}
                onConfirm={async () => {
                  let target;
                  for (const scope of outdated) {
                    const result = await acknowledgeRevision({ type, scope });
                    if (!isActionTarget(result)) {
                      toast.error(tCodes('unknown'));
                      return;
                    }
                    target = result;
                  }
                  return target;
                }}
              >
                {t('banners.acknowledge')}
              </ConfirmDialog>
            </div>
          </AlertDescription>
        </Alert>
      )}
      {conflict && (
        <Alert variant="destructive">
          <AlertTitle>{t('banners.conflictTitle')}</AlertTitle>
          <AlertDescription>
            {t('banners.conflict')}
            <div className="mt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => window.location.reload()}
              >
                {t('banners.reload')}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Card>
          <CardContent>
            <section aria-labelledby="notification-message" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="notification-message" className="text-title-3">
                  {tEdit('message')}
                </h2>
                <ChannelSwitch channels={data.channels} value={channel} onChange={setChannel} />
              </div>

              <SlotProvider
                value={(field) => (
                  <EditableText
                    key={`${channel}-${field}`}
                    name={tEdit(`texts.${field}`)}
                    value={shownText(
                      contentOf(channel),
                      field,
                      data.inherited[channel],
                      defaultsOf(channel),
                    )}
                    placeholder={field === 'intro' ? tEdit('addIntro') : undefined}
                    informations={informations}
                    names={names}
                    problem={problem(field)}
                    onChange={(value) => setText(field, value)}
                  />
                )}
              >
                <Picture
                  state={state}
                  locale={data.locale}
                  bdeName={data.bde.name}
                  labels={mentionLabels}
                />
              </SlotProvider>

              {ownParts.length > 0 && (
                <div className="bg-surface-2 flex flex-wrap items-center justify-between gap-3 rounded-lg p-3">
                  <p className="text-body min-w-0 flex-1 basis-60">
                    {tEdit('own', {
                      channel: t(`channels.${channel}`),
                      parts: format.list(
                        ownParts.map((part) => tEdit(`parts.${part}`)),
                        { type: 'conjunction' },
                      ),
                    })}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setDrafts((current) => ({ ...current, [channel]: null }))}
                  >
                    {tEdit('useCommon')}
                  </Button>
                </div>
              )}

              <p className="text-muted-foreground text-small">
                {tEdit(baseOf(channel) === 'all' ? 'oneText' : 'ownMessage')}
              </p>
              {written && (
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setDrafts(recordOf(() => null))}
                  >
                    <RotateCcw aria-hidden="true" />
                    {tEdit('backToStyle')}
                  </Button>
                </div>
              )}
            </section>
          </CardContent>
        </Card>

        <div className="flex min-w-0 flex-col gap-4">
          {chat && (
            <Card>
              <CardContent>
                <MentionChoices
                  type={type}
                  scope={scopeFor(chat, 'above')}
                  value={aboveOf(chat)}
                  onChange={setAbove}
                  platforms={chats}
                  mentions={mentions}
                  onMentionsChange={setMentions}
                />
                {problem('above') && (
                  <p role="alert" className="text-destructive text-body mt-2">
                    {problem('above')}
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent>
              <fieldset className="flex min-w-0 flex-col">
                <legend className="text-title-3 mb-1">{tEdit('facts')}</legend>
                {facts.map(({ id, shown }) => (
                  <label
                    key={id}
                    className="text-body flex min-h-11 cursor-pointer items-start gap-3 py-2"
                  >
                    <input
                      type="checkbox"
                      checked={shown}
                      onChange={(event) => setFact(id, event.target.checked)}
                    />
                    <span className="min-w-0">{t(`items.names.${id}`)}</span>
                  </label>
                ))}
              </fieldset>
              {problem('items') && (
                <p role="alert" className="text-destructive text-body mt-2">
                  {problem('items')}
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <details className="group">
                <summary className="text-title-3 flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
                  {tEdit('more')}
                  <ChevronDown
                    aria-hidden="true"
                    className="size-5 transition-transform group-open:rotate-180"
                  />
                </summary>
                <div className="flex flex-col gap-5 pt-3">
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center gap-3">
                      <Switch
                        id="button-shown"
                        checked={buttonShown(button, buttonDefaults)}
                        onCheckedChange={(enabled) => setButton({ enabled })}
                      />
                      <Label htmlFor="button-shown">{t('fields.buttonShow')}</Label>
                    </div>
                    {buttonShown(button, buttonDefaults) && (
                      <>
                        <div className="flex flex-col gap-1.5">
                          <Label htmlFor="button-label">{t('fields.buttonLabel')}</Label>
                          <Input
                            id="button-label"
                            value={button.button?.label ?? buttonDefaults.button.label}
                            autoComplete="off"
                            aria-invalid={problem('button.label') ? true : undefined}
                            aria-describedby={
                              problem('button.label') ? 'button-label-error' : undefined
                            }
                            onChange={(event) => setButton({ label: event.target.value })}
                          />
                          {problem('button.label') && (
                            <p
                              id="button-label-error"
                              role="alert"
                              className="text-destructive text-body"
                            >
                              {problem('button.label')}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <Label htmlFor="button-url">{t('fields.buttonUrl')}</Label>
                          <Input
                            id="button-url"
                            type="url"
                            inputMode="url"
                            value={button.button?.url ?? ''}
                            placeholder="https://"
                            autoComplete="off"
                            aria-invalid={problem('button.url') ? true : undefined}
                            aria-describedby="button-url-hint"
                            onChange={(event) => setButton({ url: event.target.value })}
                          />
                          <p id="button-url-hint" className="text-muted-foreground text-small">
                            {t('fields.buttonUrlHint')}
                          </p>
                          {problem('button.url') && (
                            <p role="alert" className="text-destructive text-body">
                              {problem('button.url')}
                            </p>
                          )}
                        </div>
                      </>
                    )}
                  </div>

                  {chat && (
                    <div className="flex items-center gap-3">
                      <Switch
                        id="live-mentions"
                        checked={live}
                        onCheckedChange={(on) => (on ? setAskLive(true) : setLive(false))}
                      />
                      <Label htmlFor="live-mentions">{t('test.liveMentions')}</Label>
                    </div>
                  )}

                  <div className="flex flex-col gap-2">
                    <p className="text-body-strong">{tEdit('history')}</p>
                    <div className="flex flex-wrap gap-2">
                      {SCOPES.filter((scope) =>
                        scope === 'all' ? data.shared.length > 0 : data.channels.includes(scope),
                      ).map((scope) => (
                        <Button
                          key={scope}
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setHistory(scope)}
                        >
                          <History aria-hidden="true" />
                          {tEdit(`scopes.${scope}`)}
                        </Button>
                      ))}
                    </div>
                  </div>
                </div>
              </details>
            </CardContent>
          </Card>
        </div>
      </div>

      <SaveBar
        count={count}
        saving={saving}
        onSave={save}
        onDiscard={() => {
          setDrafts(saved);
          setRefused([]);
        }}
      />

      {history && (
        <HistoryDialog
          open
          onOpenChange={(open) => !open && setHistory(null)}
          type={type}
          scope={history}
          scopeName={tEdit(`scopes.${history}`)}
          currentVersion={versions[history]}
          dirty={count > 0}
        />
      )}
      <ConfirmDialog
        tone="default"
        open={askLive}
        onOpenChange={setAskLive}
        title={t('test.liveTitle')}
        description={t('test.liveDescription')}
        confirmLabel={t('test.liveConfirm')}
        onConfirm={() => setLive(true)}
      />
    </div>
  );
}
