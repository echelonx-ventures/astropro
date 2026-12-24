import { ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';

/**
 * Runs the Passport Google strategy on the OAuth routes when Google sign-in
 * is switched on and has its keys.
 *
 * - Otherwise: the guard lets the request through and the controller
 *   redirects to the web app's login page with `error=oauth_unavailable`.
 * - Available, start route: Passport redirects to Google.
 * - Available, callback: a denied/failed sign-in does not throw a JSON 401
 *   at the browser; `req.user` stays empty and the controller redirects to
 *   the login page with `error=oauth_failed`.
 */
@Injectable()
export class GoogleOAuthGuard extends AuthGuard('google') {
  constructor(private readonly settings: PlatformSettingsService) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.settings.signIn().google) return true;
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
