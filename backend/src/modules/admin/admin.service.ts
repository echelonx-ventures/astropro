import { randomUUID } from 'crypto';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  AppointmentStatus,
  KycStatus,
  PaymentStatus,
  PayoutStatus,
  Prisma,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { dateRange, skipTake, toPage } from '../../common/dto/page-query.dto';
import { PrismaService } from '../../database/prisma.service';
import { EarningsService, KEPT_PAYMENT } from '../consultants/earnings.service';
import { DocumentsService } from '../documents/documents.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PaymentsService } from '../payments/payments.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { assertValidSetting, DEFAULT_SETTINGS } from './default-settings';
import {
  InitiatePayoutDto,
  ListAdminPaymentsQueryDto,
  ListAuditLogsQueryDto,
  ListKycQueryDto,
  ListPayoutsQueryDto,
  ListUsersQueryDto,
  MonthlyQueryDto,
  ReportQueryDto,
  SettingDto,
  TopConsultantsQueryDto,
  UpdateSettingDto,
} from './dto/admin.dto';

type Actor = { id: string; role: string };

const UPCOMING: AppointmentStatus[] = ['PENDING', 'CONFIRMED', 'RESCHEDULED'];
const STAFF: string[] = [UserRole.ADMIN, UserRole.SUPER_ADMIN];

const PAYOUT_CONSULTANT = {
  consultant: {
    select: {
      id: true,
      userId: true,
      domain: true,
      user: { select: { id: true, email: true, firstName: true, lastName: true, avatarUrl: true } },
    },
  },
} satisfies Prisma.ConsultantPayoutInclude;

function startOfPeriod(days: number) {
  const start = new Date();
  start.setDate(start.getDate() - days);
  start.setHours(0, 0, 0, 0);
  return start;
}

