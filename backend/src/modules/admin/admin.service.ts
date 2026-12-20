import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AppointmentStatus, PaymentStatus, UserStatus, UserRole, VerificationStatus, PaymentGateway, PaymentType, PayoutStatus, KycStatus, KycDocumentType } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { NotificationsService } from '../notifications/notifications.service';

/**
 * Admin analytics and management.
 *
 * Read-only dashboard statistics computed from the database. All values are
 * derived — no figures are hard-coded — and every query is parameterised
 * through Prisma. Also provides user management operations.
 */
@Injectable()
export class AdminService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private platformSettings: PlatformSettingsService,
    private notifications: NotificationsService,
  ) {}

  /** High-level platform counters. */
  async getOverview() {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const [
      totalUsers,
      activeUsers,
      totalConsultants,
      verifiedConsultants,
      totalAppointments,
      appointmentsToday,
      appointmentsThisMonth,
      completedAppointments,
      cancelledAppointments,
      succeededPayments,
      revenueAgg,
      monthRevenueAgg,
      failedPayments,
      pendingPayments,
    ] = await this.prisma.$transaction([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { status: UserStatus.ACTIVE } }),
      this.prisma.consultant.count(),
      this.prisma.consultant.count({ where: { verificationStatus: VerificationStatus.VERIFIED } }),
      this.prisma.appointment.count(),
      this.prisma.appointment.count({ where: { scheduledAt: { gte: startOfDay } } }),
      this.prisma.appointment.count({ where: { createdAt: { gte: startOfMonth } } }),
      this.prisma.appointment.count({ where: { status: AppointmentStatus.COMPLETED } }),
      this.prisma.appointment.count({ where: { status: AppointmentStatus.CANCELLED } }),
      this.prisma.payment.count({ where: { status: PaymentStatus.SUCCEEDED } }),
      this.prisma.payment.aggregate({
        where: { status: PaymentStatus.SUCCEEDED },
        _sum: { amount: true, platformFee: true, consultantEarning: true },
      }),
      this.prisma.payment.aggregate({
        where: { status: PaymentStatus.SUCCEEDED, paidAt: { gte: startOfMonth } },
        _sum: { amount: true },
      }),
      this.prisma.payment.count({ where: { status: PaymentStatus.FAILED } }),
      this.prisma.payment.count({ where: { status: PaymentStatus.PENDING } }),
    ]);

    return {
      users: { total: totalUsers, active: activeUsers },
      consultants: { total: totalConsultants, verified: verifiedConsultants },
      appointments: {
        total: totalAppointments,
        today: appointmentsToday,
        thisMonth: appointmentsThisMonth,
        completed: completedAppointments,
        cancelled: cancelledAppointments,
      },
      payments: {
        succeeded: succeededPayments,
        failed: failedPayments,
        pending: pendingPayments,
      },
      revenue: {
        total: revenueAgg._sum.amount?.toString() ?? '0',
        platformFees: revenueAgg._sum.platformFee?.toString() ?? '0',
        consultantEarnings: revenueAgg._sum.consultantEarning?.toString() ?? '0',
        thisMonth: monthRevenueAgg._sum.amount?.toString() ?? '0',
      },
    };
  }

  /** Appointments grouped by day for the last N days. */
  async getAppointmentTrend(days: number) {
    const safeDays = Math.min(Math.max(days, 1), 365);
    const start = new Date();
    start.setDate(start.getDate() - safeDays);
    start.setHours(0, 0, 0, 0);

    const rows = await this.prisma.appointment.groupBy({
      by: ['status'],
      where: { createdAt: { gte: start } },
      _count: true,
    });

    const byStatus: Record<string, number> = {};
    for (const row of rows) byStatus[row.status] = row._count;

    return { days: safeDays, since: start.toISOString(), byStatus };
  }

  /** Payments per domain and status. */
  async getRevenueBreakdown() {
    const rows = await this.prisma.appointment.groupBy({
      by: ['domain', 'paymentStatus'],
      _count: true,
      _sum: { amountCharged: true },
    });

    return rows.map((r) => ({
      domain: r.domain,
      paymentStatus: r.paymentStatus,
      count: r._count,
      amountCharged: r._sum.amountCharged?.toString() ?? '0',
    }));
  }

  /** Recent audit trail for the admin log view. */
  async getRecentAuditLogs(limit: number) {
    const safeLimit = Math.min(Math.max(limit, 1), 200);
    return this.prisma.auditLog.findMany({
      take: safeLimit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, userId: true, action: true, entityType: true, entityId: true,
        ipAddress: true, createdAt: true,
      },
    });
  }

  /** Consultant verification queue. */
  async getPendingVerifications(limit: number) {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    return this.prisma.consultant.findMany({
      where: { verificationStatus: VerificationStatus.PENDING },
      take: safeLimit,
      orderBy: { createdAt: 'asc' },
      select: {
        id: true, userId: true, domain: true, verificationStatus: true, createdAt: true,
        user: { select: { email: true, firstName: true, lastName: true } },
      },
    });
  }

  // ============================================
  // User Management
  // ============================================

  /** List users with pagination and filters. */
  async listUsers(params: {
    page?: number;
    limit?: number;
    search?: string;
    role?: UserRole;
    status?: UserStatus;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
  }) {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(Math.max(params.limit ?? 20, 1), 100);
    const skip = (page - 1) * limit;

    const where: Record<string, any> = {};

    if (params.search) {
      where.OR = [
        { email: { contains: params.search, mode: 'insensitive' } },
        { firstName: { contains: params.search, mode: 'insensitive' } },
        { lastName: { contains: params.search, mode: 'insensitive' } },
      ];
    }

    if (params.role) {
      where.role = params.role;
    }

    if (params.status) {
      where.status = params.status;
    }

    const sortBy = params.sortBy ?? 'createdAt';
    const sortOrder = params.sortOrder ?? 'desc';

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        select: {
          id: true,
          email: true,
          emailVerifiedAt: true,
          firstName: true,
          lastName: true,
          phone: true,
          avatarUrl: true,
          role: true,
          status: true,
          timezone: true,
          locale: true,
          currency: true,
          twoFactorEnabled: true,
          lastLoginAt: true,
          lastLoginIp: true,
          createdAt: true,
          updatedAt: true,
          deletedAt: true,
          consultant: { select: { id: true, domain: true, verificationStatus: true } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      pages: Math.ceil(total / limit),
    };
  }

  /** Get single user by ID with full details. */
  async getUserById(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        emailVerifiedAt: true,
        firstName: true,
        lastName: true,
        phone: true,
        phoneVerifiedAt: true,
        avatarUrl: true,
        role: true,
        status: true,
        timezone: true,
        locale: true,
        currency: true,
        twoFactorEnabled: true,
        lastLoginAt: true,
        lastLoginIp: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
        consultant: { select: { id: true, domain: true, verificationStatus: true, bio: true, hourlyRate: true, ratingAvg: true, ratingCount: true } },
        preferences: true,
        _count: {
          select: {
            appointments: true,
            payments: true,
            documents: true,
            notifications: true,
            reviews: true,
            oauthAccounts: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  /** Update user status (ban/suspend/activate). */
  async updateUserStatus(userId: string, status: UserStatus, adminId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.role === UserRole.SUPER_ADMIN && status !== UserStatus.ACTIVE) {
      throw new BadRequestException('Cannot ban or suspend a SUPER_ADMIN');
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { status },
      select: { id: true, email: true, status: true, updatedAt: true },
    });

    // Log audit trail
    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'USER_STATUS_CHANGE',
        entityType: 'User',
        entityId: userId,
        metadata: { previousStatus: user.status, newStatus: status },
      },
    });

    return updated;
  }

  /** Impersonate user - generates a short-lived JWT token for admin to act as user. */
  async impersonateUser(userId: string, adminId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, role: true, status: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new BadRequestException('Cannot impersonate inactive user');
    }

    if (user.role === UserRole.SUPER_ADMIN) {
      throw new BadRequestException('Cannot impersonate SUPER_ADMIN');
    }

    const token = await this.jwtService.signAsync(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        impersonatedBy: adminId,
        type: 'impersonation',
      },
      {
        secret: this.configService.get<string>('jwt.accessSecret'),
        expiresIn: '15m',
        issuer: this.configService.get<string>('jwt.issuer'),
        audience: this.configService.get<string>('jwt.audience'),
      },
    );

    // Log audit trail
    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'USER_IMPERSONATE',
        entityType: 'User',
        entityId: userId,
        metadata: { impersonatedUserId: userId, expiresIn: '15m' },
      },
    });

    return { accessToken: token, expiresIn: 900 };
  }

  /** Soft delete user (mark as deleted). */
  async deleteUser(userId: string, adminId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.role === UserRole.SUPER_ADMIN) {
      throw new BadRequestException('Cannot delete SUPER_ADMIN');
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        status: UserStatus.DELETED,
        deletedAt: new Date(),
        email: `deleted_${Date.now()}_${user.email}`,
      },
      select: { id: true, email: true, status: true, deletedAt: true },
    });

    // Revoke all refresh tokens
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    // Log audit trail
    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'USER_DELETE',
        entityType: 'User',
        entityId: userId,
        metadata: { previousEmail: user.email },
      },
    });

    return updated;
  }

  // ============================================
  // Payment/Refund Management
  // ============================================

  /** List payments with pagination and filters. */
  async listPayments(params: {
    page?: number;
    limit?: number;
    search?: string;
    status?: PaymentStatus;
    gateway?: PaymentGateway;
    type?: PaymentType;
    userId?: string;
    consultantId?: string;
    startDate?: Date;
    endDate?: Date;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
  }) {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(Math.max(params.limit ?? 20, 1), 100);
    const skip = (page - 1) * limit;

    const where: Record<string, any> = {};

    if (params.search) {
      where.OR = [
        { paymentReference: { contains: params.search, mode: 'insensitive' } },
        { gatewayPaymentId: { contains: params.search, mode: 'insensitive' } },
        { user: { email: { contains: params.search, mode: 'insensitive' } } },
      ];
    }

    if (params.status) {
      where.status = params.status;
    }

    if (params.gateway) {
      where.paymentGateway = params.gateway;
    }

    if (params.type) {
      where.type = params.type;
    }

    if (params.userId) {
      where.userId = params.userId;
    }

    if (params.consultantId) {
      where.appointment = { consultantId: params.consultantId };
    }

    if (params.startDate || params.endDate) {
      where.createdAt = {};
      if (params.startDate) where.createdAt.gte = params.startDate;
      if (params.endDate) where.createdAt.lte = params.endDate;
    }

    const sortBy = params.sortBy ?? 'createdAt';
    const sortOrder = params.sortOrder ?? 'desc';

    const [items, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          user: { select: { id: true, email: true, firstName: true, lastName: true } },
          appointment: { select: { id: true, bookingReference: true, domain: true, scheduledAt: true } },
        },
      }),
      this.prisma.payment.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      pages: Math.ceil(total / limit),
    };
  }

  /** Get single payment by ID with full details. */
  async getPaymentById(paymentId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        user: { select: { id: true, email: true, firstName: true, lastName: true, phone: true } },
        appointment: {
          select: {
            id: true, bookingReference: true, domain: true, scheduledAt: true,
            consultant: { select: { id: true, user: { select: { email: true, firstName: true, lastName: true } } } },
          },
        },
        subscription: { select: { id: true, planName: true, status: true } },
      },
    });

    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    return payment;
  }

  /** Admin-initiated refund for a succeeded payment. */
  async refundPayment(paymentId: string, reason: string, adminId: string) {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    if (payment.status !== PaymentStatus.SUCCEEDED) {
      throw new BadRequestException('Only succeeded payments can be refunded');
    }

    if (payment.refundedAmount && payment.refundedAmount.toNumber() > 0) {
      throw new BadRequestException('Payment has already been refunded');
    }

    // For now, record the refund internally. Gateway refund would need to be triggered separately
    // or via the existing PaymentsService.refundPayment method
    const updated = await this.prisma.payment.update({
      where: { id: paymentId },
      data: {
        status: PaymentStatus.REFUNDED,
        refundedAmount: payment.amount,
        refundReason: reason,
        refundedAt: new Date(),
      },
      select: { id: true, paymentReference: true, amount: true, status: true, refundedAt: true },
    });

    // Log audit trail
    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'PAYMENT_REFUND_ADMIN',
        entityType: 'Payment',
        entityId: paymentId,
        metadata: { amount: payment.amount.toString(), reason, gateway: payment.paymentGateway },
      },
    });

    return updated;
  }

  /** Revenue analytics - daily totals for the last N days. */
  async getRevenueTrend(days: number) {
    const safeDays = Math.min(Math.max(days, 1), 365);
    const start = new Date();
    start.setDate(start.getDate() - safeDays);
    start.setHours(0, 0, 0, 0);

    const rows = await this.prisma.payment.groupBy({
      by: ['status'],
      where: { createdAt: { gte: start }, status: PaymentStatus.SUCCEEDED },
      _count: true,
      _sum: { amount: true, platformFee: true, consultantEarning: true },
    });

    // Also get daily breakdown
    const dailyRows = await this.prisma.$queryRaw`
      SELECT DATE("createdAt") as date,
             COUNT(*)::int as count,
             SUM("amount")::text as total_amount,
             SUM("platformFee")::text as platform_fees,
             SUM("consultantEarning")::text as consultant_earnings
      FROM "Payment"
      WHERE "status" = 'SUCCEEDED' AND "createdAt" >= ${start}
      GROUP BY DATE("createdAt")
      ORDER BY DATE("createdAt") DESC
    `;

    return {
      days: safeDays,
      since: start.toISOString(),
      summary: rows[0] ? {
        count: rows[0]._count,
        totalAmount: rows[0]._sum.amount?.toString() ?? '0',
        platformFees: rows[0]._sum.platformFee?.toString() ?? '0',
        consultantEarnings: rows[0]._sum.consultantEarning?.toString() ?? '0',
      } : { count: 0, totalAmount: '0', platformFees: '0', consultantEarnings: '0' },
      daily: dailyRows,
    };
  }

  /** Payment statistics by gateway. */
  async getPaymentGatewayStats() {
    const rows = await this.prisma.payment.groupBy({
      by: ['paymentGateway', 'status'],
      _count: true,
      _sum: { amount: true },
    });

    return rows.map((r) => ({
      gateway: r.paymentGateway,
      status: r.status,
      count: r._count,
      totalAmount: r._sum.amount?.toString() ?? '0',
    }));
  }

  // ============================================
  // Revenue Analytics (Phase 1 Task 4)
  // ============================================

  /** Revenue breakdown by domain (appointment category). */
  async getRevenueByDomain(days: number = 30) {
    const safeDays = Math.min(Math.max(days, 1), 365);
    const start = new Date();
    start.setDate(start.getDate() - safeDays);
    start.setHours(0, 0, 0, 0);

    const rows = await this.prisma.payment.groupBy({
      by: ['appointmentId'],
      where: { createdAt: { gte: start }, status: PaymentStatus.SUCCEEDED },
      _sum: { amount: true, platformFee: true, consultantEarning: true },
      _count: true,
    });

    // Get appointment domains for these payments
    const appointmentIds = rows.map((r) => r.appointmentId).filter(Boolean) as string[];
    const appointments = await this.prisma.appointment.findMany({
      where: { id: { in: appointmentIds } },
      select: { id: true, domain: true },
    });

    const domainMap = new Map(appointments.map((a) => [a.id, a.domain]));

    const byDomain: Record<string, { count: number; totalAmount: string; platformFees: string; consultantEarnings: string }> = {};
    for (const row of rows) {
      const domain = row.appointmentId ? domainMap.get(row.appointmentId) : 'Unknown';
      const key = domain ?? 'Unknown';
      if (!byDomain[key]) {
        byDomain[key] = { count: 0, totalAmount: '0', platformFees: '0', consultantEarnings: '0' };
      }
      byDomain[key].count += row._count;
      byDomain[key].totalAmount = (parseFloat(byDomain[key].totalAmount) + (row._sum.amount?.toNumber() ?? 0)).toFixed(2);
      byDomain[key].platformFees = (parseFloat(byDomain[key].platformFees) + (row._sum.platformFee?.toNumber() ?? 0)).toFixed(2);
      byDomain[key].consultantEarnings = (parseFloat(byDomain[key].consultantEarnings) + (row._sum.consultantEarning?.toNumber() ?? 0)).toFixed(2);
    }

    return {
      days: safeDays,
      since: start.toISOString(),
      byDomain: Object.entries(byDomain).map(([domain, data]) => ({ domain, ...data })),
    };
  }

  /** Revenue breakdown by payment type (appointment, subscription, etc.). */
  async getRevenueByType(days: number = 30) {
    const safeDays = Math.min(Math.max(days, 1), 365);
    const start = new Date();
    start.setDate(start.getDate() - safeDays);
    start.setHours(0, 0, 0, 0);

    const rows = await this.prisma.payment.groupBy({
      by: ['type'],
      where: { createdAt: { gte: start }, status: PaymentStatus.SUCCEEDED },
      _sum: { amount: true, platformFee: true, consultantEarning: true },
      _count: true,
    });

    return {
      days: safeDays,
      since: start.toISOString(),
      byType: rows.map((r) => ({
        type: r.type,
        count: r._count,
        totalAmount: r._sum.amount?.toString() ?? '0',
        platformFees: r._sum.platformFee?.toString() ?? '0',
        consultantEarnings: r._sum.consultantEarning?.toString() ?? '0',
      })),
    };
  }

  /** Top consultants by revenue. */
  async getTopConsultantsByRevenue(limit: number = 10, days: number = 30) {
    const safeDays = Math.min(Math.max(days, 1), 365);
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const start = new Date();
    start.setDate(start.getDate() - safeDays);
    start.setHours(0, 0, 0, 0);

    const rows = await this.prisma.payment.groupBy({
      by: ['appointmentId'],
      where: { createdAt: { gte: start }, status: PaymentStatus.SUCCEEDED },
      _sum: { amount: true, platformFee: true, consultantEarning: true },
      _count: true,
    });

    const appointmentIds = rows.map((r) => r.appointmentId).filter(Boolean) as string[];
    const appointments = await this.prisma.appointment.findMany({
      where: { id: { in: appointmentIds } },
      select: { id: true, consultantId: true },
    });

    const consultantMap = new Map(appointments.map((a) => [a.id, a.consultantId]));

    const consultantRevenue: Record<string, { count: number; totalAmount: number; consultantEarnings: number; consultantId: string }> = {};
    for (const row of rows) {
      const consultantId = row.appointmentId ? consultantMap.get(row.appointmentId) : null;
      if (!consultantId) continue;
      if (!consultantRevenue[consultantId]) {
        consultantRevenue[consultantId] = { count: 0, totalAmount: 0, consultantEarnings: 0, consultantId };
      }
      consultantRevenue[consultantId].count += row._count;
      consultantRevenue[consultantId].totalAmount += row._sum.amount?.toNumber() ?? 0;
      consultantRevenue[consultantId].consultantEarnings += row._sum.consultantEarning?.toNumber() ?? 0;
    }

    // Get consultant details
    const consultantIds = Object.keys(consultantRevenue);
    const consultants = await this.prisma.consultant.findMany({
      where: { id: { in: consultantIds } },
      select: {
        id: true,
        user: { select: { firstName: true, lastName: true, email: true, avatarUrl: true } },
        domain: true,
        hourlyRate: true,
      },
    });

    const consultantInfo = new Map(consultants.map((c) => [c.id, c]));

    const results = Object.values(consultantRevenue)
      .map((r) => ({
        consultantId: r.consultantId,
        name: consultantInfo.get(r.consultantId)?.user
          ? `${consultantInfo.get(r.consultantId)!.user.firstName} ${consultantInfo.get(r.consultantId)!.user.lastName}`
          : 'Unknown',
        email: consultantInfo.get(r.consultantId)?.user.email ?? 'Unknown',
        avatarUrl: consultantInfo.get(r.consultantId)?.user.avatarUrl ?? null,
        domain: consultantInfo.get(r.consultantId)?.domain ?? 'Unknown',
        hourlyRate: consultantInfo.get(r.consultantId)?.hourlyRate?.toString() ?? '0',
        appointmentCount: r.count,
        totalRevenue: r.totalAmount.toFixed(2),
        consultantEarnings: r.consultantEarnings.toFixed(2),
      }))
      .sort((a, b) => parseFloat(b.totalRevenue) - parseFloat(a.totalRevenue))
      .slice(0, safeLimit);

    return { days: safeDays, since: start.toISOString(), consultants: results };
  }

  /** Revenue comparison: current period vs previous period. */
  async getRevenueComparison(days: number = 30) {
    const safeDays = Math.min(Math.max(days, 1), 365);
    const now = new Date();
    const currentStart = new Date(now);
    currentStart.setDate(currentStart.getDate() - safeDays);
    currentStart.setHours(0, 0, 0, 0);

    const previousStart = new Date(currentStart);
    previousStart.setDate(previousStart.getDate() - safeDays);

    const [currentPeriod, previousPeriod] = await this.prisma.$transaction([
      this.prisma.payment.aggregate({
        where: { createdAt: { gte: currentStart }, status: PaymentStatus.SUCCEEDED },
        _sum: { amount: true, platformFee: true, consultantEarning: true },
        _count: true,
      }),
      this.prisma.payment.aggregate({
        where: { createdAt: { gte: previousStart, lt: currentStart }, status: PaymentStatus.SUCCEEDED },
        _sum: { amount: true, platformFee: true, consultantEarning: true },
        _count: true,
      }),
    ]);

    const currentAmount = currentPeriod._sum.amount?.toNumber() ?? 0;
    const previousAmount = previousPeriod._sum.amount?.toNumber() ?? 0;
    const growth = previousAmount > 0 ? ((currentAmount - previousAmount) / previousAmount) * 100 : 0;

    return {
      days: safeDays,
      currentPeriod: {
        start: currentStart.toISOString(),
        end: now.toISOString(),
        count: currentPeriod._count,
        totalAmount: currentAmount.toFixed(2),
        platformFees: (currentPeriod._sum.platformFee?.toNumber() ?? 0).toFixed(2),
        consultantEarnings: (currentPeriod._sum.consultantEarning?.toNumber() ?? 0).toFixed(2),
      },
      previousPeriod: {
        start: previousStart.toISOString(),
        end: currentStart.toISOString(),
        count: previousPeriod._count,
        totalAmount: previousAmount.toFixed(2),
        platformFees: (previousPeriod._sum.platformFee?.toNumber() ?? 0).toFixed(2),
        consultantEarnings: (previousPeriod._sum.consultantEarning?.toNumber() ?? 0).toFixed(2),
      },
      growthPercentage: growth.toFixed(2),
      growthDirection: growth > 0 ? 'up' : growth < 0 ? 'down' : 'flat',
    };
  }

  /** Average order value and related metrics. */
  async getRevenueMetrics(days: number = 30) {
    const safeDays = Math.min(Math.max(days, 1), 365);
    const start = new Date();
    start.setDate(start.getDate() - safeDays);
    start.setHours(0, 0, 0, 0);

    const payments = await this.prisma.payment.findMany({
      where: { createdAt: { gte: start }, status: PaymentStatus.SUCCEEDED },
      select: { amount: true, type: true, createdAt: true },
    });

    if (payments.length === 0) {
      return {
        days: safeDays,
        since: start.toISOString(),
        totalRevenue: '0',
        totalTransactions: 0,
        averageOrderValue: '0',
        medianOrderValue: '0',
        highestOrderValue: '0',
        lowestOrderValue: '0',
      };
    }

    const amounts = payments.map((p) => p.amount.toNumber()).sort((a, b) => a - b);
    const total = amounts.reduce((a, b) => a + b, 0);
    const count = amounts.length;
    const average = total / count;
    const median = count % 2 === 0
      ? (amounts[count / 2 - 1] + amounts[count / 2]) / 2
      : amounts[Math.floor(count / 2)];

    // By type
    const byType: Record<string, { count: number; total: number; avg: number }> = {};
    for (const p of payments) {
      const t = p.type;
      if (!byType[t]) byType[t] = { count: 0, total: 0, avg: 0 };
      byType[t].count++;
      byType[t].total += p.amount.toNumber();
    }
    for (const t of Object.keys(byType)) {
      byType[t].avg = byType[t].total / byType[t].count;
    }

    return {
      days: safeDays,
      since: start.toISOString(),
      totalRevenue: total.toFixed(2),
      totalTransactions: count,
      averageOrderValue: average.toFixed(2),
      medianOrderValue: median.toFixed(2),
      highestOrderValue: amounts[amounts.length - 1].toFixed(2),
      lowestOrderValue: amounts[0].toFixed(2),
      byType: Object.entries(byType).map(([type, data]) => ({
        type,
        count: data.count,
        totalAmount: data.total.toFixed(2),
        averageOrderValue: data.avg.toFixed(2),
      })),
    };
  }

  /** Monthly revenue trend for the last N months. */
  async getMonthlyRevenueTrend(months: number = 12) {
    const safeMonths = Math.min(Math.max(months, 1), 24);
    const start = new Date();
    start.setMonth(start.getMonth() - safeMonths);
    start.setDate(1);
    start.setHours(0, 0, 0, 0);

    const rows = await this.prisma.$queryRaw`
      SELECT DATE_TRUNC('month', "createdAt") as month,
             COUNT(*)::int as count,
             SUM("amount")::text as total_amount,
             SUM("platformFee")::text as platform_fees,
             SUM("consultantEarning")::text as consultant_earnings
      FROM "Payment"
      WHERE "status" = 'SUCCEEDED' AND "createdAt" >= ${start}
      GROUP BY DATE_TRUNC('month', "createdAt")
      ORDER BY DATE_TRUNC('month', "createdAt") ASC
    `;

    return { months: safeMonths, since: start.toISOString(), monthly: rows };
  }

  // ============================================
  // Consultant Payout Management (Phase 1 Task 5)
  // ============================================

  /** List consultant payouts with pagination and filters. */
  async listPayouts(params: {
    page?: number;
    limit?: number;
    status?: PayoutStatus;
    consultantId?: string;
    startDate?: Date;
    endDate?: Date;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
  }) {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(Math.max(params.limit ?? 20, 1), 100);
    const skip = (page - 1) * limit;

    const where: Record<string, any> = {};

    if (params.status) {
      where.status = params.status;
    }

    if (params.consultantId) {
      where.consultantId = params.consultantId;
    }

    if (params.startDate || params.endDate) {
      where.createdAt = {};
      if (params.startDate) where.createdAt.gte = params.startDate;
      if (params.endDate) where.createdAt.lte = params.endDate;
    }

    const sortBy = params.sortBy ?? 'createdAt';
    const sortOrder = params.sortOrder ?? 'desc';

    const [items, total] = await this.prisma.$transaction([
      this.prisma.consultantPayout.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          consultant: {
            select: {
              id: true,
              domain: true,
              user: { select: { id: true, email: true, firstName: true, lastName: true, avatarUrl: true } },
            },
          },
        },
      }),
      this.prisma.consultantPayout.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      pages: Math.ceil(total / limit),
    };
  }

  /** Get single payout by ID with full details. */
  async getPayoutById(payoutId: string) {
    const payout = await this.prisma.consultantPayout.findUnique({
      where: { id: payoutId },
      include: {
        consultant: {
          select: {
            id: true,
            domain: true,
            hourlyRate: true,
            user: { select: { id: true, email: true, firstName: true, lastName: true, avatarUrl: true, phone: true } },
          },
        },
      },
    });

    if (!payout) {
      throw new NotFoundException('Payout not found');
    }

    return payout;
  }

  /** Admin approves/processes a requested payout. */
  async processPayout(payoutId: string, adminId: string) {
    const payout = await this.prisma.consultantPayout.findUnique({ where: { id: payoutId } });
    if (!payout) {
      throw new NotFoundException('Payout not found');
    }

    if (payout.status !== PayoutStatus.REQUESTED) {
      throw new BadRequestException('Only requested payouts can be processed');
    }

    const updated = await this.prisma.consultantPayout.update({
      where: { id: payoutId },
      data: {
        status: PayoutStatus.PROCESSING,
        processedAt: new Date(),
      },
      include: {
        consultant: {
          select: { id: true, user: { select: { email: true, firstName: true, lastName: true } } },
        },
      },
    });

    // Log audit trail
    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'PAYOUT_PROCESS',
        entityType: 'ConsultantPayout',
        entityId: payoutId,
        metadata: { amount: payout.amount.toString(), consultantId: payout.consultantId },
      },
    });

    return updated;
  }

  /** Admin marks a payout as completed (funds transferred). */
  async completePayout(payoutId: string, adminId: string) {
    const payout = await this.prisma.consultantPayout.findUnique({ where: { id: payoutId } });
    if (!payout) {
      throw new NotFoundException('Payout not found');
    }

    if (payout.status !== PayoutStatus.PROCESSING) {
      throw new BadRequestException('Only processing payouts can be completed');
    }

    const updated = await this.prisma.consultantPayout.update({
      where: { id: payoutId },
      data: {
        status: PayoutStatus.COMPLETED,
        processedAt: new Date(),
      },
      include: {
        consultant: {
          select: { id: true, userId: true, user: { select: { email: true, firstName: true, lastName: true } } },
        },
      },
    });

    // Log audit trail
    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'PAYOUT_COMPLETE',
        entityType: 'ConsultantPayout',
        entityId: payoutId,
        metadata: { amount: payout.amount.toString(), consultantId: payout.consultantId },
      },
    });

    // Notify the consultant that the funds were transferred; a queue
    // failure must never fail the fulfilment itself.
    if (updated.consultant?.userId) {
      this.notifications
        .queueNotification(
          updated.consultant.userId,
          'PAYOUT_COMPLETED',
          'Payout completed',
          `Your payout ${payout.payoutReference} for ${payout.amount.toString()} ${payout.currency} has been transferred.`,
          { payoutId, amount: payout.amount.toString(), currency: payout.currency },
          ['in_app', 'email'],
        )
        .catch(() => undefined);
    }

    return updated;
  }

  /** Admin cancels a payout. */
  async cancelPayout(payoutId: string, reason: string, adminId: string) {
    const payout = await this.prisma.consultantPayout.findUnique({ where: { id: payoutId } });
    if (!payout) {
      throw new NotFoundException('Payout not found');
    }

    if (payout.status === PayoutStatus.COMPLETED) {
      throw new BadRequestException('Cannot cancel a completed payout');
    }

    if (payout.status === PayoutStatus.CANCELLED) {
      throw new BadRequestException('Payout is already cancelled');
    }

    const updated = await this.prisma.consultantPayout.update({
      where: { id: payoutId },
      data: {
        status: PayoutStatus.CANCELLED,
        failureReason: reason,
      },
      include: {
        consultant: {
          select: { id: true, user: { select: { email: true, firstName: true, lastName: true } } },
        },
      },
    });

    // Log audit trail
    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'PAYOUT_CANCEL',
        entityType: 'ConsultantPayout',
        entityId: payoutId,
        metadata: { amount: payout.amount.toString(), consultantId: payout.consultantId, reason },
      },
    });

    return updated;
  }

  /** Admin initiates a payout for a consultant (manual payout). */
  async initiatePayout(
    consultantId: string,
    amount: number,
    currency: string,
    bankDetails: Record<string, any>,
    adminId: string,
  ) {
    const consultant = await this.prisma.consultant.findUnique({
      where: { id: consultantId },
      select: { id: true, userId: true, user: { select: { email: true, firstName: true, lastName: true } } },
    });

    if (!consultant) {
      throw new NotFoundException('Consultant not found');
    }

    // Generate unique payout reference
    const payoutReference = `PO-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

    const payout = await this.prisma.consultantPayout.create({
      data: {
        payoutReference,
        consultantId,
        amount: new Prisma.Decimal(amount),
        currency,
        bankDetails,
        status: PayoutStatus.REQUESTED,
      },
      include: {
        consultant: {
          select: { id: true, user: { select: { email: true, firstName: true, lastName: true } } },
        },
      },
    });

    // Log audit trail
    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'PAYOUT_INITIATE',
        entityType: 'ConsultantPayout',
        entityId: payout.id,
        metadata: { amount: amount.toString(), currency, consultantId, bankDetails },
      },
    });

    return payout;
  }

  /** Payout statistics/summary. */
  async getPayoutStats() {
    const [byStatus, totalAmount] = await this.prisma.$transaction([
      this.prisma.consultantPayout.groupBy({
        by: ['status'],
        orderBy: { status: 'asc' },
        _count: true,
        _sum: { amount: true },
      }),
      this.prisma.consultantPayout.aggregate({
        _sum: { amount: true },
        _count: true,
      }),
    ]);

    const stats = byStatus.map((s) => ({
      status: s.status,
      count: s._count,
      totalAmount: s._sum?.amount?.toString() ?? '0',
    }));

    return {
      total: {
        count: totalAmount._count,
        totalAmount: totalAmount._sum?.amount?.toString() ?? '0',
      },
      byStatus: stats,
    };
  }

  /** Consultant earnings available for payout (succeeded payments not yet paid out). */
  async getConsultantAvailableEarnings(consultantId: string) {
    // Get all succeeded payments for this consultant's appointments
    const appointments = await this.prisma.appointment.findMany({
      where: { consultantId },
      select: { id: true },
    });

    const appointmentIds = appointments.map((a) => a.id);

    const payments = await this.prisma.payment.findMany({
      where: {
        appointmentId: { in: appointmentIds },
        status: PaymentStatus.SUCCEEDED,
      },
      select: { id: true, consultantEarning: true, amount: true },
    });

    // Get already paid out amounts (completed payouts)
    const completedPayouts = await this.prisma.consultantPayout.findMany({
      where: { consultantId, status: PayoutStatus.COMPLETED },
      select: { amount: true },
    });

    const totalEarned = payments.reduce((sum, p) => sum + (p.consultantEarning?.toNumber() ?? 0), 0);
    const totalPaidOut = completedPayouts.reduce((sum, p) => sum + p.amount.toNumber(), 0);
    const available = totalEarned - totalPaidOut;

    return {
      consultantId,
      totalEarned: totalEarned.toFixed(2),
      totalPaidOut: totalPaidOut.toFixed(2),
      availableForPayout: available.toFixed(2),
      currency: 'USD', // Default, could be from consultant settings
      transactionCount: payments.length,
      payoutCount: completedPayouts.length,
    };
  }

  // ============================================
  // KYC Management (Phase 3 Task 5)
  // ============================================

  /** List KYC records with pagination and filters. */
  async listKycRecords(params: {
    page?: number;
    limit?: number;
    status?: KycStatus;
    documentType?: KycDocumentType;
    userId?: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
  }) {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(Math.max(params.limit ?? 20, 1), 100);
    const skip = (page - 1) * limit;

    const where: Record<string, any> = {};

    if (params.status) {
      where.status = params.status;
    }

    if (params.documentType) {
      where.documentType = params.documentType;
    }

    if (params.userId) {
      where.userId = params.userId;
    }

    const sortBy = params.sortBy ?? 'createdAt';
    const sortOrder = params.sortOrder ?? 'desc';

    const [items, total] = await this.prisma.$transaction([
      this.prisma.kycRecord.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          user: { select: { id: true, email: true, firstName: true, lastName: true, role: true, status: true } },
        },
      }),
      this.prisma.kycRecord.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      pages: Math.ceil(total / limit),
    };
  }

  /** Get single KYC record by ID with full details. */
  async getKycRecordById(kycId: string) {
    const kyc = await this.prisma.kycRecord.findUnique({
      where: { id: kycId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
            role: true,
            status: true,
            consultant: { select: { id: true, domain: true, verificationStatus: true } },
          },
        },
      },
    });

    if (!kyc) {
      throw new NotFoundException('KYC record not found');
    }

    return kyc;
  }

  /** Admin approves a KYC record. */
  async approveKycRecord(kycId: string, adminId: string, reviewNotes?: string) {
    const kyc = await this.prisma.kycRecord.findUnique({
      where: { id: kycId },
      include: { user: { select: { id: true, email: true, firstName: true, lastName: true } } },
    });
    if (!kyc) {
      throw new NotFoundException('KYC record not found');
    }

    if (kyc.status !== KycStatus.PENDING) {
      throw new BadRequestException('Only pending KYC records can be approved');
    }

    const updated = await this.prisma.kycRecord.update({
      where: { id: kycId },
      data: {
        status: KycStatus.APPROVED,
        reviewedBy: adminId,
        reviewNotes: reviewNotes ?? null,
        reviewedAt: new Date(),
      },
      include: { user: { select: { id: true, email: true, firstName: true, lastName: true } } },
    });

    // If the user is a consultant, update their verification status
    if (kyc.user) {
      await this.prisma.consultant.update({
        where: { userId: kyc.userId },
        data: { verificationStatus: VerificationStatus.VERIFIED, verifiedAt: new Date(), verifiedBy: adminId },
      }).catch(() => {
        // Consultant profile might not exist, ignore
      });
    }

    // Log audit trail
    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'KYC_APPROVE',
        entityType: 'KycRecord',
        entityId: kycId,
        metadata: { documentType: kyc.documentType, userId: kyc.userId, reviewNotes },
      },
    });

    return updated;
  }

  /** Admin rejects a KYC record. */
  async rejectKycRecord(kycId: string, adminId: string, reviewNotes: string) {
    const kyc = await this.prisma.kycRecord.findUnique({
      where: { id: kycId },
      include: { user: { select: { id: true, email: true, firstName: true, lastName: true } } },
    });
    if (!kyc) {
      throw new NotFoundException('KYC record not found');
    }

    if (kyc.status !== KycStatus.PENDING) {
      throw new BadRequestException('Only pending KYC records can be rejected');
    }

    if (!reviewNotes || reviewNotes.trim().length === 0) {
      throw new BadRequestException('Review notes are required when rejecting a KYC record');
    }

    const updated = await this.prisma.kycRecord.update({
      where: { id: kycId },
      data: {
        status: KycStatus.REJECTED,
        reviewedBy: adminId,
        reviewNotes,
        reviewedAt: new Date(),
      },
      include: { user: { select: { id: true, email: true, firstName: true, lastName: true } } },
    });

    // If the user is a consultant, update their verification status
    if (kyc.user) {
      await this.prisma.consultant.update({
        where: { userId: kyc.userId },
        data: { verificationStatus: VerificationStatus.REJECTED },
      }).catch(() => {
        // Consultant profile might not exist, ignore
      });
    }

    // Log audit trail
    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'KYC_REJECT',
        entityType: 'KycRecord',
        entityId: kycId,
        metadata: { documentType: kyc.documentType, userId: kyc.userId, reviewNotes },
      },
    });

    return updated;
  }

  /** KYC statistics/summary. */
  async getKycStats() {
    const [byStatus, byDocumentType, totalCount] = await this.prisma.$transaction([
      this.prisma.kycRecord.groupBy({
        by: ['status'],
        _count: true,
        orderBy: { status: 'asc' },
      }),
      this.prisma.kycRecord.groupBy({
        by: ['documentType'],
        _count: true,
        orderBy: { documentType: 'asc' },
      }),
      this.prisma.kycRecord.count(),
    ]);

    return {
      total: totalCount,
      byStatus: byStatus.map((s) => ({ status: s.status, count: s._count })),
      byDocumentType: byDocumentType.map((d) => ({ documentType: d.documentType, count: d._count })),
    };
  }

  // ============================================
  // Platform Settings Management
  // ============================================

  /** Get all platform settings (admin view - includes private settings). */
  async getAllSettings() {
    return this.prisma.platformSetting.findMany({
      orderBy: { key: 'asc' },
    });
  }

  /** Get public platform settings (for frontend). */
  async getPublicSettings() {
    return this.prisma.platformSetting.findMany({
      where: { isPublic: true },
      orderBy: { key: 'asc' },
      select: { key: true, value: true, description: true },
    });
  }

  /** Get a single setting by key. */
  async getSettingByKey(key: string) {
    const setting = await this.prisma.platformSetting.findUnique({
      where: { key },
    });
    if (!setting) {
      throw new NotFoundException(`Setting '${key}' not found`);
    }
    return setting;
  }

  /** Create or update a platform setting. */
  async upsertSetting(key: string, value: Prisma.InputJsonValue, description?: string, isPublic?: string) {
    const setting = await this.prisma.platformSetting.upsert({
      where: { key },
      update: {
        value,
        description: description ?? undefined,
        isPublic: isPublic !== undefined ? isPublic === 'true' : undefined,
      },
      create: {
        key,
        value,
        description,
        isPublic: isPublic === 'true',
      },
    });
    this.platformSettings.invalidate();
    return setting;
  }

  /** Update a platform setting. */
  async updateSetting(key: string, value: Prisma.InputJsonValue, description?: string, isPublic?: string) {
    const setting = await this.prisma.platformSetting.findUnique({ where: { key } });
    if (!setting) {
      throw new NotFoundException(`Setting '${key}' not found`);
    }

    const updated = await this.prisma.platformSetting.update({
      where: { key },
      data: {
        value,
        description: description ?? setting.description,
        isPublic: isPublic !== undefined ? isPublic === 'true' : setting.isPublic,
      },
    });
    this.platformSettings.invalidate();
    return updated;
  }

  /** Delete a platform setting. */
  async deleteSetting(key: string) {
    const setting = await this.prisma.platformSetting.findUnique({ where: { key } });
    if (!setting) {
      throw new NotFoundException(`Setting '${key}' not found`);
    }
    await this.prisma.platformSetting.delete({ where: { key } });
    this.platformSettings.invalidate();
    return { deleted: true, key };
  }

  /** Bulk upsert platform settings. */
  async bulkUpsertSettings(settings: Array<{ key: string; value: Prisma.InputJsonValue; description?: string; isPublic?: boolean }>) {
    const results = await this.prisma.$transaction(
      settings.map((s) =>
        this.prisma.platformSetting.upsert({
          where: { key: s.key },
          update: { value: s.value, description: s.description, isPublic: s.isPublic },
          create: { key: s.key, value: s.value, description: s.description, isPublic: s.isPublic },
        })
      )
    );
    return { updated: results.length };
  }

  /** Initialize default platform settings if they don't exist. */
  async initializeDefaultSettings() {
    const defaults: Array<{ key: string; value: Prisma.InputJsonValue; description: string; isPublic: boolean }> = [
      // Feature flags
      { key: 'feature.enable_appointments', value: true, description: 'Enable appointment booking', isPublic: true },
      { key: 'feature.enable_consultants', value: true, description: 'Enable consultant marketplace', isPublic: true },
      { key: 'feature.enable_payments', value: true, description: 'Enable payment processing', isPublic: true },
      { key: 'feature.enable_ai_chat', value: true, description: 'Enable AI chat assistant', isPublic: true },
      { key: 'feature.enable_documents', value: true, description: 'Enable document upload/sharing', isPublic: true },
      { key: 'feature.enable_referrals', value: true, description: 'Enable referral program', isPublic: true },
      { key: 'feature.enable_reviews', value: true, description: 'Enable consultant reviews', isPublic: true },
      { key: 'feature.enable_messaging', value: true, description: 'Enable user↔consultant messaging', isPublic: true },
      { key: 'messaging.max_message_length', value: 2000, description: 'Maximum message length in characters', isPublic: true },
      { key: 'feature.maintenance_mode', value: false, description: 'Platform maintenance mode', isPublic: true },

      // Payment gateway configs
      { key: 'payment.stripe.enabled', value: false, description: 'Enable Stripe payments', isPublic: false },
      { key: 'payment.razorpay.enabled', value: false, description: 'Enable Razorpay payments', isPublic: false },
      { key: 'payment.paypal.enabled', value: false, description: 'Enable PayPal payments', isPublic: false },
      { key: 'payment.platform_fee_percentage', value: 10, description: 'Platform fee percentage', isPublic: false },
      { key: 'payment.min_amount_usd', value: 1, description: 'Minimum payment amount in USD', isPublic: true },
      { key: 'payment.max_amount_usd', value: 10000, description: 'Maximum payment amount in USD', isPublic: true },

      // Email/SMS provider configs
      { key: 'email.provider', value: 'sendgrid', description: 'Email provider (sendgrid, ses, mailgun)', isPublic: false },
      { key: 'email.from_address', value: 'noreply@astropro.com', description: 'Default from email address', isPublic: false },
      { key: 'email.from_name', value: 'AstroPro', description: 'Default from name', isPublic: false },
      { key: 'sms.provider', value: 'twilio', description: 'SMS provider (twilio, vonage)', isPublic: false },
      { key: 'sms.from_number', value: '', description: 'Default from phone number', isPublic: false },

      // Platform configs
      { key: 'platform.name', value: 'AstroPro', description: 'Platform display name', isPublic: true },
      { key: 'platform.support_email', value: 'support@astropro.com', description: 'Support contact email', isPublic: true },
      { key: 'platform.timezone', value: 'UTC', description: 'Default platform timezone', isPublic: true },
      { key: 'platform.currency', value: 'USD', description: 'Default platform currency', isPublic: true },
      { key: 'platform.session_timeout_minutes', value: 30, description: 'Session timeout in minutes', isPublic: false },

      // Rate limits
      { key: 'ratelimit.auth_per_minute', value: 10, description: 'Auth endpoints rate limit per minute', isPublic: false },
      { key: 'ratelimit.api_per_minute', value: 100, description: 'General API rate limit per minute', isPublic: false },
      { key: 'ratelimit.upload_per_minute', value: 5, description: 'File upload rate limit per minute', isPublic: false },

      // File upload
      { key: 'upload.max_file_size_mb', value: 10, description: 'Maximum file upload size in MB', isPublic: true },
      { key: 'upload.allowed_mime_types', value: ['image/jpeg', 'image/png', 'application/pdf', 'text/plain'], description: 'Allowed MIME types for uploads', isPublic: true },
      { key: 'upload.allowed_extensions', value: ['.jpg', '.jpeg', '.png', '.pdf', '.txt'], description: 'Allowed file extensions', isPublic: true },

      // Consultant settings
      { key: 'consultant.min_hourly_rate_usd', value: 10, description: 'Minimum consultant hourly rate in USD', isPublic: true },
      { key: 'consultant.max_hourly_rate_usd', value: 500, description: 'Maximum consultant hourly rate in USD', isPublic: true },
      { key: 'consultant.auto_verify_on_documents', value: false, description: 'Auto-verify consultants when documents uploaded', isPublic: false },
      { key: 'consultant.payout_minimum_usd', value: 50, description: 'Minimum payout amount for consultants in USD', isPublic: false },

      // Appointment settings
      { key: 'appointment.min_duration_minutes', value: 15, description: 'Minimum appointment duration in minutes', isPublic: true },
      { key: 'appointment.max_duration_minutes', value: 240, description: 'Maximum appointment duration in minutes', isPublic: true },
      { key: 'appointment.buffer_between_minutes', value: 15, description: 'Buffer time between appointments in minutes', isPublic: true },
      { key: 'appointment.cancellation_window_hours', value: 24, description: 'Cancellation window in hours before appointment', isPublic: true },
      { key: 'appointment.reminder_24h_enabled', value: true, description: 'Enable 24-hour appointment reminders', isPublic: false },
      { key: 'appointment.reminder_1h_enabled', value: true, description: 'Enable 1-hour appointment reminders', isPublic: false },

      // Referral program
      { key: 'referral.code_prefix', value: 'ASTRO', description: 'Prefix for generated referral codes', isPublic: true },
      { key: 'referral.max_uses', value: 100, description: 'Maximum uses per referral code', isPublic: true },
      { key: 'referral.code_valid_days', value: 365, description: 'Referral code validity in days', isPublic: true },
      { key: 'referral.reward_usd', value: 10, description: 'Reward paid per successful referral in USD', isPublic: false },

      // Meeting provider
      { key: 'meeting.provider', value: 'daily', description: 'Meeting provider (daily, agora)', isPublic: false },
      { key: 'meeting.default_duration_minutes', value: 30, description: 'Default meeting duration in minutes', isPublic: true },

      // Security
      { key: 'security.max_login_attempts', value: 5, description: 'Max failed login attempts before lockout', isPublic: false },
      { key: 'security.lockout_duration_minutes', value: 15, description: 'Account lockout duration in minutes', isPublic: false },
      { key: 'security.password_min_length', value: 8, description: 'Minimum password length', isPublic: true },
      { key: 'security.require_2fa_for_admins', value: true, description: 'Require 2FA for admin users', isPublic: false },
    ];

    const results = await this.prisma.$transaction(
      defaults.map((d) =>
        this.prisma.platformSetting.upsert({
          where: { key: d.key },
          update: {},
          create: { key: d.key, value: d.value, description: d.description, isPublic: d.isPublic },
        })
      )
    );

    return { initialized: results.length };
  }
}