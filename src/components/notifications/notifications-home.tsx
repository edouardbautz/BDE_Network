'use client';

import { useMemo, useState, useTransition, type ReactNode } from 'react';
import { Check, Pencil, Send, WandSparkles } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  saveNotificationsPage,
  sendTemplateTestMessage,
} from '@/app/[locale]/(app)/notifications/actions';
import { PageHeader } from '@/components/layout/page-header';
import { SaveBar } from '@/components/save-bar';
import { useFailureText } from '@/components/setup/fields';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import type { NotificationChannel } from '@/config/schema';
import { Link } from '@/i18n/navigation';
import { inheritedAbove, mentionedKinds } from '@/lib/notifications/templates/edit';
import type { HomeData } from '@/lib/notifications/templates/home-data';
import { CONCERNED } from '@/lib/notifications/templates/mention-groups';
import { recommendedMatrix, recommendedStyle } from '@/lib/notifications/templates/recommended';
import type { NotificationStyle } from '@/lib/notifications/templates/style';
import type { TemplateChannel, TemplateType } from '@/lib/notifications/templates/types';
import { effectiveMatrix, isOffered, setCell } from '@/lib/setup/notification-matrix';
import { listSectionTitle } from '@/components/galets/styles';
import { cn } from '@/lib/utils';
import { ChannelSwitch } from './channel-switch';
import { CHANNEL_ACTIONS } from './channel-actions';
import { ChannelTiles, type OwnerChannels } from './channel-tiles';
import { ConversionNotice } from './conversion-notice';
import { Picture } from './picture';
import { useMentionLabels, useTestText } from './problems';
import { StyleForm } from './style-form';
import { usePreview } from './use-preview';

/** The order of the channels everywhere on this page. */
const CHANNELS: readonly NotificationChannel[] = ['discord', 'email', 'slack'];

const GROUPS = [
  { id: 'events', prefix: 'event' },
  { id: 'intra', prefix: 'intra' },
  { id: 'members', prefix: 'member' },
  { id: 'backups', prefix: 'backup' },
] as const;

/** What the picture beside the style shows: the notification that has the most to show, among those of this platform. */
const EXAMPLES: readonly TemplateType[] = ['eventReminder', 'memberPending'];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** How many choices of the style differ. */
const styleChanges = (before: NotificationStyle, after: NotificationStyle): number => {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]) as Set<
    keyof NotificationStyle
  >;
  return [...keys].filter((key) => before[key] !== after[key]).length;
};

/**
 * The one page of the notifications: where they go, what they look like, and each of them. The style and the boxes are saved together, by the
 * bar at the bottom; linking a channel is done and saved on its own, by an owner.
 */
