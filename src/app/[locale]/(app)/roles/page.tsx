import { PageHeader } from '@/components/layout/page-header';
import { ScrollableTable } from '@/components/scrollable-table';
import { CircleCheck, Plus } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { getConfig } from '@/config';
import { Link, redirect } from '@/i18n/navigation';
import { getEffectiveSession } from '@/lib/auth/session';
import { can, permissionDefinitions, ROLES_MANAGE } from '@/lib/permissions';
import { prisma } from '@/lib/prisma';
import { ruleManageRole } from '@/lib/roles/guards';
import { actorOf, roleDescription, roleFacts } from '@/lib/roles/view';
import { describePermission } from '@/components/roles/permission-groups';
import { RoleActions } from '@/components/roles/role-actions';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { ClientMessages } from '@/i18n/client-messages';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('roles', 'page.title');

function readSaved(value: string | string[] | undefined): 'created' | 'updated' | null {
  const saved = Array.isArray(value) ? value[0] : value;
  return saved === 'created' || saved === 'updated' ? saved : null;
}

export default async function RolesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ saved?: string | string[] }>;
}) {
  const { locale } = await params;
  const session = await getEffectiveSession();

  if (!session?.user || !can(session.user, ROLES_MANAGE)) {
    redirect({ href: '/dashboard', locale });
    return null;
  }

  const modules = getConfig().modules.enabled;
  const [t, tPermissions, roles, saved] = await Promise.all([
    getTranslations('roles'),
    getTranslations('permissions'),
    prisma.role.findMany({
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
      include: { _count: { select: { users: true } } },
    }),
    searchParams.then((query) => readSaved(query.saved)),
  ]);

  const actor = actorOf(session.user);
  const definitions = permissionDefinitions(modules);
  const labels = new Map(
    definitions.map((definition) => [
      definition.key,
      describePermission(tPermissions, definition).label,
    ]),
  );

  return (
    <ClientMessages of={['roles.errors', 'roles.list']}>
      <PageHeader
        title={t('page.title')}
        actions={
          <Button size="lg" data-tour="create-role" render={<Link href="/roles/new" />}>
            <Plus data-icon="inline-start" />
            {t('page.create')}
          </Button>
        }
      />
      <p className="text-body text-muted-foreground -mt-2 mb-4 max-w-[68ch] sm:-mt-3 sm:mb-5">
        {t('page.description')}
      </p>
      <div className="flex flex-col gap-3 sm:gap-4">
        {/* The actions of a header are for a computer, and the round button of a phone is for the events. */}
        <Button
          size="lg"
          data-tour="create-role"
          className="w-full sm:hidden"
          render={<Link href="/roles/new" />}
        >
          <Plus data-icon="inline-start" />
          {t('page.create')}
        </Button>
        {saved && (
          <Alert>
            <CircleCheck />
            <AlertDescription>{t(`saved.${saved}`)}</AlertDescription>
          </Alert>
        )}

        <Card>
          <CardContent>
            <ScrollableTable label={t('page.title')}>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('list.columns.name')}</TableHead>
                    <TableHead>{t('list.columns.rights')}</TableHead>
                    <TableHead>{t('list.columns.members')}</TableHead>
                    <TableHead className="text-right">{t('list.columns.actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {roles.map((role) => {
                    const refusal = ruleManageRole(actor, roleFacts(role, modules));
                    const shown = role.permissions
                      .filter((key) => labels.has(key))
                      .map((key) => labels.get(key));
                    return (
                      <TableRow key={role.id}>
                        <TableCell className="whitespace-normal">
                          {/* one block: on a phone the cell is a flex row, and the description squeezed the name beside it */}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold">{role.name}</span>
                              {role.isDefault && (
                                <Badge variant="secondary">{t('list.default')}</Badge>
                              )}
                            </div>
                            {role.description && (
                              <p className="text-muted-foreground mt-0.5 text-small">
                                {roleDescription(role, t)}
                              </p>
                            )}
                          </div>
                        </TableCell>
                        <TableCell
                          className="text-muted-foreground max-w-xs whitespace-normal"
                          data-label={t('list.columns.rights')}
                        >
                          {role.allPermissions ? (
                            <Badge>{t('list.allPermissions')}</Badge>
                          ) : shown.length > 0 ? (
                            shown.join(', ')
                          ) : (
                            t('list.noRights')
                          )}
                        </TableCell>
                        <TableCell
                          className="text-muted-foreground sm:whitespace-nowrap"
                          data-label={t('list.columns.members')}
                        >
                          {t('list.membersCount', { count: role._count.users })}
                        </TableCell>
                        <TableCell className="text-right whitespace-normal max-sm:text-left">
                          <RoleActions
                            roleId={role.id}
                            roleName={role.name}
                            isDefault={role.isDefault}
                            memberCount={role._count.users}
                            manageable={refusal === null}
                            lockedReason={
                              refusal === 'ownRole' ? 'own' : refusal === null ? null : 'above'
                            }
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </ScrollableTable>
          </CardContent>
        </Card>

        <p className="text-small text-muted-foreground">{t('list.defaultNote')}</p>
      </div>
    </ClientMessages>
  );
}
