import { siteUrl } from '../../database/site-url';
import {
  Injectable,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { v4 as uuidv4 } from 'uuid';
import { Prisma, User } from '@prisma/client';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { CryptoService } from '../../common/crypto/crypto.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';

export interface OAuthUserData {
  provider: string;
  providerId: string;
  email: string;
  emailVerified: boolean;
  firstName: string;
  lastName: string;
  avatarUrl?: string;
  accessToken: string;
  refreshToken?: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface AuthResponse {
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    role: string;
    status: string;
    avatarUrl: string | null;
    emailVerified: boolean;
    lastLoginAt: Date | null;
  };
  tokens: TokenPair;
}

/** error is the code shown by the login or settings page. */
export type OAuthResult =
  | AuthResponse
  | { twoFactorToken: string }
  | { linked: true }
  | { error: string; linking?: boolean };

const TWO_FACTOR_ATTEMPTS = 5;
const TWO_FACTOR_LOCK_SECONDS = 1800;
const OAUTH_TWO_FACTOR_SECONDS = 300;
const REFRESH_OVERLAP_MS = 30_000;
const EMAIL_LINK_HOURS = 24;

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private jwtService: JwtService,
    private passwordService: PasswordService,
    private sessionService: SessionService,
    private configService: ConfigService,
    private notificationsService: NotificationsService,
    private cryptoService: CryptoService,
    private platformSettings: PlatformSettingsService,
  ) {}

  async register(dto: RegisterDto, ipAddress?: string, userAgent?: string): Promise<AuthResponse> {
    // Check if user already exists
    const existingUser = await this.prisma.user.findFirst({
      where: { email: dto.email.toLowerCase() },
    });

    if (existingUser) {
      throw new ConflictException('Email already registered');
    }

    // Validate consents
    if (!dto.consentTerms || !dto.consentPrivacy) {
      throw new BadRequestException('You must accept the Terms of Service and Privacy Policy');
    }

    if (dto.currency) this.platformSettings.requireCurrency(dto.currency);

    // Hash password
    const passwordHash = await this.passwordService.hash(dto.password);

    // Create user transaction
    const user = await this.prisma.$transaction(async (tx) => {
      // Create user
      const newUser = await tx.user.create({
        data: {
          email: dto.email.toLowerCase(),
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName,
          phone: dto.phone || null,
          timezone: dto.timezone || 'UTC',
          locale: dto.locale || 'en',
          currency: dto.currency ?? null,
          country: dto.country ?? this.onlyCountry(),
        },
      });

      // Create preferences
      await tx.userPreferences.create({
        data: {
          userId: newUser.id,
        },
      });

      // Record consents
      await tx.consent.createMany({
        data: [
          {
            userId: newUser.id,
            consentType: 'TERMS_OF_SERVICE',
            version: this.platformSettings.legalText('terms').version,
            ipAddress: ipAddress || null,
            userAgent: userAgent || null,
          },
          {
            userId: newUser.id,
            consentType: 'PRIVACY_POLICY',
            version: this.platformSettings.legalText('privacy').version,
            ipAddress: ipAddress || null,
            userAgent: userAgent || null,
          },
        ],
      });

      return newUser;
    });

    // Generate tokens
    const tokens = await this.generateTokenPair(user.id);

    // Store refresh token
    await this.sessionService.createRefreshToken(
      user.id,
      tokens.refreshToken,
      ipAddress,
      userAgent,
    );

    // The account works without it, and the page offers to send the link again.
    await this.sendVerificationEmail(user).catch((err: Error) =>
      console.error(`Verification email could not be sent to user ${user.id}: ${err.message}`),
    );

    return {
      user: this.mapUserResponse(user),
      tokens,
    };
  }

  async login(dto: LoginDto, ipAddress?: string, userAgent?: string): Promise<AuthResponse | { requiresTwoFactor: boolean }> {
    // Find user
    const user = await this.prisma.user.findFirst({
      where: { email: dto.email.toLowerCase() },
    });

    if (!user?.passwordHash) {
      // Take as long as a real check, so timing does not reveal who has an account.
      await this.passwordService.hash(dto.password);
      throw new UnauthorizedException('Invalid email or password');
    }

    // Check failed login attempts
    const failedAttemptsKey = `failed_login:${user.id}`;
    const failedAttempts = await this.redis.get(failedAttemptsKey);
    
    if (failedAttempts && parseInt(failedAttempts) >= 5) {
      const ttl = await this.redis.ttl(failedAttemptsKey);
      if (ttl > 0) {
        throw new ForbiddenException(`Account locked. Try again in ${Math.ceil(ttl / 60)} minutes`);
      }
    }

    // Verify password
    const isPasswordValid = await this.passwordService.verify(dto.password, user.passwordHash);
    
    if (!isPasswordValid) {
      // Increment failed attempts
      await this.redis.setex(failedAttemptsKey, 1800, String((parseInt(failedAttempts || '0') + 1)));
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException('Account is not active');
    }

    if (user.twoFactorEnabled) {
      if (!dto.twoFactorCode) {
        return { requiresTwoFactor: true };
      }
      if (!(await this.checkSecondFactor(user, dto.twoFactorCode))) {
        throw new UnauthorizedException('Invalid two-factor code');
      }
    }

    // Clear failed login attempts
    await this.redis.del(failedAttemptsKey);

    return this.startSession(user, 'password', ipAddress, userAgent);
  }

  /** The last step of every way to sign in. */
  private async startSession(
    user: User,
    method: 'password' | 'google',
    ipAddress?: string,
    userAgent?: string,
  ): Promise<AuthResponse> {
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        lastLoginIp: ipAddress || null,
      },
    });

    await this.audit(user.id, 'LOGIN_SUCCESS', { method, twoFactorUsed: user.twoFactorEnabled }, ipAddress, userAgent);

    const tokens = await this.generateTokenPair(user.id);
    await this.sessionService.createRefreshToken(user.id, tokens.refreshToken, ipAddress, userAgent);

    return {
      user: this.mapUserResponse(user),
      tokens,
    };
  }

  /** The audit trail is best effort: failing to write it must not lock users out. */
  private async audit(
    userId: string,
    action: string,
    newValues?: Prisma.InputJsonValue,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<void> {
    await this.prisma.auditLog
      .create({ data: { userId, action, entityType: 'User', entityId: userId, newValues, ipAddress, userAgent } })
      .catch((err: Error) => console.error(`Audit log entry ${action} failed: ${err.message}`));
  }

  /** Asks again for whatever the account signs in with, before a step that cannot be undone. */
  async confirmIdentity(userId: string, password?: string, code?: string): Promise<void> {
    const user = await this.requireUser(userId);
    if (user.passwordHash && !(password && (await this.passwordService.verify(password, user.passwordHash)))) {
      throw new BadRequestException('Your password is not correct');
    }
    if (user.twoFactorEnabled && !(code && (await this.checkSecondFactor(user, code)))) {
      throw new BadRequestException('The code is not correct');
    }
  }

  /**
   * Checks an authenticator code or a backup code, which is used up by this.
   *
   * The attempt is counted before the check and by account, so guessing the six
   * digits is hopeless even with the right password and many addresses.
   */
  private async checkSecondFactor(user: User, code: string): Promise<boolean> {
    const key = `failed_2fa:${user.id}`;
    if ((await this.redis.increment(key, TWO_FACTOR_LOCK_SECONDS)) > TWO_FACTOR_ATTEMPTS) {
      throw new ForbiddenException('Too many wrong codes. Please try again in 30 minutes');
    }

    const input = code.replace(/[^0-9a-z]/gi, '').toUpperCase();
    const valid = /^\d{6}$/.test(input)
      ? await this.sessionService.verifyTotp(this.readTwoFactorSecret(user), input)
      : await this.useBackupCode(user, input);
    if (valid) await this.redis.del(key);
    return valid;
  }

  private readTwoFactorSecret(user: User): string {
    return this.cryptoService.decrypt(JSON.parse(user.twoFactorSecret!));
  }

  private async useBackupCode(user: User, code: string): Promise<boolean> {
    if (!user.twoFactorBackupCodes) return false;
    const stored: string[] = JSON.parse(user.twoFactorBackupCodes);
    const remaining = stored.filter((hash) => hash !== this.hashToken(code));
    if (remaining.length === stored.length) return false;
    // Matching on the old list makes a code work once, even for two requests at the same moment.
    const { count } = await this.prisma.user.updateMany({
      where: { id: user.id, twoFactorBackupCodes: user.twoFactorBackupCodes },
      data: { twoFactorBackupCodes: JSON.stringify(remaining) },
    });
    return count === 1;
  }

  async forgotPassword(email: string): Promise<void> {
    // Always respond as if the email exists to avoid user enumeration.
    const user = await this.prisma.user.findFirst({
      where: { email: email.toLowerCase() },
      select: { id: true, firstName: true },
    });
    if (!user) {
      return;
    }

    // Generate a short-lived reset token (1 hour)
    const resetToken = uuidv4();
    const tokenHash = createHash('sha256').update(resetToken).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    // Store the reset token
    await this.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    // Send password reset email using template
    const frontendUrl = siteUrl(this.configService);
    const resetUrl = `${frontendUrl}/reset-password?token=${resetToken}`;

    await this.notificationsService.sendTemplatedEmail(
      user.id,
      'password-reset',
      {
        firstName: user.firstName,
        resetUrl,
        expiryHours: 1,
      },
    ).catch((err) => {
      // Logged in every environment (a silent failure here locks users out);
      // only the user id is logged, never the email address or the token.
      console.error(`Password reset email could not be queued for user ${user.id}: ${(err as Error).message}`);
    });
  }

  async resetPassword(token: string, password: string): Promise<void> {
    const invalid = () => new BadRequestException('Invalid or expired reset token');
    const tokenHash = this.hashToken(token);

    const resetToken = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { emailVerifiedAt: true } } },
    });
    if (!resetToken || resetToken.usedAt || resetToken.expiresAt < new Date()) throw invalid();

    const passwordHash = await this.passwordService.hash(password);

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.passwordResetToken.updateMany({
        where: { tokenHash, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (count === 0) throw invalid();
      // Older links still in the inbox stop working too.
      await tx.passwordResetToken.updateMany({
        where: { userId: resetToken.userId, usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.user.update({
        where: { id: resetToken.userId },
        // The link was sent to this address, so it belongs to the user.
        data: { passwordHash, emailVerifiedAt: resetToken.user.emailVerifiedAt ?? new Date() },
      });
    });

    await this.sessionService.revokeTokenChain(resetToken.userId);
    await this.audit(resetToken.userId, 'PASSWORD_RESET_COMPLETED');
  }

  /** Changes the password and signs out every other device. */
  async changePassword(userId: string, currentPassword: string, newPassword: string, refreshToken?: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.passwordHash) {
      throw new BadRequestException('Your account has no password yet. Use "Forgot password" on the login page to set one');
    }
    if (!(await this.passwordService.verify(currentPassword, user.passwordHash))) {
      throw new BadRequestException('Your current password is not correct');
    }

    const passwordHash = await this.passwordService.hash(newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null, ...(refreshToken && { tokenHash: { not: this.hashToken(refreshToken) } }) },
        data: { revokedAt: new Date() },
      });
    });
    await this.audit(userId, 'PASSWORD_CHANGED');
  }

  /**
   * Send welcome email to newly registered user
   */
  private async sendVerificationEmail(user: Pick<User, 'id' | 'email' | 'firstName'>): Promise<void> {
    const token = randomBytes(32).toString('hex');
    await this.redis.setex(
      `verify_email:${this.hashToken(token)}`,
      EMAIL_LINK_HOURS * 3600,
      JSON.stringify({ userId: user.id, email: user.email }),
    );
    const frontendUrl = siteUrl(this.configService);
    const verifyUrl = `${frontendUrl}/verify-email?token=${token}`;
    // Usually no email is set up during development.
    if (process.env.NODE_ENV === 'development') console.log(`Email confirmation link: ${verifyUrl}`);
    await this.notificationsService.sendTemplatedEmail(user.id, 'verify-email', {
      firstName: user.firstName,
      verifyUrl,
      expiryHours: EMAIL_LINK_HOURS,
    });
  }

  async resendVerificationEmail(userId: string): Promise<void> {
    const user = await this.requireUser(userId);
    if (!user.emailVerifiedAt) await this.sendVerificationEmail(user);
  }

  /** The link can be used again until it expires: a second click must not look like a failure. */
  async verifyEmail(token: string): Promise<void> {
    const stored = await this.redis.get(`verify_email:${this.hashToken(token)}`);
    if (!stored) throw new BadRequestException('This link is invalid or has expired. Please ask for a new one.');

    const { userId, email } = JSON.parse(stored) as { userId: string; email: string };
    // Only for the address the link was sent to.
    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, email, emailVerifiedAt: null },
      data: { emailVerifiedAt: new Date() },
    });
    if (count === 0) return;

    await this.audit(userId, 'EMAIL_VERIFIED');
    const { firstName } = await this.requireUser(userId);
    await this.sendWelcomeEmail(userId, firstName, email).catch((err: Error) =>
      console.error(`Welcome email could not be sent to user ${userId}: ${err.message}`),
    );
  }

  private async sendWelcomeEmail(userId: string, firstName: string, email: string): Promise<void> {
    await this.notificationsService.sendTemplatedEmail(
      userId,
      'welcome',
      { firstName, email },
    );
  }

  async refreshTokens(refreshToken: string, ipAddress?: string): Promise<TokenPair> {
    // Hash the token to look it up
    const tokenHash = this.hashToken(refreshToken);

    // Find refresh token
    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
    });

    if (!storedToken) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Two tabs, or two requests of one page, often refresh at the same moment.
    // The one that comes second gets its own pair instead of being thrown out.
    const justRotated =
      Boolean(storedToken.revokedAt && storedToken.replacedByTokenHash) &&
      Date.now() - storedToken.revokedAt!.getTime() < REFRESH_OVERLAP_MS;

    if (storedToken.revokedAt && !justRotated) {
      // An exchanged token that turns up later was probably stolen: end every
      // session. One revoked by a logout or password change is merely dead.
      if (storedToken.replacedByTokenHash) await this.sessionService.revokeTokenChain(storedToken.userId);
      throw new UnauthorizedException('Refresh token has been revoked');
    }

    if (storedToken.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token has expired');
    }

    // Generate new token pair
    const tokens = await this.generateTokenPair(storedToken.userId);

    if (!justRotated) {
      await this.prisma.refreshToken.update({
        where: { tokenHash },
        data: {
          revokedAt: new Date(),
          replacedByTokenHash: this.hashToken(tokens.refreshToken),
        },
      });
    }

    await this.sessionService.createRefreshToken(
      storedToken.userId,
      tokens.refreshToken,
      ipAddress,
    );

    return tokens;
  }

  async verifyAccessToken(token: string): Promise<{ jti?: string; sub?: string }> {
    return this.jwtService.verifyAsync(token);
  }

  async logout(userId: string, accessTokenJti: string, refreshToken: string, allDevices: boolean = false): Promise<void> {
    if (allDevices) {
      await this.sessionService.revokeTokenChain(userId);
    } else {
      const tokenHash = this.hashToken(refreshToken);
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash, userId },
        data: { revokedAt: new Date() },
      });
    }

    // Audit log
    await this.prisma.auditLog.create({
      data: {
        userId,
        action: allDevices ? 'LOGOUT_ALL_DEVICES' : 'LOGOUT',
        entityType: 'User',
        entityId: userId,
        newValues: { accessTokenJti },
      },
    }).catch((err) => {
      this.configService.get('NODE_ENV') !== 'production' && console.warn('Audit log failed:', err);
    });

    // Blacklist the current access token so it cannot be reused
    // until it expires naturally.
    await this.redis.setex(`blacklist:token:${accessTokenJti}`, 900, '1');
  }

  /** Google has confirmed who this is; decide which account, if any, they get into. */
  async validateOAuthUser(
    data: OAuthUserData,
    context: { linkAccessToken?: string; ipAddress?: string; userAgent?: string } = {},
  ): Promise<OAuthResult> {
    const { provider, providerId, accessToken, refreshToken } = data;
    const grant = { accessToken, refreshToken, tokenExpiresAt: new Date(Date.now() + 3600000) };

    const account = await this.prisma.oauthAccount.findFirst({
      where: { provider, providerAccountId: providerId },
      include: { user: true },
    });

    if (context.linkAccessToken !== undefined) {
      const signedIn = await this.verifyAccessToken(context.linkAccessToken).catch(() => null);
      if (!signedIn?.sub) return { error: 'oauth_failed', linking: true };
      if (account && account.userId !== signedIn.sub) return { error: 'oauth_in_use', linking: true };
      if (!account) {
        await this.prisma.oauthAccount.create({
          data: { userId: signedIn.sub, provider, providerAccountId: providerId, ...grant },
        });
        await this.audit(signedIn.sub, 'OAUTH_LINKED', { provider });
      }
      return { linked: true };
    }

    let user: User;
    if (account) {
      user = account.user;
      await this.prisma.oauthAccount.update({ where: { id: account.id }, data: grant });
    } else {
      if (!data.email || !data.emailVerified) return { error: 'oauth_unverified' };
      const existing = await this.prisma.user.findFirst({ where: { email: data.email.toLowerCase() } });
      if (existing) {
        // Nobody has shown that this account's address is theirs. Someone may have
        // signed up with another person's address and be waiting for them to
        // join it, so the owner has to sign in or reset the password first.
        if (!existing.emailVerifiedAt) return { error: 'oauth_link_required' };
        await this.prisma.oauthAccount.create({
          data: { userId: existing.id, provider, providerAccountId: providerId, ...grant },
        });
        user = existing;
      } else {
        user = await this.createOAuthUser(data, grant);
      }
    }

    if (user.status !== 'ACTIVE') return { error: 'account_inactive' };

    if (user.twoFactorEnabled) {
      const twoFactorToken = randomBytes(32).toString('hex');
      await this.redis.setex(`oauth_2fa:${this.hashToken(twoFactorToken)}`, OAUTH_TWO_FACTOR_SECONDS, user.id);
      return { twoFactorToken };
    }
    return this.startSession(user, 'google', context.ipAddress, context.userAgent);
  }

  /** Second step of a Google sign-in for a user with two-factor on. */
  async completeOAuthTwoFactor(twoFactorToken: string, code: string, ipAddress?: string, userAgent?: string): Promise<AuthResponse> {
    const expired = () => new UnauthorizedException('This sign-in has expired. Please start again');
    const key = `oauth_2fa:${this.hashToken(twoFactorToken)}`;
    const userId = await this.redis.get(key);
    const user = userId ? await this.prisma.user.findUnique({ where: { id: userId } }) : null;
    if (!user || user.status !== 'ACTIVE') throw expired();

    if (!(await this.checkSecondFactor(user, code))) throw new BadRequestException('Invalid two-factor code');
    if (!(await this.redis.take(key))) throw expired();
    return this.startSession(user, 'google', ipAddress, userAgent);
  }

  /** Nobody has to be asked for it where a site works in one country. */
  private onlyCountry(): string | null {
    const countries = this.platformSettings.countries();
    return countries.length === 1 ? countries[0] : null;
  }

  private createOAuthUser(
    data: OAuthUserData,
    grant: { accessToken: string; refreshToken?: string; tokenExpiresAt: Date },
  ): Promise<User> {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: data.email.toLowerCase(),
          firstName: data.firstName || 'User',
          lastName: data.lastName || '',
          avatarUrl: data.avatarUrl || null,
          passwordHash: null,
          timezone: 'UTC',
          locale: 'en',
          country: this.onlyCountry(),
          emailVerifiedAt: new Date(),
        },
      });
      await tx.userPreferences.create({ data: { userId: user.id } });
      await tx.oauthAccount.create({
        data: { userId: user.id, provider: data.provider, providerAccountId: data.providerId, ...grant },
      });
      await tx.consent.createMany({
        data: ['TERMS_OF_SERVICE' as const, 'PRIVACY_POLICY' as const].map((consentType) => ({
          userId: user.id,
          consentType,
          version: this.platformSettings.legalText(consentType === 'TERMS_OF_SERVICE' ? 'terms' : 'privacy').version,
          ipAddress: null,
          userAgent: 'OAuth registration',
        })),
      });
      return user;
    });
  }

  private async requireUser(userId: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  /** First step of turning two-factor on; it takes effect in verifyTwoFactor. */
  async setupTwoFactor(userId: string) {
    const user = await this.requireUser(userId);
    if (user.twoFactorEnabled) throw new BadRequestException('Two-factor is already enabled');

    const { secret, otpauthUrl, backupCodes } = await this.sessionService.generateTotpSecret();
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        twoFactorSecret: JSON.stringify(this.cryptoService.encrypt(secret)),
        twoFactorBackupCodes: JSON.stringify(backupCodes.map((code) => this.hashToken(code))),
      },
    });
    await this.audit(userId, '2FA_SETUP_INITIATED');

    return { secret, otpauthUrl, backupCodes };
  }

  // A wrong code below is a 400, not a 401: the session itself is fine, and the
  // website answers a 401 by renewing the session and going to the login page.

  async verifyTwoFactor(userId: string, code: string) {
    const user = await this.requireUser(userId);
    if (!user.twoFactorSecret) throw new BadRequestException('2FA setup not initiated');
    if (user.twoFactorEnabled) throw new BadRequestException('Two-factor is already enabled');
    if (!(await this.sessionService.verifyTotp(this.readTwoFactorSecret(user), code))) {
      throw new BadRequestException('Invalid verification code');
    }

    await this.prisma.user.update({ where: { id: userId }, data: { twoFactorEnabled: true } });
    await this.audit(userId, '2FA_ENABLED');
    return { enabled: true };
  }

  async disableTwoFactor(userId: string, code: string) {
    const user = await this.requireUser(userId);
    if (!user.twoFactorEnabled) throw new BadRequestException('Two-factor is not enabled');
    if (!(await this.checkSecondFactor(user, code))) throw new BadRequestException('Invalid code');

    await this.prisma.user.update({
      where: { id: userId },
      data: { twoFactorEnabled: false, twoFactorSecret: null, twoFactorBackupCodes: null },
    });
    await this.audit(userId, '2FA_DISABLED');
    return { disabled: true };
  }

  /** Replaces all backup codes. */
  async regenerateBackupCodes(userId: string, code: string) {
    const user = await this.requireUser(userId);
    if (!user.twoFactorEnabled) throw new BadRequestException('Two-factor is not enabled');
    if (!(await this.checkSecondFactor(user, code))) throw new BadRequestException('Invalid code');

    const backupCodes = this.sessionService.generateBackupCodes();
    await this.prisma.user.update({
      where: { id: userId },
      data: { twoFactorBackupCodes: JSON.stringify(backupCodes.map((backupCode) => this.hashToken(backupCode))) },
    });
    await this.audit(userId, '2FA_BACKUP_CODES_REPLACED');
    return { backupCodes };
  }

  private async generateTokenPair(userId: string): Promise<TokenPair> {
    const jti = uuidv4();
    const expiresIn = this.configService.get<number>('jwt.accessExpirationSeconds') || 900;

    const accessToken = await this.jwtService.signAsync(
      { sub: userId, jti },
      { expiresIn },
    );

    const refreshToken = uuidv4();

    return {
      accessToken,
      refreshToken,
      expiresIn,
    };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private mapUserResponse(user: any) {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      status: user.status,
      avatarUrl: user.avatarUrl,
      emailVerified: Boolean(user.emailVerifiedAt),
      lastLoginAt: user.lastLoginAt,
    };
  }
}
