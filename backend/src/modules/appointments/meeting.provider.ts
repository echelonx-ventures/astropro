export interface JoinParams {
  isHost: boolean;
  name: string;
  opensAt: Date;
  closesAt: Date;
}

export interface MeetingProvider {
  name: string;
  createMeeting(params: CreateMeetingParams): Promise<MeetingResult>;
  createJoinUrl(roomUrl: string, params: JoinParams): Promise<string>;
  endMeeting(meetingId: string): Promise<void>;
  getMeetingInfo(meetingId: string): Promise<MeetingInfo | null>;
}

export interface CreateMeetingParams {
  consultantId: string;
  userId: string;
  scheduledAt: Date;
  durationMinutes: number;
  timezone: string;
  customMetadata?: Record<string, any>;
}

export interface MeetingResult {
  meetingId: string;
  meetingUrl: string;
  joinUrl: string; // URL for participants to join
  hostUrl?: string; // URL for host (consultant) with elevated permissions
  password?: string;
  providerData?: Record<string, any>;
}

export interface MeetingInfo {
  meetingId: string;
  status: 'scheduled' | 'active' | 'ended' | 'expired';
  participantCount: number;
  startedAt?: Date;
  endedAt?: Date;
}

export abstract class BaseMeetingProvider implements MeetingProvider {
  abstract name: string;
  abstract createMeeting(params: CreateMeetingParams): Promise<MeetingResult>;
  abstract createJoinUrl(roomUrl: string, params: JoinParams): Promise<string>;
  abstract endMeeting(meetingId: string): Promise<void>;
  abstract getMeetingInfo(meetingId: string): Promise<MeetingInfo | null>;
}