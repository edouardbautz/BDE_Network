import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/**
 * What the browser reads of the catalog, found in the source (used by the tests only): from a file of a route, every module it reaches,
 * the ones fetched later (`import('…')`) included, and in those on the browser's side of a `'use client'`, the namespaces they ask for.
 */

const SOURCE = /\.tsx?$/;

function resolveImport(from: string, specifier: string): string | null {
  const base = specifier.startsWith('@/')
    ? join('src', specifier.slice(2))
    : specifier.startsWith('.')
      ? resolve(dirname(from), specifier)
      : null;
  if (!base) return null;
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    join(base, 'index.ts'),
    join(base, 'index.tsx'),
  ];
  return candidates.find((path) => SOURCE.test(path) && existsSync(path)) ?? null;
}

const text = new Map<string, string>();
const read = (file: string) => {
  // without the comments, which can show an example of what is looked for here
  if (!text.has(file))
    text.set(
      file,
      readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, ''),
    );
  return text.get(file)!;
};

/** The modules a file brings at run time (`import type` is erased). */
function importsOf(file: string): string[] {
  const source = read(file);
  const found = [
    ...source.matchAll(/(?:^|\n)\s*(?:import|export)\s+(?!type\b)[^'";]*?from\s+['"]([^'"]+)['"]/g),
    ...source.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g),
  ].map((match) => match[1]!);
  return found.flatMap((specifier) => resolveImport(file, specifier) ?? []);
}

const isClientEntry = (file: string) => /^\s*['"]use client['"]/.test(read(file));
/** A `'use server'` file is an address for the browser, not code it runs. */
const isServerFile = (file: string) => /^\s*['"]use server['"]/.test(read(file));

/** `form.errors.${code}` says for sure only `form.errors`: the path up to the last whole key. */
const certain = (written: string) =>
  written.includes('${')
    ? written.slice(0, written.indexOf('${')).replace(/\.?[^.]*$/, '')
    : written;

const join2 = (...parts: string[]) => parts.filter(Boolean).join('.');

/**
 * The paths of the catalog a file asks for: `const t = useTranslations('events')` then `t('form.title')` is `events.form.title`. A
 * translator that goes elsewhere than in a call (given to a function), or is called with something computed, may ask for all of its
 * namespace, so the whole of it is needed.
 */
export function readsOf(source: string, exists: (path: string) => boolean): string[] {
  const found: string[] = [];
  const bound = [
    ...source.matchAll(/(?:const|let)\s+(\w+)\s*=\s*useTranslations\(\s*([^)]*?)\s*\)(?!\()/g),
  ];
  const all = [...source.matchAll(/useTranslations\(\s*([^)]*?)\s*\)/g)].filter(
    (match) => !/import/.test(match[0]),
  );
  const namespaceOf = (argument: string) => certain(argument.replace(/^['"`]|['"`]$/g, ''));
  // used on the spot (`useTranslations('a')(key)`), or in a way this reader does not know
  if (all.length !== bound.length)
    for (const [, argument] of all) found.push(namespaceOf(argument!));
  for (const [, name, argument] of bound) {
    const namespace = namespaceOf(argument!);
    // looked at ahead (`?=`), not taken: two calls on one line are two uses
    const uses = [
      ...source.matchAll(
        new RegExp(`(?<![\\w.'"\`-])${name}\\b(?!\\s*=[^=>]|:|')(?=([\\s\\S]{0,160}))`, 'g'),
      ),
    ];
    for (const [, after] of uses) {
      const call = /^(?:\.(?:rich|markup|has|raw))?\(\s*([\s\S]*)/.exec(after!)?.[1];
      const quoted = call && /^(?:'([^']*)'|`([^`]*)`)/.exec(call);
      const written = quoted && (quoted[1] ?? quoted[2]);
      // `t(open ? 'hide' : 'show')`
      const either = call && /^[^'"`()]*\?\s*'([^']*)'\s*:\s*'([^']*)'\s*[,)]/.exec(call);
      const keys = written ? [written] : either ? [either[1]!, either[2]!] : [''];
      for (const key of keys) {
        const path = join2(namespace, certain(key));
        // two functions of a file can both say `t`, for two namespaces: what one of them does not have is the other's
        if (path === namespace || exists(path)) found.push(path);
      }
    }
  }
  return found;
}

export interface ClientReads {
  /** Every path asked for on the browser's side, with one file that asks for it. */
  paths: Map<string, string>;
  /** What the server components of the route give to the browser (`<ClientMessages of={[…]}>`). */
  given: Set<string>;
}

export function clientReads(
  entries: readonly string[],
  exists: (path: string) => boolean,
): ClientReads {
  const paths = new Map<string, string>();
  const given = new Set<string>();
  const seen = new Set<string>();
  const visit = (file: string, inBrowser: boolean) => {
    const client = inBrowser || isClientEntry(file);
    if (client && isServerFile(file)) return;
    const key = `${client}:${file}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (client) {
      for (const path of readsOf(read(file), exists)) paths.set(path, file);
    } else {
      for (const [, list] of read(file).matchAll(/<ClientMessages\s+of=\{\[([^\]]*)\]\}/g))
        for (const [, name] of list!.matchAll(/'([^']+)'/g)) given.add(name!);
    }
    for (const next of importsOf(file)) visit(next, client);
  };
  for (const entry of entries) visit(entry, false);
  return { paths, given };
}

/** Every module the files bring at run time, themselves included. */
export function filesReached(entries: readonly string[]): Set<string> {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    importsOf(file).forEach(visit);
  };
  entries.forEach(visit);
  return seen;
}

/** Every file of the application that Next.js draws by its name, by kind. */
export function routeFiles(kinds: RegExp, dir = 'src/app'): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(kinds, path);
    return kinds.test(entry.name) ? [path] : [];
  });
}
