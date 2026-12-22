// @vitest-environment node
import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ setup: false, intl: vi.fn() }));

vi.mock('@/lib/setup/guard', () => ({ isSetupMode: () => mocks.setup }));
vi.mock('next-intl/middleware', () => ({ default: () => mocks.intl }));

const { default: proxy, config } = await import('./proxy');

const request = (path: string) => new NextRequest(`http://localhost:3000${path}`);

beforeEach(() => {
  mocks.setup = false;
  mocks.intl.mockReset();
  mocks.intl.mockReturnValue(new NextResponse('intl'));
});

describe('an address that cannot be read', () => {
  it.each([
    '/fr/events/%ff',
    '/api/calendar/%ff',
    '/api/events/%/ics',
    '/fr/%c0%af',
    '/fr/%E0%A4%A',
    '/%',
    // a page is read twice: what the first reading leaves (`x%y`) is not valid either
    '/fr/%25',
    '/fr/x%25y',
    '/fr/events/%25',
    '/en/%252',
  ])('is a 400, whatever it asks for: %s', (path) => {
    const response = proxy(request(path));
    expect(response.status).toBe(400);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(mocks.intl).not.toHaveBeenCalled();
  });

  it('is a 400 while the platform is being installed too: before anything else', () => {
    mocks.setup = true;
    expect(proxy(request('/fr/%ff')).status).toBe(400);
    expect(proxy(request('/api/calendar/%ff')).status).toBe(400);
  });

  it.each([
    '/fr/events/abc',
    '/fr/events/%C3%A9t%C3%A9',
    '/api/calendar/AbC-_123',
    '/fr/%E2%82%AC',
    '/fr/a%2520b',
    // an API route is read once: a literal percent sign is a wrong token, not a wrong address
    '/api/calendar/%25',
    '/api/logo/%25x',
  ])('leaves an address that can be read alone: %s', (path) => {
    expect(proxy(request(path)).status).not.toBe(400);
  });
});

describe('a method the platform does not answer', () => {
  // `Request` refuses TRACE and CONNECT, which the server hands over all the same: they are set after, as the server does.
  const asked = (method: string, path: string) => {
    const url = `http://localhost:3000${path}`;
    if (method !== 'TRACE' && method !== 'CONNECT') return new NextRequest(url, { method });
    return Object.defineProperty(new NextRequest(url), 'method', { value: method });
  };

  it.each(['TRACE', 'CONNECT', 'PROPFIND', 'BREW'])(
    'is a 405 that says what is allowed, on a page, an API route and the installer: %s',
    (method) => {
      for (const path of ['/fr/events', '/api/health', '/fr/setup']) {
        mocks.setup = path === '/fr/setup';
        const response = proxy(asked(method, path));
        expect(response.status, `${method} ${path}`).toBe(405);
        expect(response.headers.get('allow')).toBe('GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
        expect(response.headers.get('x-content-type-options')).toBe('nosniff');
        expect(response.headers.get('cache-control')).toBe('no-store');
      }
      expect(mocks.intl).not.toHaveBeenCalled();
    },
  );

  it.each(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'])(
    'leaves %s to the rest of the platform',
    (method) => {
      expect(proxy(asked(method, '/fr/events')).status).not.toBe(405);
      expect(proxy(asked(method, '/api/health')).status).not.toBe(405);
    },
  );
});

describe('which requests the proxy sees', () => {
  // The matcher is compiled by Next.js as a regular expression: a lost backslash once made it see only "/".
  const sees = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);

  it.each([
    '/',
    '/fr',
    '/en/dashboard',
    '/fr/setup',
    '/api/health',
    '/api/auth/session',
    '/api/events/1/ics',
  ])('sees %s', (path) => {
    expect(sees(path)).toBe(true);
  });

  it.each([
    '/_next/static/chunks/main.js',
    '/_next/image',
    '/favicon.ico',
    '/logo.svg',
    '/robots.txt',
  ])('does not see %s', (path) => {
    expect(sees(path)).toBe(false);
  });
});

describe('an installed platform', () => {
  it('routes the pages through next-intl and lets the API alone', async () => {
    const page = await proxy(request('/fr/dashboard'));
    expect(await page.text()).toBe('intl');
    expect(mocks.intl).toHaveBeenCalledTimes(1);

    const api = await proxy(request('/api/auth/session'));
    expect(api.status).toBe(200);
    expect(mocks.intl).toHaveBeenCalledTimes(1);
  });
});

describe('before the platform is installed', () => {
  beforeEach(() => {
    mocks.setup = true;
  });

  it.each([
    ['/', '/fr/setup'],
    ['/fr', '/fr/setup'],
    ['/fr/dashboard', '/fr/setup'],
    ['/en', '/en/setup'],
    ['/en/members?x=1', '/en/setup'],
    ['/zz/anything', '/fr/setup'],
  ])('sends %s to the installer, on the host the visitor used', async (path, target) => {
    const response = await proxy(request(path));
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(`http://localhost:3000${target}`);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(mocks.intl).not.toHaveBeenCalled();
  });

  it.each(['/fr/setup', '/en/setup', '/fr/setup/'])(
    'lets the installer %s through',
    async (path) => {
      const response = await proxy(request(path));
      expect(await response.text()).toBe('intl');
    },
  );

  it('does not take a page that merely starts like it for the installer', async () => {
    for (const path of ['/fr/setupx', '/fr/members/setup', '/setup']) {
      expect((await proxy(request(path))).status).toBe(307);
    }
  });

  it('closes the API (503), but for the health check', async () => {
    for (const path of [
      '/api/auth/session',
      '/api/auth/callback/42-school',
      '/api/calendar/abc',
      '/api/me/export',
    ]) {
      const response = await proxy(request(path));
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ status: 'not-installed' });
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
    expect((await proxy(request('/api/health'))).status).toBe(200);
    // the manifest the pages of the installer link to is not turned away (the proxy lets it through to its route)
    expect((await proxy(request('/api/manifest'))).status).toBe(200);
  });
});
