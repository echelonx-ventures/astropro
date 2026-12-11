import { Controller, Post, Body, Req, Res, HttpCode, HttpStatus, Get, Query, Delete, UnauthorizedException } from '@nestjs/common';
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
      throw new UnauthorizedException('Refresh token missing');
    }

    const tokens = await this.authService.refreshTokens(
      refreshToken,
      req.ip,
    );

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
    const nodeEnv = process.env.NODE_ENV || 'development';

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

    res.clearCookie('access_token', {
      httpOnly: true,
      secure: nodeEnv === 'production',
      sameSite: nodeEnv === 'production' ? 'strict' : 'lax',
    });
    res.clearCookie('refresh_token', {
      httpOnly: true,
      secure: nodeEnv === 'production',
      sameSite: nodeEnv === 'production' ? 'strict' : 'lax',
    });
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
  @ApiOperation({ summary: 'Initiate Google OAuth flow' })
  @HttpCode(HttpStatus.OK)
  async googleOAuth(@Res({ passthrough: true }) res: Response) {
    // This endpoint will be intercepted by the Passport Google strategy
    // and redirect to Google. We don't reach here.
    return { message: 'Redirecting to Google...' };
  }

  @Public()
  @Get('oauth/google/callback')
  @ApiOperation({ summary: 'Google OAuth callback' })
  @HttpCode(HttpStatus.OK)
  async googleOAuthCallback(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    // The GoogleStrategy.validate() method runs first and attaches
    // the user to req.user
    const authResult = req.user as { user: any; tokens: any } | undefined;

    if (!authResult || !authResult.tokens) {
      // Redirect to frontend login with error
      const frontendUrl = this.configService.get<string>('app.frontendUrl') || 'http://localhost:3000';
      return res.redirect(`${frontendUrl}/login?error=oauth_failed`);
    }

    // Set cookies and redirect to dashboard
    this.setCookies(res, authResult.tokens);

    const frontendUrl = this.configService.get<string>('app.frontendUrl') || 'http://localhost:3000';
    return res.redirect(`${frontendUrl}/user`);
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
