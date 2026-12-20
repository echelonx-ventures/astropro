import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { TimezoneService } from './timezone.service';
import { CalendarService } from './calendar.service';
import { CreateMeetingParams } from './meeting.provider';
import { QueueService } from '../../queue/queue.service';

@Injectable()
export class AppointmentsService {
  constructor(
    private prisma: PrismaService,
    private timezoneService: TimezoneService,
    private calendarService: CalendarService,
    private queueService: QueueService,
    private platformSettings: PlatformSettingsService,
  ) {}

  async create(userId: string, data: {
    consultantId: string;
    scheduledAt: Date;
    timezone: string;
    notes?: string;
  }) {
    const consultant = await this.prisma.consultant.findUnique({
      where: { id: data.consultantId },
      include: { user: { select: { timezone: true } } },
    });

    if (!consultant) throw new NotFoundException('Consultant not found');
    if (!consultant.isAvailable) throw new BadRequestException('Consultant is not available');

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { timezone: true, currency: true },
    });

    if (!user) throw new NotFoundException('User not found');

    // Check for conflicts
    const conflict = await this.prisma.appointment.findFirst({
      where: {
        consultantId: data.consultantId,
        status: { notIn: ['CANCELLED', 'NO_SHOW'] },
        OR: [
          {
            scheduledAt: { lte: data.scheduledAt },
            endsAt: { gt: data.scheduledAt },
          },
          {
            scheduledAt: { lt: new Date(data.scheduledAt.getTime() + consultant.appointmentDurationMinutes * 60000) },
            endsAt: { gt: new Date(data.scheduledAt.getTime() + consultant.appointmentDurationMinutes * 60000) },
          },
        ],
      },
    });

    if (conflict) throw new BadRequestException('Time slot is already booked');

    const duration = consultant.appointmentDurationMinutes;
    const endsAt = new Date(data.scheduledAt.getTime() + duration * 60000);

    if (endsAt <= new Date()) {
      throw new BadRequestException('Appointments must be booked in the future');
    }

    // Prepare meeting parameters
    const meetingParams: CreateMeetingParams = {
      consultantId: data.consultantId,
      userId,
      scheduledAt: data.scheduledAt,
      durationMinutes: duration,
      timezone: data.timezone,
    };

    // Retry on the rare booking-reference collision (unique index).
    let appointment;
    for (let attempt = 0; attempt < 3; attempt++) {
      const bookingRef = await this.calendarService.generateBookingReference();
      const meetingUrl = await this.calendarService.generateMeetingUrl(meetingParams);
      try {
        appointment = await this.prisma.appointment.create({
          data: {
            bookingReference: bookingRef,
            consultantId: data.consultantId,
            userId,
            domain: consultant.domain,
            status: 'PENDING',
            scheduledAt: data.scheduledAt,
            scheduledAtUserTz: data.scheduledAt,
            scheduledAtConsultantTz: data.scheduledAt,
            durationMinutes: duration,
            endsAt,
            timezoneUser: user.timezone,
            timezoneConsultant: consultant.user.timezone,
            meetingUrl,
            notes: data.notes,
            amountCharged: consultant.consultationFee,
            currency: consultant.currency,
          },
        });
        break;
      } catch (error: any) {
        const isRefCollision =
          error?.code === 'P2002' &&
          String(error?.meta?.target || '').includes('booking_reference');
        if (!isRefCollision) throw error;
      }
    }

    if (!appointment) {
      throw new ConflictException('Could not allocate a booking reference, try again');
    }

    // Schedule appointment reminders (24h and 1h before)
    await this.queueService.scheduleAppointmentReminders(
      appointment.id,
      userId,
      consultant.id,
      data.scheduledAt,
      appointment.meetingUrl,
    );

    return appointment;
  }

  async findConsultantByUserId(userId: string) {
    const consultant = await this.prisma.consultant.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!consultant) throw new NotFoundException('Consultant profile not found');
    return consultant;
  }

  async findAll(userId: string, params: {
    page: number;
    limit: number;
    status?: string;
    domain?: string;
    fromDate?: string;
    toDate?: string;
  }) {
    const { page, limit, status, domain, fromDate, toDate } = params;
    const skip = (page - 1) * limit;

    const where: any = { userId };
    if (status) where.status = status;
    if (domain) where.domain = domain;
    if (fromDate) where.scheduledAt = { ...where.scheduledAt, gte: new Date(fromDate) };
    if (toDate) where.scheduledAt = { ...where.scheduledAt, lte: new Date(toDate) };

    const [items, total] = await Promise.all([
      this.prisma.appointment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { scheduledAt: 'desc' },
        include: {
          consultant: {
            include: {
              user: { select: { firstName: true, lastName: true, avatarUrl: true } },
            },
          },
        },
      }),
      this.prisma.appointment.count({ where }),
    ]);

    return {
      items: items.map(apt => ({
        id: apt.id,
        bookingReference: apt.bookingReference,
        consultant: {
          id: apt.consultant.id,
          firstName: apt.consultant.user.firstName,
          lastName: apt.consultant.user.lastName,
          avatarUrl: apt.consultant.user.avatarUrl,
          domain: apt.consultant.domain,
        },
        status: apt.status,
        scheduledAt: apt.scheduledAt,
        scheduledAtUserTz: apt.scheduledAtUserTz,
        durationMinutes: apt.durationMinutes,
        meetingUrl: apt.meetingUrl,
        paymentStatus: apt.paymentStatus,
        amountCharged: apt.amountCharged,
        currency: apt.currency,
      })),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findById(id: string, userId: string) {
    const appointment = await this.prisma.appointment.findFirst({
      where: { id, userId },
      include: {
        consultant: {
          include: {
            user: { select: { firstName: true, lastName: true, avatarUrl: true, email: true } },
          },
        },
        documents: true,
      },
    });

    if (!appointment) throw new NotFoundException('Appointment not found');
    return appointment;
  }

  async cancel(id: string, userId: string, reason: string, requestRefund: boolean) {
    const appointment = await this.prisma.appointment.findFirst({
      where: { id, userId },
    });

    if (!appointment) throw new NotFoundException('Appointment not found');
    if (appointment.status === 'CANCELLED') throw new BadRequestException('Already cancelled');

    const hoursUntilAppointment = (appointment.scheduledAt.getTime() - Date.now()) / (1000 * 60 * 60);
    const consultant = await this.prisma.consultant.findUnique({
      where: { id: appointment.consultantId },
    });

    // Cancellation window: the consultant's own policy when set, otherwise
    // the platform-wide appointment.cancellation_window_hours setting.
    const platformWindow = await this.platformSettings.getNumber('appointment.cancellation_window_hours', 24);
    const isWithinCancellationPolicy = hoursUntilAppointment >= (consultant?.cancellationPolicyHours ?? platformWindow);

    // TODO(payments): when requestRefund is true and
    // isWithinCancellationPolicy holds, execute the refund through the
    // payments module (Stripe/Razorpay) once it exists. The PaymentStatus
    // enum has no refund-pending value, so we do not change it here.
    void requestRefund;
    void isWithinCancellationPolicy;

    // Payment status stays as-is; the payments module must execute the
    // actual refund (Stripe/Razorpay) once it exists. See TODO above.
    const paymentStatus = appointment.paymentStatus;

    await this.queueService.cancelAppointmentReminders(id);

    return this.prisma.appointment.update({
      where: { id },
      data: {
        status: 'CANCELLED',
        cancellationReason: reason,
        cancelledBy: userId,
        cancelledAt: new Date(),
        paymentStatus,
      },
    });
  }

  async reschedule(id: string, userId: string, newScheduledAt: Date, timezone: string, reason: string) {
    const appointment = await this.prisma.appointment.findFirst({
      where: { id, userId },
    });

    if (!appointment) throw new NotFoundException('Appointment not found');

    const consultant = await this.prisma.consultant.findUnique({
      where: { id: appointment.consultantId },
    });

    // Duration: the consultant's own default when set, otherwise the
    // platform-wide appointment.min_duration_minutes setting.
    const platformDuration = await this.platformSettings.getNumber('appointment.min_duration_minutes', 15);
    const duration = consultant?.appointmentDurationMinutes ?? platformDuration;
    const endsAt = new Date(newScheduledAt.getTime() + duration * 60000);

    // Check for conflicts
    const conflict = await this.prisma.appointment.findFirst({
      where: {
        consultantId: appointment.consultantId,
        status: { notIn: ['CANCELLED', 'NO_SHOW'] },
        id: { not: id },
        OR: [
          { scheduledAt: { lte: newScheduledAt }, endsAt: { gt: newScheduledAt } },
        ],
      },
    });

    if (conflict) throw new BadRequestException('New time slot is already booked');

    // Reschedule appointment reminders
    await this.queueService.rescheduleAppointmentReminders(
      id,
      appointment.userId,
      appointment.consultantId,
      newScheduledAt,
      appointment.meetingUrl ?? undefined,
    );

    return this.prisma.appointment.update({
      where: { id },
      data: {
        scheduledAt: newScheduledAt,
        scheduledAtUserTz: newScheduledAt,
        scheduledAtConsultantTz: newScheduledAt,
        endsAt,
        status: 'RESCHEDULED',
      },
    });
  }

  async findByConsultant(consultantId: string, params: {
    page: number;
    limit: number;
    status?: string;
    fromDate?: string;
    toDate?: string;
  }) {
    const { page, limit, status, fromDate, toDate } = params;
    const skip = (page - 1) * limit;

    const where: any = { consultantId };
    if (status) where.status = status;
    if (fromDate) where.scheduledAt = { ...where.scheduledAt, gte: new Date(fromDate) };
    if (toDate) where.scheduledAt = { ...where.scheduledAt, lte: new Date(toDate) };

    const [items, total] = await Promise.all([
      this.prisma.appointment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { scheduledAt: 'asc' },
        include: {
          user: { select: { firstName: true, lastName: true, avatarUrl: true, email: true } },
        },
      }),
      this.prisma.appointment.count({ where }),
    ]);

    return {
      items,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }
}
