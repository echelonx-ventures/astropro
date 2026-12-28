import { currentScope, runInTenant, type TenantScope } from '../../database/tenant-scope';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { QueueService } from '../../queue/queue.service';

export interface AnalyticsEvent {
  event: string;
  userId?: string;
  sessionId?: string;
  properties?: Record<string, any>;
  timestamp?: Date;
  context?: {
    page?: string;
    referrer?: string;
    userAgent?: string;
    ip?: string;
    locale?: string;
    timezone?: string;
    timestamp?: Date;
  };
}

export interface AnalyticsEventBatch {
  events: AnalyticsEvent[];
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);
  private readonly BATCH_SIZE = 100;
  private readonly FLUSH_INTERVAL_MS = 5000;
  /** While Redis is away the events wait here, but not until the memory is full. */
  private readonly KEEP_AT_MOST = 10_000;
  private eventBuffer: Array<{ scope: TenantScope; event: AnalyticsEvent }> = [];
  private flushTimer: NodeJS.Timeout | null = null;

  constructor(
    private prisma: PrismaService,
    private queueService: QueueService,
  ) {
    this.startFlushTimer();
  }

  /**
   * Track a single analytics event
   */
  async trackEvent(event: AnalyticsEvent): Promise<void> {
    const enrichedEvent: AnalyticsEvent = {
      ...event,
      timestamp: event.timestamp || new Date(),
      context: {
        ...event.context,
        timestamp: event.timestamp || new Date(),
      },
    };

    // Add to buffer for batch processing
    this.eventBuffer.push({ scope: currentScope(), event: enrichedEvent });

    // Flush immediately if buffer is full
    if (this.eventBuffer.length >= this.BATCH_SIZE) {
      await this.flush();
    }
  }

  /**
   * Track multiple events at once
   */
  async trackEvents(batch: AnalyticsEventBatch): Promise<void> {
    const enrichedEvents = batch.events.map((event) => ({
      ...event,
      timestamp: event.timestamp || new Date(),
      context: {
        ...event.context,
        timestamp: event.timestamp || new Date(),
      },
    }));

    this.eventBuffer.push(...enrichedEvents.map((event) => ({ scope: currentScope(), event })));

    if (this.eventBuffer.length >= this.BATCH_SIZE) {
      await this.flush();
    }
  }

  /**
   * Flush buffered events to database and queue
   */
  private async flush(): Promise<void> {
    if (this.eventBuffer.length === 0) return;

    // One tenant at a time: a job belongs to one.
    const [{ scope }] = this.eventBuffer;
    const isSame = (item: { scope: TenantScope }) => item.scope.tenantId === scope.tenantId;
    const eventsToProcess = this.eventBuffer.filter(isSame).slice(0, this.BATCH_SIZE);
    this.eventBuffer = this.eventBuffer.filter((item) => !eventsToProcess.includes(item));

    try {
      // Queue events for async processing (persistence, enrichment, forwarding)
      await runInTenant(scope, () => this.queueService.addAnalyticsJob(eventsToProcess.map(({ event }) => event)));

      this.logger.debug(`Flushed ${eventsToProcess.length} analytics events to queue`);
    } catch (error) {
      this.logger.error('Failed to flush analytics events', error);
      // Re-add events to buffer on failure (with max retry protection)
      this.eventBuffer.unshift(...eventsToProcess);
      const tooMany = this.eventBuffer.length - this.KEEP_AT_MOST;
      if (tooMany > 0) {
        this.eventBuffer.splice(0, tooMany);
        this.logger.warn(`${tooMany} analytics events were dropped: the queue does not take any`);
      }
    }
  }

  /** As many times as there are batches now; whatever fails stays for the next time. */
  private async flushAll(): Promise<void> {
    const tenants = new Set(this.eventBuffer.map(({ scope }) => scope.tenantId)).size;
    const batches = tenants + Math.floor(this.eventBuffer.length / this.BATCH_SIZE);
    for (let i = 0; i < batches; i++) await this.flush();
  }

  /**
   * Start periodic flush timer
   */
  private startFlushTimer(): void {
    this.flushTimer = setInterval(() => {
      this.flushAll().catch((err) => this.logger.error('Periodic flush failed', err));
    }, this.FLUSH_INTERVAL_MS);

    // Don't prevent process exit
    this.flushTimer.unref();
  }

  /**
   * Stop the flush timer (for graceful shutdown)
   */
  async onModuleDestroy(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    await this.flushAll();
  }

  /**
   * Get event counts for dashboard (last 30 days)
   */
  async getEventCounts(userId?: string, days = 30): Promise<Record<string, number>> {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const where: any = {
      createdAt: { gte: since },
    };

    if (userId) {
      where.userId = userId;
    }

    const events = await this.prisma.analyticsEvent.groupBy({
      by: ['event'],
      where,
      _count: { event: true },
      orderBy: { _count: { event: 'desc' } },
      take: 50,
    });

    return events.reduce((acc, item) => {
      acc[item.event] = item._count.event;
      return acc;
    }, {} as Record<string, number>);
  }

  /**
   * Get funnel analytics for a specific flow
   */
  async getFunnelAnalytics(
    steps: string[],
    userId?: string,
    days = 30,
  ): Promise<Array<{ step: string; count: number; conversionRate: number }>> {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const where: any = {
      event: { in: steps },
      createdAt: { gte: since },
    };

    if (userId) {
      where.userId = userId;
    }

    const events = await this.prisma.analyticsEvent.groupBy({
      by: ['event'],
      where,
      _count: { event: true },
    });

    const counts = events.reduce((acc, item) => {
      acc[item.event] = item._count.event;
      return acc;
    }, {} as Record<string, number>);

    const result = steps.map((step, index) => {
      const count = counts[step] || 0;
      const previousCount = index === 0 ? count : counts[steps[index - 1]] || 0;
      const conversionRate = previousCount > 0 ? (count / previousCount) * 100 : 0;

      return { step, count, conversionRate: Math.round(conversionRate * 100) / 100 };
    });

    return result;
  }

  /**
   * Get user journey events
   */
  async getUserJourney(userId: string, limit = 100): Promise<any[]> {
    return this.prisma.analyticsEvent.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        event: true,
        properties: true,
        context: true,
        createdAt: true,
      },
    });
  }

  /**
   * Get top pages/screens
   */
  async getTopPages(days = 30, limit = 20): Promise<Array<{ page: string; views: number }>> {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const events = await this.prisma.analyticsEvent.findMany({
      where: {
        event: 'page_view',
        createdAt: { gte: since },
      },
      select: {
        properties: true,
        context: true,
      },
    });

    const pageCounts: Record<string, number> = {};

    events.forEach((event) => {
      const props = event.properties as Record<string, any> | null;
      const ctx = event.context as Record<string, any> | null;
      const page = (props?.page as string) || (ctx?.page as string) || 'unknown';
      pageCounts[page] = (pageCounts[page] || 0) + 1;
    });

    return Object.entries(pageCounts)
      .sort(([, a], [, b]) => b - a)
      .slice(0, limit)
      .map(([page, views]) => ({ page, views }));
  }

  /**
   * Get active users count (daily/weekly/monthly)
   */
  async getActiveUsers(period: 'daily' | 'weekly' | 'monthly' = 'daily'): Promise<number> {
    const now = new Date();
    let since: Date;

    switch (period) {
      case 'daily':
        since = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        break;
      case 'weekly':
        since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case 'monthly':
        since = new Date(now.getFullYear(), now.getMonth(), 1);
        break;
    }

    const result = await this.prisma.analyticsEvent.groupBy({
      by: ['userId'],
      where: {
        userId: { not: null },
        createdAt: { gte: since },
      },
    });

    return result.length;
  }
}