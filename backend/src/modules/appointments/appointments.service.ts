import { TenantSites } from '../../database/tenant-sites.service';
import { Injectable, Logger, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AppointmentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { SETTINGS } from '../platform-settings/settings-catalog';
import { AvailabilityService } from '../consultants/availability/availability.service';
import { parseAppointmentStatuses } from './appointment-status';
import { CreateAppointmentDto } from './dto/appointment.dto';
import { CalendarService } from './calendar.service';
import { PaymentsService } from '../payments/payments.service';
import { QueueService } from '../../queue/queue.service';
import { MeetingService } from './meeting.service';

/** People can enter the video room this long before the start and after the end. */
const ROOM_OPEN_MINUTES = 15;

/** Consultants have this long to mark a no-show; then the consultation counts as completed. */
const AUTO_COMPLETE_HOURS = 24;

/** Booked, but not paid for yet. */
const UNPAID: AppointmentStatus[] = ['PENDING', 'RESCHEDULED'];

/**
 * A checkout started just before the payment deadline still gets this long. It
 * has to outlast the gateway's own limit and the first recheck in PaymentsService.
 */
const CHECKOUT_GRACE_MINUTES = 40;

/** Appointments in any other state are finished and can no longer change. */
const CHANGEABLE: AppointmentStatus[] = ['PENDING', 'CONFIRMED', 'RESCHEDULED'];

type FinalStatus = 'COMPLETED' | 'NO_SHOW';

@Injectable()
export class AppointmentsService {
  private readonly logger = new Logger(AppointmentsService.name);

  constructor(
    private prisma: PrismaService,
    private availability: AvailabilityService,
    private calendarService: CalendarService,
    private queueService: QueueService,
    private platformSettings: PlatformSettingsService,
    private payments: PaymentsService,
    private meetings: MeetingService,
    private sites: TenantSites,
  ) {}

  async create(userId: string, data: CreateAppointmentDto) {
    if (!(await this.platformSettings.getBoolean('feature.enable_appointments', true))) {
      throw new BadRequestException('New bookings are paused at the moment. Please try again later.');
    }
    const consultant = await this.prisma.consultant.findUnique({
      where: { id: data.consultantId },
      include: { user: { select: { timezone: true, status: true } } },
    });

    if (!consultant || consultant.verificationStatus !== 'VERIFIED' || consultant.user.status !== 'ACTIVE') {
      throw new NotFoundException('Consultant not found');
    }
    if (consultant.userId === userId) throw new BadRequestException('You cannot book yourself');
    if (!consultant.isAvailable) throw new BadRequestException('Consultant is not available');
    this.platformSettings.requireCurrency(consultant.currency);
    const { questions = [] } = this.platformSettings.requireField(consultant.domain, 'booking');
    const answers = questions.map((question, index) => ({ question, answer: data.answers?.[index]?.trim() }));
    const open = answers.find(({ answer }) => !answer);
    if (open) throw new BadRequestException(`Please answer this: ${open.question}`);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { timezone: true, emailVerifiedAt: true, country: true },
    });
    if (!user) throw new NotFoundException('User not found');
    this.platformSettings.requireCountry(user.country);
    if (!user.emailVerifiedAt && (await this.platformSettings.getBoolean('feature.require_verified_email', true))) {
      throw new ForbiddenException('Please confirm your email address before booking. The link is in the email we sent you.');
    }

    const duration = consultant.appointmentDurationMinutes;
    const appointment = await this.prisma.$transaction(async (tx) => {
      await this.lockConsultant(tx, consultant.id);
      await this.assertMayHoldAnother(tx, userId);
      await this.availability.assertSlotOpen(consultant.id, data.scheduledAt, { db: tx });

      return tx.appointment.create({
        data: {
          bookingReference: this.calendarService.generateBookingReference(),
          consultantId: consultant.id,
          userId,
          domain: consultant.domain,
          // Nothing to pay for a free consultation, so nothing to wait for.
          status: consultant.consultationFee.isZero() ? 'CONFIRMED' : 'PENDING',
          scheduledAt: data.scheduledAt,
          scheduledAtUserTz: data.scheduledAt,
          scheduledAtConsultantTz: data.scheduledAt,
          durationMinutes: duration,
          endsAt: new Date(data.scheduledAt.getTime() + duration * 60000),
          timezoneUser: data.timezone || user.timezone,
          timezoneConsultant: consultant.user.timezone,
          // With the questions as they were: they may change later.
          notes: [...answers.map(({ question, answer }) => `${question}\n${answer}`), data.notes?.trim()].filter(Boolean).join('\n\n') || undefined,
          amountCharged: consultant.consultationFee,
          currency: consultant.currency,
        },
      });
    });

    // The booking stands even when the video provider is down or not set up.
    let meetingUrl: string | undefined;
    try {
      meetingUrl = await this.calendarService.generateMeetingUrl({
        consultantId: consultant.id,
        userId,
        scheduledAt: data.scheduledAt,
        durationMinutes: duration,
        timezone: appointment.timezoneUser,
      });
      await this.prisma.appointment.update({ where: { id: appointment.id }, data: { meetingUrl } });
    } catch (error) {
      this.logger.error(`No video room created for appointment ${appointment.id}: ${(error as Error).message}`);
    }

    // Schedule appointment reminders (24h and 1h before)
    await this.queueService.scheduleAppointmentReminders(
      appointment.id,
      userId,
      consultant.id,
      data.scheduledAt,
      meetingUrl,
    );

    // For a paid consultation the consultant hears about it once it is paid.
    if (appointment.status === 'CONFIRMED') {
      await this.notify(
        consultant.userId,
        'appointment_confirmed',
        'New confirmed appointment',
        `Appointment ${appointment.bookingReference} has been booked and is confirmed.`,
        appointment.id,
      );
    }

    return { ...appointment, meetingUrl: meetingUrl ?? null, paymentDueAt: await this.paymentDueAt(appointment) };
  }

  /** Until when the slot is kept for a customer who has not paid. Null when nothing is due. */
  private async paymentDueAt({ status, createdAt }: { status: AppointmentStatus; createdAt: Date }) {
    return UNPAID.includes(status) ? this.payments.paymentDeadline(createdAt) : null;
  }

  /** Bookings that cost nothing to make are limited, or one person could fill a whole calendar. */
  private async assertMayHoldAnother(tx: Prisma.TransactionClient, userId: string) {
    // Bookings by one person wait for each other, so the limit also holds for simultaneous ones.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR NO KEY UPDATE`;
    const limit = await this.platformSettings.getNumber('appointment.max_unpaid_bookings', 3);
    const held = await tx.appointment.count({
      where: {
        userId,
        endsAt: { gt: new Date() },
        OR: [{ status: { in: UNPAID } }, { status: 'CONFIRMED', amountCharged: 0 }],
      },
    });
    if (held >= limit) {
      throw new BadRequestException(
        `You already have ${held} upcoming bookings that are free or not paid yet. Pay for or cancel one before booking another.`,
      );
    }
  }

  /** Makes bookings for one consultant wait for each other, so a slot cannot be taken twice. */
  private async lockConsultant(tx: Prisma.TransactionClient, consultantId: string) {
    await tx.$queryRaw`SELECT id FROM consultants WHERE id = ${consultantId} FOR UPDATE`;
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
    if (status) where.status = { in: parseAppointmentStatuses(status) };
    if (domain) where.domain = domain;
    if (fromDate) where.scheduledAt = { ...where.scheduledAt, gte: new Date(fromDate) };
    if (toDate) where.scheduledAt = { ...where.scheduledAt, lte: new Date(toDate) };

    const [items, total] = await Promise.all([
      this.prisma.appointment.findMany({
        where,
        skip,
        take: limit,
        // Looking ahead: the next one first. Looking back: the latest first.
        orderBy: { scheduledAt: fromDate && !toDate ? 'asc' : 'desc' },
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
          ratingAvg: apt.consultant.ratingAvg,
          ratingCount: apt.consultant.ratingCount,
          cancellationPolicyHours: apt.consultant.cancellationPolicyHours,
        },
        status: apt.status,
        refundWindowClosedAt: apt.refundWindowClosedAt,
        scheduledAt: apt.scheduledAt,
        scheduledAtUserTz: apt.scheduledAtUserTz,
        durationMinutes: apt.durationMinutes,
        notes: apt.notes,
        timezoneUser: apt.timezoneUser,
        createdAt: apt.createdAt,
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
          select: {
            id: true,
            domain: true,
            bio: true,
            tagline: true,
            consultationFee: true,
            currency: true,
            ratingAvg: true,
            ratingCount: true,
            verificationStatus: true,
            appointmentDurationMinutes: true,
            cancellationPolicyHours: true,
            user: { select: { firstName: true, lastName: true, avatarUrl: true, timezone: true } },
          },
        },
      },
    });

    if (!appointment) throw new NotFoundException('Appointment not found');
    // The consultant's private notes are not for the customer.
    const { consultantNotes: _, ...visible } = appointment;
    return { ...visible, paymentDueAt: await this.paymentDueAt(appointment) };
  }

  /** Otherwise someone who did not turn up could still move the appointment for free. */
  private assertNotStarted(scheduledAt: Date) {
    if (scheduledAt <= new Date()) throw new BadRequestException('This appointment has already started');
  }

  private assertChangeable(status: AppointmentStatus) {
    if (!CHANGEABLE.includes(status)) {
      throw new BadRequestException(`This appointment can no longer be changed (${status.toLowerCase()})`);
    }
  }

  /** How long before the start a customer can still cancel for a full refund. */
  private async refundWindowHours(consultantPolicy: number | null) {
    return consultantPolicy ?? (await this.platformSettings.getNumber('appointment.cancellation_window_hours', 24));
  }

  private isBeforeDeadline(scheduledAt: Date, windowHours: number) {
    return (scheduledAt.getTime() - Date.now()) / 3_600_000 >= windowHours;
  }

  /**
   * Cancels and, when the customer is still inside the free cancellation
   * window, returns what was paid. The refund is marked in the same transaction
   * as the cancellation, so it is owed even if the gateway is down right now.
   */
  async cancel(id: string, userId: string, reason: string, requestRefund: boolean) {
    const appointment = await this.prisma.appointment.findFirst({
      where: { id, userId },
      include: { consultant: { select: { userId: true, cancellationPolicyHours: true } } },
    });
    if (!appointment) throw new NotFoundException('Appointment not found');

    this.assertNotStarted(appointment.scheduledAt);

    const windowHours = await this.refundWindowHours(appointment.consultant.cancellationPolicyHours);

    const result = await this.cancelAs(
      id,
      userId,
      reason,
      (current) => requestRefund && !current.refundWindowClosedAt && this.isBeforeDeadline(current.scheduledAt, windowHours),
    );
    await this.notify(
      appointment.consultant.userId,
      'appointment_cancelled',
      'Appointment cancelled by the customer',
      `Appointment ${appointment.bookingReference} was cancelled. Reason: ${reason}`,
      id,
    );
    return result;
  }

  /** The consultant calls it off: the customer always gets their money back. */
  async cancelByConsultant(id: string, userId: string, reason: string) {
    const appointment = await this.findOwnAsConsultant(id, userId);
    if (appointment.endsAt <= new Date()) {
      throw new BadRequestException('This appointment is over. Mark it as completed or as a no-show.');
    }
    const result = await this.cancelAs(id, userId, reason, () => true);
    await this.notify(
      appointment.userId,
      'appointment_cancelled',
      'Your consultant cancelled the appointment',
      `Appointment ${appointment.bookingReference} was cancelled. Reason: ${reason}.` +
        (result.refund === 'NONE' ? '' : ' What you paid is being refunded in full.'),
      id,
    );
    return result;
  }

  private async cancelAs(id: string, userId: string, reason: string, isRefundDue: (current: { scheduledAt: Date; refundWindowClosedAt: Date | null }) => boolean) {
    const cancelled = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM appointments WHERE id = ${id} FOR UPDATE`;
      const current = await tx.appointment.findUniqueOrThrow({
        where: { id },
        select: { status: true, scheduledAt: true, refundWindowClosedAt: true },
      });
      if (current.status === 'CANCELLED') throw new BadRequestException('Already cancelled');
      this.assertChangeable(current.status);

      if (isRefundDue(current)) await this.payments.markForRefund(tx, id, reason);

      return tx.appointment.update({
        where: { id },
        data: { status: 'CANCELLED', cancellationReason: reason, cancelledBy: userId, cancelledAt: new Date() },
      });
    });

    await this.queueService.cancelAppointmentReminders(id);
    const refund = await this.payments.sendMarkedRefunds(id);

    return { ...cancelled, paymentStatus: refund === 'REFUNDED' ? 'REFUNDED' : cancelled.paymentStatus, refund };
  }

  async reschedule(id: string, userId: string, newScheduledAt: Date) {
    const appointment = await this.prisma.appointment.findFirst({
      where: { id, userId },
      include: { consultant: { select: { userId: true, cancellationPolicyHours: true } } },
    });

    if (!appointment) throw new NotFoundException('Appointment not found');
    this.assertChangeable(appointment.status);
    this.assertNotStarted(appointment.scheduledAt);
    const windowHours = await this.refundWindowHours(appointment.consultant.cancellationPolicyHours);

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.lockConsultant(tx, appointment.consultantId);
      await this.availability.assertSlotOpen(appointment.consultantId, newScheduledAt, {
        db: tx,
        ignoreAppointmentId: id,
      });
      // Re-read under a lock: it may have been paid for or cancelled meanwhile.
      await tx.$queryRaw`SELECT id FROM appointments WHERE id = ${id} FOR UPDATE`;
      const current = await tx.appointment.findUniqueOrThrow({
        where: { id },
        select: { status: true, scheduledAt: true },
      });
      this.assertChangeable(current.status);
      this.assertNotStarted(current.scheduledAt);
      // Too late for a refund: moving the appointment must not bring it back.
      const closesRefundWindow =
        current.status === 'CONFIRMED' && !this.isBeforeDeadline(current.scheduledAt, windowHours);

      return tx.appointment.update({
        where: { id },
        data: {
          ...(closesRefundWindow && { refundWindowClosedAt: new Date() }),
          scheduledAt: newScheduledAt,
          scheduledAtUserTz: newScheduledAt,
          scheduledAtConsultantTz: newScheduledAt,
          endsAt: new Date(newScheduledAt.getTime() + appointment.durationMinutes * 60000),
          // A paid appointment stays confirmed at its new time.
          status: current.status === 'CONFIRMED' ? 'CONFIRMED' : 'RESCHEDULED',
        },
      });
    });

    await this.queueService.rescheduleAppointmentReminders(
      id,
      appointment.userId,
      appointment.consultantId,
      newScheduledAt,
      appointment.meetingUrl ?? undefined,
    );
    await this.notify(
      appointment.consultant.userId,
      'appointment_rescheduled',
      'Appointment moved',
      `The customer moved appointment ${appointment.bookingReference} to ${newScheduledAt.toUTCString()}.`,
      id,
    );

    return updated;
  }

  // ---------------------------------------------------------------------
  // The consultant's side
  // ---------------------------------------------------------------------

  private async findOwnAsConsultant(id: string, userId: string) {
    const appointment = await this.prisma.appointment.findFirst({ where: { id, consultant: { userId } } });
    if (!appointment) throw new NotFoundException('Appointment not found');
    return appointment;
  }

  /** One appointment as its consultant sees it. */
  async findForConsultant(id: string, userId: string) {
    const appointment = await this.prisma.appointment.findFirst({
      where: { id, consultant: { userId } },
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true, email: true, avatarUrl: true, timezone: true },
        },
        reviews: { select: { id: true, rating: true, title: true, comment: true, response: true, createdAt: true } },
        payments: {
          where: { status: { in: ['SUCCEEDED', 'REFUNDED'] } },
          orderBy: { createdAt: 'desc' },
          select: { id: true, status: true, amount: true, currency: true, consultantEarning: true, paidAt: true },
        },
      },
    });
    if (!appointment) throw new NotFoundException('Appointment not found');
    const { payments, reviews, ...rest } = appointment;
    return { ...rest, payment: payments[0] ?? null, review: reviews[0] ?? null };
  }

  async updateConsultantNotes(id: string, userId: string, notes: string) {
    await this.findOwnAsConsultant(id, userId);
    await this.prisma.appointment.update({ where: { id }, data: { consultantNotes: notes } });
    return this.findForConsultant(id, userId);
  }

  /** The consultant records how a consultation ended. This releases their earnings. */
  async finish(id: string, userId: string, outcome: FinalStatus) {
    const appointment = await this.findOwnAsConsultant(id, userId);
    if (appointment.scheduledAt > new Date()) {
      throw new BadRequestException('This appointment has not started yet');
    }
    if (!(await this.setFinished(id, outcome))) {
      throw new BadRequestException(
        `Only a confirmed appointment can be closed (this one is ${appointment.status.toLowerCase()})`,
      );
    }
    return this.findForConsultant(id, userId);
  }

  private async setFinished(id: string, outcome: FinalStatus): Promise<boolean> {
    const finished = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.appointment.updateMany({
        where: { id, status: AppointmentStatus.CONFIRMED },
        data: { status: outcome, completedAt: new Date() },
      });
      if (count === 0) return null;
      const appointment = await tx.appointment.findUniqueOrThrow({ where: { id } });
      if (outcome === 'COMPLETED') {
        await tx.consultant.update({
          where: { id: appointment.consultantId },
          data: { totalConsultations: { increment: 1 } },
        });
      }
      return appointment;
    });
    if (!finished) return false;

    const reference = finished.bookingReference;
    await (outcome === 'COMPLETED'
      ? this.notify(
          finished.userId,
          'appointment_completed',
          'How was your consultation?',
          `Appointment ${reference} is complete. You can now leave a review.`,
          id,
        )
      : this.notify(
          finished.userId,
          'appointment_no_show',
          'You were marked as absent',
          `Your consultant recorded that you did not attend appointment ${reference}. ` +
            'If that is wrong, please contact support.',
          id,
        ));
    return true;
  }

  /**
   * Gives the time back when a booking was not paid for soon enough. Money that
   * still arrives afterwards is refunded by PaymentsService. Safe to run on
   * several servers at once: only one of them gets to change each row.
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async releaseUnpaidAppointments(): Promise<void> {
    const now = Date.now();
    const olderThan = (minutes: number): Prisma.AppointmentWhereInput => ({
      status: { in: UNPAID },
      createdAt: { lt: new Date(now - minutes * 60_000) },
      payments: {
        none: {
          OR: [
            // Money was taken, or the customer may be paying right now.
            { status: { in: ['PROCESSING', 'SUCCEEDED'] } },
            { status: 'PENDING', createdAt: { gt: new Date(now - CHECKOUT_GRACE_MINUTES * 60_000) } },
          ],
        },
      },
    });
    // Every tenant has its own time. First those with anything that could be too old.
    await this.forTenantsWith(olderThan(SETTINGS.get('appointment.payment_hold_minutes')!.min!), async () =>
      this.release(olderThan(await this.platformSettings.getNumber('appointment.payment_hold_minutes', 30))),
    );
  }

  private async release(overdue: Prisma.AppointmentWhereInput): Promise<void> {
    const appointments = await this.prisma.appointment.findMany({
      where: overdue,
      select: { id: true, userId: true, bookingReference: true },
      take: 200,
    });
    for (const { id, userId, bookingReference } of appointments) {
      const { count } = await this.prisma.appointment.updateMany({
        where: { AND: [{ id }, overdue] },
        data: { status: 'CANCELLED', cancellationReason: 'Not paid in time', cancelledAt: new Date() },
      });
      if (count === 0) continue;
      await this.queueService.cancelAppointmentReminders(id);
      await this.notify(
        userId,
        'appointment_expired',
        'Your booking has expired',
        `Appointment ${bookingReference} was not paid in time, so the time was released. You have not been charged. You can book again at any time.`,
        id,
      );
    }
  }

  /**
   * Closes appointments nobody closed: paid ones count as completed, unpaid
   * ones lapse. Every row is changed only if it is still open, so several
   * servers can run this at the same time.
   */
  @Cron(CronExpression.EVERY_10_MINUTES)
  async closePastAppointments(): Promise<void> {
    const now = Date.now();
    const lapsed: Prisma.AppointmentWhereInput = { status: { in: UNPAID }, endsAt: { lt: new Date(now) } };
    const due: Prisma.AppointmentWhereInput = { status: 'CONFIRMED', endsAt: { lt: new Date(now - AUTO_COMPLETE_HOURS * 3_600_000) } };
    await this.forTenantsWith({ OR: [lapsed, due] }, async () => {
      const { count } = await this.prisma.appointment.updateMany({
        where: lapsed,
        data: { status: 'CANCELLED', cancellationReason: 'Not paid before the appointment', cancelledAt: new Date(now) },
      });
      const past = await this.prisma.appointment.findMany({ where: due, select: { id: true }, take: 500 });
      for (const { id } of past) await this.setFinished(id, 'COMPLETED');
      if (count || past.length) this.logger.log(`Closed past appointments: ${past.length} completed, ${count} never paid`);
    });
  }

  /** Scheduled work is for every tenant that has any. A failure at one does not stop the others. */
  private async forTenantsWith(where: Prisma.AppointmentWhereInput, work: () => Promise<void>): Promise<void> {
    const found = await this.prisma.platform.appointment.findMany({ where, distinct: ['tenantId'], select: { tenantId: true } });
    for (const { tenantId } of found) {
      await this.sites.run(tenantId, work).catch((error: Error) => this.logger.error(`Scheduled work of tenant ${tenantId} failed: ${error.message}`));
    }
  }

  // ---------------------------------------------------------------------
  // Video room, for either side
  // ---------------------------------------------------------------------

  async getJoinLink(id: string, userId: string) {
    const appointment = await this.prisma.appointment.findFirst({
      where: { id, OR: [{ userId }, { consultant: { userId } }] },
      include: { user: { select: { firstName: true } }, consultant: { select: { user: { select: { firstName: true } } } } },
    });
    if (!appointment) throw new NotFoundException('Appointment not found');
    if (appointment.status !== AppointmentStatus.CONFIRMED) {
      throw new BadRequestException('Only a confirmed appointment has a video room');
    }
    if (!appointment.meetingUrl) throw new BadRequestException('No video room was set up for this appointment');

    const margin = ROOM_OPEN_MINUTES * 60_000;
    const opensAt = new Date(appointment.scheduledAt.getTime() - margin);
    const closesAt = new Date(appointment.endsAt.getTime() + margin);
    if (new Date() < opensAt) {
      throw new BadRequestException(`The video room opens ${ROOM_OPEN_MINUTES} minutes before the start`);
    }
    if (new Date() > closesAt) throw new BadRequestException('The video room is closed');

    const isHost = appointment.userId !== userId;
    const { firstName } = isHost ? appointment.consultant.user : appointment.user;
    const meetingUrl = await this.meetings.createJoinUrl(appointment.meetingUrl, {
      isHost,
      name: firstName,
      opensAt,
      closesAt,
    });
    return { meetingUrl, isHost };
  }

  /** A message that cannot be queued must not undo what happened. */
  private async notify(userId: string, type: string, title: string, body: string, appointmentId: string) {
    try {
      await this.queueService.addNotification({
        userId,
        type,
        title,
        body,
        data: { appointmentId },
        channels: ['in_app', 'email'],
      });
    } catch (error) {
      this.logger.error(`Notification ${type} could not be queued: ${(error as Error).message}`);
    }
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
    if (status) where.status = { in: parseAppointmentStatuses(status) };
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