const countsBy = <K extends string>(rows: Array<Record<K, string> & { _count: number }>, key: K) =>
  Object.fromEntries(rows.map((row) => [row[key].toLowerCase(), row._count])) as Record<string, number>;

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
    private payments: PaymentsService,
    private earnings: EarningsService,
    private documents: DocumentsService,
  ) {}

  private audit(
    adminId: string,
    action: string,
    entityType: string,
    entityId: string,
    metadata: Prisma.InputJsonObject = {},
    db: Prisma.TransactionClient = this.prisma,
  ) {
    return db.auditLog.create({ data: { userId: adminId, action, entityType, entityId, metadata } });
  }

  /** A message that cannot be queued must not undo what happened. */
  private notify(userId: string, type: string, title: string, body: string, data: Record<string, unknown> = {}) {
    this.notifications.queueNotification(userId, type, title, body, data, ['in_app', 'email']).catch(() => undefined);
  }

  /** High-level platform counters. */
  async getOverview() {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfTomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const revenue = (paidAt?: Prisma.DateTimeFilter) =>
      this.prisma.payment.groupBy({
        by: ['currency'],
        where: { ...KEPT_PAYMENT, paidAt },
        _sum: { amount: true, platformFee: true, consultantEarning: true },
      });

    const [users, consultants, appointments, appointmentsToday, payments, payouts, pendingDocuments, refundsOwed, all, month, lastMonth] =
      await Promise.all([
        this.prisma.user.groupBy({ by: ['status'], _count: true }),
        this.prisma.consultant.groupBy({ by: ['verificationStatus'], _count: true }),
        this.prisma.appointment.groupBy({ by: ['status'], _count: true }),
        this.prisma.appointment.count({
          where: { scheduledAt: { gte: startOfDay, lt: startOfTomorrow }, status: { not: 'CANCELLED' } },
        }),
        this.prisma.payment.groupBy({ by: ['status'], _count: true }),
        this.prisma.consultantPayout.groupBy({ by: ['status'], _count: true }),
        this.prisma.kycRecord.count({ where: { status: KycStatus.PENDING } }),
        this.prisma.payment.count({ where: { status: PaymentStatus.SUCCEEDED, refundReason: { not: null } } }),
        revenue(),
        revenue({ gte: startOfMonth }),
        revenue({ gte: startOfLastMonth, lt: startOfMonth }),
      ]);

    const withTotal = (counts: Record<string, number>) => ({
      ...counts,
      total: Object.values(counts).reduce((sum, n) => sum + n, 0),
    });
    const amountIn = (rows: typeof all, currency: string) =>
      Number(rows.find((row) => row.currency === currency)?._sum.amount ?? 0);

    return {
      users: withTotal(countsBy(users, 'status')),
      consultants: withTotal(countsBy(consultants, 'verificationStatus')),
      appointments: { ...withTotal(countsBy(appointments, 'status')), today: appointmentsToday },
      payments: { ...withTotal(countsBy(payments, 'status')), refundsOwed },
      payouts: withTotal(countsBy(payouts, 'status')),
      pendingDocuments,
      revenue: all.map((row) => ({
        currency: row.currency,
        total: Number(row._sum.amount ?? 0),
        platformFees: Number(row._sum.platformFee ?? 0),
        consultantEarnings: Number(row._sum.consultantEarning ?? 0),
        thisMonth: amountIn(month, row.currency),
        lastMonth: amountIn(lastMonth, row.currency),
      })),
    };
  }

  /** Appointments booked in the last N days, by status. */
  async getAppointmentTrend({ days }: ReportQueryDto) {
    const start = startOfPeriod(days);

    const rows = await this.prisma.appointment.groupBy({
      by: ['status'],
      where: { createdAt: { gte: start } },
      _count: true,
    });

    const byStatus: Record<string, number> = {};
    for (const row of rows) byStatus[row.status] = row._count;

    return { days, since: start.toISOString(), byStatus };
  }

  /** Payments per domain and status. */
  async getRevenueBreakdown() {
    const rows = await this.prisma.appointment.groupBy({
      by: ['domain', 'paymentStatus', 'currency'],
      _count: true,
      _sum: { amountCharged: true },
    });

    return rows.map((r) => ({
      domain: r.domain,
      paymentStatus: r.paymentStatus,
      currency: r.currency,
      count: r._count,
      amountCharged: r._sum.amountCharged?.toString() ?? '0',
    }));
  }

  /** Audit trail, newest first, with the name of whoever acted. */
  async listAuditLogs(query: ListAuditLogsQueryDto) {
    const contains = { contains: query.search, mode: 'insensitive' as const };
    const where: Prisma.AuditLogWhereInput = {
      userId: query.userId,
      action: query.action,
      entityType: query.entityType,
      createdAt: dateRange(query),
      ...(query.search && { OR: [{ action: contains }, { entityId: contains }, { user: { email: contains } }] }),
    };
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        ...skipTake(query),
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          userId: true,
          action: true,
          entityType: true,
          entityId: true,
          ipAddress: true,
          metadata: true,
          createdAt: true,
          user: { select: { email: true, firstName: true, lastName: true } },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return toPage(items, total, query);
  }

  // ============================================
  // User Management
  // ============================================

  /** List users with pagination and filters. */
  async listUsers(query: ListUsersQueryDto) {
    const contains = { contains: query.search, mode: 'insensitive' as const };
    const where: Prisma.UserWhereInput = {
      role: query.role,
      status: query.status,
      createdAt: dateRange(query),
      ...(query.search && { OR: [{ email: contains }, { firstName: contains }, { lastName: contains }] }),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        ...skipTake(query),
        orderBy: { [query.sortBy]: query.sortOrder },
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

    return toPage(items, total, query);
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

  /** Nobody manages their own account here, and admins are managed by a super admin only. */
  private async findManageable(userId: string, actor: Actor) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { consultant: true } });
    if (!user) throw new NotFoundException('User not found');
    if (user.id === actor.id) throw new BadRequestException('You cannot do this to your own account');
    if (user.role === UserRole.SUPER_ADMIN) throw new ForbiddenException('A super admin account cannot be changed here');
    if (STAFF.includes(user.role) && actor.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Only a super admin can change an admin account');
    }
    return user;
  }

  /** Suspend or reactivate. A suspended person is signed out everywhere at once. */
  async updateUserStatus(userId: string, status: UserStatus, actor: Actor, reason?: string) {
    const user = await this.findManageable(userId, actor);
    if (user.status === UserStatus.DELETED) throw new BadRequestException('This account was deleted');

    return this.prisma.$transaction(async (tx) => {
      if (status !== UserStatus.ACTIVE) await this.endSessions(tx, userId);
      await this.audit(
        actor.id,
        'USER_STATUS_CHANGE',
        'User',
        userId,
        { previousStatus: user.status, newStatus: status, reason: reason ?? null },
        tx,
      );
      return tx.user.update({
        where: { id: userId },
        data: { status },
        select: { id: true, email: true, status: true, updatedAt: true },
      });
    });
  }

  private endSessions(tx: Prisma.TransactionClient, userId: string) {
    return tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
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
        jti: randomUUID(),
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

  /** Closes an account. The rows stay, because payments and appointments refer to them. */
  async deleteUser(userId: string, actor: Actor) {
    const user = await this.findManageable(userId, actor);
    if (user.status === UserStatus.DELETED) throw new BadRequestException('This account was already deleted');

    const upcoming = await this.prisma.appointment.count({
      where: {
        status: { in: UPCOMING },
        endsAt: { gt: new Date() },
        OR: [{ userId }, { consultant: { userId } }],
      },
    });
    if (upcoming > 0) {
      throw new BadRequestException(`Cancel this person's upcoming appointments first (${upcoming})`);
    }
    if (user.consultant) {
      const owed = (await this.earnings.getBalances(user.consultant.id)).filter((b) => b.available > 0 || b.inPayout > 0);
      if (owed.length > 0) throw new BadRequestException('Pay out what this consultant has earned first');
    }

    return this.prisma.$transaction(async (tx) => {
      await this.endSessions(tx, userId);
      await tx.oauthAccount.deleteMany({ where: { userId } });
      await tx.consultant.updateMany({ where: { userId }, data: { isAvailable: false } });
      await this.audit(actor.id, 'USER_DELETE', 'User', userId, { previousEmail: user.email }, tx);
      return tx.user.update({
        where: { id: userId },
        // The address is freed, so the person can sign up again.
        data: { status: UserStatus.DELETED, deletedAt: new Date(), email: `deleted_${Date.now()}_${user.email}` },
        select: { id: true, email: true, status: true, deletedAt: true },
      });
    });
  }

  // ============================================
  // Payment/Refund Management
  // ============================================

  /** List payments with pagination and filters. */
  async listPayments(query: ListAdminPaymentsQueryDto) {
    const contains = { contains: query.search, mode: 'insensitive' as const };
    const where: Prisma.PaymentWhereInput = {
      status: query.status,
      paymentGateway: query.gateway,
      type: query.type,
      userId: query.userId,
      createdAt: dateRange(query),
      ...(query.consultantId && { appointment: { consultantId: query.consultantId } }),
      ...(query.search && {
        OR: [
          { paymentReference: contains },
          { gatewayPaymentId: contains },
          { user: { email: contains } },
          { appointment: { bookingReference: contains } },
        ],
      }),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({
        where,
        ...skipTake(query),
        orderBy: { [query.sortBy]: query.sortOrder },
        include: {
          user: { select: { id: true, email: true, firstName: true, lastName: true } },
          appointment: { select: { id: true, bookingReference: true, domain: true, scheduledAt: true } },
        },
      }),
      this.prisma.payment.count({ where }),
    ]);

    return toPage(items, total, query);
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

  /** Admin-initiated refund: sent to the gateway first, recorded only if that worked. */
  async refundPayment(paymentId: string, reason: string, adminId: string) {
    const payment = await this.payments.refundPayment(paymentId, reason);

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

    const { id, paymentReference, amount, status, refundedAt } = payment;
    return { id, paymentReference, amount, status, refundedAt };
  }

  /** Revenue analytics - daily totals for the last N days. */
  async getRevenueTrend({ days, currency }: ReportQueryDto) {
    const start = startOfPeriod(days);

    const rows = await this.prisma.payment.groupBy({
      by: ['status'],
      where: { ...KEPT_PAYMENT, currency, paidAt: { gte: start } },
      _count: true,
      _sum: { amount: true, platformFee: true, consultantEarning: true },
    });

    // Also get daily breakdown
    const dailyRows = await this.prisma.$queryRaw`
      SELECT DATE(paid_at) as date,
             COUNT(*)::int as count,
             SUM(amount)::text as total_amount,
             SUM(platform_fee)::text as platform_fees,
             SUM(consultant_earning)::text as consultant_earnings
      FROM payments
      WHERE status = 'SUCCEEDED' AND refund_reason IS NULL
        AND currency = ${currency} AND paid_at >= ${start}
      GROUP BY 1
      ORDER BY 1 DESC
    `;

    return {
      days,
      currency,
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
      by: ['paymentGateway', 'status', 'currency'],
      _count: true,
      _sum: { amount: true },
    });

    return rows.map((r) => ({
      gateway: r.paymentGateway,
      currency: r.currency,
      status: r.status,
      count: r._count,
      totalAmount: r._sum.amount?.toString() ?? '0',
    }));
  }

  // ============================================
  // Revenue Analytics (Phase 1 Task 4)
  // ============================================

  /** Revenue breakdown by domain (appointment category). */
  async getRevenueByDomain({ days, currency }: ReportQueryDto) {
    const start = startOfPeriod(days);

    const rows = await this.prisma.payment.groupBy({
      by: ['appointmentId'],
      where: { ...KEPT_PAYMENT, currency, paidAt: { gte: start } },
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
      days,
      currency,
      since: start.toISOString(),
      byDomain: Object.entries(byDomain).map(([domain, data]) => ({ domain, ...data })),
    };
  }

  /** Revenue breakdown by payment type (appointment, subscription, etc.). */
  async getRevenueByType({ days, currency }: ReportQueryDto) {
    const start = startOfPeriod(days);

    const rows = await this.prisma.payment.groupBy({
      by: ['type'],
      where: { ...KEPT_PAYMENT, currency, paidAt: { gte: start } },
      _sum: { amount: true, platformFee: true, consultantEarning: true },
      _count: true,
    });

    return {
      days,
      currency,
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
  async getTopConsultantsByRevenue({ limit, days, currency }: TopConsultantsQueryDto) {
    const start = startOfPeriod(days);

    const rows = await this.prisma.payment.groupBy({
      by: ['appointmentId'],
      where: { ...KEPT_PAYMENT, currency, paidAt: { gte: start } },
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
      .slice(0, limit);

    return { days,
      currency, since: start.toISOString(), consultants: results };
  }

  /** Revenue comparison: current period vs previous period. */
  async getRevenueComparison({ days, currency }: ReportQueryDto) {
    const now = new Date();
    const currentStart = new Date(now);
    currentStart.setDate(currentStart.getDate() - days);
    currentStart.setHours(0, 0, 0, 0);

    const previousStart = new Date(currentStart);
    previousStart.setDate(previousStart.getDate() - days);

    const [currentPeriod, previousPeriod] = await this.prisma.$transaction([
      this.prisma.payment.aggregate({
        where: { ...KEPT_PAYMENT, currency, paidAt: { gte: currentStart } },
        _sum: { amount: true, platformFee: true, consultantEarning: true },
        _count: true,
      }),
      this.prisma.payment.aggregate({
        where: { ...KEPT_PAYMENT, currency, paidAt: { gte: previousStart, lt: currentStart } },
        _sum: { amount: true, platformFee: true, consultantEarning: true },
        _count: true,
      }),
    ]);

    const currentAmount = currentPeriod._sum.amount?.toNumber() ?? 0;
    const previousAmount = previousPeriod._sum.amount?.toNumber() ?? 0;
    const growth = previousAmount > 0 ? ((currentAmount - previousAmount) / previousAmount) * 100 : 0;

    return {
      days,
      currency,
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
  async getRevenueMetrics({ days, currency }: ReportQueryDto) {
    const start = startOfPeriod(days);

    const payments = await this.prisma.payment.findMany({
      where: { ...KEPT_PAYMENT, currency, paidAt: { gte: start } },
      select: { amount: true, type: true, createdAt: true },
    });

    if (payments.length === 0) {
      return {
        days,
      currency,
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
      days,
      currency,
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
  async getMonthlyRevenueTrend({ months, currency }: MonthlyQueryDto) {
    const start = new Date();
    start.setDate(1);
    start.setMonth(start.getMonth() - months);
    start.setHours(0, 0, 0, 0);

    const rows = await this.prisma.$queryRaw`
      SELECT DATE_TRUNC('month', paid_at) as month,
             COUNT(*)::int as count,
             SUM(amount)::text as total_amount,
             SUM(platform_fee)::text as platform_fees,
             SUM(consultant_earning)::text as consultant_earnings
      FROM payments
      WHERE status = 'SUCCEEDED' AND refund_reason IS NULL
        AND currency = ${currency} AND paid_at >= ${start}
      GROUP BY 1
      ORDER BY 1 ASC
    `;

    return { months, currency, since: start.toISOString(), monthly: rows };
  }

  // ============================================
  // Consultant Payout Management (Phase 1 Task 5)
  // ============================================

  /** List consultant payouts with pagination and filters. */
  async listPayouts(query: ListPayoutsQueryDto) {
    const contains = { contains: query.search, mode: 'insensitive' as const };
    const where: Prisma.ConsultantPayoutWhereInput = {
      status: query.status,
      consultantId: query.consultantId,
      createdAt: dateRange(query),
      ...(query.search && {
        OR: [
          { payoutReference: contains },
          { consultant: { user: { OR: [{ email: contains }, { firstName: contains }, { lastName: contains }] } } },
        ],
      }),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.consultantPayout.findMany({
        where,
        ...skipTake(query),
        orderBy: { [query.sortBy]: query.sortOrder },
        include: PAYOUT_CONSULTANT,
      }),
      this.prisma.consultantPayout.count({ where }),
    ]);

    return toPage(items.map((payout) => this.earnings.toListItem(payout)), total, query);
  }

  /** One payout with the full bank details, for whoever makes the transfer. */
  async getPayoutById(payoutId: string, adminId: string) {
    const payout = await this.prisma.consultantPayout.findUnique({
      where: { id: payoutId },
      include: PAYOUT_CONSULTANT,
    });
    if (!payout) throw new NotFoundException('Payout not found');
    await this.audit(adminId, 'PAYOUT_VIEW', 'ConsultantPayout', payoutId);
    return {
      ...payout,
      amount: payout.amount.toNumber(),
      bankDetails: this.earnings.readBankDetails(payout.bankDetails),
      balance:
        (await this.earnings.getBalances(payout.consultantId)).find((b) => b.currency === payout.currency) ?? null,
    };
  }

  /**
   * Moves a payout on only if it is still where the admin saw it, so two
   * admins cannot both send the money.
   */
  private async movePayout(
    payoutId: string,
    from: PayoutStatus[],
    data: Prisma.ConsultantPayoutUpdateManyMutationInput & { status: PayoutStatus },
    adminId: string,
    action: string,
    metadata: Prisma.InputJsonObject = {},
  ) {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.consultantPayout.updateMany({ where: { id: payoutId, status: { in: from } }, data });
      const payout = await tx.consultantPayout.findUnique({ where: { id: payoutId }, include: PAYOUT_CONSULTANT });
      if (!payout) throw new NotFoundException('Payout not found');
      if (count === 0) {
        throw new BadRequestException(`This payout is ${payout.status.toLowerCase()}, so that is not possible`);
      }
      await this.audit(
        adminId,
        action,
        'ConsultantPayout',
        payoutId,
        { amount: payout.amount.toString(), currency: payout.currency, consultantId: payout.consultantId, ...metadata },
        tx,
      );
      return payout;
    });
  }

  /** Approves a requested payout: the transfer can now be made. */
  async processPayout(payoutId: string, adminId: string) {
    const payout = await this.prisma.consultantPayout.findUnique({ where: { id: payoutId } });
    if (!payout) throw new NotFoundException('Payout not found');
    // A refund after the request can leave less than was asked for.
    const balances = await this.earnings.getBalances(payout.consultantId);
    if ((balances.find((b) => b.currency === payout.currency)?.available ?? 0) < 0) {
      throw new BadRequestException('A later refund left too little for this payout. Cancel it instead.');
    }
    const updated = await this.movePayout(
      payoutId,
      [PayoutStatus.REQUESTED],
      { status: PayoutStatus.PROCESSING },
      adminId,
      'PAYOUT_PROCESS',
    );
    return this.earnings.toListItem(updated);
  }

  /** Records that the money was transferred. */
  async completePayout(payoutId: string, adminId: string) {
    const payout = await this.movePayout(
      payoutId,
      [PayoutStatus.PROCESSING],
      { status: PayoutStatus.COMPLETED, processedAt: new Date() },
      adminId,
      'PAYOUT_COMPLETE',
    );
    this.notify(
      payout.consultant.userId,
      'PAYOUT_COMPLETED',
      'Payout completed',
      `Your payout ${payout.payoutReference} for ${payout.amount} ${payout.currency} has been transferred.`,
      { payoutId, amount: payout.amount.toString(), currency: payout.currency },
    );
    return this.earnings.toListItem(payout);
  }

  /** Cancels a payout; the amount becomes available to the consultant again. */
  async cancelPayout(payoutId: string, reason: string, adminId: string) {
    const payout = await this.movePayout(
      payoutId,
      [PayoutStatus.REQUESTED, PayoutStatus.PROCESSING],
      { status: PayoutStatus.CANCELLED, failureReason: reason },
      adminId,
      'PAYOUT_CANCEL',
      { reason },
    );
    this.notify(
      payout.consultant.userId,
      'PAYOUT_CANCELLED',
      'Payout cancelled',
      `Your payout ${payout.payoutReference} for ${payout.amount} ${payout.currency} was cancelled: ${reason}. ` +
        'You can request it again.',
      { payoutId },
    );
    return this.earnings.toListItem(payout);
  }

  /** Payout entered by an admin, under the same limits as the consultant's own request. */
  async initiatePayout({ consultantId, ...request }: InitiatePayoutDto, adminId: string) {
    const payout = await this.earnings.createPayout(consultantId, request);
    await this.audit(adminId, 'PAYOUT_INITIATE', 'ConsultantPayout', payout.id, {
      amount: payout.amount.toString(),
      currency: payout.currency,
      consultantId,
    });
    return this.earnings.toListItem(payout);
  }

  /** Payout statistics/summary. */
  async getPayoutStats() {
    const rows = await this.prisma.consultantPayout.groupBy({
      by: ['status', 'currency'],
      _count: true,
      _sum: { amount: true },
      orderBy: { status: 'asc' },
    });
    return rows.map((row) => ({
      status: row.status,
      currency: row.currency,
      count: row._count,
      totalAmount: Number(row._sum.amount ?? 0),
    }));
  }

  /** What a consultant earned and can still be paid, per currency. */
  getConsultantBalances(consultantId: string) {
    return this.earnings.getBalances(consultantId);
  }

  // ============================================
  // KYC Management (Phase 3 Task 5)
  // ============================================

  /** List KYC records with pagination and filters. */
  async listKycRecords(query: ListKycQueryDto) {
    const contains = { contains: query.search, mode: 'insensitive' as const };
    const where: Prisma.KycRecordWhereInput = {
      status: query.status,
      documentType: query.documentType,
      userId: query.userId,
      ...(query.search && {
        user: { OR: [{ email: contains }, { firstName: contains }, { lastName: contains }] },
      }),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.kycRecord.findMany({
        where,
        ...skipTake(query),
        orderBy: { [query.sortBy]: query.sortOrder },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              role: true,
              status: true,
              consultant: { select: { id: true, domain: true, verificationStatus: true } },
            },
          },
        },
      }),
      this.prisma.kycRecord.count({ where }),
    ]);

    return toPage(items, total, query);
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

  /** The document itself. Every look at someone's identity papers is recorded. */
  async readKycFile(kycId: string, adminId: string) {
    const kyc = await this.prisma.kycRecord.findUnique({ where: { id: kycId } });
    if (!kyc) throw new NotFoundException('KYC record not found');
    const file = await this.documents.readForReview(kyc.documentFrontUrl, adminId);
    await this.audit(adminId, 'KYC_VIEW_FILE', 'KycRecord', kycId, { userId: kyc.userId });
    return file;
  }

  /** Accepts one document. Approving the consultant is a separate decision. */
  approveKycRecord(kycId: string, adminId: string, reviewNotes?: string) {
    return this.decideKyc(kycId, adminId, KycStatus.APPROVED, reviewNotes);
  }

  async rejectKycRecord(kycId: string, adminId: string, reviewNotes: string) {
    const kyc = await this.decideKyc(kycId, adminId, KycStatus.REJECTED, reviewNotes);
    this.notify(
      kyc.userId,
      'KYC_REJECTED',
      'A document needs to be sent again',
      `We could not accept a document you sent. Reason: ${reviewNotes}`,
      { kycId },
    );
    return kyc;
  }

  private decideKyc(kycId: string, adminId: string, status: KycStatus, reviewNotes?: string) {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.kycRecord.updateMany({
        where: { id: kycId, status: KycStatus.PENDING },
        data: { status, reviewedBy: adminId, reviewNotes: reviewNotes ?? null, reviewedAt: new Date() },
      });
      const kyc = await tx.kycRecord.findUnique({
        where: { id: kycId },
        include: { user: { select: { id: true, email: true, firstName: true, lastName: true } } },
      });
      if (!kyc) throw new NotFoundException('KYC record not found');
      if (count === 0) throw new BadRequestException('This document has already been reviewed');
      await this.audit(
        adminId,
        status === KycStatus.APPROVED ? 'KYC_APPROVE' : 'KYC_REJECT',
        'KycRecord',
        kycId,
        { documentType: kyc.documentType, userId: kyc.userId, reviewNotes: reviewNotes ?? null },
        tx,
      );
      return kyc;
    });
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
  async upsertSetting({ key, value, description, isPublic }: SettingDto, adminId: string) {
    assertValidSetting(key, value);
    const setting = await this.prisma.platformSetting.upsert({
      where: { key },
      update: { value, description, isPublic },
      create: { key, value, description, isPublic: isPublic ?? false },
    });
    await this.settingChanged(key, value, adminId);
    return setting;
  }

  async updateSetting(key: string, dto: UpdateSettingDto, adminId: string) {
    await this.getSettingByKey(key);
    return this.upsertSetting({ ...dto, key }, adminId);
  }

  private async settingChanged(key: string, value: Prisma.InputJsonValue | null, adminId: string) {
    this.platformSettings.invalidate();
    await this.audit(adminId, 'SETTING_CHANGE', 'PlatformSetting', key, { value });
  }

  /** Delete a platform setting. */
  async deleteSetting(key: string, adminId: string) {
    await this.getSettingByKey(key);
    await this.prisma.platformSetting.delete({ where: { key } });
    await this.settingChanged(key, null, adminId);
    return { deleted: true, key };
  }

  /** Bulk upsert platform settings. */
  async bulkUpsertSettings(settings: SettingDto[], adminId: string) {
    for (const { key, value } of settings) assertValidSetting(key, value);
    for (const setting of settings) await this.upsertSetting(setting, adminId);
    return { updated: settings.length };
  }

  /** Initialize default platform settings if they don't exist. */
  async initializeDefaultSettings() {
    const results = await this.prisma.$transaction(
      DEFAULT_SETTINGS.map((d) =>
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