import { randomBytes, timingSafeEqual } from 'crypto';
import { Request } from 'express';

const COOKIE = 'oauth_state';

const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const, // must survive the redirect back from Google
  path: '/',
});

/**
 * Ties the Google sign-in to the browser that started it: the state sent to
 * Google must come back together with the cookie set here. Without this, a
 * prepared link could sign someone in to an attacker's account.
 */
export class OAuthStateStore {
  store(req: Request, _meta: unknown, done: (error: Error | null, state?: string) => void): void {
    // "link" survives the round trip: connect Google to the signed-in account.
    const state = `${randomBytes(24).toString('hex')}.${req.query.link === '1' ? 'link' : 'login'}`;
    req.res!.cookie(COOKIE, state, { ...cookieOptions(), maxAge: 10 * 60 * 1000 });
    done(null, state);
  }

  verify(req: Request, state: unknown, done: (error: Error | null, ok: boolean, info?: unknown) => void): void {
    const expected = Buffer.from(String(req.cookies?.[COOKIE] ?? ''));
    const received = Buffer.from(String(state ?? ''));
    req.res!.clearCookie(COOKIE, cookieOptions());
    const ok = expected.length > 0 && expected.length === received.length && timingSafeEqual(expected, received);
    done(null, ok, ok ? undefined : { message: 'Sign-in was not started in this browser' });
  }
}

/** Only meaningful after verify() accepted the state. */
export const isLinkRequest = (req: Request): boolean => String(req.query.state ?? '').endsWith('.link');
