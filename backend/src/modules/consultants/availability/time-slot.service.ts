import { Injectable } from '@nestjs/common';

@Injectable()
export class TimeSlotService {
  calculateSlots(
    startTime: Date,
    endTime: Date,
    durationMinutes: number,
  ): Date[] {
    const slots: Date[] = [];
    const current = new Date(startTime);

    while (current < endTime) {
      slots.push(new Date(current));
      current.setMinutes(current.getMinutes() + durationMinutes);
    }

    return slots;
  }

  isSlotAvailable(
    slotStart: Date,
    slotEnd: Date,
    existingAppointments: { scheduledAt: Date; endsAt: Date }[],
  ): boolean {
    return !existingAppointments.some(
      apt =>
        (slotStart >= apt.scheduledAt && slotStart < apt.endsAt) ||
        (slotEnd > apt.scheduledAt && slotEnd <= apt.endsAt) ||
        (slotStart <= apt.scheduledAt && slotEnd >= apt.endsAt),
    );
  }

  convertToUserTimezone(date: Date, timezone: string): Date {
    // In production, use date-fns-tz or moment-timezone
    return new Date(date.toLocaleString('en-US', { timeZone: timezone }));
  }

  convertToUTC(date: Date, _timezone: string): Date {
    // In production, use date-fns-tz or moment-timezone
    return new Date(date.toLocaleString('en-US', { timeZone: 'UTC' }));
  }
}
