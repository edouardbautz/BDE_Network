import type { EffectiveSession } from '@/lib/auth/session';
import {
  resolveStoredPermissionSet,
  type PermissionDefinition,
  type RoleGrants,
} from '@/lib/permissions';
import type { Actor, RoleFacts } from './guards';

/**
 * What the pages need to *show* the right choices: which roles the person looking can edit or
 * hand out, which controls to grey out. It reuses the very rules of guards.ts, but it is only
 * display — every action checks again on the server, from the database.
 */

/** The person looking, from their session. */
export function actorOf(user: EffectiveSession['user']): Actor {
  return {
    id: user.id,
    login: user.login,
    status: user.status,
    roleId: user.roleId,
    set: { all: user.holdsAll, keys: new Set(user.permissions) },
  };
}

export function roleFacts(
  role: RoleGrants & { id: string },
  enabledModules: readonly string[],
): RoleFacts {
  // as stored, like the server's rules (service.ts): the page must not offer what the server refuses
  return { id: role.id, set: resolveStoredPermissionSet(role, enabledModules) };
}

/**
 * What the platform itself wrote as the description of the role "Admin": in the migration that made the roles, then the texts the
 * catalog had and has (the form of a role is filled in with one of them, and saves it). `view.test.ts` holds the first and the last two.
 * What is for owners only: `canManageSettings`, `canViewAuditLog`, and the channels of the Notifications page (`getSettingsOwner`).
 */
const ADMIN_DESCRIPTIONS: readonly string[] = [
  "Tous les droits, y compris ceux des futurs modules, sauf le journal d'audit (réservé aux propriétaires).",
  "Tous les droits, y compris ceux qui seront ajoutés plus tard, sauf l'historique (réservé aux propriétaires).",
  'All rights, including those added later, except the history (owners only).',
  "Tous les droits, y compris ceux qui seront ajoutés plus tard, sauf ce qui est réservé aux propriétaires : les Réglages, la liaison des canaux et l'historique.",
  'All rights, including those added later, except what is for owners only: Settings, linking the channels and the history.',
];

/** The description of a role as it is shown: in the words of today and the language of the reader while nobody changed the platform's own. */
export function roleDescription(
  role: { id: string; description: string | null },
  t: (key: 'adminDescription') => string,
): string {
  const description = role.description ?? '';
  return role.id === 'role-admin' && ADMIN_DESCRIPTIONS.includes(description)
    ? t('adminDescription')
    : description;
}

/** Which permissions a role stores that are offered today (those of a disabled module stay hidden). */
export function visiblePermissions(
  role: { permissions: readonly string[] },
  definitions: readonly PermissionDefinition[],
): string[] {
  const known = new Set(definitions.map((definition) => definition.key));
  return role.permissions.filter((key) => known.has(key));
}
