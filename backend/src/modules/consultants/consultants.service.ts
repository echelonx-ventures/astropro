import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ConsultantDomain, AppointmentStatus, PaymentStatus } from '@prisma/client';

@Injectable()
export class ConsultantsService {
  constructor(
    private prisma: PrismaService,
    private platformSettings: PlatformSettingsService,
    private notifications: NotificationsService,
  ) {}

  async findAll(params: {
    page: number;
    limit: number;
    domain?: string;
    minRating?: number;
    maxPrice?: number;
    specialty?: string;
    available?: boolean;
    search?: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
  }) {
    const { page, limit, domain, minRating, maxPrice, specialty, available, search, sortBy = 'ratingAvg', sortOrder = 'desc' } = params;
    const skip = (page - 1) * limit;

    const where: any = {
      verificationStatus: 'VERIFIED',
    };

    if (domain) where.domain = domain;
    if (minRating) where.ratingAvg = { gte: minRating };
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
        tagline: c.tagline,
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

  async findById(id: string) {
    const consultant = await this.prisma.consultant.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            firstName: true,
            lastName: true,
            avatarUrl: true,
            email: true,
            timezone: true,
          },
        },
        specialties: true,
      },
    });

    if (!consultant) {
      throw new NotFoundException('Consultant not found');
    }

    return consultant;
  }

  async create(userId: string, data: any) {
    const existing = await this.prisma.consultant.findUnique({
      where: { userId },
    });

    if (existing) {
      throw new BadRequestException('User is already a consultant');
    }

    const { specialties, availability, ...consultantData } = data;

    return this.prisma.$transaction(async (tx) => {
      const consultant = await tx.consultant.create({
        data: {
          ...consultantData,
          userId,
        },
      });

      if (specialties?.length) {
        await tx.consultantSpecialty.createMany({
          data: specialties.map((s: any) => ({
            consultantId: consultant.id,
            name: s.name,
            description: s.description,
          })),
        });
      }

      if (availability?.length) {
        await tx.consultantAvailability.createMany({
          data: availability.map((a: any) => ({
            consultantId: consultant.id,
            dayOfWeek: a.dayOfWeek,
            startTime: new Date(`1970-01-01T${a.startTime}`),
            endTime: new Date(`1970-01-01T${a.endTime}`),
            isAvailable: a.isAvailable ?? true,
          })),
        });
      }

      return consultant;
    });
  }

  async update(id: string, data: any) {
    return this.prisma.consultant.update({
      where: { id },
      data,
    });
  }

  async updateAvailability(consultantId: string, availability: any[], exceptions: any[]) {
    return this.prisma.$transaction(async (tx) => {
      // Delete existing availability
      await tx.consultantAvailability.deleteMany({
        where: { consultantId },
      });

      // Create new availability
      if (availability.length) {
        await tx.consultantAvailability.createMany({
          data: availability.map((a: any) => ({
            consultantId,
            dayOfWeek: a.dayOfWeek,
            startTime: new Date(`1970-01-01T${a.startTime}`),
            endTime: new Date(`1970-01-01T${a.endTime}`),
            isAvailable: a.isAvailable ?? true,
          })),
        });
      }

      // Handle exceptions
      if (exceptions?.length) {
        await tx.availabilityException.createMany({
          data: exceptions.map((e: any) => ({
            consultantId,
            date: new Date(e.date),
            isAvailable: e.isAvailable,
            reason: e.reason,
          })),
        });
      }

      return { success: true };
    });
  }

  async getPendingVerification(page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      this.prisma.consultant.findMany({
        where: { verificationStatus: 'PENDING' },
        skip,
        take: limit,
        include: {
          user: { select: { firstName: true, lastName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.consultant.count({ where: { verificationStatus: 'PENDING' } }),
    ]);

    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async verify(id: string, adminId: string, notes?: string) {
    return this.prisma.consultant.update({
      where: { id },
      data: {
        verificationStatus: 'VERIFIED',
        verifiedAt: new Date(),
        verifiedBy: adminId,
      },
    });
  }

  async reject(id: string, reason: string) {
    return this.prisma.consultant.update({
      where: { id },
      data: {
        verificationStatus: 'REJECTED',
      },
    });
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
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0);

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
          status: { in: ['PENDING', 'CONFIRMED'] },
          scheduledAt: { gte: now },
        },
      }),
      this.prisma.appointment.count({ where: { consultantId } }),
      this.prisma.appointment.count({ where: { consultantId, status: 'COMPLETED' } }),
      this.prisma.appointment.count({
        where: {
          consultantId,
          scheduledAt: { gte: startOfMonth },
        },
      }),
      this.prisma.appointment.count({
        where: {
          consultantId,
          scheduledAt: { gte: startOfLastMonth, lte: endOfLastMonth },
        },
      }),
      this.prisma.appointment.count({
        where: {
          consultantId,
          status: 'PENDING',
        },
      }),
    ]);

    // Earnings stats (from payments)
    const [
      totalEarnings,
      thisMonthEarnings,
      lastMonthEarnings,
      pendingEarnings,
    ] = await Promise.all([
      this.prisma.payment.aggregate({
        where: {
          appointment: { consultantId },
          status: 'SUCCEEDED',
        },
        _sum: { consultantEarning: true },
      }),
      this.prisma.payment.aggregate({
        where: {
          appointment: { consultantId },
          status: 'SUCCEEDED',
          paidAt: { gte: startOfMonth },
        },
        _sum: { consultantEarning: true },
      }),
      this.prisma.payment.aggregate({
        where: {
          appointment: { consultantId },
          status: 'SUCCEEDED',
          paidAt: { gte: startOfLastMonth, lte: endOfLastMonth },
        },
        _sum: { consultantEarning: true },
      }),
      this.prisma.payment.aggregate({
        where: {
          appointment: { consultantId },
          status: 'PENDING',
        },
        _sum: { consultantEarning: true },
      }),
    ]);

    // Recent reviews
    const recentReviews = await this.prisma.review.findMany({
      where: { consultantId },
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
        pending: Number(pendingEarnings._sum.consultantEarning || 0),
        currency: consultant.currency,
      },
      recentReviews,
    };
  }

  /**
   * Get consultant appointments with pagination and filters
   */
  async getConsultantAppointments(
    consultantId: string,
    params: {
      page: number;
      limit: number;
      status?: string;
      fromDate?: string;
      toDate?: string;
    }
  ) {
    const { page, limit, status, fromDate, toDate } = params;
    const skip = (page - 1) * limit;

    const where: any = { consultantId };

    if (status) where.status = status;
    if (fromDate || toDate) {
      where.scheduledAt = {};
      if (fromDate) where.scheduledAt.gte = new Date(fromDate);
      if (toDate) where.scheduledAt.lte = new Date(toDate);
    }

    const [items, total] = await Promise.all([
      this.prisma.appointment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { scheduledAt: 'desc' },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              avatarUrl: true,
              timezone: true,
            },
          },
          payments: {
            where: { status: { not: 'REFUNDED' } },
            select: {
              id: true,
              status: true,
              amount: true,
              currency: true,
              consultantEarning: true,
              paidAt: true,
            },
          },
        },
      }),
      this.prisma.appointment.count({ where }),
    ]);

    return {
      items: items.map((a) => ({
        ...a,
        amountCharged: Number(a.amountCharged),
        payment: a.payments && a.payments.length > 0
          ? {
              ...a.payments[0],
              amount: Number(a.payments[0].amount),
              consultantEarning: Number(a.payments[0].consultantEarning),
            }
          : null,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get consultant earnings with pagination
   */
  async getConsultantEarnings(
    consultantId: string,
    params: {
      page: number;
      limit: number;
      fromDate?: string;
      toDate?: string;
    }
  ) {
    const { page, limit, fromDate, toDate } = params;
    const skip = (page - 1) * limit;

    const where: any = {
      appointment: { consultantId },
      status: 'SUCCEEDED',
    };

    if (fromDate || toDate) {
      where.paidAt = {};
      if (fromDate) where.paidAt.gte = new Date(fromDate);
      if (toDate) where.paidAt.lte = new Date(toDate);
    }

    const [items, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { paidAt: 'desc' },
        include: {
          appointment: {
            select: {
              id: true,
              bookingReference: true,
              scheduledAt: true,
              user: { select: { firstName: true, lastName: true } },
            },
          },
        },
      }),
      this.prisma.payment.count({ where }),
    ]);

    return {
      items: items.map((p) => ({
        ...p,
        amount: Number(p.amount),
        taxAmount: Number(p.taxAmount),
        platformFee: Number(p.platformFee),
        consultantEarning: Number(p.consultantEarning),
        refundedAmount: Number(p.refundedAmount),
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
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

  /**
   * Get consultant reviews
   */
  async getConsultantReviews(
    consultantId: string,
    params: { page: number; limit: number }
  ) {
    const { page, limit } = params;
    const skip = (page - 1) * limit;

    if (!(await this.platformSettings.getBoolean('feature.enable_reviews', true))) {
      return {
        items: [],
        pagination: { page, limit, total: 0, totalPages: 0 },
      };
    }

    const [items, total] = await Promise.all([
      this.prisma.review.findMany({
        where: { consultantId },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { firstName: true, lastName: true, avatarUrl: true } },
          appointment: { select: { bookingReference: true, scheduledAt: true } },
        },
      }),
      this.prisma.review.count({ where: { consultantId } }),
    ]);

    return {
      items,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * Request payout
   */
  async requestPayout(consultantId: string, amount: number, bankDetails: any) {
    const consultant = await this.prisma.consultant.findUnique({
      where: { id: consultantId },
    });

    if (!consultant) {
      throw new NotFoundException('Consultant not found');
    }

    // Check available earnings (not yet paid out)
    const availableEarnings = await this.prisma.payment.aggregate({
      where: {
        appointment: { consultantId },
        status: 'SUCCEEDED',
        // Not part of a payout yet (we could add a payoutId field to Payment model)
      },
      _sum: { consultantEarning: true },
    });

    const available = Number(availableEarnings._sum.consultantEarning || 0);

    if (amount > available) {
      throw new BadRequestException(`Requested amount exceeds available earnings (${available} ${consultant.currency})`);
    }

    // Create payout request record
    const payout = await this.prisma.consultantPayout.create({
      data: {
        consultantId,
        payoutReference: `PO-${Date.now()}-${Math.random().toString(36).substr(2, 9).toUpperCase()}`,
        amount,
        currency: consultant.currency,
        bankDetails: bankDetails as any,
        status: 'REQUESTED',
      },
    });

    return payout;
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

    const { fromDate, toDate, status } = params;
    const where: any = { consultantId };

    if (status) where.status = status;
    if (fromDate || toDate) {
      where.scheduledAt = {};
      if (fromDate) where.scheduledAt.gte = new Date(fromDate);
      if (toDate) where.scheduledAt.lte = new Date(toDate);
    }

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
    const consultantEmail = consultant.user.email;
    const consultantTimezone = consultant.user.timezone || 'UTC';

    // Generate iCalendar content
    const icsLines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//AstroPro//Consultant Calendar//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      `X-WR-CALNAME:${consultantName} - Consulting Schedule`,
      `X-WR-TIMEZONE:${consultantTimezone}`,
      '',
    ];

    for (const appt of appointments) {
      const start = new Date(appt.scheduledAt);
      const end = new Date(start.getTime() + appt.durationMinutes * 60000);

      const formatDate = (date: Date) => {
        return date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
      };

      const payment = appt.payments?.[0];
      const paymentStatus = payment ? payment.status : 'N/A';
      const amount = payment ? `${Number(payment.amount).toFixed(2)} ${payment.currency}` : 'N/A';

      const description = [
        `Client: ${appt.user.firstName} ${appt.user.lastName} (${appt.user.email})`,
        `Domain: ${appt.domain}`,
        `Duration: ${appt.durationMinutes} minutes`,
        `Status: ${appt.status}`,
        `Payment: ${paymentStatus} - ${amount}`,
        appt.notes ? `Notes: ${appt.notes}` : '',
        `Booking Reference: ${appt.bookingReference}`,
      ].filter(Boolean).join('\\n');

      const location = appt.meetingUrl || 'Online Consultation';

      icsLines.push(
        'BEGIN:VEVENT',
        `UID:appointment-${appt.id}@astropro.com`,
        `DTSTAMP:${formatDate(new Date())}`,
        `DTSTART:${formatDate(start)}`,
        `DTEND:${formatDate(end)}`,
        `SUMMARY:${appt.domain} Consultation with ${appt.user.firstName} ${appt.user.lastName}`,
        `DESCRIPTION:${description}`,
        `LOCATION:${location}`,
        `STATUS:${appt.status === 'CANCELLED' ? 'CANCELLED' : 'CONFIRMED'}`,
        `CATEGORIES:${appt.domain},CONSULTING`,
        `END:VEVENT`,
        ''
      );
    }

    icsLines.push('END:VCALENDAR');

    return {
      content: icsLines.join('\r\n'),
      filename: `${consultantName.replace(/\s+/g, '-')}-calendar-${new Date().toISOString().split('T')[0]}.ics`,
      appointmentCount: appointments.length,
    };
  }
}
