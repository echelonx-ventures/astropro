import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AppointmentStatus, Prisma, VerificationStatus } from '@prisma/client';
import { DateRangeQueryDto, dateRange, PageQueryDto, SearchQueryDto, skipTake, toPage } from '../../common/dto/page-query.dto';
import { amountProblem, moneyText, roundPrice } from '../payments/money';
import { EarningsService, KEPT_PAYMENT } from './earnings.service';
import { parseAppointmentStatuses } from '../appointments/appointment-status';
import {
  AvailabilityExceptionDto,
  AvailabilityWindowDto,
  CreateConsultantDto,
  RequestPayoutDto,
  UpdateConsultantDto,
} from './dto/consultant-profile.dto';

/** Weekly hours are stored as plain clock times; the UTC date part is unused. */
const toClockTime = (time: string) => new Date(`1970-01-01T${time}:00Z`);
const fromClockTime = (time: Date) => time.toISOString().slice(11, 16);

const hourlyRate = (fee: number, minutes: number, currency: string) => roundPrice((fee * 60) / minutes, currency).toNumber();

/** Customers write some of this text; unescaped, a line break could add calendar entries. */
const escapeIcs = (text: string) => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

function toWindowRows(consultantId: string, windows: AvailabilityWindowDto[]) {
  return windows.map((w) => {
    if (w.endTime <= w.startTime) {
      throw new BadRequestException('Availability must end after it starts');
    }
    return {
      consultantId,
      dayOfWeek: w.dayOfWeek,
      startTime: toClockTime(w.startTime),
      endTime: toClockTime(w.endTime),
      isAvailable: w.isAvailable ?? true,
    };
  });
}

@Injectable()
export class ConsultantsService {
  constructor(
    private prisma: PrismaService,
    private platformSettings: PlatformSettingsService,
    private notifications: NotificationsService,
    private earnings: EarningsService,
  ) {}

