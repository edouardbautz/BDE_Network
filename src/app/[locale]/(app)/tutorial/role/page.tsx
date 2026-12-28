import { getTranslations } from 'next-intl/server';
import { buildPermissionGroups } from '@/components/roles/permission-groups';
import { PracticePage } from '@/components/tutorial/practice-page';
import { PracticeRole } from '@/components/tutorial/practice-role';
import { getConfig } from '@/config';
import { ClientMessages } from '@/i18n/client-messages';
import { pageTitle } from '@/lib/page-title';
import { permissionDefinitions } from '@/lib/permissions';
import { requireScene } from '@/lib/tutorial/access';

export const dynamic = 'force-dynamic';
export const generateMetadata = pageTitle('roles', 'new.title');

export default async function PracticeRolePage() {
  await requireScene('role');
  const [t, tRoles, tPermissions] = await Promise.all([
    getTranslations('tutorial'),
    getTranslations('roles'),
    getTranslations('permissions'),
  ]);
  const modules = getConfig().modules.enabled;
  return (
    <PracticePage title={tRoles('new.title')}>
      <div className="flex max-w-3xl flex-col">
        <ClientMessages of={['roles.errors', 'roles.form']}>
          <PracticeRole
            done={t('practiceDone')}
            initial={{
              name: t('examples.role'),
              description: '',
              allPermissions: false,
              permissions: modules.map((key) => `${key}.view`),
            }}
            groups={buildPermissionGroups(tPermissions, permissionDefinitions(modules), {
              all: true,
              keys: new Set(),
            })}
            canGrantAll
            submitLabel={tRoles('new.submit')}
            cancelHref="/roles"
          />
        </ClientMessages>
      </div>
    </PracticePage>
  );
}
