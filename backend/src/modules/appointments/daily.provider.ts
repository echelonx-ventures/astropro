import { Injectable, Logger, BadGatewayException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  JoinParams,
  MeetingProvider,
  CreateMeetingParams,
  MeetingResult,
  MeetingInfo,
} from './meeting.provider';

interface DailyRoomResponse {
  name: string;
  url: string;
  id: string;
  privacy: string;
  properties: DailyRoomProperties;
  created_at: string;
  config?: DailyRoomConfig;
}

interface DailyRoomProperties {
  max_participants: number;
  enable_screenshare: boolean;
  enable_chat: boolean;
  start_video_off: boolean;
  start_audio_off: boolean;
  lang: string;
  nbf?: number; // not before (unix timestamp)
  exp?: number; // expiration (unix timestamp)
  eject_at_room_exp?: boolean;
  enable_recording: boolean;
  enable_prejoin_ui: boolean;
  enable_knocking: boolean;
  enable_dialout: boolean;
  disable_network_ui: boolean;
}

interface DailyRoomConfig {
  is_owner?: boolean;
  enable_screenshare?: boolean;
  enable_chat?: boolean;
  start_video_off?: boolean;
  start_audio_off?: boolean;
  // Room properties from Daily API
  exp?: number;
  nbf?: number;
}

interface DailyTokenResponse {
  token: string;
  ttl: number;
}

@Injectable()
export class DailyProvider implements MeetingProvider {
  private readonly logger = new Logger(DailyProvider.name);
  private readonly apiKey: string;
  private readonly baseUrl = 'https://api.daily.co/v1';
  private readonly domain: string;

  constructor(private configService: ConfigService) {
    this.apiKey = this.configService.get<string>('DAILY_API_KEY') || '';
    this.domain = this.configService.get<string>('DAILY_DOMAIN') || 'your-domain.daily.co';

    if (!this.apiKey) {
      this.logger.warn('DAILY_API_KEY not configured. Daily.co provider will not work.');
    }
  }

  readonly name = 'daily';

  async createMeeting(params: CreateMeetingParams): Promise<MeetingResult> {
    if (!this.apiKey) {
      throw new BadRequestException('Daily.co API key not configured');
    }

    const roomName = `consultation-${params.consultantId}-${params.userId}-${Date.now()}`;
    const nbf = Math.floor(params.scheduledAt.getTime() / 1000);
    const exp = nbf + params.durationMinutes * 60 + 3600; // Allow 1 hour buffer after meeting

    const roomProperties: DailyRoomProperties = {
      max_participants: 2,
      enable_screenshare: true,
      enable_chat: true,
      start_video_off: false,
      start_audio_off: false,
      lang: 'en',
      nbf,
      exp,
      eject_at_room_exp: true,
      enable_recording: false,
      enable_prejoin_ui: true,
      enable_knocking: false,
      enable_dialout: false,
      disable_network_ui: false,
    };

    try {
      // Create room
      const roomResponse = await this.makeRequest<DailyRoomResponse>('POST', '/rooms', {
        name: roomName,
        privacy: 'private',
        properties: roomProperties,
      });

      // Create meeting token for host (consultant) with elevated permissions
      const hostToken = await this.createMeetingToken(roomResponse.name, true, params.consultantId);

      // Create meeting token for participant (user)
      const participantToken = await this.createMeetingToken(roomResponse.name, false, params.userId);

      const meetingUrl = `${roomResponse.url}?t=${participantToken.token}`;
      const hostUrl = `${roomResponse.url}?t=${hostToken.token}`;

      return {
        meetingId: roomResponse.id,
        meetingUrl,
        joinUrl: meetingUrl,
        hostUrl,
        providerData: {
          roomName: roomResponse.name,
          roomUrl: roomResponse.url,
          participantToken: participantToken.token,
          hostToken: hostToken.token,
          nbf,
          exp,
        },
      };
    } catch (error) {
      this.logger.error('Failed to create Daily.co room', error);
      throw new BadRequestException('Failed to create video meeting room');
    }
  }

  async createJoinUrl(roomUrl: string, { isHost, name, opensAt, closesAt }: JoinParams): Promise<string> {
    if (!this.apiKey) throw new BadRequestException('Video meetings are not set up yet');

    const url = new URL(roomUrl);
    const roomName = url.pathname.split('/').filter(Boolean).pop() ?? '';
    const nbf = Math.floor(opensAt.getTime() / 1000);
    const exp = Math.floor(closesAt.getTime() / 1000);
    try {
      // The appointment may have been moved after the room was made.
      await this.makeRequest('POST', `/rooms/${encodeURIComponent(roomName)}`, { properties: { nbf, exp } });
      const { token } = await this.makeRequest<DailyTokenResponse>('POST', '/meeting-tokens', {
        properties: { room_name: roomName, is_owner: isHost, user_name: name, nbf, exp },
      });
      return `${url.origin}${url.pathname}?t=${encodeURIComponent(token)}`;
    } catch (error) {
      this.logger.error(`Failed to create a join link for Daily.co room ${roomName}`, error);
      throw new BadGatewayException('The video room could not be opened. Please try again.');
    }
  }

  async endMeeting(meetingId: string): Promise<void> {
    if (!this.apiKey) {
      throw new BadRequestException('Daily.co API key not configured');
    }

    try {
      // Delete the room to end the meeting
      await this.makeRequest('DELETE', `/rooms/${meetingId}`);
    } catch (error) {
      this.logger.error(`Failed to end Daily.co meeting ${meetingId}`, error);
      throw new BadRequestException('Failed to end video meeting');
    }
  }

  async getMeetingInfo(meetingId: string): Promise<MeetingInfo | null> {
    if (!this.apiKey) {
      return null;
    }

    try {
      const room = await this.makeRequest<DailyRoomResponse>('GET', `/rooms/${meetingId}`);

      // Get participants to count
      const participants = await this.makeRequest<{ data: any[] }>('GET', `/rooms/${meetingId}/participants`);

      const now = new Date();
      // Daily.co returns exp/nbf in properties, not config
      const exp = room.properties?.exp ? new Date(room.properties.exp * 1000) : null;
      const nbf = room.properties?.nbf ? new Date(room.properties.nbf * 1000) : null;

      let status: MeetingInfo['status'] = 'scheduled';
      if (nbf && now >= nbf && (!exp || now <= exp)) {
        status = 'active';
      } else if (exp && now > exp) {
        status = 'expired';
      }

      return {
        meetingId: room.id,
        status,
        participantCount: participants.data?.length || 0,
      };
    } catch (error) {
      this.logger.error(`Failed to get Daily.co meeting info ${meetingId}`, error);
      return null;
    }
  }

  private async createMeetingToken(
    roomName: string,
    isOwner: boolean,
    userId: string
  ): Promise<DailyTokenResponse> {
    const expiration = Math.floor(Date.now() / 1000) + 24 * 60 * 60; // 24 hours

    const response = await this.makeRequest<DailyTokenResponse>('POST', '/meeting-tokens', {
      properties: {
        room_name: roomName,
        is_owner: isOwner,
        user_name: `User ${userId.slice(0, 8)}`,
        exp: expiration,
      },
    });

    return response;
  }

  private async makeRequest<T>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: any
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;

    const response = await fetch(url, {
      method,
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Daily.co API error: ${response.status} ${errorText}`);
    }

    return response.json();
  }
}