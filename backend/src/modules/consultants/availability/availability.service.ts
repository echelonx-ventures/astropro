import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { addDays, safeTimezone, zonedDate, zonedTimeToUtc } from './zoned-time';

const MAX_RANGE_DAYS = 62;

export interface AvailabilitySlot {
  start: string;
  end: string;
  startUTC: string;
  available: boolean;
  reason?: 'booked' | 'fully_booked';
}

interface SlotOptions {
  /** Read through this transaction, so a booking sees the rows it has locked. */
  db?: Prisma.TransactionClient;
  /** Appointment to disregard: the one being rescheduled. */
  ignoreAppointmentId?: string;
}

@Injectable()
export class AvailabilityService {
  constructor(private prisma: PrismaService) {}

  /**
   * Bookable slots starting between startDate and endDate (inclusive).
   * Weekly hours and exceptions are in the consultant's own timezone; the
   * returned times are UTC instants. Past slots are left out.
   */
  async getAvailableSlots(
    consultantId: string,
    startDate: Date,
    endDate: Date,
    options: SlotOptions = {},
  ): Promise<AvailabilitySlot[]> {
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate < startDate) {
      throw new BadRequestException('startDate and endDate must be valid dates, in order');
    }
    if (endDate.getTime() - startDate.getTime() > MAX_RANGE_DAYS * 86400000) {
      throw new BadRequestException(`Date range cannot exceed ${MAX_RANGE_DAYS} days`);
    }

    const db = options.db ?? this.prisma;
    const consultant = await db.consultant.findUnique({
      where: { id: consultantId },
      include: { availability: true, exceptions: true, user: { select: { timezone: true } } },
    });
    if (!consultant || !consultant.isAvailable || consultant.verificationStatus !== 'VERIFIED') return [];

    const timezone = safeTimezone(consultant.user.timezone);
    const duration = consultant.appointmentDurationMinutes;
    const now = new Date();
    const firstDay = zonedDate(startDate, timezone);
    const lastDay = zonedDate(endDate, timezone);

    // Whole days are loaded so the daily limit counts every appointment.
    const appointments = await db.appointment.findMany({
      where: {
        consultantId,
        status: { notIn: ['CANCELLED', 'NO_SHOW'] },
        scheduledAt: { lt: zonedTimeToUtc(addDays(lastDay, 1), 0, timezone) },
        endsAt: { gt: zonedTimeToUtc(firstDay, 0, timezone) },
        ...(options.ignoreAppointmentId ? { id: { not: options.ignoreAppointmentId } } : {}),
      },
      select: { scheduledAt: true, endsAt: true },
    });

    const slots: AvailabilitySlot[] = [];
    for (let day = firstDay; day <= lastDay; day = addDays(day, 1)) {
      const exceptions = consultant.exceptions.filter((e) => e.date.toISOString().slice(0, 10) === day);
      if (exceptions.some((e) => !e.isAvailable)) continue;

      const dayOfWeek = new Date(`${day}T00:00:00Z`).getUTCDay();
      const windows = consultant.availability.filter((a) => a.dayOfWeek === dayOfWeek && a.isAvailable);
      const bookedToday = appointments.filter((a) => zonedDate(a.scheduledAt, timezone) === day).length;

      for (const window of windows) {
        const from = window.startTime.getUTCHours() * 60 + window.startTime.getUTCMinutes();
        const until = window.endTime.getUTCHours() * 60 + window.endTime.getUTCMinutes();

        for (let minute = from; minute + duration <= until; minute += duration) {
          const start = zonedTimeToUtc(day, minute, timezone);
          const end = new Date(start.getTime() + duration * 60000);
          if (start < startDate || start > endDate || start <= now) continue;

          const booked = appointments.some((a) => start < a.endsAt && end > a.scheduledAt);
          const full = bookedToday >= consultant.maxDailyAppointments;
          slots.push({
            start: start.toISOString(),
            end: end.toISOString(),
            startUTC: start.toISOString(),
            available: !booked && !full,
            ...(booked ? { reason: 'booked' as const } : full ? { reason: 'fully_booked' as const } : {}),
          });
        }
      }
    }

    return slots.sort((a, b) => a.start.localeCompare(b.start));
  }

  /** Throws unless a free slot starts at exactly this instant. */
  async assertSlotOpen(consultantId: string, start: Date, options: SlotOptions = {}): Promise<void> {
    if (start <= new Date()) {
      throw new BadRequestException('Appointments must be booked in the future');
    }
    const slots = await this.getAvailableSlots(consultantId, start, start, options);
    if (slots.length === 0) {
      throw new BadRequestException('The consultant is not available at this time');
    }
    if (!slots.some((slot) => slot.available)) {
      throw new BadRequestException('Time slot is already booked');
    }
  }
}
