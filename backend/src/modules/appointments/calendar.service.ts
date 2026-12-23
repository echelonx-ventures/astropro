import { randomBytes } from 'crypto';
import { Injectable } from '@nestjs/common';
import { MeetingService } from './meeting.service';
import { CreateMeetingParams } from './meeting.provider';

@Injectable()
export class CalendarService {
  constructor(
    private meetingService: MeetingService,
  ) {}

  /** Random rather than counted, so simultaneous bookings never collide. */
  generateBookingReference(): string {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return `APT-${date}-${randomBytes(5).toString('hex').toUpperCase()}`;
  }

  async generateMeetingUrl(params: CreateMeetingParams): Promise<string> {
    const result = await this.meetingService.createMeeting(params);
    return result.meetingUrl;
  }

  async generateHostMeetingUrl(params: CreateMeetingParams): Promise<string> {
    const result = await this.meetingService.createMeeting(params);
    return result.hostUrl || result.meetingUrl;
  }
}
