import {
  ConflictException,
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  constructor(
    private prisma: PrismaService,
    private platformSettings: PlatformSettingsService,
  ) {}

  async findById(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        preferences: true,
        consultant: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.mapUserResponse(user);
  }

  async findByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
    });
  }

  async update(id: string, dto: UpdateUserDto) {
    await this.findById(id);

    if (dto.firstName !== undefined && dto.firstName.trim().length < 2) {
      throw new BadRequestException('First name must be at least 2 characters');
    }

    if (dto.lastName !== undefined && dto.lastName.trim().length < 2) {
      throw new BadRequestException('Last name must be at least 2 characters');
    }

    await this.prisma.user.update({
      where: { id },
      data: {
        firstName: dto.firstName,
        lastName: dto.lastName,
        phone: dto.phone,
        timezone: dto.timezone,
        locale: dto.locale,
      },
    });

    return this.findById(id);
  }

  async updatePreferences(userId: string, preferences: Record<string, any>) {
    return this.prisma.userPreferences.upsert({
      where: { userId },
      update: preferences,
      create: {
        userId,
        ...preferences,
      },
    });
  }

  async findAll(page = 1, limit = 20, filters: Record<string, any> = {}) {
    const skip = (page - 1) * limit;
    const where: Record<string, any> = { deletedAt: null };

    if (filters.role) where.role = filters.role;
    if (filters.status) where.status = filters.status;
    if (filters.search) {
      where.OR = [
        { firstName: { contains: filters.search, mode: 'insensitive' } },
        { lastName: { contains: filters.search, mode: 'insensitive' } },
        { email: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          avatarUrl: true,
          role: true,
          status: true,
          timezone: true,
          locale: true,
          currency: true,
          createdAt: true,
          lastLoginAt: true,
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async updateStatus(id: string, status: string) {
    await this.findById(id);
    return this.prisma.user.update({
      where: { id },
      data: { status: status as any },
    });
  }

  private mapUserResponse(user: any) {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      role: user.role,
      status: user.status,
      timezone: user.timezone,
      locale: user.locale,
      currency: user.currency,
      preferences: user.preferences || null,
      consultant: user.consultant
        ? {
            id: user.consultant.id,
            domain: user.consultant.domain,
            verificationStatus: user.consultant.verificationStatus,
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
      const code = await this.generateReferralCode(userId);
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
          select: { id: true, email: true, firstName: true, lastName: true },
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
  private async generateReferralCode(userId: string): Promise<string> {
    const prefix = await this.platformSettings.getString('referral.code_prefix', 'ASTRO');
    const randomPart = Math.random().toString(36).substring(2, 8).toUpperCase();
    return `${prefix}-${randomPart}`;
  }

  /**
   * Validate and apply a referral code
   */
  async applyReferralCode(code: string, newUserId: string) {
    const referralCode = await this.prisma.referralCode.findUnique({
      where: { code },
      include: { user: { select: { id: true, email: true, firstName: true, lastName: true } } },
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
      };
    }

    // Get users who used this referral code
    const referredUsers = await this.prisma.user.findMany({
      where: { referredBy: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        createdAt: true,
        status: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const rewardUsd = await this.platformSettings.getNumber('referral.reward_usd', 10);
    const maxUsesFallback = await this.platformSettings.getNumber('referral.max_uses', 100);

    return {
      code: referralCode.code,
      usageCount: referralCode.usageCount,
      maxUses: referralCode.maxUses ?? maxUsesFallback,
      remainingUses: (referralCode.maxUses ?? maxUsesFallback) - referralCode.usageCount,
      referredUsers,
      totalEarned: referredUsers.length * rewardUsd,
    };
  }
}