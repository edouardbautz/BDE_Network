import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import fr from '../../messages/fr.json';
import { browserMessages, SERVER_ONLY_NAMESPACES } from './browser-messages';

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
  });
}

describe('what the browser gets of the catalog', () => {
  it('leaves out what only the server reads, and nothing else', () => {
    const sent = browserMessages(fr);
    expect(sent).not.toHaveProperty('auditLog');
    expect(Object.keys(sent)).toHaveLength(Object.keys(fr).length - SERVER_ONLY_NAMESPACES.length);
  });

  it('is what the layout gives to the pages', () => {
    expect(readFileSync('src/app/[locale]/layout.tsx', 'utf8')).toContain(
      'browserMessages(await getMessages())',
    );
  });

  it('has everything a component can ask for: a namespace kept on the server is only read there', () => {
    const readers = sources('src').filter((file) =>
      /useTranslations\(/.test(readFileSync(file, 'utf8')),
    );
    expect(readers.length).toBeGreaterThan(20);
    for (const file of readers) {
      const text = readFileSync(file, 'utf8');
      for (const [, namespace] of text.matchAll(/useTranslations\('([^'.]+)/g))
        expect(SERVER_ONLY_NAMESPACES, file).not.toContain(namespace);
    }
  });
});
