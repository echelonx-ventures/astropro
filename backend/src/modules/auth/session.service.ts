import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';
import * as speakeasy from 'speakeasy';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class SessionService {
  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {}

  /** How long somebody stays signed in without coming back. */
  get refreshSeconds(): number {
    return this.config.get<number>('jwt.refreshExpirationSeconds') ?? 30 * 86_400;
  }

  async createRefreshToken(
    userId: string,
    refreshToken: string,
    ipAddress?: string | null,
    userAgent?: string | null,
  ): Promise<void> {
    const tokenHash = this.hashToken(refreshToken);
    const expiresAt = new Date(Date.now() + this.refreshSeconds * 1000);

    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
        ipAddress: ipAddress as string | null,
        userAgent: userAgent as string | null,
      },
    });
  }

  async revokeToken(userId: string, tokenHash: string): Promise<void> {
    await this.prisma.refreshToken.update({
      where: { tokenHash },
      data: { revokedAt: new Date() },
    });
  }

  async revokeTokenChain(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  async generateTotpSecret(): Promise<{ secret: string; otpauthUrl: string; backupCodes: string[] }> {
    const secret = speakeasy.generateSecret({
      name: this.config.getOrThrow<string>('app.name'),
      issuer: this.config.get<string>('app.name'),
      length: 20,
    });

    return {
      secret: secret.base32,
      otpauthUrl: secret.otpauth_url!,
      backupCodes: this.generateBackupCodes(),
    };
  }

  generateBackupCodes(): string[] {
    return Array.from({ length: 8 }, () => randomBytes(5).toString('hex').toUpperCase());
  }

  async verifyTotp(secret: string, token: string): Promise<boolean> {
    return speakeasy.totp.verify({
      secret,
      encoding: 'base32',
      token,
      window: 1,
    });
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