  async findAll(params: {
    page: number;
    limit: number;
    domain?: string;
    minRating?: number;
    maxPrice?: number;
    currency?: string;
    specialty?: string;
    available?: boolean;
    search?: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
  }) {
    const { page, limit, domain, minRating, maxPrice, currency, specialty, available, search, sortBy = 'ratingAvg', sortOrder = 'desc' } = params;
    const skip = (page - 1) * limit;

    const where: any = {
      verificationStatus: 'VERIFIED',
      user: { status: 'ACTIVE' },
    };

    // One that is switched off finds nobody.
    where.domain = { in: this.platformSettings.fieldIds().filter((id) => !domain || id === domain) };
    if (minRating) where.ratingAvg = { gte: minRating };
    const currencies = this.platformSettings.currencyCodes();
    // 100 means something else in every currency.
    const wanted = currency ?? (maxPrice ? currencies[0] : undefined);
    where.currency = { in: currencies.filter((code) => !wanted || code === wanted) };
    if (maxPrice) where.consultationFee = { lte: maxPrice };
    if (available !== undefined) where.isAvailable = available;
    if (specialty) {
      where.specialties = { some: { name: { contains: specialty, mode: 'insensitive' } } };
    }
    if (search) {
      where.OR = [
        { tagline: { contains: search, mode: 'insensitive' } },
        { bio: { contains: search, mode: 'insensitive' } },
        { user: { firstName: { contains: search, mode: 'insensitive' } } },
        { user: { lastName: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const orderBy: any[] = [];
    const sortField = sortBy === 'price' ? 'consultationFee' : sortBy === 'experience' ? 'yearsOfExperience' : 'ratingAvg';
    if (sortField === 'ratingAvg') {
      orderBy.push({ ratingAvg: sortOrder });
      orderBy.push({ ratingCount: 'desc' });
    } else {
      if (sortField === 'consultationFee') orderBy.push({ currency: 'asc' });
      orderBy.push({ [sortField]: sortOrder });
    }

    const [items, total] = await Promise.all([
      this.prisma.consultant.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          user: { select: { firstName: true, lastName: true, avatarUrl: true, timezone: true } },
          specialties: { select: { name: true } },
        },
      }),
      this.prisma.consultant.count({ where }),
    ]);

    return {
      items: items.map(c => ({
        id: c.id,
        userId: c.userId,
        domain: c.domain,
        firstName: c.user.firstName,
        lastName: c.user.lastName,
        avatarUrl: c.user.avatarUrl,
        timezone: c.user.timezone,
        tagline: c.tagline,
        bio: c.bio,
        verificationStatus: c.verificationStatus,
        appointmentDurationMinutes: c.appointmentDurationMinutes,
        yearsOfExperience: c.yearsOfExperience,
        consultationFee: c.consultationFee,
        currency: c.currency,
        ratingAvg: c.ratingAvg,
        ratingCount: c.ratingCount,
        totalConsultations: c.totalConsultations,
        specialties: c.specialties.map(s => s.name),
        isAvailable: c.isAvailable,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /** The signed-in user's own consultant profile. */
  async findByUserId(userId: string) {
    const consultant = await this.prisma.consultant.findUnique({ where: { userId } });
    if (!consultant) throw new NotFoundException('Consultant profile not found');
    return consultant;
  }

  /** What someone sent in when applying, so it can be corrected; null if they never did. */
  async getApplication(userId: string) {
    const consultant = await this.prisma.consultant.findUnique({
      where: { userId },
      select: {
        verificationStatus: true,
        rejectionReason: true,
        domain: true,
        tagline: true,
        bio: true,
        yearsOfExperience: true,
        licenseNumber: true,
        consultationFee: true,
        currency: true,
        appointmentDurationMinutes: true,
        specialties: { select: { name: true } },
      },
    });
    return consultant && { ...consultant, specialties: consultant.specialties.map((s) => s.name) };
  }

  /** Public profile: verified consultants only, without contact or licence details. */
  async findPublicById(id: string) {
    const consultant = await this.prisma.consultant.findFirst({
      where: { id, verificationStatus: 'VERIFIED', user: { status: 'ACTIVE' }, domain: { in: this.platformSettings.fieldIds() }, currency: { in: this.platformSettings.currencyCodes() } },
      select: {
        id: true,
        userId: true,
        domain: true,
        bio: true,
        tagline: true,
        yearsOfExperience: true,
        consultationFee: true,
        currency: true,
        ratingAvg: true,
        ratingCount: true,
        totalConsultations: true,
        verificationStatus: true,
        isAvailable: true,
        appointmentDurationMinutes: true,
        cancellationPolicyHours: true,
        user: { select: { firstName: true, lastName: true, avatarUrl: true, timezone: true } },
        specialties: { select: { name: true } },
      },
    });

    if (!consultant) throw new NotFoundException('Consultant not found');

    const { user, specialties, ...profile } = consultant;
    return { ...profile, ...user, specialties: specialties.map((s) => s.name) };
  }

  /** A new application, or another try after a rejection. */
  async create(userId: string, data: CreateConsultantDto) {
    const { specialties = [], availability = [], timezone, ...profile } = data;
    const field = this.platformSettings.requireField(profile.domain);
    if (field.needsLicence && !profile.licenseNumber?.trim()) throw new BadRequestException('Please add your licence number');
    const currency = profile.currency ?? this.platformSettings.defaultCurrency();
    this.requirePrice(profile.consultationFee, currency);
    const values = { ...profile, currency, hourlyRate: profile.hourlyRate ?? hourlyRate(profile.consultationFee, profile.appointmentDurationMinutes ?? 30, currency) };

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.consultant.findUnique({ where: { userId } });
      if (existing && existing.verificationStatus !== VerificationStatus.REJECTED) {
        throw new BadRequestException(
          existing.verificationStatus === VerificationStatus.PENDING
            ? 'Your application is already being reviewed'
            : 'You are already a consultant',
        );
      }

      const consultant = existing
        ? await tx.consultant.update({
            where: { id: existing.id },
            data: { ...values, verificationStatus: VerificationStatus.PENDING, rejectionReason: null },
          })
        : await tx.consultant.create({ data: { ...values, userId } });
      const consultantId = consultant.id;

      await tx.consultantSpecialty.deleteMany({ where: { consultantId } });
      await tx.consultantSpecialty.createMany({ data: specialties.map((name) => ({ consultantId, name })) });
      await tx.consultantAvailability.deleteMany({ where: { consultantId } });
      await tx.consultantAvailability.createMany({ data: toWindowRows(consultantId, availability) });
      if (timezone) await tx.user.update({ where: { id: userId }, data: { timezone } });

      return consultant;
    });
  }

  /** A new price or currency counts for new bookings only: each booking has its own copy. */
  async update(id: string, data: UpdateConsultantDto) {
    const { consultationFee, currency, appointmentDurationMinutes } = data;
    if (consultationFee === undefined && currency === undefined) return this.prisma.consultant.update({ where: { id }, data });
    const now = await this.prisma.consultant.findUniqueOrThrow({ where: { id } });
    const price = { fee: consultationFee ?? now.consultationFee.toNumber(), currency: currency ?? now.currency };
    this.requirePrice(price.fee, price.currency);
    const rate = hourlyRate(price.fee, appointmentDurationMinutes ?? now.appointmentDurationMinutes, price.currency);
    return this.prisma.consultant.update({ where: { id }, data: { ...data, hourlyRate: data.hourlyRate ?? rate } });
  }

  private requirePrice(fee: number, currency: string) {
    this.platformSettings.requireCurrency(currency);
    const problem = amountProblem(fee, currency);
    if (problem) throw new BadRequestException(problem);
  }

  async getAvailabilitySettings(consultantId: string) {
    const [availability, exceptions, user] = await Promise.all([
      this.prisma.consultantAvailability.findMany({
        where: { consultantId },
        orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
      }),
      this.prisma.availabilityException.findMany({ where: { consultantId }, orderBy: { date: 'asc' } }),
      this.prisma.user.findFirst({ where: { consultant: { id: consultantId } }, select: { timezone: true } }),
    ]);

    return {
      timezone: user?.timezone ?? 'UTC',
      availability: availability.map((a) => ({
        dayOfWeek: a.dayOfWeek,
        startTime: fromClockTime(a.startTime),
        endTime: fromClockTime(a.endTime),
        isAvailable: a.isAvailable,
      })),
      exceptions: exceptions.map((e) => ({
        date: e.date.toISOString().slice(0, 10),
        isAvailable: e.isAvailable,
        reason: e.reason ?? undefined,
      })),
    };
  }

  /** Replaces the weekly hours, and the exceptions too when they are given. */
  async updateAvailability(
    consultantId: string,
    availability: AvailabilityWindowDto[],
    exceptions?: AvailabilityExceptionDto[],
    timezone?: string,
  ) {
    const windows = toWindowRows(consultantId, availability);

    return this.prisma.$transaction(async (tx) => {
      await tx.consultantAvailability.deleteMany({ where: { consultantId } });
      await tx.consultantAvailability.createMany({ data: windows });

      if (exceptions) {
        await tx.availabilityException.deleteMany({ where: { consultantId } });
        await tx.availabilityException.createMany({
          data: exceptions.map((e) => ({
            consultantId,
            date: new Date(e.date.slice(0, 10)),
            isAvailable: e.isAvailable,
            reason: e.reason,
          })),
        });
      }

      if (timezone) {
        await tx.user.updateMany({ where: { consultant: { id: consultantId } }, data: { timezone } });
      }

      return { success: true };
    });
  }

  /** Applications waiting for a decision, longest waiting first. */
  async getPendingVerification(query: PageQueryDto) {
    const where = { verificationStatus: VerificationStatus.PENDING, user: { status: 'ACTIVE' as const } };
    const [items, total] = await Promise.all([
      this.prisma.consultant.findMany({
        where,
        ...skipTake(query),
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              emailVerifiedAt: true,
              timezone: true,
              kycRecords: {
                orderBy: { createdAt: 'desc' },
                select: { id: true, documentType: true, documentNumber: true, status: true, createdAt: true },
              },
            },
          },
          specialties: { select: { name: true } },
        },
        orderBy: { updatedAt: 'asc' },
      }),
      this.prisma.consultant.count({ where }),
    ]);
    return toPage(items, total, query);
  }

  async verify(id: string, adminId: string, notes?: string) {
    const consultant = await this.decide(id, adminId, 'CONSULTANT_VERIFY', notes, {
      verificationStatus: VerificationStatus.VERIFIED,
      verifiedAt: new Date(),
      verifiedBy: adminId,
      rejectionReason: null,
    });
    this.notify(
      consultant.userId,
      'CONSULTANT_VERIFIED',
      'Your consultant application was approved',
      'Your profile is now in the directory and customers can book you.',
    );
    return consultant;
  }

  async reject(id: string, adminId: string, reason: string) {
    const consultant = await this.decide(id, adminId, 'CONSULTANT_REJECT', reason, {
      verificationStatus: VerificationStatus.REJECTED,
      rejectionReason: reason,
    });
    this.notify(
      consultant.userId,
      'CONSULTANT_REJECTED',
      'Your consultant application was not approved',
      `Reason: ${reason}. You can correct your application and send it again.`,
    );
    return consultant;
  }

  /** Only waiting applications can be decided, so two admins cannot overrule each other by accident. */
  private async decide(
    id: string,
    adminId: string,
    action: string,
    notes: string | undefined,
    data: Prisma.ConsultantUpdateManyMutationInput,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.consultant.updateMany({
        where: { id, verificationStatus: VerificationStatus.PENDING },
        data,
      });
      const consultant = await tx.consultant.findUnique({ where: { id } });
      if (!consultant) throw new NotFoundException('Consultant not found');
      if (count === 0) throw new BadRequestException('This application has already been decided');

      if (consultant.verificationStatus === VerificationStatus.VERIFIED) {
        // Consultant-only routes check the role. Admins keep theirs.
        await tx.user.updateMany({ where: { id: consultant.userId, role: 'USER' }, data: { role: 'CONSULTANT' } });
      }
      await tx.auditLog.create({
        data: { userId: adminId, action, entityType: 'Consultant', entityId: id, metadata: { notes: notes ?? null } },
      });
      return consultant;
    });
  }

  /** A message that cannot be queued must not undo what happened. */
  private notify(userId: string, type: string, title: string, body: string) {
    this.notifications.queueNotification(userId, type, title, body, {}, ['in_app', 'email']).catch(() => undefined);
  }

  /**
   * Get consultant dashboard overview
   */
  async getDashboardOverview(consultantId: string) {
    const consultant = await this.prisma.consultant.findUnique({
      where: { id: consultantId },
      select: {
        id: true,
        verificationStatus: true,
        isAvailable: true,
        ratingAvg: true,
        ratingCount: true,
        totalConsultations: true,
        consultationFee: true,
        currency: true,
      },
    });

    if (!consultant) {
      throw new NotFoundException('Consultant not found');
    }

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    // Appointment stats
    const [
      upcomingAppointments,
      totalAppointments,
      completedAppointments,
      thisMonthAppointments,
      lastMonthAppointments,
      pendingAppointments,
    ] = await Promise.all([
      this.prisma.appointment.count({
        where: {
          consultantId,
          status: { in: ['PENDING', 'CONFIRMED', 'RESCHEDULED'] },
          scheduledAt: { gte: now },
        },
      }),
      this.prisma.appointment.count({ where: { consultantId } }),
      this.prisma.appointment.count({ where: { consultantId, status: 'COMPLETED' } }),
      this.prisma.appointment.count({
        where: {
          consultantId,
          scheduledAt: { gte: startOfMonth, lt: startOfNextMonth },
            status: { not: 'CANCELLED' },
        },
      }),
      this.prisma.appointment.count({
        where: {
          consultantId,
          scheduledAt: { gte: startOfLastMonth, lt: startOfMonth },
            status: { not: 'CANCELLED' },
        },
      }),
      this.prisma.appointment.count({
        where: {
          consultantId,
          status: { in: ['PENDING', 'RESCHEDULED'] },
          scheduledAt: { gte: now },
        },
      }),
    ]);

    // What customers paid, less the platform fee and anything refunded.
    const paidBetween = (paidAt?: Prisma.DateTimeFilter) =>
      this.prisma.payment.aggregate({
        where: { ...KEPT_PAYMENT, appointment: { consultantId }, currency: consultant.currency, paidAt },
        _sum: { consultantEarning: true },
      });
    const [totalEarnings, thisMonthEarnings, lastMonthEarnings, balances] = await Promise.all([
      paidBetween(),
      paidBetween({ gte: startOfMonth }),
      paidBetween({ gte: startOfLastMonth, lt: startOfMonth }),
      this.earnings.getBalances(consultantId),
    ]);

    // Recent reviews
    const recentReviews = await this.prisma.review.findMany({
      where: { consultantId, status: 'published' },
      take: 5,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { firstName: true, lastName: true, avatarUrl: true } },
        appointment: { select: { scheduledAt: true } },
      },
    });

    return {
      consultant: {
        ...consultant,
        ratingAvg: Number(consultant.ratingAvg),
        consultationFee: Number(consultant.consultationFee),
      },
      appointments: {
        upcoming: upcomingAppointments,
        total: totalAppointments,
        completed: completedAppointments,
        thisMonth: thisMonthAppointments,
        lastMonth: lastMonthAppointments,
        pending: pendingAppointments,
      },
      earnings: {
        total: Number(totalEarnings._sum.consultantEarning || 0),
        thisMonth: Number(thisMonthEarnings._sum.consultantEarning || 0),
        lastMonth: Number(lastMonthEarnings._sum.consultantEarning || 0),
        balances,
        currency: consultant.currency,
      },
      recentReviews,
    };
  }

  /** The consultant's own appointments. */
  async getConsultantAppointments(consultantId: string, query: SearchQueryDto & { status?: string }) {
    const contains = { contains: query.search, mode: 'insensitive' as const };
    const where: Prisma.AppointmentWhereInput = {
      consultantId,
      scheduledAt: dateRange(query),
      ...(query.status && { status: { in: parseAppointmentStatuses(query.status) } }),
      ...(query.search && {
        OR: [
          { bookingReference: contains },
          { user: { OR: [{ firstName: contains }, { lastName: contains }, { email: contains }] } },
        ],
      }),
    };

    const [items, total] = await Promise.all([
      this.prisma.appointment.findMany({
        where,
        ...skipTake(query),
        // Coming appointments: the next one first. Anything else: latest first.
        orderBy: { scheduledAt: query.fromDate && !query.toDate ? 'asc' : 'desc' },
        include: {
          user: {
            select: { id: true, firstName: true, lastName: true, email: true, avatarUrl: true, timezone: true },
          },
          payments: {
            orderBy: { createdAt: 'desc' },
            select: { id: true, status: true, amount: true, currency: true, consultantEarning: true, paidAt: true },
          },
        },
      }),
      this.prisma.appointment.count({ where }),
    ]);

    return toPage(
      items.map(({ payments, ...appointment }) => {
        // Abandoned checkouts leave extra rows; the one that was paid matters.
        const payment = payments.find((p) => p.status === 'SUCCEEDED') ?? payments[0];
        return {
          ...appointment,
          amountCharged: Number(appointment.amountCharged),
          payment: payment
            ? { ...payment, amount: Number(payment.amount), consultantEarning: Number(payment.consultantEarning) }
            : null,
        };
      }),
      total,
      query,
    );
  }

  /** Payments the consultant earned from. */
  async getConsultantEarnings(consultantId: string, query: DateRangeQueryDto) {
    const where: Prisma.PaymentWhereInput = {
      ...KEPT_PAYMENT,
      appointment: { consultantId },
      paidAt: dateRange(query),
    };
    const [items, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        ...skipTake(query),
        orderBy: { paidAt: 'desc' },
        select: {
          id: true,
          amount: true,
          platformFee: true,
          consultantEarning: true,
          currency: true,
          status: true,
          paidAt: true,
          appointment: {
            select: {
              id: true,
              bookingReference: true,
              scheduledAt: true,
              status: true,
              user: { select: { firstName: true, lastName: true } },
            },
          },
        },
      }),
      this.prisma.payment.count({ where }),
    ]);
    return toPage(
      items.map((p) => ({
        ...p,
        amount: Number(p.amount),
        platformFee: Number(p.platformFee),
        consultantEarning: Number(p.consultantEarning),
      })),
      total,
      query,
    );
  }

  /**
   * Create a review for a consultant.
   *
   * Rules (all configurable / enforced):
   * - feature.enable_reviews platform setting must be true.
   * - The appointment must exist, belong to this user + consultant and be
   *   COMPLETED (only finished consultations can be reviewed).
   * - One review per appointment (Review.appointmentId is @unique).
   * - Rating must be an integer 1..5.
   * After creation the consultant's ratingAvg/ratingCount are recomputed
   * from all published reviews, and the consultant is notified in-app.
   */
  async createReview(
    consultantId: string,
    userId: string,
    dto: { appointmentId: string; rating: number; title?: string; comment?: string },
  ) {
    if (!(await this.platformSettings.getBoolean('feature.enable_reviews', true))) {
      throw new BadRequestException('Reviews are currently disabled');
    }

    if (
      !Number.isInteger(dto.rating) ||
      dto.rating < 1 ||
      dto.rating > 5
    ) {
      throw new BadRequestException('Rating must be an integer between 1 and 5');
    }

    const consultant = await this.prisma.consultant.findUnique({
      where: { id: consultantId },
    });
    if (!consultant) {
      throw new NotFoundException('Consultant not found');
    }

    // The appointment must be one of this user's COMPLETED appointments
    // with this consultant.
    const appointment = await this.prisma.appointment.findFirst({
      where: {
        id: dto.appointmentId,
        userId,
        consultantId,
        status: AppointmentStatus.COMPLETED,
      },
    });
    if (!appointment) {
      // Distinguish "does not exist / not yours" from "not completed yet".
      const anyAppointment = await this.prisma.appointment.findFirst({
        where: { id: dto.appointmentId, userId, consultantId },
      });
      if (!anyAppointment) {
        throw new NotFoundException('Appointment not found');
      }
      throw new BadRequestException(
        `You can only review completed appointments (this one is ${anyAppointment.status.toLowerCase()})`,
      );
    }

    const existing = await this.prisma.review.findUnique({
      where: { appointmentId: dto.appointmentId },
    });
    if (existing) {
      throw new BadRequestException('You have already reviewed this appointment');
    }

    const review = await this.prisma.review.create({
      data: {
        consultantId,
        userId,
        appointmentId: dto.appointmentId,
        rating: dto.rating,
        title: dto.title,
        comment: dto.comment,
        isVerified: true,
        status: 'published',
      },
    });

    // Recompute the consultant's aggregate rating from published reviews.
    const aggregate = await this.prisma.review.aggregate({
      where: { consultantId, status: 'published' },
      _avg: { rating: true },
      _count: true,
    });
    const ratingAvg = aggregate._avg.rating
      ? Math.round(aggregate._avg.rating * 100) / 100
      : 0;
    await this.prisma.consultant.update({
      where: { id: consultantId },
      data: {
        ratingAvg,
        ratingCount: aggregate._count,
      },
    });

    // Notify the consultant in-app; a queue failure must not fail the review.
    this.notifications
      .queueNotification(
        consultant.userId,
        'REVIEW_CREATED',
        'New review received',
        `You received a ${dto.rating}-star review.`,
        { consultantId, reviewId: review.id, rating: dto.rating },
        ['in_app'],
      )
      .catch(() => undefined);

    return review;
  }

  /** The consultant's reviews, with the totals over all of them. */
  async getConsultantReviews(consultantId: string, query: PageQueryDto & { rating?: number }) {
    if (!(await this.platformSettings.getBoolean('feature.enable_reviews', true))) {
      return { ...toPage([], 0, query), ratingCounts: {} };
    }

    const published = { consultantId, status: 'published' };
    const where = { ...published, rating: query.rating };
    const [items, total, byRating] = await Promise.all([
      this.prisma.review.findMany({
        where,
        ...skipTake(query),
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { firstName: true, lastName: true, avatarUrl: true } },
          appointment: { select: { bookingReference: true, scheduledAt: true } },
        },
      }),
      this.prisma.review.count({ where }),
      this.prisma.review.groupBy({ by: ['rating'], where: published, _count: true }),
    ]);

    return {
      ...toPage(items, total, query),
      ratingCounts: Object.fromEntries(byRating.map((row) => [row.rating, row._count])),
    };
  }

  /** One reply per review; sending again replaces it. */
  async respondToReview(consultantId: string, reviewId: string, response: string) {
    const { count } = await this.prisma.review.updateMany({
      where: { id: reviewId, consultantId },
      data: { response, respondedAt: new Date() },
    });
    if (count === 0) throw new NotFoundException('Review not found');
    return this.prisma.review.findUniqueOrThrow({ where: { id: reviewId } });
  }

  async getPayouts(consultantId: string, query: PageQueryDto) {
    const where = { consultantId };
    const [items, total] = await Promise.all([
      this.prisma.consultantPayout.findMany({ where, ...skipTake(query), orderBy: { createdAt: 'desc' } }),
      this.prisma.consultantPayout.count({ where }),
    ]);
    return toPage(items.map((payout) => this.earnings.toListItem(payout)), total, query);
  }

  async requestPayout(consultantId: string, request: RequestPayoutDto) {
    return this.earnings.toListItem(await this.earnings.createPayout(consultantId, request));
  }

  /**
   * Generate iCalendar (.ics) export for consultant appointments
   */
  async exportCalendar(consultantId: string, params: { fromDate?: string; toDate?: string; status?: string } = {}) {
    const consultant = await this.prisma.consultant.findUnique({
      where: { id: consultantId },
      include: { user: { select: { firstName: true, lastName: true, email: true, timezone: true } } },
    });

    if (!consultant) {
      throw new NotFoundException('Consultant not found');
    }

    const where: Prisma.AppointmentWhereInput = {
      consultantId,
      scheduledAt: dateRange(params),
      ...(params.status && { status: { in: parseAppointmentStatuses(params.status) } }),
    };

    const appointments = await this.prisma.appointment.findMany({
      where,
      orderBy: { scheduledAt: 'asc' },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            timezone: true,
          },
        },
        payments: {
          where: { status: { not: 'REFUNDED' } },
          select: { status: true, amount: true, currency: true },
        },
      },
    });

    const consultantName = `${consultant.user.firstName} ${consultant.user.lastName}`;
    const consultantTimezone = consultant.user.timezone || 'UTC';

    // Generate iCalendar content
    const icsLines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//AstroPro//Consultant Calendar//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      `X-WR-CALNAME:${escapeIcs(consultantName)} - Consulting Schedule`,
      `X-WR-TIMEZONE:${consultantTimezone}`,
    ];

    for (const appt of appointments) {
      const start = new Date(appt.scheduledAt);
      const end = new Date(start.getTime() + appt.durationMinutes * 60000);

      const formatDate = (date: Date) => {
        return date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
      };

      const payment = appt.payments?.[0];
      const paymentStatus = payment ? payment.status : 'N/A';
      const amount = payment ? moneyText(payment.amount, payment.currency) : 'N/A';

      const description = [
        `Client: ${appt.user.firstName} ${appt.user.lastName} (${appt.user.email})`,
        `Field: ${this.platformSettings.fieldName(appt.domain)}`,
        `Duration: ${appt.durationMinutes} minutes`,
        `Status: ${appt.status}`,
        `Payment: ${paymentStatus} - ${amount}`,
        appt.notes ? `Notes: ${appt.notes}` : '',
        `Booking Reference: ${appt.bookingReference}`,
      ].filter(Boolean).map(escapeIcs).join('\\n');

      const location = appt.meetingUrl || 'Online Consultation';

      icsLines.push(
        'BEGIN:VEVENT',
        `UID:appointment-${appt.id}@astropro.com`,
        `DTSTAMP:${formatDate(new Date())}`,
        `DTSTART:${formatDate(start)}`,
        `DTEND:${formatDate(end)}`,
        `SUMMARY:${escapeIcs(`${this.platformSettings.fieldName(appt.domain)} Consultation with ${appt.user.firstName} ${appt.user.lastName}`)}`,
        `DESCRIPTION:${description}`,
        `LOCATION:${location}`,
        `STATUS:${appt.status === 'CANCELLED' ? 'CANCELLED' : 'CONFIRMED'}`,
        `CATEGORIES:${escapeIcs(this.platformSettings.fieldName(appt.domain))},CONSULTING`,
        `END:VEVENT`,
      );
    }

    icsLines.push('END:VCALENDAR');

    return {
      content: icsLines.join('\r\n'),
      filename: `${consultantName.replace(/[^\p{L}\p{N}]+/gu, '-')}-calendar-${new Date().toISOString().split('T')[0]}.ics`,
      appointmentCount: appointments.length,
    };
  }
}
