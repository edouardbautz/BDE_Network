// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import fr from '../../messages/fr.json';
import { pickMessages, SHELL_MESSAGES } from './browser-messages';
import { clientReads, readsOf, routeFiles } from './client-graph';

const at = (messages: object, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>((node, key) => (node as Record<string, unknown>)?.[key], messages);
const exists = (path: string) => at(fr, path) !== undefined;
const covers = (given: Iterable<string>, path: string) =>
  [...given].some((name) => path === name || path.startsWith(`${name}.`));

describe('what the browser gets of the catalog', () => {
  it('is the parts asked for, in their place, and nothing else', () => {
    const catalog = { a: { b: { c: '1', d: '2' }, e: '3' }, f: { g: '4' } };
    expect(pickMessages(catalog, ['a.b.c', 'f'])).toEqual({ a: { b: { c: '1' } }, f: { g: '4' } });
    expect(pickMessages(catalog, ['a', 'a.b.c'])).toEqual({ a: { b: { c: '1', d: '2' }, e: '3' } });
    expect(catalog).toEqual({ a: { b: { c: '1', d: '2' }, e: '3' }, f: { g: '4' } });
  });

  it('refuses a part that does not exist', () => {
    expect(() => pickMessages({ a: { b: '1' } }, ['a.c'])).toThrow('a.c');
    expect(() => pickMessages({ a: { b: '1' } }, ['x.y'])).toThrow('x.y');
  });

  it('starts from the words of the shell, which the root layout gives', () => {
    expect(readFileSync('src/app/[locale]/layout.tsx', 'utf8')).toContain(
      'pickMessages(await getMessages(), SHELL_MESSAGES)',
    );
    for (const messages of [fr, en])
      expect(JSON.stringify(pickMessages(messages, SHELL_MESSAGES)).length).toBeLessThan(1500);
  });
});

/**
 * The guard of the whole arrangement: a component of the browser that asks for words nobody gave shows their keys. For every file
 * Next.js draws, what its components of the browser read (found in the source, the ones fetched later included) is given by it.
 */
describe('every route gives its components the words they ask for', () => {
  const files = routeFiles(/^(page|layout|loading|error|not-found|template)\.tsx$/).filter((file) =>
    file.includes('[locale]'),
  );

  it.each(files)('%s', (file) => {
    const { paths, given } = clientReads([file], exists);
    const missing = [...paths].filter(([path]) => !covers([...SHELL_MESSAGES, ...given], path));
    expect(missing).toEqual([]);
    for (const name of given) {
      expect(at(fr, name), `${name} is not in the catalog`).toBeDefined();
      expect(at(en, name), `${name} is not in the catalog`).toBeDefined();
      // words nobody reads only make the page heavier
      expect(
        [...paths.keys()].some((path) => covers([name], path) || covers([path], name)),
        name,
      ).toBe(true);
    }
  });

  it.each<[string, string, string[]]>([
    ['two calls on one line', "{copied ? t('copied') : t('copy')}", ['a.copied', 'a.copy']],
    ['a choice inside the call', "t(open ? 'hide' : 'show')", ['a.hide', 'a.show']],
    [
      'a call with values, and a rich one',
      "t('one', { n }); t.rich('two', {})",
      ['a.one', 'a.two'],
    ],
    ['a key made of a variable', 't(`errors.${code}`)', ['a.errors']],
    ['a key that is a variable', 't(key)', ['a']],
    ['a translator handed over', 'problems(issues, t)', ['a']],
    ['a choice between something else', "t(open ? key : 'show')", ['a']],
  ])('reads %s', (_name, use, expected) => {
    expect(readsOf(`const t = useTranslations('a');\n${use};`, () => true)).toEqual(expected);
  });

  it('can see what is missing (the reader is not blind)', () => {
    expect(files.length).toBeGreaterThan(25);
    const form = clientReads(['src/app/[locale]/(app)/events/new/page.tsx'], exists);
    expect([...form.paths.keys()]).toEqual(
      expect.arrayContaining(['events.form.save', 'events.form.errors', 'events.scope.occurrence']),
    );
    expect([...form.given]).toContain('events.form');
    expect(covers(['events.form'], 'events.scope.occurrence')).toBe(false);
  });
});
