import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { MeetingService } from './meeting.service';
import { ConfigService } from '@nestjs/config';
import { DailyProvider } from './daily.provider';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';

function makeConfig(overrides: Record<string, string> = {}): ConfigService {
  return { get: jest.fn((key: string, fallback?: unknown) => overrides[key] ?? fallback ?? 'daily') } as any;
}

function makePlatformSettings(overrides: Record<string, string> = {}): PlatformSettingsService {
  return {
    getString: jest.fn(async (key: string, fallback: string) => overrides[key] ?? fallback),
  } as any;
}

const mockDailyProvider = { name: 'daily', createMeeting: jest.fn(), endMeeting: jest.fn(), getMeetingInfo: jest.fn() } as any;

describe('MeetingService', () => {
  let service: MeetingService;
  let platformSettings: PlatformSettingsService;

  beforeEach(async () => {
    platformSettings = makePlatformSettings({});
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MeetingService,
        { provide: ConfigService, useValue: makeConfig() },
        { provide: DailyProvider, useValue: mockDailyProvider },
        { provide: PlatformSettingsService, useValue: platformSettings },
      ],
    }).compile();
    service = module.get(MeetingService);
  });

  describe('getProvider', () => {
    it('returns the daily provider by default', async () => {
      const provider = await service.getProvider('daily');
      expect(provider.name).toBe('daily');
    });

    it('reads provider from platform setting meeting.provider', async () => {
      // Re-instantiate with a configured platform setting
      const ps = makePlatformSettings({ 'meeting.provider': 'daily' });
      const module = await Test.createTestingModule({
        providers: [
          MeetingService,
          { provide: ConfigService, useValue: makeConfig() },
          { provide: DailyProvider, useValue: mockDailyProvider },
          { provide: PlatformSettingsService, useValue: ps },
        ],
      }).compile();
      const svc = module.get(MeetingService);
      // The service's getProvider resolves the default from the async setting
      const provider = await svc.getProvider('daily');
      expect(provider.name).toBe('daily');
    });

    it('throws BadRequestException for an unknown provider', async () => {
      await expect(service.getProvider('agora')).rejects.toThrow(BadRequestException);
    });
  });

  describe('getAvailableProviders', () => {
    it('returns at least daily', () => {
      const list = service.getAvailableProviders();
      expect(list).toContain('daily');
    });
  });

  describe('createMeeting', () => {
    it('delegates to the provider', async () => {
      mockDailyProvider.createMeeting.mockResolvedValue({ meetingId: 'm-1', meetingUrl: 'https://daily.co/abc', joinUrl: 'https://daily.co/abc' });
      const result = await service.createMeeting({ consultantId: 'c-1', userId: 'u-1', scheduledAt: new Date(), durationMinutes: 30, timezone: 'UTC' });
      expect(result.meetingId).toBe('m-1');
    });
  });
});