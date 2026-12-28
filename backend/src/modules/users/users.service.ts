import type { UpdatePreferencesDto } from './dto/update-preferences.dto';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { ConsentsService } from '../platform-settings/consents.service';
import { DocumentsService } from '../documents/documents.service';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  constructor(
    private prisma: PrismaService,
    private platformSettings: PlatformSettingsService,
    private documents: DocumentsService,
    private consents: ConsentsService,
  ) {}

  async findById(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        preferences: true,
        consultant: true,
        tenantMemberships: { select: { id: true }, take: 1 },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Decides only whether the menu shows "Tenants".
    return { ...this.mapUserResponse(user), managesTenants: Boolean(user.tenantMemberships?.length), pendingConsents: await this.consents.pending(user) };
  }

  async findByEmail(email: string) {
    return this.prisma.user.findFirst({
      where: { email },
    });
  }

  async update(id: string, dto: UpdateUserDto) {
    const { currency } = await this.findById(id);
    if (dto.currency && dto.currency !== currency) this.platformSettings.requireCurrency(dto.currency);

    if (dto.firstName !== undefined && dto.firstName.trim().length < 2) {
      throw new BadRequestException('First name must be at least 2 characters');
    }

    if (dto.lastName !== undefined && dto.lastName.trim().length < 2) {
      throw new BadRequestException('Last name must be at least 2 characters');
    }

    await this.prisma.user.update({
      where: { id },
      data: {
        firstName: dto.firstName?.trim(),
        lastName: dto.lastName?.trim(),
        phone: dto.phone,
        timezone: dto.timezone,
        locale: dto.locale,
        // Sent along by the form: only a choice of their own is kept.
        currency: dto.currency === currency ? undefined : dto.currency,
        country: dto.country,
      },
    });

    return this.findById(id);
  }

  /** Replaces the profile picture; without a file it is removed. */
  async setAvatar(userId: string, file: Buffer | null): Promise<{ avatarUrl: string | null }> {
    const avatarUrl = file && (await this.documents.storeAvatar(userId, file));
    const previous = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { avatarUrl: true } });
    await this.prisma.user.update({ where: { id: userId }, data: { avatarUrl } });
    await this.documents.removeFiles(this.documents.avatarFiles(previous.avatarUrl));
    return { avatarUrl };
  }

  async updatePreferences(userId: string, dto: UpdatePreferencesDto) {
    const { emailNotifications, smsNotifications, pushNotifications, appointmentReminderMinutes, theme } = dto;
    // Named one by one: whatever else a request holds must never reach the database.
    const data = { emailNotifications, smsNotifications, pushNotifications, appointmentReminderMinutes, theme };
    return this.prisma.userPreferences.upsert({ where: { userId }, update: data, create: { ...data, userId } });
  }

  private mapUserResponse(user: any) {
    return {
      id: user.id,
      email: user.email,
      emailVerified: Boolean(user.emailVerifiedAt),
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      role: user.role,
      status: user.status,
      timezone: user.timezone,
      /** null: not chosen yet. */
      locale: user.locale,
      currency: this.platformSettings.currencyCodes().includes(user.currency) ? user.currency : this.platformSettings.defaultCurrency(user.country),
      country: user.country,
      twoFactorEnabled: user.twoFactorEnabled,
      hasPassword: Boolean(user.passwordHash) && this.platformSettings.signIn().password,
      /** Confirmed, and can be used to sign in. */
      signInPhone: user.signInPhone,
      preferences: user.preferences || null,
      consultant: user.consultant
        ? {
            id: user.consultant.id,
            domain: user.consultant.domain,
            verificationStatus: user.consultant.verificationStatus,
            rejectionReason: user.consultant.rejectionReason,
            isAvailable: user.consultant.isAvailable,
            ratingAvg: Number(user.consultant.ratingAvg),
            ratingCount: user.consultant.ratingCount,
            totalConsultations: user.consultant.totalConsultations,
            consultationFee: Number(user.consultant.consultationFee),
            currency: user.consultant.currency,
          }
        : null,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
    };
  }

  // ============================================
  // Referral Program
  // ============================================

  /**
   * Get or create a referral code for the current user
   */
  async getOrCreateReferralCode(userId: string) {
    let referralCode = await this.prisma.referralCode.findUnique({
      where: { userId },
    });

    if (!referralCode) {
      // Generate a unique referral code. Prefix, expiry and max uses are all
      // platform settings (referral.code_prefix, referral.code_valid_days,
      // referral.max_uses) — nothing hard-coded.
      const code = await this.generateReferralCode();
      const maxUses = await this.platformSettings.getNumber('referral.max_uses', 100);
      const validDays = await this.platformSettings.getNumber('referral.code_valid_days', 365);
      referralCode = await this.prisma.referralCode.create({
        data: {
          userId,
          code,
          usageCount: 0,
          maxUses,
          expiresAt: new Date(Date.now() + validDays * 24 * 60 * 60 * 1000),
        },
      });
    }

    return referralCode;
  }

  /**
   * Get referral code details for the current user
   */
  async getReferralCode(userId: string) {
    const referralCode = await this.prisma.referralCode.findUnique({
      where: { userId },
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
    });

    if (!referralCode) {
      return this.getOrCreateReferralCode(userId);
    }

    return referralCode;
  }

  /**
   * Generate a unique referral code. The prefix comes from the
   * referral.code_prefix platform setting.
   */
  private async generateReferralCode(): Promise<string> {
    const prefix = await this.platformSettings.getString('referral.code_prefix', 'ASTRO');
    const randomPart = Math.random().toString(36).substring(2, 8).toUpperCase();
    return `${prefix}-${randomPart}`;
  }

  /**
   * Validate and apply a referral code
   */
  async applyReferralCode(code: string, newUserId: string) {
    const referralCode = await this.prisma.referralCode.findFirst({
      where: { code },
      include: { user: { select: { id: true, firstName: true, lastName: true } } },
    });

    if (!referralCode) {
      throw new NotFoundException('Invalid referral code');
    }

    // Check if code has expired
    if (referralCode.expiresAt && new Date() > referralCode.expiresAt) {
      throw new BadRequestException('Referral code has expired');
    }

    // Check if max uses reached
    if (referralCode.maxUses && referralCode.usageCount >= referralCode.maxUses) {
      throw new BadRequestException('Referral code has reached maximum uses');
    }

    // Check if user is trying to use their own code
    if (referralCode.userId === newUserId) {
      throw new BadRequestException('Cannot use your own referral code');
    }

    // Check if user has already used a referral code
    const existingReferral = await this.prisma.user.findUnique({
      where: { id: newUserId },
      select: { referredBy: true },
    });

    if (existingReferral?.referredBy) {
      throw new BadRequestException('You have already used a referral code');
    }

    // Apply the referral code
    await this.prisma.$transaction(async (tx) => {
      // Update the new user with referral info
      await tx.user.update({
        where: { id: newUserId },
        data: { referredBy: referralCode.userId },
      });

      // Increment usage count
      await tx.referralCode.update({
        where: { id: referralCode.id },
        data: { usageCount: { increment: 1 } },
      });
    });

    return {
      referrer: referralCode.user,
      message: 'Referral code applied successfully',
    };
  }

  /**
   * Get referral stats for the current user
   */
  async getReferralStats(userId: string) {
    const currency = this.platformSettings.defaultCurrency();
    const referralCode = await this.prisma.referralCode.findUnique({
      where: { userId },
    });

    if (!referralCode) {
      const maxUses = await this.platformSettings.getNumber('referral.max_uses', 100);
      return {
        code: null,
        usageCount: 0,
        maxUses,
        remainingUses: maxUses,
        referredUsers: [],
        totalEarned: 0,
        currency,
      };
    }

    // Get users who used this referral code
    const referredUsers = await this.prisma.user.findMany({
      where: { referredBy: userId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        createdAt: true,
        status: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const { referralReward = 0 } = this.platformSettings.currency(currency);
    const maxUsesFallback = await this.platformSettings.getNumber('referral.max_uses', 100);

    return {
      code: referralCode.code,
      usageCount: referralCode.usageCount,
      maxUses: referralCode.maxUses ?? maxUsesFallback,
      remainingUses: (referralCode.maxUses ?? maxUsesFallback) - referralCode.usageCount,
      referredUsers,
      totalEarned: referredUsers.length * referralReward,
      currency,
    };
  }
}