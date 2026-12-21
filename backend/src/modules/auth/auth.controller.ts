import { Controller, Post, Body, Req, Res, HttpCode, HttpStatus, Get, Query, Delete, UnauthorizedException, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { Public } from '../../common/decorators/public.decorator';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { VerifyTwoFactorDto, DisableTwoFactorDto } from './dto/two-factor.dto';
import { GoogleOAuthGuard } from './google-oauth.guard';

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
      this.clearCookies(res);
      throw new UnauthorizedException('Refresh token missing');
    }

    let tokens;
    try {
      tokens = await this.authService.refreshTokens(refreshToken, req.ip);
    } catch (err) {
      // A dead session must not leave stale cookies behind: the web app's
      // middleware treats their presence as "signed in".
      this.clearCookies(res);
      throw err;
    }

    this.setCookies(res, tokens);
    return { data: tokens };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Logout and revoke tokens' })
  async logout(
    @Body() body: { refreshToken: string; allDevices?: boolean },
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

    this.clearCookies(res);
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
    @Body() body: { token: string; password: string },
  ) {
    await this.authService.resetPassword(body.token, body.password);
    return { data: { message: 'Password reset successfully' } };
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
    const frontendUrl = this.configService.get<string>('app.frontendUrl') || 'http://localhost:3000';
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
    // GoogleStrategy.validate() attaches { user, tokens } to req.user on
    // success; on a denied or failed sign-in it is empty.
    const authResult = req.user as { user: any; tokens: any } | undefined;
    const frontendUrl = this.configService.get<string>('app.frontendUrl') || 'http://localhost:3000';

    if (!authResult || !authResult.tokens) {
      return res.redirect(`${frontendUrl}/login?error=oauth_failed`);
    }

    this.setCookies(res, authResult.tokens);
    // /auth/callback sends the user to the home page for their role.
    return res.redirect(`${frontendUrl}/auth/callback`);
  }

  @Post('oauth/link')
  @ApiOperation({ summary: 'Link OAuth account to current user' })
  @HttpCode(HttpStatus.OK)
  async linkOAuthAccount(
    @Req() req: Request,
    @Body() body: { provider: string; providerId: string; accessToken: string; refreshToken?: string },
  ) {
    // This would be used for account linking from settings
    // For now, just return success
    return { data: { success: true } };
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
    @Body() dto: DisableTwoFactorDto,
  ) {
    const result = await this.authService.disableTwoFactor(req.user!.id, dto.code);
    return { data: result };
  }

  @Get('2fa/backup-codes')
  @ApiOperation({ summary: 'Generate fresh backup codes' })
  async getBackupCodes(@Req() req: Request) {
    const result = await this.authService.regenerateBackupCodes(req.user!.id);
    return { data: result };
  }

  /** Clears the session cookies with the same attributes they were set with. */
  private clearCookies(res: Response) {
    const isProd = (process.env.NODE_ENV || 'development') === 'production';
    for (const name of ['access_token', 'refresh_token']) {
      res.clearCookie(name, { httpOnly: true, secure: isProd, sameSite: 'lax', path: '/' });
    }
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
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
      path: '/', // must be reachable by the frontend for refresh
    });
  }
}