export function NotificationsHome({
  data,
  owner,
  backToSettings,
  myEmail,
  staffRoom,
}: {
  data: HomeData;
  owner: OwnerChannels | null;
  /** Whether the person came from the settings, of which this page is a line: an owner did, whoever only writes the words did not. */
  backToSettings: boolean;
  /** Whether a test can be sent by e-mail to the person on the page. */
  myEmail: boolean;
  /** The room of the school's staff, for an owner of a platform that publishes on the intra. */
  staffRoom?: ReactNode;
}) {
  const t = useTranslations('templates');
  const tSettings = useTranslations('settings');
  const tHome = useTranslations('templates.home');
  const tCodes = useTranslations('templates.codes');
  const failureText = useFailureText();
  const testText = useTestText();
  const format = useFormatter();
  const labels = useMentionLabels([]);

  const [configured, setConfigured] = useState(data.configured);
  const [saved, setSaved] = useState({
    style: data.style,
    matrix: effectiveMatrix(data.matrix, data.configured),
    version: data.styleVersion,
  });
  const [style, setStyle] = useState(saved.style);
  const [matrix, setMatrix] = useState(saved.matrix);
  const [conflict, setConflict] = useState(false);
  const [channel, setChannel] = useState<TemplateChannel>(
    CHANNELS.find((one) => data.configured[one]) ?? 'discord',
  );
  const [tested, setTested] = useState<{ type: TemplateType; ok: boolean; text: string } | null>(
    null,
  );
  const [testing, setTesting] = useState<TemplateType | null>(null);
  const [saving, startSaving] = useTransition();

  const linked = CHANNELS.filter((one) => configured[one]);
  const untouched =
    Object.keys(saved.style).length === 0 &&
    data.types.every((type) => saved.matrix[type].length === 0);

  const example = EXAMPLES.find((type) => data.types.includes(type)) ?? data.types[0]!;
  const picture = usePreview({ type: example, channel, drafts: {}, style });

  const cells = useMemo(
    () =>
      data.types.reduce(
        (total, type) =>
          total +
          CHANNELS.filter((one) => saved.matrix[type].includes(one) !== matrix[type].includes(one))
            .length,
        0,
      ),
    [data.types, saved.matrix, matrix],
  );
  const styles = styleChanges(saved.style, style);
  const count = cells + styles;

  const recommend = () => {
    setStyle((current) => recommendedStyle(current));
    setMatrix((current) => recommendedMatrix(current, data.types, configured));
  };

  const save = () =>
    startSaving(async () => {
      setConflict(false);
      const result = await saveNotificationsPage({
        ...(styles > 0 && { style: { content: style, expectedVersion: saved.version } }),
        ...(cells > 0 && { matrix }),
      });
      if (result.ok) {
        setSaved({
          style,
          matrix,
          version: styles > 0 ? result.styleVersion : saved.version,
        });
        toast.success(tHome('saved'));
        return;
      }
      // the style went through, the boxes did not
      if (styles > 0 && result.styleVersion) {
        setSaved((current) => ({ ...current, style, version: result.styleVersion! }));
      }
      if (result.code === 'conflict') setConflict(true);
      else if (result.code === 'readOnly') toast.error(tHome('readOnly'));
      else toast.error(tCodes.has(result.code) ? tCodes(result.code) : failureText(result));
    });

  const testable = (type: TemplateType) =>
    linked.filter((one) => matrix[type].includes(one) && (one !== 'email' || myEmail));

  const test = async (type: TemplateType) => {
    setTesting(type);
    setTested(null);
    const channels = testable(type);
    try {
      const results = await Promise.all(
        channels.map(async (on) => ({
          on,
          result: await sendTemplateTestMessage({ type, channel: on, withMentions: false, style }),
        })),
      );
      const sent = results.filter(({ result }) => result.ok).map(({ on }) => t(`channels.${on}`));
      const refused = results.flatMap(({ on, result }) => {
        const text = testText(t(`channels.${on}`), result);
        return text ? [`${t(`channels.${on}`)} : ${text}`] : [];
      });
      setTested({
        type,
        ok: refused.length === 0,
        text: [
          ...(sent.length > 0
            ? [
                tHome('tested', {
                  name: t(`types.${type}.name`),
                  channels: format.list(sent, { type: 'conjunction' }),
                }),
              ]
            : []),
          ...refused,
        ].join(' '),
      });
    } catch {
      setTested({ type, ok: false, text: tCodes('unknown') });
    } finally {
      setTesting(null);
    }
  };

  /** Whom a notification mentions, in a few words. */
  const mentionsOf = (type: TemplateType): string => {
    if (!isOffered(type, 'discord')) return tHome('personal');
    if (matrix[type].length === 0) return tHome('nowhere');
    const own = data.changed[type];
    const concerned = style.mention ? CONCERNED[type] : undefined;
    const above =
      own?.above ??
      inheritedAbove(
        type,
        'discord',
        style,
        concerned ? { above: concerned } : undefined,
        own !== undefined,
      );
    const kinds = mentionedKinds(above);
    if (kinds.length === 0) return tHome('mentionsNobody');
    return tHome('mentions', {
      who: format.list(
        kinds.map((kind) => (tHome.has(`who.${kind}`) ? tHome(`who.${kind}`) : `@${kind}`)),
        { type: 'conjunction' },
      ),
    });
  };

  const recommendButton = (
    <Button type="button" variant="outline" disabled={linked.length === 0} onClick={recommend}>
      <WandSparkles aria-hidden="true" />
      {tHome('recommended')}
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <div>
        <PageHeader
          title={t('page.title')}
          back={backToSettings ? { href: '/settings', label: tSettings('title') } : undefined}
          actions={!untouched && recommendButton}
        />
        <p className="text-muted-foreground text-body -mt-3 max-w-[68ch]">{t('page.intro')}</p>
        {!untouched && <div className="mt-3 sm:hidden">{recommendButton}</div>}
      </div>

      {data.conversion && <ConversionNotice report={data.conversion} />}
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

      <Card>
        <CardContent>
          <section aria-labelledby="where-title" className="flex flex-col gap-4">
            <h2 id="where-title" className="text-title-3">
              {tHome('where')}
            </h2>
            <ChannelTiles
              actions={CHANNEL_ACTIONS}
              configured={configured}
              matrix={saved.matrix}
              owner={owner}
              onChange={(one, on) => {
                const next = { ...configured, [one]: on };
                setConfigured(next);
                setSaved((current) => ({
                  ...current,
                  matrix: effectiveMatrix(current.matrix, next),
                }));
                setMatrix((current) => effectiveMatrix(current, next));
              }}
            />
          </section>
        </CardContent>
      </Card>

      {untouched && (
        <section
          aria-labelledby="one-click-title"
          className="bg-accent-soft flex flex-wrap items-center justify-between gap-4 rounded-xl p-5"
        >
          <div className="min-w-0 flex-1 basis-60">
            <h2 id="one-click-title" className="text-title-3">
              {tHome('oneClick')}
            </h2>
            <p className="text-body mt-1">
              {tHome(linked.length === 0 ? 'oneClickFirst' : 'oneClickText')}
            </p>
          </div>
          <Button type="button" disabled={linked.length === 0} onClick={recommend}>
            <WandSparkles aria-hidden="true" />
            {tHome('useRecommended')}
          </Button>
        </section>
      )}

      <Card>
        <CardContent>
          <section aria-labelledby="style-title" className="flex flex-col gap-5">
            <div>
              <h2 id="style-title" className="text-title-3">
                {tHome('styleTitle')}
              </h2>
              <p className="text-muted-foreground text-body">{tHome('styleText')}</p>
            </div>
            <div className="grid items-start gap-6 lg:grid-cols-2">
              <StyleForm style={style} accent={data.bde.accent} onChange={setStyle} />
              <div className="flex min-w-0 flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-body-strong">
                    {tHome('example', { name: t(`types.${example}.name`) })}
                  </h3>
                  <ChannelSwitch channels={CHANNELS} value={channel} onChange={setChannel} />
                </div>
                <Picture
                  state={picture}
                  locale={data.bde.locale}
                  bdeName={data.bde.name}
                  labels={labels}
                />
              </div>
            </div>
          </section>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <section aria-labelledby="each-title" className="flex flex-col gap-5">
            <div>
              <h2 id="each-title" className="text-title-3">
                {tHome('each')}
              </h2>
              <p className="text-muted-foreground text-body">
                {tHome(linked.length === 0 ? 'eachFirst' : 'eachText')}
              </p>
            </div>
            <p
              role="status"
              className={
                tested
                  ? cn('text-body rounded-lg p-3', tested.ok ? 'bg-success-soft' : 'bg-danger-soft')
                  : 'sr-only'
              }
            >
              {tested?.text}
            </p>
            {GROUPS.map(({ id, prefix }) => {
              const types = data.types.filter((type) => type.startsWith(prefix));
              if (types.length === 0) return null;
              return (
                <div key={id}>
                  <h3 id={`group-${id}`} className={cn(listSectionTitle, 'mb-1')}>
                    {t(`page.groups.${id}`)}
                  </h3>
                  <ul aria-labelledby={`group-${id}`} className="divide-line divide-y">
                    {types.map((type) => {
                      const name = t(`types.${type}.name`);
                      const offered = linked.filter((one) => isOffered(type, one));
                      return (
                        <li
                          key={type}
                          data-notification={type}
                          className="grid items-center gap-x-4 gap-y-2 py-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto]"
                        >
                          <div className="min-w-0">
                            <p className="text-body-strong flex flex-wrap items-center gap-2">
                              {name}
                              {data.changed[type] && (
                                <Badge variant="outline">{t('page.customised')}</Badge>
                              )}
                            </p>
                            <p className="text-muted-foreground text-small">
                              {tHome(`whoGets.${type}`)}
                            </p>
                          </div>
                          <div
                            role="group"
                            aria-label={tHome('sentOn', { name })}
                            className="flex flex-wrap gap-1.5"
                          >
                            {offered.map((one) => {
                              const on = matrix[type].includes(one);
                              return (
                                <button
                                  key={one}
                                  type="button"
                                  aria-pressed={on}
                                  onClick={() => setMatrix(setCell(matrix, type, one, !on))}
                                  className={cn(
                                    'text-small inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-pill border px-3 font-semibold transition-colors max-sm:min-h-11',
                                    on
                                      ? 'bg-accent-soft text-accent-ink border-accent-ink'
                                      : 'border-line text-muted-foreground hover:bg-surface-2',
                                  )}
                                >
                                  {on && <Check aria-hidden="true" className="size-3.5" />}
                                  {t(`channels.${one}`)}
                                </button>
                              );
                            })}
                            {offered.length === 0 && (
                              <span className="text-muted-foreground text-small">
                                {tHome(linked.length === 0 ? 'linkFirst' : 'needsOther')}
                              </span>
                            )}
                          </div>
                          <p className="text-muted-foreground text-small">{mentionsOf(type)}</p>
                          <div className="flex gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              aria-label={tHome('testLabel', { name })}
                              disabled={testing !== null || testable(type).length === 0}
                              onClick={() => test(type)}
                            >
                              <Send aria-hidden="true" />
                              {testing === type ? t('test.sending') : tHome('test')}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              nativeButton={false}
                              aria-label={tHome('editLabel', { name })}
                              render={
                                <Link href={{ pathname: '/notifications', query: { type } }} />
                              }
                            >
                              <Pencil aria-hidden="true" />
                              {tHome('edit')}
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </section>
        </CardContent>
      </Card>

      {staffRoom}

      <SaveBar
        count={count}
        saving={saving}
        onSave={save}
        onDiscard={() => {
          setStyle(saved.style);
          if (!same(matrix, saved.matrix)) setMatrix(saved.matrix);
        }}
      />
    </div>
  );
}
