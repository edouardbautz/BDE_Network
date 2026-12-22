import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from '@/i18n/routing';
import { isSetupMode } from '@/lib/setup/guard';

const intl = createMiddleware(routing);

const SETUP_PATH = /^\/(?:fr|en)\/setup(?:\/|$)/;
/** What answers while the platform is not installed, besides the installer: the health check, and the manifest every page links to. */
const SETUP_PUBLIC = new Set(['/api/health', '/api/manifest']);

/**
 * Whether the percent-encoding of an address can be read (`%ff` and a lone `%` cannot). A page is read twice: the
 * language routing rewrites the address it was given, decoded, and Next.js decodes that again, so `/fr/x%25y` (an `x%y`
 * that is no longer valid) fails there. An API route is read once.
 */
function isWellEncoded(pathname: string): boolean {
  try {
    const once = decodeURIComponent(pathname);
    if (!pathname.startsWith('/api/')) decodeURIComponent(once);
    return true;
  } catch {
    return false;
  }
}

/**
 * The methods the platform answers. Next.js handles any other (TRACE, CONNECT, a made-up word) by failing: a 500 with a stack trace in the
 * logs, and none of the headers of the platform, for anybody who asks, signed in or not (audit of v1.6.0).
 */
const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (!METHODS.includes(request.method)) {
    return new NextResponse('Method Not Allowed', {
      status: 405,
      headers: {
        Allow: METHODS.join(', '),
        'Cache-Control': 'no-store',
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  // An address that cannot be decoded makes Next.js fail while it reads the parameters of the route, and answer 500 with an
  // error in the logs for a request that is simply wrong: it is answered here, before anything else, as what it is.
  if (!isWellEncoded(pathname)) {
    return new NextResponse('Bad Request', {
      status: 400,
      headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  // The platform is not installed: the installer is the only page, and the only thing that answers besides
  // the health check and the manifest the pages link to (a page of the installer must not make a request that fails). (This runs on the
  // Node.js runtime, so it sees the same state as the server.)
  if (isSetupMode() && !SETUP_PUBLIC.has(pathname)) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        { status: 'not-installed' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    if (!SETUP_PATH.test(pathname)) {
      const locale = pathname === '/en' || pathname.startsWith('/en/') ? 'en' : 'fr';
      // From request.nextUrl, which carries the host the visitor used (a relative address is refused here, and
      // `request.url` can carry the container's own host name).
      const target = request.nextUrl.clone();
      target.pathname = `/${locale}/setup`;
      target.search = '';
      const response = NextResponse.redirect(target);
      response.headers.set('Cache-Control', 'no-store');
      return response;
    }
  }

  // The API has no language in its address.
  if (pathname.startsWith('/api/')) return NextResponse.next();
  return intl(request);
}

// (Next.js 16 calls this file a "proxy" and always runs it on the Node.js runtime.)
export const config = {
  // Everything but Next's own files and files with an extension (images, the favicon...).
  matcher: ['/((?!_next|_vercel|.*\\..*).*)'],
};
