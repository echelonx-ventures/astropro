import { NextRequest, NextResponse } from 'next/server';

const PUBLIC_ROUTES = [
  '/',
  '/about',
  '/consultants',
  '/pricing',
  '/contact',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/astrology',
];

const ADMIN_ROUTES = ['/admin'];
const CONSULTANT_ROUTES = ['/consultant'];

export default function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isPublicRoute = PUBLIC_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );

  const isAdminRoute = ADMIN_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );

  const isConsultantRoute = CONSULTANT_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );

  // Auth token is stored in httpOnly cookies; the middleware checks for the
  // presence of the access-token cookie only (it cannot read the value).
  const hasAuthCookie = request.cookies.has('access_token');

  // Authenticated users should not see the auth pages.
  if (hasAuthCookie && (pathname.startsWith('/login') || pathname.startsWith('/register'))) {
    return NextResponse.redirect(new URL('/user', request.url));
  }

  // Admin and consultant routes: redirect non-authenticated users to login.
  // (Role enforcement itself happens client- and server-side; the middleware
  // only guarantees that anonymous visitors never reach these areas.)
  if ((isAdminRoute || isConsultantRoute) && !hasAuthCookie) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('callbackUrl', pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Authenticated users only: /2fa-setup, /2fa-verify, /auth (OAuth callbacks).
  // These are handled by the server-side auth check (would redirect to login
  // if unauthenticated even without the middleware guard below).
  const isAuthRoute = pathname.startsWith('/2fa-') || pathname.startsWith('/auth');

  // Unauthenticated users are sent to login, preserving the target page.
  if (!hasAuthCookie && !isPublicRoute && !isAdminRoute && !isConsultantRoute && !isAuthRoute && !pathname.startsWith('/api/')) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('callbackUrl', pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};