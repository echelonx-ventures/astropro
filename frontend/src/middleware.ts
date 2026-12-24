import { NextRequest, NextResponse } from 'next/server';
import { LANGUAGE_COOKIE, LANGUAGE_HEADER, PATH_HEADER, splitPath } from '@/lib/i18n/choose';

const isSecure = (request: NextRequest) => (request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol).startsWith('https');

/** Pages that need an account. Any other address is shown, or is not found. */
const MEMBER_ROUTES = ['/user', '/appointments', '/documents', '/messages', '/notifications', '/settings', '/ai-chat', '/tenants'];

const ADMIN_ROUTES = ['/admin'];
const CONSULTANT_ROUTES = ['/consultant'];

export default function middleware(request: NextRequest) {
  // /hi/about is the page /about in Hindi.
  const { language, path: pathname } = splitPath(request.nextUrl.pathname);
  const remember = (response: NextResponse) => {
    if (language) response.cookies.set(LANGUAGE_COOKIE, language, { path: '/', maxAge: 31_536_000, sameSite: 'lax', secure: isSecure(request) });
    return response;
  };

  const isMemberRoute = MEMBER_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );

  const isAdminRoute = ADMIN_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );

  const isConsultantRoute = CONSULTANT_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );

  // Tokens live in httpOnly cookies; the middleware only checks presence.
  // The access-token cookie expires with the token (15 min) while the
  // refresh-token cookie lasts 30 days, so either one means "has a session":
  // the API client refreshes the access token on the first 401.
  const hasAuthCookie = request.cookies.has('access_token') || request.cookies.has('refresh_token');

  // Signed-in users should not see the auth pages: /auth/callback sends them
  // to the home page for their role. `reauth` is set when the app found the
  // session dead, so the login page is shown instead of bouncing in a loop.
  const reauth = request.nextUrl.searchParams.has('reauth');
  if (hasAuthCookie && !reauth && (pathname.startsWith('/login') || pathname.startsWith('/register'))) {
    return remember(NextResponse.redirect(new URL('/auth/callback', request.url)));
  }

  // Admin and consultant routes: redirect non-authenticated users to login.
  // (Role enforcement itself happens client- and server-side; the middleware
  // only guarantees that anonymous visitors never reach these areas.)
  if ((isAdminRoute || isConsultantRoute) && !hasAuthCookie) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('callbackUrl', pathname);
    return remember(NextResponse.redirect(loginUrl));
  }

  // Unauthenticated users are sent to login, preserving the target page.
  if (isMemberRoute && !hasAuthCookie) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('callbackUrl', pathname);
    return remember(NextResponse.redirect(loginUrl));
  }

  // Always set here, so that nobody can send their own.
  const headers = new Headers(request.headers);
  headers.set(PATH_HEADER, pathname);
  headers.delete(LANGUAGE_HEADER);
  if (!language) return NextResponse.next({ request: { headers } });
  headers.set(LANGUAGE_HEADER, language);
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  return remember(NextResponse.rewrite(url, { request: { headers } }));
}

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};