import {
  HttpCode,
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
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { CryptoService } from '../../common/crypto/crypto.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

export interface OAuthUserData {
  provider: string;
  providerId: string;
  email: string;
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
    lastLoginAt: Date | null;
  };
  tokens: TokenPair;
}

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
  ) {}

  async register(dto: RegisterDto, ipAddress?: string, userAgent?: string): Promise<AuthResponse> {
    // Check if user already exists
    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });

    if (existingUser) {
      throw new ConflictException('Email already registered');
    }

    // Validate consents
    if (!dto.consentTerms || !dto.consentPrivacy) {
      throw new BadRequestException('You must accept the Terms of Service and Privacy Policy');
    }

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
          currency: dto.currency || 'USD',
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
            version: '2.1',
            ipAddress: ipAddress || null,
            userAgent: userAgent || null,
          },
          {
            userId: newUser.id,
            consentType: 'PRIVACY_POLICY',
            version: '2.1',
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

    // Send welcome email after registration
    await this.sendWelcomeEmail(user.id, user.firstName, user.email).catch((err) => {
      this.configService.get('NODE_ENV') !== 'production' && console.error('Welcome email failed:', err);
    });

    return {
      user: this.mapUserResponse(user),
      tokens,
    };
  }

  async login(dto: LoginDto, ipAddress?: string, userAgent?: string): Promise<AuthResponse | { requiresTwoFactor: boolean }> {
    // Find user
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException('Account is not active');
    }

    if (!user.passwordHash) {
      throw new UnauthorizedException('Invalid email or password');
    }

    // Check failed login attempts
    const failedAttemptsKey = `failed_login:${user.email}`;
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

    // Check 2FA
    if (user.twoFactorEnabled) {
      if (!dto.twoFactorCode) {
        return { requiresTwoFactor: true };
      }

      // Decrypt the TOTP secret from storage
      const secretData = JSON.parse(user.twoFactorSecret!);
      const decryptedSecret = this.cryptoService.decrypt(secretData);

      const isValid2FA = await this.sessionService.verifyTotp(
        decryptedSecret,
        dto.twoFactorCode,
      );

      if (!isValid2FA) {
        throw new UnauthorizedException('Invalid two-factor code');
      }
    }

    // Clear failed login attempts
    await this.redis.del(failedAttemptsKey);

    // Update last login
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        lastLoginIp: ipAddress || null,
      },
    });

    // Audit log
    await this.prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'LOGIN_SUCCESS',
        entityType: 'User',
        entityId: user.id,
        ipAddress,
        userAgent,
        newValues: { method: 'password', twoFactorUsed: !!user.twoFactorEnabled },
      },
    }).catch((err) => {
      this.configService.get('NODE_ENV') !== 'production' && console.warn('Audit log failed:', err);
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

    return {
      user: this.mapUserResponse(user),
      tokens,
    };
  }

  async forgotPassword(email: string): Promise<void> {
    // Always respond as if the email exists to avoid user enumeration.
    const user = await this.prisma.user.findUnique({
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
    const frontendUrl = this.configService.get<string>('app.frontendUrl') || 'http://localhost:3000';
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
    const tokenHash = createHash('sha256').update(token).digest('hex');

    const resetToken = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });

    if (!resetToken || resetToken.usedAt || resetToken.expiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired reset token');
    }

    // Hash new password
    const passwordHash = await this.passwordService.hash(password);

    // Update user password and mark token as used
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: resetToken.userId },
        data: { passwordHash },
      }),
      this.prisma.passwordResetToken.update({
        where: { tokenHash },
        data: { usedAt: new Date() },
      }),
    ]);

    // Revoke all refresh tokens for security
    await this.sessionService.revokeTokenChain(resetToken.userId);

    // Audit log
    await this.prisma.auditLog.create({
      data: {
        userId: resetToken.userId,
        action: 'PASSWORD_RESET_COMPLETED',
        entityType: 'User',
        entityId: resetToken.userId,
      },
    }).catch((err) => {
      this.configService.get('NODE_ENV') !== 'production' && console.warn('Audit log failed:', err);
    });
  }

  /**
   * Send welcome email to newly registered user
   */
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

    if (storedToken.revokedAt) {
      // Token reuse detected - revoke entire chain for security
      await this.sessionService.revokeTokenChain(storedToken.userId);
      throw new UnauthorizedException('Refresh token has been revoked');
    }

    if (storedToken.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token has expired');
    }

    // Generate new token pair
    const tokens = await this.generateTokenPair(storedToken.userId);

    // Rotate refresh token: revoke old, create new
    await this.prisma.refreshToken.update({
      where: { tokenHash },
      data: {
        revokedAt: new Date(),
        replacedByTokenHash: this.hashToken(tokens.refreshToken),
      },
    });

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

  async validateOAuthUser(data: OAuthUserData): Promise<AuthResponse> {
    const { provider, providerId, email, firstName, lastName, avatarUrl, accessToken, refreshToken } = data;

    // Check if OAuth account already exists
    const existingOAuth = await this.prisma.oauthAccount.findUnique({
      where: {
        provider_providerAccountId: {
          provider,
          providerAccountId: providerId,
        },
      },
      include: { user: true },
    });

    if (existingOAuth) {
      // OAuth account exists, log in the user
      const user = existingOAuth.user;

      // Update avatar if not set
      if (avatarUrl && !user.avatarUrl) {
        await this.prisma.user.update({
          where: { id: user.id },
          data: { avatarUrl },
        });
      }

      // Update OAuth tokens
      await this.prisma.oauthAccount.update({
        where: { id: existingOAuth.id },
        data: {
          accessToken,
          refreshToken,
          tokenExpiresAt: new Date(Date.now() + 3600000), // 1 hour
        },
      });

      // Generate tokens
      const tokens = await this.generateTokenPair(user.id);

      // Store refresh token
      await this.sessionService.createRefreshToken(
        user.id,
        tokens.refreshToken,
      );

      return {
        user: this.mapUserResponse(user),
        tokens,
      };
    }

    // Check if user exists with same email
    const existingUser = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });

    if (existingUser) {
      // Link OAuth account to existing user
      await this.prisma.oauthAccount.create({
        data: {
          userId: existingUser.id,
          provider,
          providerAccountId: providerId,
          accessToken,
          refreshToken,
          tokenExpiresAt: new Date(Date.now() + 3600000),
        },
      });

      // Update avatar if not set
      if (avatarUrl && !existingUser.avatarUrl) {
        await this.prisma.user.update({
          where: { id: existingUser.id },
          data: { avatarUrl },
        });
      }

      // Generate tokens
      const tokens = await this.generateTokenPair(existingUser.id);

      // Store refresh token
      await this.sessionService.createRefreshToken(
        existingUser.id,
        tokens.refreshToken,
      );

      return {
        user: this.mapUserResponse(existingUser),
        tokens,
      };
    }

    // Create new user with OAuth
    const user = await this.prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          email: email.toLowerCase(),
          firstName: firstName || 'User',
          lastName: lastName || '',
          avatarUrl: avatarUrl || null,
          passwordHash: null, // OAuth users don't have password
          timezone: 'UTC',
          locale: 'en',
          currency: 'USD',
          emailVerifiedAt: new Date(), // OAuth emails are pre-verified
        },
      });

      await tx.userPreferences.create({
        data: { userId: newUser.id },
      });

      await tx.oauthAccount.create({
        data: {
          userId: newUser.id,
          provider,
          providerAccountId: providerId,
          accessToken,
          refreshToken,
          tokenExpiresAt: new Date(Date.now() + 3600000),
        },
      });

      await tx.consent.createMany({
        data: [
          {
            userId: newUser.id,
            consentType: 'TERMS_OF_SERVICE',
            version: '2.1',
            ipAddress: null,
            userAgent: 'OAuth registration',
          },
          {
            userId: newUser.id,
            consentType: 'PRIVACY_POLICY',
            version: '2.1',
            ipAddress: null,
            userAgent: 'OAuth registration',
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
    );

    return {
      user: this.mapUserResponse(user),
      tokens,
    };
  }

  /** Setup TOTP 2FA for the current user. Returns secret, QR URL and one-time backup codes. */
  async setupTwoFactor(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    if (user.twoFactorEnabled) throw new BadRequestException('Two-factor is already enabled');

    const { secret, qrCodeUrl, backupCodes } =
      await this.sessionService.generateTotpSecret();

    const hashed = backupCodes.map((c) => this.hashToken(c));

    // Encrypt the TOTP secret before storing
    const encryptedSecret = this.cryptoService.encrypt(secret);

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        twoFactorSecret: JSON.stringify(encryptedSecret),
        twoFactorBackupCodes: JSON.stringify(hashed),
      },
    });

    // Audit log
    await this.prisma.auditLog.create({
      data: {
        userId,
        action: '2FA_SETUP_INITIATED',
        entityType: 'User',
        entityId: userId,
        newValues: { twoFactorEnabled: false, hasBackupCodes: true },
      },
    }).catch((err) => {
      this.configService.get('NODE_ENV') !== 'production' && console.warn('Audit log failed:', err);
    });

    return { secret, qrCodeUrl, backupCodes };
  }

  /** Verify a TOTP code to enable 2FA after setup. */
  async verifyTwoFactor(userId: string, code: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    if (!user.twoFactorSecret) throw new BadRequestException('2FA setup not initiated');
    if (user.twoFactorEnabled) throw new BadRequestException('Two-factor is already enabled');

    // Decrypt the TOTP secret from storage
    const secretData = JSON.parse(user.twoFactorSecret);
    const decryptedSecret = this.cryptoService.decrypt(secretData);

    const valid = this.sessionService.verifyTotp(decryptedSecret, code);
    if (!valid) throw new UnauthorizedException('Invalid verification code');

    await this.prisma.user.update({
      where: { id: userId },
      data: { twoFactorEnabled: true },
    });

    // Audit log
    await this.prisma.auditLog.create({
      data: {
        userId,
        action: '2FA_ENABLED',
        entityType: 'User',
        entityId: userId,
        newValues: { twoFactorEnabled: true },
      },
    }).catch((err) => {
      this.configService.get('NODE_ENV') !== 'production' && console.warn('Audit log failed:', err);
    });

    return { enabled: true };
  }

  /** Disable 2FA after verifying a TOTP or backup code. */
  async disableTwoFactor(userId: string, code: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    if (!user.twoFactorEnabled) throw new BadRequestException('Two-factor is not enabled');

    let method = 'totp';

    // Try backup code first
    if (user.twoFactorBackupCodes) {
      const stored: string[] = JSON.parse(user.twoFactorBackupCodes);
      const idx = stored.findIndex((h) => this.hashToken(code) === h);
      if (idx !== -1) {
        stored.splice(idx, 1);
        method = 'backup_code';
      }
    }

    if (method !== 'backup_code') {
      // Decrypt the TOTP secret from storage
      const secretData = JSON.parse(user.twoFactorSecret!);
      const decryptedSecret = this.cryptoService.decrypt(secretData);

      const valid = this.sessionService.verifyTotp(decryptedSecret, code);
      if (!valid) throw new UnauthorizedException('Invalid code');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        twoFactorEnabled: false,
        twoFactorSecret: null,
        twoFactorBackupCodes: null,
      },
    });

    return { disabled: true, method };
  }

  /** Generate fresh backup codes for a user who has 2FA enabled. */
  async regenerateBackupCodes(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    if (!user.twoFactorEnabled) throw new BadRequestException('Two-factor is not enabled');

    const codes: string[] = [];
    for (let i = 0; i < 8; i++) {
      codes.push(randomBytes(5).toString('hex').toUpperCase());
    }
    const hashed = codes.map((c) => this.hashToken(c));

    await this.prisma.user.update({
      where: { id: userId },
      data: { twoFactorBackupCodes: JSON.stringify(hashed) },
    });

    return { backupCodes: codes };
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
      lastLoginAt: user.lastLoginAt,
    };
  }
}
