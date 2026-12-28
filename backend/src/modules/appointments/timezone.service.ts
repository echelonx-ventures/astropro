import { Injectable } from '@nestjs/common';

@Injectable()
export class TimezoneService {
  convertToUTC(date: Date, timezone: string): Date {
    // In production, use date-fns-tz
    const utcString = date.toLocaleString('en-US', { timeZone: timezone });
    return new Date(utcString);
  }

  convertFromUTC(date: Date, timezone: string): Date {
    // In production, use date-fns-tz
    const tzString = date.toLocaleString('en-US', { timeZone: timezone });
    return new Date(tzString);
  }

  getUserTimezoneString(date: Date, timezone: string): string {
    return date.toLocaleString('en-US', { timeZone: timezone });
  }

  validateTimezone(timezone: string): boolean {
    try {
      Intl.DateTimeFormat(undefined, { timeZone: timezone });
      return true;
    } catch {
      return false;
    }
  }
}
