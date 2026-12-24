import { ScrollText } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { EmptyState } from '@/components/galets/empty-state';
import { PageHeader } from '@/components/layout/page-header';
import { ScrollableTable } from '@/components/scrollable-table';
import { describeAuditEntry } from '@/lib/audit-view';
import { getEffectiveSession } from '@/lib/auth/session';
import { prisma } from '@/lib/prisma';
import { canViewAuditLog } from '@/lib/permissions';
import { redirect } from '@/i18n/navigation';
import { Card, CardContent } from '@/components/ui/card';
import { pageTitle } from '@/lib/page-title';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('auditLog', 'title');

export default async function AuditLogPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const session = await getEffectiveSession();

  if (!session?.user || !canViewAuditLog(session.user)) {
    redirect({ href: '/dashboard', locale });
  }

  const [t, tSettings, templates, entries] = await Promise.all([
    getTranslations('auditLog'),
    getTranslations('settings'),
    getTranslations('templates'),
    prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
  ]);

  const words = {
    platform: t('system'),
    action: (code: string) => (t.has(`actions.${code}`) ? t(`actions.${code}`) : undefined),
    notification: (type: string) =>
      templates.has(`types.${type}.name`) ? templates(`types.${type}.name`) : undefined,
    channel: (channel: string) =>
      templates.has(`channels.${channel}`) ? templates(`channels.${channel}`) : undefined,
  };
  const lines = entries.map((entry) => ({ entry, said: describeAuditEntry(entry, words) }));

  const dateFormatter = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <>
      <PageHeader title={t('title')} back={{ href: '/settings', label: tSettings('title') }} />
      <p className="text-body text-muted-foreground -mt-2 mb-4 max-w-[68ch] sm:-mt-3 sm:mb-5">
        {t('subtitle')}
      </p>

      <Card>
        <CardContent>
          {entries.length === 0 ? (
            <EmptyState icon={ScrollText} title={t('empty')} description={t('emptyHint')} />
          ) : (
            <ScrollableTable label={t('title')}>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('columns.date')}</TableHead>
                    <TableHead>{t('columns.actor')}</TableHead>
                    <TableHead>{t('columns.action')}</TableHead>
                    <TableHead>{t('columns.target')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lines.map(({ entry, said }) => (
                    <TableRow key={entry.id}>
                      <TableCell
                        className="text-muted-foreground whitespace-nowrap"
                        data-label={t('columns.date')}
                      >
                        {dateFormatter.format(entry.createdAt)}
                      </TableCell>
                      <TableCell className="font-bold" data-label={t('columns.actor')}>
                        {said.actor}
                      </TableCell>
                      <TableCell data-label={t('columns.action')}>
                        {said.action ?? (
                          <code className="rounded-xs bg-surface-2 px-2 py-0.5 text-small">
                            {entry.action}
                          </code>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground" data-label={t('columns.target')}>
                        {said.target ?? '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ScrollableTable>
          )}
        </CardContent>
      </Card>
    </>
  );
}
