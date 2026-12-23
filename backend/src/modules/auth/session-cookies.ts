import { Response } from 'express';

export function sessionCookieOptions() {
  return { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/' };
}

/** Clears the session cookies with the same attributes they were set with. */
export function clearSessionCookies(res: Response) {
  for (const name of ['access_token', 'refresh_token']) {
    res.clearCookie(name, sessionCookieOptions());
  }
}
