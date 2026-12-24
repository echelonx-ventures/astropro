import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Request } from 'express';
import { Strategy, Profile } from 'passport-google-oauth20';
import { ConfigService } from '@nestjs/config';
import { currentScope } from '../../database/tenant-scope';
import { AuthService, OAuthResult } from './auth.service';
import { isLinkRequest, OAuthStateStore } from './oauth-state.store';

export const GOOGLE_CALLBACK = '/auth/oauth/google/callback';

/**
 * Google OAuth 2.0 strategy. Always registered; GoogleOAuthGuard keeps it from
 * running when the Google keys are not set.
 */
@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(
    private configService: ConfigService,
    private authService: AuthService,
  ) {
    super({
      clientID: configService.get<string>('oauth.googleClientId') || 'unset',
      clientSecret: configService.get<string>('oauth.googleClientSecret') || 'unset',
      callbackURL: configService.get<string>('oauth.googleCallbackUrl') || 'http://localhost/unset',
      scope: ['email', 'profile'],
      passReqToCallback: true,
      store: new OAuthStateStore(),
    } as any);
  }

  /** Every tenant has its own keys and address, and they can change while the site runs. */
  authenticate(req: Request, options?: object): void {
    // Passport makes a new object of this class for every request, so nothing here is shared with other tenants.
    const self = this as any;
    self._oauth2 = Object.assign(Object.create(self._oauth2), {
      _clientId: this.configService.get<string>('oauth.googleClientId'),
      _clientSecret: this.configService.get<string>('oauth.googleClientSecret'),
    });
    const { siteUrl } = currentScope();
    const callbackURL = siteUrl ? `${siteUrl}/api/v1${GOOGLE_CALLBACK}` : this.configService.get<string>('oauth.googleCallbackUrl');
    super.authenticate(req as any, { ...options, callbackURL } as any);
  }

  /** The return value becomes req.user in the callback route. */
  async validate(req: Request, accessToken: string, refreshToken: string, profile: Profile): Promise<OAuthResult> {
    const { id, name, photos, _json: claims } = profile;
    return this.authService.validateOAuthUser(
      {
        provider: 'google',
        providerId: id,
        email: claims.email ?? '',
        emailVerified: claims.email_verified === true || String(claims.email_verified) === 'true',
        firstName: name?.givenName || '',
        lastName: name?.familyName || '',
        avatarUrl: photos?.[0]?.value || undefined,
        accessToken,
        refreshToken: refreshToken || undefined,
      },
      {
        linkAccessToken: isLinkRequest(req) ? (req.cookies?.access_token ?? '') : undefined,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      },
    );
  }
}
