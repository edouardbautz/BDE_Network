// @vitest-environment node
import createMiddleware from 'next-intl/middleware';
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import proxy from '@/proxy';
import { limitAcceptLanguage, MAX_ACCEPT_LANGUAGE } from './accept-language';
import { routing } from './routing';

const many = Array.from({ length: 3750 }, (_, index) =>
  [index / 676, index / 26, index]
    .map((n) => String.fromCharCode(97 + (Math.floor(n) % 26)))
    .join(''),
).join(',');

describe('limitAcceptLanguage', () => {
  it('leaves what a browser sends as it is', () => {
    const usual = 'en-GB,en;q=0.9,fr-FR;q=0.8,fr;q=0.7,de;q=0.6,es;q=0.5,it;q=0.4';
    expect(limitAcceptLanguage(usual)).toBe(usual);
    expect(limitAcceptLanguage('')).toBe('');
  });

  it('keeps the first languages of a long one, each whole', () => {
    const kept = limitAcceptLanguage(many);
    expect(kept.length).toBeLessThanOrEqual(MAX_ACCEPT_LANGUAGE);
    expect(kept.length).toBeGreaterThan(MAX_ACCEPT_LANGUAGE - 5);
    expect(many.startsWith(`${kept},`)).toBe(true);
  });

  it('keeps a header of exactly the limit, and the last language that ends on it', () => {
    const exact = 'abcd,'.repeat(MAX_ACCEPT_LANGUAGE / 5 - 1) + 'abcde';
    expect(exact).toHaveLength(MAX_ACCEPT_LANGUAGE);
    expect(limitAcceptLanguage(exact)).toBe(exact);
    expect(limitAcceptLanguage(`${exact},fr`)).toBe(exact);
  });

  it('is nothing when the first language alone is too long', () => {
    expect(limitAcceptLanguage('a'.repeat(5000))).toBe('');
  });
});

describe('the proxy', () => {
  const target = (language: string) =>
    proxy(
      new NextRequest('http://localhost:3000/', { headers: { 'accept-language': language } }),
    ).headers.get('location');

  it('still chooses the language of the visitor', () => {
    expect(target('en-GB,en;q=0.9,fr;q=0.8')).toBe('http://localhost:3000/en');
    expect(target('fr')).toBe('http://localhost:3000/fr');
    expect(target(`en,${many}`)).toBe('http://localhost:3000/en');
  });

  it('gives the routing no more languages than the limit', () => {
    // English comes after two hundred others: the routing alone reads as far as that, the proxy does not
    const late = `${'aaa,'.repeat(200)}en`;
    const alone = createMiddleware(routing)(
      new NextRequest('http://localhost:3000/', { headers: { 'accept-language': late } }),
    );
    expect(alone.headers.get('location')).toBe('http://localhost:3000/en');
    expect(target(late)).toBe('http://localhost:3000/fr');
  });
});
