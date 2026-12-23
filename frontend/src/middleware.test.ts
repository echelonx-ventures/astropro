/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import middleware from './middleware';

function makeRequest(pathname: string, cookies: Record<string, string> = {}): NextRequest {
  const url = `http://localhost:3000${pathname}`;
  const request = new NextRequest(url);
  for (const [name, value] of Object.entries(cookies)) {
    request.cookies.set(name, value);
  }
  return request;
}

describe('middleware route guards', () => {
  const authCookie = { access_token: 'token' };

  it('redirects unauthenticated users away from /admin to login with callbackUrl', () => {
    const res = middleware(makeRequest('/admin'));
    expect(res.status).toBe(307);
    const location = res.headers.get('location');
    expect(location).toContain('/login');
    expect(location).toContain('callbackUrl=%2Fadmin');
  });

  it('redirects unauthenticated users away from every nested /admin route', () => {
    for (const path of ['/admin', '/admin/kyc', '/admin/emails/preview']) {
      const res = middleware(makeRequest(path));
      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toContain('/login');
    }
  });

  it('lets authenticated users through to /admin (role is enforced client- and server-side)', () => {
    const res = middleware(makeRequest('/admin', authCookie));
    expect(res.status).toBe(200);
  });

  it('redirects unauthenticated users away from /consultant routes', () => {
    for (const path of ['/consultant', '/consultant/dashboard', '/consultant/earnings']) {
      const res = middleware(makeRequest(path));
      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toContain('/login');
    }
  });

  it('lets authenticated users through to /consultant routes', () => {
    const res = middleware(makeRequest('/consultant/dashboard', authCookie));
    expect(res.status).toBe(200);
  });

  it('redirects unauthenticated users away from /user, /settings, /appointments, /ai-chat', () => {
    for (const path of ['/user', '/settings', '/appointments', '/ai-chat', '/documents', '/notifications']) {
      const res = middleware(makeRequest(path));
      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toContain('/login');
    }
  });

  it('does not guard public routes', () => {
    for (const path of ['/', '/about', '/consultants', '/pricing', '/contact', '/login', '/register', '/forgot-password', '/reset-password', '/verify-email']) {
      const res = middleware(makeRequest(path));
      expect(res.status).toBe(200);
    }
  });

  it('redirects authenticated users away from /login and /register to the role router', () => {
    for (const path of ['/login', '/register']) {
      const res = middleware(makeRequest(path, authCookie));
      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toContain('/auth/callback');
    }
  });

  it('shows the login page when the app flagged the session as dead (no redirect loop)', () => {
    const res = middleware(makeRequest('/login?reauth=1&callbackUrl=%2Fuser', authCookie));
    expect(res.status).toBe(200);
  });

  it('treats a refresh-token cookie alone as a session (access token expired)', () => {
    const res = middleware(makeRequest('/appointments', { refresh_token: 'r' }));
    expect(res.status).toBe(200);
  });

  it('allows 2FA and OAuth callback routes for unauthenticated users', () => {
    for (const path of ['/2fa-setup', '/2fa-verify', '/auth/callback']) {
      const res = middleware(makeRequest(path));
      expect(res.status).toBe(200);
    }
  });

  it('shows the legal pages to everyone', () => {
    for (const path of ['/terms', '/privacy', '/refunds']) {
      expect(middleware(makeRequest(path)).status).toBe(200);
    }
  });

  it('lets an unknown address through, so that it is not found', () => {
    expect(middleware(makeRequest('/no-such-page')).status).toBe(200);
  });

  it('ignores API routes (handled by the backend)', () => {
    const res = middleware(makeRequest('/api/admin/stats'));
    expect(res.status).toBe(200);
  });
});