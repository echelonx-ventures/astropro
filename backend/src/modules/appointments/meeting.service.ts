import { Injectable, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JoinParams, MeetingProvider, CreateMeetingParams, MeetingResult, MeetingInfo } from './meeting.provider';
import { DailyProvider } from './daily.provider';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';

@Injectable()
export class MeetingService {
  private providers: Map<string, MeetingProvider> = new Map();

  constructor(
    private configService: ConfigService,
    private dailyProvider: DailyProvider,
    private platformSettings: PlatformSettingsService,
  ) {
    // Register available providers
    this.providers.set('daily', this.dailyProvider);
  }

  /**
   * Resolve the default provider name:
   * 1. Platform setting "meeting.provider" (admin-editable, no-hard-code)
   * 2. Env var MEETING_PROVIDER (existing deployments)
   * 3. Hard-coded fallback "daily"
   */
  private async resolveDefaultProvider(): Promise<string> {
    const fromSettings = await this.platformSettings.getString('meeting.provider', '');
    if (fromSettings) return fromSettings;
    return this.configService.get<string>('MEETING_PROVIDER') || 'daily';
  }

  private resolvedDefault: string | null = null;

  async getProvider(name?: string): Promise<MeetingProvider> {
    const providerName = name || this.resolvedDefault || (await this.resolveDefaultProvider());
    this.resolvedDefault = providerName; // cache
    const provider = this.providers.get(providerName);

    if (!provider) {
      throw new BadRequestException(`Meeting provider '${providerName}' not found or not configured`);
    }

    return provider;
  }

  async createMeeting(params: CreateMeetingParams, providerName?: string): Promise<MeetingResult> {
    const provider = await this.getProvider(providerName);
    return provider.createMeeting(params);
  }

  /** A fresh link for one person. Links made when booking expire within a day. */
  async createJoinUrl(roomUrl: string, params: JoinParams): Promise<string> {
    const provider = await this.getProvider();
    return provider.createJoinUrl(roomUrl, params);
  }

  async endMeeting(meetingId: string, providerName?: string): Promise<void> {
    const provider = await this.getProvider(providerName);
    return provider.endMeeting(meetingId);
  }

  async getMeetingInfo(meetingId: string, providerName?: string): Promise<MeetingInfo | null> {
    const provider = await this.getProvider(providerName);
    return provider.getMeetingInfo(meetingId);
  }

  getAvailableProviders(): string[] {
    return Array.from(this.providers.keys());
  }
}