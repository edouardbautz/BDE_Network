// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import fr from '../../../messages/fr.json';
import { roleDescription } from './view';

const shown = (description: string | null, id = 'role-admin') =>
  roleDescription({ id, description }, () => 'today');

describe('the description of the role Admin', () => {
  it('is known as the migration wrote it, so that every platform shows the words of today', () => {
    const sql = readFileSync(
      join(process.cwd(), 'prisma/migrations/20261005180000_custom_roles/migration.sql'),
      'utf8',
    );
    const written = /'role-admin', 'Admin',\s*'((?:[^']|'')*)'/.exec(sql)?.[1]?.replace(/''/g, "'");
    expect(written).toContain("journal d'audit");
    expect(shown(written!)).toBe('today');
  });

  it('is still known once the form of the role saved it, in either language', () => {
    expect(shown(fr.roles.adminDescription)).toBe('today');
    expect(shown(en.roles.adminDescription)).toBe('today');
  });

  it('is still known as the platform wrote it before', () => {
    expect(
      shown(
        "Tous les droits, y compris ceux qui seront ajoutés plus tard, sauf l'historique (réservé aux propriétaires).",
      ),
    ).toBe('today');
    expect(
      shown('All rights, including those added later, except the history (owners only).'),
    ).toBe('today');
  });

  it('is what the BDE wrote as soon as it wrote something, and nothing when it is empty', () => {
    expect(shown('Le bureau')).toBe('Le bureau');
    expect(shown('')).toBe('');
    expect(shown(null)).toBe('');
    expect(shown(fr.roles.adminDescription, 'role-other')).toBe(fr.roles.adminDescription);
  });
});
