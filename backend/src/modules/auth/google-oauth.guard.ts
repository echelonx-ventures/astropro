import { ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthGuard } from '@nestjs/passport';

/**
 * Runs the Passport Google strategy on the OAuth routes when Google sign-in
 * is configured (GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET).
 *
 * - Not configured: the guard lets the request through and the controller
 *   redirects to the web app's login page with `error=oauth_unavailable`.
 * - Configured, start route: Passport redirects to Google.
 * - Configured, callback: a denied/failed sign-in does not throw a JSON 401
 *   at the browser; `req.user` stays empty and the controller redirects to
 *   the login page with `error=oauth_failed`.
 */
@Injectable()
export class GoogleOAuthGuard extends AuthGuard('google') {
  constructor(private readonly config: ConfigService) {
    super();
  }

  isConfigured(): boolean {
    return Boolean(
      this.config.get<string>('oauth.googleClientId') && this.config.get<string>('oauth.googleClientSecret'),
    );
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.isConfigured()) return true;
    try {
      return (await super.canActivate(context)) as boolean;
    } catch {
      return true;
    }
  }

  handleRequest<TUser = unknown>(err: unknown, user: TUser): TUser {
    return (err ? undefined : user) as TUser;
  }
}
