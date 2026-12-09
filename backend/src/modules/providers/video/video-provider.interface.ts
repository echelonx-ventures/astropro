import { ProviderCredentials, ProviderTestResult, ProviderHealthCheck, ProviderMetadata } from '../interfaces/provider.interface';
import { VideoProviderSubType } from '../enums/provider.enums';

export interface MeetingOptions {
  roomName: string;
  privacy?: 'public' | 'private';
  maxParticipants?: number;
  enableRecording?: boolean;
  enableChat?: boolean;
  enableScreenshare?: boolean;
  startVideoOff?: boolean;
  startAudioOff?: boolean;
  lang?: string;
  region?: string;
  customMetadata?: Record<string, any>;
}

export interface MeetingResult {
  success: boolean;
  meetingId?: string;
  roomUrl?: string;
  hostUrl?: string;
  participantUrl?: string;
  token?: string;
  expiresAt?: Date;
  error?: string;
  providerResponse?: Record<string, any>;
}

export interface ParticipantOptions {
  meetingId: string;
  userId: string;
  userName: string;
  userEmail?: string;
  isHost?: boolean;
  permissions?: ParticipantPermissions;
  avatarUrl?: string;
  customMetadata?: Record<string, any>;
}

export interface ParticipantPermissions {
  canSendVideo: boolean;
  canSendAudio: boolean;
  canShareScreen: boolean;
  canChat: boolean;
  canRecord: boolean;
  canManageParticipants: boolean;
}

export interface ParticipantResult {
  success: boolean;
  participantId?: string;
  joinToken?: string;
  joinUrl?: string;
  error?: string;
}

export interface RecordingOptions {
  meetingId: string;
  layout?: 'speaker' | 'grid' | 'auto';
  resolution?: '720p' | '1080p' | '4k';
  includeChat?: boolean;
  includeParticipants?: boolean;
}

export interface RecordingResult {
  success: boolean;
  recordingId?: string;
  downloadUrl?: string;
  streamingUrl?: string;
  status?: RecordingStatus;
  error?: string;
}

export type RecordingStatus = 'starting' | 'recording' | 'stopping' | 'processing' | 'completed' | 'failed';

export interface MeetingInfo {
  meetingId: string;
  roomName: string;
  status: 'scheduled' | 'active' | 'ended' | 'expired';
  participantCount: number;
  maxParticipants: number;
  createdAt: Date;
  startedAt?: Date;
  endedAt?: Date;
  recording?: RecordingInfo;
}

export interface RecordingInfo {
  recordingId: string;
  status: RecordingStatus;
  startedAt: Date;
  downloadUrl?: string;
}

export interface VideoProvider extends BaseVideoProvider {
  readonly subType: VideoProviderSubType;

  /**
   * Create a meeting room
   */
  createMeeting(options: MeetingOptions): Promise<MeetingResult>;

  /**
   * Get meeting info
   */
  getMeeting(meetingId: string): Promise<MeetingInfo | null>;

  /**
   * End a meeting
   */
  endMeeting(meetingId: string): Promise<{ success: boolean; error?: string }>;

  /**
   * Add participant to meeting
   */
  addParticipant(options: ParticipantOptions): Promise<ParticipantResult>;

  /**
   * Remove participant from meeting
   */
  removeParticipant(meetingId: string, participantId: string): Promise<{ success: boolean; error?: string }>;

  /**
   * Update participant permissions
   */
  updateParticipantPermissions(meetingId: string, participantId: string, permissions: ParticipantPermissions): Promise<{ success: boolean; error?: string }>;

  /**
   * Start recording
   */
  startRecording(options: RecordingOptions): Promise<RecordingResult>;

  /**
   * Stop recording
   */
  stopRecording(recordingId: string): Promise<RecordingResult>;

  /**
   * Get recording status
   */
  getRecordingStatus(recordingId: string): Promise<RecordingResult>;

  /**
   * List recordings for a meeting
   */
  listRecordings(meetingId: string): Promise<RecordingInfo[]>;

  /**
   * Get meeting analytics
   */
  getMeetingAnalytics(meetingId: string): Promise<MeetingAnalytics>;

  /**
   * Webhook handling for real-time events
   */
  handleWebhook?(payload: Record<string, any>, signature?: string): Promise<VideoWebhookResult>;
}

export interface MeetingAnalytics {
  meetingId: string;
  totalParticipants: number;
  peakParticipants: number;
  durationSeconds: number;
  totalSpeakingTime: number;
  recordingDuration?: number;
  participantDetails: ParticipantAnalytics[];
}

export interface ParticipantAnalytics {
  participantId: string;
  userId: string;
  joinedAt: Date;
  leftAt?: Date;
  speakingTime: number;
  videoEnabled: boolean;
  audioEnabled: boolean;
  screenShareTime?: number;
}

export interface VideoWebhookResult {
  processed: boolean;
  eventType?: string;
  meetingId?: string;
  actionTaken?: string;
  error?: string;
}

export interface BaseVideoProvider {
  readonly id: string;
  readonly type: 'video';
  readonly displayName: string;

  initialize(credentials: ProviderCredentials, config?: Record<string, any>): Promise<void>;
  test(): Promise<ProviderTestResult>;
  healthCheck(): Promise<ProviderHealthCheck>;
  getMetadata(): ProviderMetadata;
  shutdown(): Promise<void>;
  validateCredentials(credentials: ProviderCredentials): { valid: boolean; errors: string[] };
}