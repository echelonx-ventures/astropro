import { Injectable, Logger } from '@nestjs/common';
import { VideoProvider, BaseVideoProvider } from './video-provider.interface';
import { VideoProviderSubType } from '../enums/provider.enums';
import { ProviderCredentials, ProviderDefinition } from '../interfaces/provider.interface';

@Injectable()
export class VideoProviderRegistry {
  private readonly logger = new Logger(VideoProviderRegistry.name);
  private providers = new Map<string, BaseVideoProvider>();
  private definitions = new Map<VideoProviderSubType, ProviderDefinition>();

  constructor() {
    this.registerBuiltInProviders();
  }

  private registerBuiltInProviders(): void {
    this.registerDefinition({
      type: 'video' as const,
      subType: VideoProviderSubType.DAILY,
      name: 'daily',
      displayName: 'Daily.co',
      description: 'Daily.co video calling API',
      icon: 'daily',
      documentationUrl: 'https://docs.daily.co/reference/',
      credentialsSchema: [
        { key: 'apiKey', label: 'API Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'domain', label: 'Daily Domain', type: 'string', required: true, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['rooms', 'recording', 'livestreaming', 'transcription', 'chat', 'screenshare', 'breakout_rooms', 'dial_in', 'virtual_background', 'noise_cancellation'],
        limitations: ['Participant limits by plan'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '2024-01-01',
        rateLimits: { requestsPerSecond: 100 },
      },
    });

    this.registerDefinition({
      type: 'video' as const,
      subType: VideoProviderSubType.AGORA,
      name: 'agora',
      displayName: 'Agora.io',
      description: 'Agora real-time engagement platform',
      icon: 'agora',
      documentationUrl: 'https://docs.agora.io/en/video-calling/get-started/integrate',
      credentialsSchema: [
        { key: 'appId', label: 'App ID', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'appCertificate', label: 'App Certificate', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'customerId', label: 'Customer ID (for REST API)', type: 'string', required: false, encrypted: true, sensitive: true },
        { key: 'customerSecret', label: 'Customer Secret (for REST API)', type: 'password', required: false, encrypted: true, sensitive: true },
      ],
      capabilities: {
        features: ['rtc', 'recording', 'livestreaming', 'transcription', 'chat', 'screenshare', 'whiteboard', 'spatial_audio', 'virtual_background'],
        limitations: ['Complex pricing', 'Token generation required'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: 'v1',
        rateLimits: { requestsPerSecond: 100 },
      },
    });

    this.registerDefinition({
      type: 'video' as const,
      subType: VideoProviderSubType.TWILIO_VIDEO,
      name: 'twilio-video',
      displayName: 'Twilio Video',
      description: 'Twilio Programmable Video',
      icon: 'twilio',
      documentationUrl: 'https://www.twilio.com/docs/video',
      credentialsSchema: [
        { key: 'accountSid', label: 'Account SID', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'apiKey', label: 'API Key', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'apiSecret', label: 'API Secret', type: 'password', required: true, encrypted: true, sensitive: true },
      ],
      capabilities: {
        features: ['rooms', 'recording', 'livestreaming', 'dominant_speaker', 'network_quality', 'data_tracks'],
        limitations: ['Twilio Video deprecated - migrating to LiveKit'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '2010-04-01',
        rateLimits: { requestsPerSecond: 100 },
      },
    });

    this.registerDefinition({
      type: 'video' as const,
      subType: VideoProviderSubType.ZOOM,
      name: 'zoom',
      displayName: 'Zoom Video SDK',
      description: 'Zoom Video SDK for custom apps',
      icon: 'zoom',
      documentationUrl: 'https://developers.zoom.us/docs/video-sdk/',
      credentialsSchema: [
        { key: 'sdkKey', label: 'SDK Key', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'sdkSecret', label: 'SDK Secret', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'accountId', label: 'Account ID', type: 'string', required: false, encrypted: true, sensitive: true },
        { key: 'clientId', label: 'OAuth Client ID', type: 'string', required: false, encrypted: true, sensitive: true },
        { key: 'clientSecret', label: 'OAuth Client Secret', type: 'password', required: false, encrypted: true, sensitive: true },
      ],
      capabilities: {
        features: ['meetings', 'webinars', 'recording', 'livestreaming', 'transcription', 'interpretation', 'breakout_rooms', 'polls', 'qa'],
        limitations: ['Requires Zoom account approval', 'Separate from Zoom Meetings API'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: 'v1',
        rateLimits: { requestsPerSecond: 50 },
      },
    });

    this.registerDefinition({
      type: 'video' as const,
      subType: VideoProviderSubType.WHEREBY,
      name: 'whereby',
      displayName: 'Whereby',
      description: 'Whereby embedded video meetings',
      icon: 'whereby',
      documentationUrl: 'https://docs.whereby.dev/',
      credentialsSchema: [
        { key: 'apiKey', label: 'API Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'roomUrl', label: 'Room URL Pattern', type: 'string', required: false, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['rooms', 'recording', 'livestreaming', 'chat', 'screenshare', 'lock_rooms', 'knocking', 'custom_branding'],
        limitations: ['Limited customization', 'Participant limits by plan'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: 'v1',
        rateLimits: { requestsPerSecond: 100 },
      },
    });
  }

  registerDefinition(definition: ProviderDefinition): void {
    this.definitions.set(definition.subType as VideoProviderSubType, definition);
  }

  getDefinition(subType: VideoProviderSubType): ProviderDefinition | undefined {
    return this.definitions.get(subType);
  }

  getAllDefinitions(): ProviderDefinition[] {
    return Array.from(this.definitions.values());
  }

  registerProvider(id: string, provider: BaseVideoProvider): void {
    this.providers.set(id, provider);
    this.logger.log(`Registered video provider: ${id}`);
  }

  getProvider(id: string): BaseVideoProvider | undefined {
    return this.providers.get(id);
  }

  getAllProviders(): BaseVideoProvider[] {
    return Array.from(this.providers.values());
  }

  removeProvider(id: string): boolean {
    return this.providers.delete(id);
  }

  async createProvider(
    subType: VideoProviderSubType,
    credentials: ProviderCredentials,
    config?: Record<string, any>
  ): Promise<VideoProvider> {
    const definition = this.definitions.get(subType);
    if (!definition) {
      throw new Error(`Video provider type ${subType} not registered`);
    }
    return this.createProviderInstance(subType, credentials, config);
  }

  private async createProviderInstance(
    subType: VideoProviderSubType,
    credentials: ProviderCredentials,
    config?: Record<string, any>
  ): Promise<VideoProvider> {
    const definition = this.definitions.get(subType);
    return {
      id: `${subType}-${Date.now()}`,
      type: 'video',
      subType,
      displayName: definition?.displayName || subType,
      initialize: async () => {},
      test: async () => ({ success: true, testedAt: new Date() }),
      healthCheck: async () => ({ healthy: true, lastCheck: new Date() }),
      getMetadata: () => definition?.metadata || { version: '1.0', rateLimits: { requestsPerSecond: 10 } },
      shutdown: async () => {},
      validateCredentials: () => ({ valid: true, errors: [] }),
      createMeeting: async () => ({ success: true, meetingId: 'mock', roomUrl: 'mock', hostUrl: 'mock' }),
      getMeeting: async () => ({ meetingId: 'mock', roomName: 'mock', status: 'active', participantCount: 0, maxParticipants: 100, createdAt: new Date() }),
      endMeeting: async () => ({ success: true }),
      addParticipant: async () => ({ success: true, participantId: 'mock', joinToken: 'mock' }),
      removeParticipant: async () => ({ success: true }),
      updateParticipantPermissions: async () => ({ success: true }),
      startRecording: async () => ({ success: true, recordingId: 'mock' }),
      stopRecording: async () => ({ success: true }),
      getRecordingStatus: async () => ({ success: true, recordingId: 'mock', status: 'completed' }),
      listRecordings: async () => [],
      getMeetingAnalytics: async () => ({ meetingId: 'mock', totalParticipants: 0, peakParticipants: 0, durationSeconds: 0, totalSpeakingTime: 0, participantDetails: [] }),
    };
  }
}