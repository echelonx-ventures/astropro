import { siteUrl } from '../../database/site-url';
import { Controller, Post, Body, Req, Res, HttpCode, HttpStatus, Get, UnauthorizedException, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { Public } from '../../common/decorators/public.decorator';
import { clearSessionCookies, sessionCookieOptions } from './session-cookies';
import { AuthService, OAuthResult } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterWithCodeDto, RequestCodeDto, UseCodeDto } from './dto/sign-in-code.dto';
import { LogoutDto } from './dto/logout.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/password.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { VerifyTwoFactorDto, SecondFactorDto } from './dto/two-factor.dto';
import { GoogleOAuthGuard } from './google-oauth.guard';

const OAUTH_TWO_FACTOR_COOKIE = 'oauth_2fa';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private configService: ConfigService,
  ) {}

  @Public()
  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register a new user account' })
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.register(
      dto,
      req.ip,
      req.headers['user-agent'] as string,
    );

    this.setCookies(res, result.tokens);
    return { data: result };
  }

  @Public()
  @Post('login')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate user and return tokens' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(
      dto,
      req.ip,
      req.headers['user-agent'] as string,
    );

    if ('requiresTwoFactor' in result) {
      return { data: result };
    }

    this.setCookies(res, result.tokens);
    return { data: result };
  }

  @Public()
  @Post('code')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send a code to sign in with, to an email address or a mobile number' })
  async requestCode(@Body() { to, language }: RequestCodeDto) {
    await this.authService.requestCode(to, language);
    return { data: { sent: true } };
  }

  @Public()
  @Post('code/verify')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in with the code, or get a token to create an account with' })
  async useCode(@Body() { to, code }: UseCodeDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.useCode(to, code, req.ip, req.headers['user-agent']);
    if ('signUpToken' in result) return { data: result };
    if ('twoFactorToken' in result) {
      this.setTwoFactorCookie(res, result.twoFactorToken);
      return { data: { requiresTwoFactor: true, passwordRemoved: result.passwordRemoved } };
    }
    this.setCookies(res, result.tokens);
    return { data: result };
  }

  @Public()
  @Post('code/register')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create an account after the code was right' })
  async registerWithCode(@Body() dto: RegisterWithCodeDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.registerWithCode(dto, req.ip, req.headers['user-agent']);
    this.setCookies(res, result.tokens);
    return { data: result };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Refresh access token using refresh token' })
  async refresh(
    @Body() dto: RefreshTokenDto | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    // The refresh token is stored in an httpOnly cookie, which browser
    // clients cannot read; prefer an explicit body token (non-browser
    // clients) and fall back to the cookie.
    const refreshToken = dto?.refreshToken || (req.cookies?.refresh_token as string | undefined);

    if (!refreshToken) {
      clearSessionCookies(res);
      throw new UnauthorizedException('Refresh token missing');
    }

    let tokens;
    try {
      tokens = await this.authService.refreshTokens(refreshToken, req.ip);
    } catch (err) {
      // A dead session must not leave stale cookies behind: the web app's
      // middleware treats their presence as "signed in".
      clearSessionCookies(res);
      throw err;
    }

    this.setCookies(res, tokens);
    return { data: tokens };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Logout and revoke tokens' })
  async logout(
    @Body() body: LogoutDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    // Decode the access token being used so its jti can be blacklisted.
    const authHeader = req.headers.authorization;
    const accessToken = authHeader?.startsWith('Bearer ')
      ? authHeader.substring(7)
      : (req.cookies?.access_token as string | undefined);

    let jti = '';
    if (accessToken) {
      try {
        const payload = await this.authService.verifyAccessToken(accessToken);
        jti = payload.jti || '';
      } catch {
        // Token already invalid - nothing to blacklist.
      }
    }

    // The refresh token is httpOnly: prefer the body value, fall back to the
    // cookie so browser sessions can log out without exposing the token.
    const refreshToken = body.refreshToken || (req.cookies?.refresh_token as string | undefined) || '';

    await this.authService.logout(req.user!.id, jti, refreshToken, body.allDevices || false);

    clearSessionCookies(res);
    return { data: { success: true } };
  }

  @Public()
  @Post('forgot-password')
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request password reset email' })
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.authService.forgotPassword(dto.email);
    return { data: { message: 'Password reset link sent to your email' } };
  }

  @Public()
  @Post('reset-password')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reset password with token' })
  async resetPassword(
    @Body() body: ResetPasswordDto,
  ) {
    await this.authService.resetPassword(body.token, body.password);
    return { data: { message: 'Password reset successfully' } };
  }

  @Public()
  @Post('verify-email')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm an email address with the link that was sent to it' })
  async verifyEmail(@Body() { token }: VerifyEmailDto) {
    await this.authService.verifyEmail(token);
    return { data: { verified: true } };
  }

  @Post('verify-email/resend')
  @Throttle({ default: { limit: 5, ttl: 600_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send the confirmation link again' })
  async resendVerificationEmail(@Req() req: Request) {
    await this.authService.resendVerificationEmail(req.user!.id);
    return { data: { sent: true } };
  }

  // ============================================
  // OAuth / Google Login
  // ============================================

  @Public()
  @Get('oauth/google')
  @UseGuards(GoogleOAuthGuard)
  @ApiOperation({ summary: 'Initiate Google OAuth flow' })
  async googleOAuth(@Res() res: Response) {
    // When Google sign-in is configured, GoogleOAuthGuard redirects to Google
    // and this handler never runs. Reaching it means it is not configured.
    const frontendUrl = siteUrl(this.configService);
    return res.redirect(`${frontendUrl}/login?error=oauth_unavailable`);
  }

  @Public()
  @Get('oauth/google/callback')
  @UseGuards(GoogleOAuthGuard)
  @ApiOperation({ summary: 'Google OAuth callback' })
  async googleOAuthCallback(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    // What GoogleStrategy.validate() returned; empty on a denied or failed sign-in.
    const result = req.user as unknown as OAuthResult | undefined;
    const frontendUrl = siteUrl(this.configService);

    if (!result) return res.redirect(`${frontendUrl}/login?error=oauth_failed`);
    if ('error' in result) {
      return res.redirect(`${frontendUrl}/${result.linking ? 'settings' : 'login'}?error=${result.error}`);
    }
    if ('linked' in result) return res.redirect(`${frontendUrl}/settings?linked=google`);
    if ('twoFactorToken' in result) {
      this.setTwoFactorCookie(res, result.twoFactorToken);
      return res.redirect(`${frontendUrl}/2fa-verify`);
    }

    this.setCookies(res, result.tokens);
    // /auth/callback sends the user to the home page for their role.
    return res.redirect(`${frontendUrl}/auth/callback`);
  }

  @Public()
  @Post('oauth/2fa')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Finish a sign-in with Google or a code with the second factor' })
  async oauthTwoFactor(
    @Body() dto: SecondFactorDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.completeOAuthTwoFactor(
      String(req.cookies?.[OAUTH_TWO_FACTOR_COOKIE] ?? ''),
      dto.code,
      req.ip,
      req.headers['user-agent'],
    );
    res.clearCookie(OAUTH_TWO_FACTOR_COOKIE, sessionCookieOptions());
    this.setCookies(res, result.tokens);
    return { data: result };
  }

  // ============================================
  // Two-Factor Authentication
  // ============================================

  @Post('2fa/setup')
  @ApiOperation({ summary: 'Setup TOTP two-factor authentication' })
  @HttpCode(HttpStatus.OK)
  async setupTwoFactor(@Req() req: Request) {
    const result = await this.authService.setupTwoFactor(req.user!.id);
    return { data: result };
  }

  @Post('2fa/verify')
  @ApiOperation({ summary: 'Verify TOTP code and enable 2FA' })
  @HttpCode(HttpStatus.OK)
  async verifyTwoFactor(
    @Req() req: Request,
    @Body() dto: VerifyTwoFactorDto,
  ) {
    const result = await this.authService.verifyTwoFactor(req.user!.id, dto.code);
    return { data: result };
  }

  @Post('2fa/disable')
  @ApiOperation({ summary: 'Disable two-factor authentication' })
  @HttpCode(HttpStatus.OK)
  async disableTwoFactor(
    @Req() req: Request,
    @Body() dto: SecondFactorDto,
  ) {
    const result = await this.authService.disableTwoFactor(req.user!.id, dto.code);
    return { data: result };
  }

  @Post('2fa/backup-codes/regenerate')
  @ApiOperation({ summary: 'Replace the backup codes' })
  @HttpCode(HttpStatus.OK)
  async regenerateBackupCodes(@Req() req: Request, @Body() dto: SecondFactorDto) {
    const result = await this.authService.regenerateBackupCodes(req.user!.id, dto.code);
    return { data: result };
  }

  private setTwoFactorCookie(res: Response, token: string) {
    res.cookie(OAUTH_TWO_FACTOR_COOKIE, token, { ...sessionCookieOptions(), maxAge: 5 * 60 * 1000 });
  }

  private setCookies(res: Response, tokens: { accessToken: string; refreshToken: string; expiresIn: number }) {
    const nodeEnv = process.env.NODE_ENV || 'development';
    const isProd = nodeEnv === 'production';

    // Tokens are also returned in the response body so non-browser and
    // Bearer-token clients can use them; the cookies cover the browser.
    res.cookie('access_token', tokens.accessToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax', // cross-origin SPA -> API requires lax in dev
      maxAge: tokens.expiresIn * 1000,
      path: '/',
    });

    res.cookie('refresh_token', tokens.refreshToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      maxAge: (this.configService.get<number>('jwt.refreshExpirationSeconds') ?? 30 * 86_400) * 1000,
      path: '/', // must be reachable by the frontend for refresh
    });
  }
}
