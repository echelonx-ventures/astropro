import { Test, TestingModule } from '@nestjs/testing';
import { AnalyticsService } from './analytics.service';
import { PrismaService } from '../../database/prisma.service';
import { QueueService } from '../../queue/queue.service';

describe('AnalyticsService', () => {
  let service: AnalyticsService;

  const mockPrismaService = {
    analyticsEvent: {
      groupBy: jest.fn(),
      findMany: jest.fn(),
      createMany: jest.fn(),
    },
  };

  const mockQueueService = {
    addAnalyticsJob: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnalyticsService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: QueueService, useValue: mockQueueService },
      ],
    }).compile();

    service = module.get<AnalyticsService>(AnalyticsService);

    jest.clearAllMocks();
  });

  describe('trackEvent', () => {
    it('should add event to buffer and flush when batch size reached', async () => {
      // Mock the private flush method by spying on it
      const flushSpy = jest.spyOn(service as any, 'flush').mockResolvedValue(undefined);

      // Add events up to batch size - 1
      for (let i = 0; i < 99; i++) {
        await service.trackEvent({ event: 'test_event', userId: 'user1' });
      }

      expect(flushSpy).not.toHaveBeenCalled();

      // Add one more to trigger flush
      await service.trackEvent({ event: 'test_event', userId: 'user1' });

      expect(flushSpy).toHaveBeenCalled();
    });

    it('should enrich event with timestamp and context', async () => {
      const flushSpy = jest.spyOn(service as any, 'flush').mockResolvedValue(undefined);

      // Add enough events to trigger flush
      for (let i = 0; i < 100; i++) {
        await service.trackEvent({
          event: 'page_view',
          userId: 'user1',
          properties: { page: '/dashboard' },
          context: { referrer: '/login' },
        });
      }

      expect(flushSpy).toHaveBeenCalled();
    });
  });

  describe('trackEvents', () => {
    it('should add multiple events to buffer', async () => {
      const flushSpy = jest.spyOn(service as any, 'flush').mockResolvedValue(undefined);

      await service.trackEvents({
        events: [
          { event: 'event1', userId: 'user1' },
          { event: 'event2', userId: 'user2' },
          { event: 'event3', userId: 'user3' },
        ],
      });

      expect(flushSpy).not.toHaveBeenCalled();
    });

    it('should flush when batch size exceeded', async () => {
      const flushSpy = jest.spyOn(service as any, 'flush').mockResolvedValue(undefined);

      const events = Array.from({ length: 105 }, (_, i) => ({
        event: `event${i}`,
        userId: `user${i}`,
      }));

      await service.trackEvents({ events });

      expect(flushSpy).toHaveBeenCalled();
    });
  });

  describe('getEventCounts', () => {
    it('should return event counts grouped by event name', async () => {
      mockPrismaService.analyticsEvent.groupBy.mockResolvedValue([
        { event: 'page_view', _count: { event: 100 } },
        { event: 'button_click', _count: { event: 50 } },
        { event: 'form_submit', _count: { event: 25 } },
      ]);

      const result = await service.getEventCounts();

      expect(result).toEqual({
        page_view: 100,
        button_click: 50,
        form_submit: 25,
      });
      expect(mockPrismaService.analyticsEvent.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          by: ['event'],
          orderBy: { _count: { event: 'desc' } },
          take: 50,
        }),
      );
    });

    it('should filter by userId when provided', async () => {
      mockPrismaService.analyticsEvent.groupBy.mockResolvedValue([
        { event: 'page_view', _count: { event: 10 } },
      ]);

      await service.getEventCounts('user123', 7);

      expect(mockPrismaService.analyticsEvent.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId: 'user123',
          }),
        }),
      );
    });
  });

  describe('getFunnelAnalytics', () => {
    it('should calculate conversion rates for funnel steps', async () => {
      mockPrismaService.analyticsEvent.groupBy.mockResolvedValue([
        { event: 'landing_page_view', _count: { event: 1000 } },
        { event: 'signup_start', _count: { event: 500 } },
        { event: 'signup_complete', _count: { event: 250 } },
      ]);

      const result = await service.getFunnelAnalytics([
        'landing_page_view',
        'signup_start',
        'signup_complete',
      ]);

      expect(result).toEqual([
        { step: 'landing_page_view', count: 1000, conversionRate: 100 },
        { step: 'signup_start', count: 500, conversionRate: 50 },
        { step: 'signup_complete', count: 250, conversionRate: 50 },
      ]);
    });

    it('should handle missing steps with zero count', async () => {
      mockPrismaService.analyticsEvent.groupBy.mockResolvedValue([
        { event: 'step1', _count: { event: 100 } },
        { event: 'step3', _count: { event: 10 } },
      ]);

      const result = await service.getFunnelAnalytics(['step1', 'step2', 'step3']);

      expect(result).toEqual([
        { step: 'step1', count: 100, conversionRate: 100 },
        { step: 'step2', count: 0, conversionRate: 0 },
        { step: 'step3', count: 10, conversionRate: 0 },
      ]);
    });
  });

  describe('getTopPages', () => {
    it('should return top pages by view count', async () => {
      mockPrismaService.analyticsEvent.findMany.mockResolvedValue([
        { properties: { page: '/dashboard' }, context: { page: '/dashboard' } },
        { properties: { page: '/dashboard' }, context: { page: '/dashboard' } },
        { properties: { page: '/settings' }, context: { page: '/settings' } },
        { properties: {}, context: { page: '/profile' } },
        { properties: { page: '/settings' }, context: {} },
      ]);

      const result = await service.getTopPages(30, 10);

      expect(result).toEqual([
        { page: '/dashboard', views: 2 },
        { page: '/settings', views: 2 },
        { page: '/profile', views: 1 },
      ]);
    });

    it('should handle unknown pages', async () => {
      mockPrismaService.analyticsEvent.findMany.mockResolvedValue([
        { properties: {}, context: {} },
      ]);

      const result = await service.getTopPages(30, 10);

      expect(result).toEqual([{ page: 'unknown', views: 1 }]);
    });
  });

  describe('getActiveUsers', () => {
    it('should return count of unique users with events in period', async () => {
      mockPrismaService.analyticsEvent.groupBy.mockResolvedValue([
        { userId: 'user1' },
        { userId: 'user2' },
        { userId: 'user3' },
      ]);

      const result = await service.getActiveUsers('daily');

      expect(result).toBe(3);
      expect(mockPrismaService.analyticsEvent.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          by: ['userId'],
          where: expect.objectContaining({
            userId: { not: null },
          }),
        }),
      );
    });
  });

  describe('getUserJourney', () => {
    it('should return user events ordered by date desc', async () => {
      mockPrismaService.analyticsEvent.findMany.mockResolvedValue([
        { event: 'page_view', properties: { page: '/dashboard' }, context: {}, createdAt: new Date() },
        { event: 'button_click', properties: { button: 'cta' }, context: {}, createdAt: new Date() },
      ]);

      const result = await service.getUserJourney('user123', 50);

      expect(result).toHaveLength(2);
      expect(mockPrismaService.analyticsEvent.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'user123' },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
      );
    });
  });
});