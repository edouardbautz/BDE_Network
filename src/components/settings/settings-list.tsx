import {
  Bell,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Crown,
  DatabaseBackup,
  Link2,
  MapPin,
  Palette,
  ScrollText,
  ToggleRight,
  type LucideIcon,
} from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { IconRow } from '@/components/galets/icon-row';
import { linkRow, RowLink } from '@/components/galets/link-row';
import { cardSurface } from '@/components/galets/styles';
import { Badge } from '@/components/ui/badge';
import { sectionHref } from '@/lib/settings/sections';

export type LineId =
  | 'identity'
  | 'events'
  | 'staff'
  | 'notifications'
  | 'owners'
  | 'campuses'
  | 'history'
  | 'backups'
  | 'connection'
  | 'features';

const LINES: Record<LineId, { icon: LucideIcon; href: string }> = {
  identity: { icon: Palette, href: sectionHref('identity') },
  events: { icon: CalendarDays, href: sectionHref('events') },
  staff: { icon: ClipboardList, href: sectionHref('staff') },
  notifications: { icon: Bell, href: '/notifications' },
  owners: { icon: Crown, href: sectionHref('owners') },
  campuses: { icon: MapPin, href: sectionHref('campuses') },
  history: { icon: ScrollText, href: '/audit-log' },
  backups: { icon: DatabaseBackup, href: sectionHref('backups') },
  connection: { icon: Link2, href: sectionHref('connection') },
  features: { icon: ToggleRight, href: sectionHref('features') },
};

/** What matters most to a BDE first; what is technical last. */
const GROUPS: { id: 'bde' | 'people' | 'platform'; lines: LineId[] }[] = [
  { id: 'bde', lines: ['identity', 'events', 'staff', 'notifications'] },
  { id: 'people', lines: ['owners', 'campuses', 'history'] },
  { id: 'platform', lines: ['backups', 'connection', 'features'] },
];

export interface LineState {
  /** What is set today, in a few words. */
  detail: string;
  /** Only where the platform can tell: it works, or somebody has to look. */
  health?: 'ok' | 'attention';
}

/** The settings as a short list: one line for each subject, with what is set today, which opens it. A line with no state is not shown. */
export async function SettingsList({ states }: { states: Partial<Record<LineId, LineState>> }) {
  const t = await getTranslations('settings.list');
  return (
    <>
      {GROUPS.map((group) => {
        const lines = group.lines.filter((id) => states[id]);
        if (lines.length === 0) return null;
        const title = `settings-group-${group.id}`;
        return (
          <section key={group.id} aria-labelledby={title} className={cardSurface}>
            <h2 id={title} className="text-card-title text-ink mb-1.5">
              {t(`groups.${group.id}`)}
            </h2>
            <ul>
              {lines.map((id) => {
                const state = states[id];
                return (
                  <li key={id} className="border-line border-t first:border-t-0">
                    <div data-tour={`line:${id}`} className={linkRow}>
                      <IconRow
                        icon={LINES[id].icon}
                        tone={state?.health === 'attention' ? 'warning' : 'accent'}
                        title={<RowLink href={LINES[id].href}>{t(`lines.${id}`)}</RowLink>}
                        detail={state?.detail}
                        end={
                          <span className="flex items-center gap-2">
                            {state?.health && (
                              <Badge variant={state.health === 'ok' ? 'success' : 'warning'}>
                                {t(state.health)}
                              </Badge>
                            )}
                            <ChevronRight
                              aria-hidden="true"
                              className="text-muted-foreground size-5"
                            />
                          </span>
                        }
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </>
  );
}
