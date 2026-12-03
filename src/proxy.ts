import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE = 'as_session';

/**
 * Optimistic routing check only: redirects visitors without a session cookie
 * to the login page. The real authentication and authorisation happen in the
 * API layer for every request, so a forged cookie gains nothing.
 */
export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has(SESSION_COOKIE);
  const { pathname } = request.nextUrl;

  if (pathname === '/' && hasSession) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }
  if (pathname !== '/' && !hasSession) {
    return NextResponse.redirect(new URL('/', request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
