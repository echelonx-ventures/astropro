import { TenantWorker } from '../../queue/tenant-worker';
import { Processor, OnWorkerEvent } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AnalyticsEvent } from './analytics.service';

@Processor('analytics')
@Injectable()
export class AnalyticsProcessor extends TenantWorker<{ events: AnalyticsEvent[] }> {
  private readonly logger = new Logger(AnalyticsProcessor.name);

  constructor(private prisma: PrismaService) {
    super();
  }

  protected async work(job: Job<{ events: AnalyticsEvent[] }>): Promise<void> {
    const { events } = job.data;

    if (!events || events.length === 0) {
      return;
    }

    this.logger.debug(`Processing ${events.length} analytics events`);

    try {
      // Persist events to database
      await this.persistEvents(events);

      // Check for alerts/thresholds
      await this.checkAlerts(events);

      // Forward to external analytics providers (Segment, Mixpanel, etc.)
      await this.forwardToExternalProviders(events);

      this.logger.debug(`Successfully processed ${events.length} analytics events`);
    } catch (error) {
      this.logger.error('Failed to process analytics events', error);
      throw error; // Let BullMQ handle retry
    }
  }

  /**
   * Persist events to database
   */
  private async persistEvents(events: AnalyticsEvent[]): Promise<void> {
    const data = events.map((event) => ({
      event: event.event,
      userId: event.userId || null,
      sessionId: event.sessionId || null,
      properties: event.properties || {},
      context: event.context || {},
      createdAt: event.timestamp || new Date(),
    }));

    await this.prisma.analyticsEvent.createMany({
      data,
      skipDuplicates: false,
    });
  }

  /**
   * Check for alert conditions (e.g., error spikes, conversion drops)
   */
  private async checkAlerts(events: AnalyticsEvent[]): Promise<void> {
    // Group events by type
    const eventCounts: Record<string, number> = {};
    const errorEvents: AnalyticsEvent[] = [];

    events.forEach((event) => {
      eventCounts[event.event] = (eventCounts[event.event] || 0) + 1;

      // Track error events
      if (event.event === 'error' || event.event === 'exception') {
        errorEvents.push(event);
      }
    });

    // Alert on error spike (> 50 errors in batch)
    if (errorEvents.length > 50) {
      this.logger.warn(`Error spike detected: ${errorEvents.length} errors in batch`);
      // Could integrate with alerting system here (PagerDuty, Slack, etc.)
    }

    // Alert on specific critical events
    const criticalEvents = events.filter(
      (e) => e.event === 'payment_failed' || e.event === 'booking_failed' || e.event === 'auth_failed',
    );

    if (criticalEvents.length > 10) {
      this.logger.warn(`Critical event spike: ${criticalEvents.length} critical events`);
    }
  }

  /**
   * Forward events to external analytics providers
   */
  private async forwardToExternalProviders(events: AnalyticsEvent[]): Promise<void> {
    // Segment.io integration
    if (process.env.SEGMENT_WRITE_KEY) {
      await this.forwardToSegment(events);
    }

    // Mixpanel integration
    if (process.env.MIXPANEL_TOKEN) {
      await this.forwardToMixpanel(events);
    }

    // Amplitude integration
    if (process.env.AMPLITUDE_API_KEY) {
      await this.forwardToAmplitude(events);
    }

    // Custom webhook
    if (process.env.ANALYTICS_WEBHOOK_URL) {
      await this.forwardToWebhook(events);
    }
  }

  private async forwardToSegment(events: AnalyticsEvent[]): Promise<void> {
    try {
      const batch = events.map((event) => ({
        event: event.event,
        userId: event.userId,
        anonymousId: event.sessionId,
        properties: event.properties,
        context: {
          page: event.context?.page,
          referrer: event.context?.referrer,
          userAgent: event.context?.userAgent,
          ip: event.context?.ip,
          locale: event.context?.locale,
          timezone: event.context?.timezone,
        },
        timestamp: new Date(event.timestamp ?? Date.now()).toISOString(),
      }));

      await fetch('https://api.segment.io/v1/batch', {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Basic ${Buffer.from(process.env.SEGMENT_WRITE_KEY + ':').toString('base64')}`,
        },
        body: JSON.stringify({ batch }),
      });
    } catch (error) {
      this.logger.error('Failed to forward to Segment', error);
    }
  }

  private async forwardToMixpanel(events: AnalyticsEvent[]): Promise<void> {
    try {
      const batch = events.map((event) => ({
        event: event.event,
        properties: {
          distinct_id: event.userId || event.sessionId,
          ...event.properties,
          $session_id: event.sessionId,
          $user_id: event.userId,
          $current_url: event.context?.page,
          $referrer: event.context?.referrer,
          $browser: event.context?.userAgent,
          $city: event.context?.ip ? 'unknown' : undefined, // Would need IP geolocation
        },
        time: Math.floor(new Date(event.timestamp ?? Date.now()).getTime() / 1000),
      }));

      await fetch('https://api.mixpanel.com/track', {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Basic ${Buffer.from(process.env.MIXPANEL_TOKEN + ':').toString('base64')}`,
        },
        body: JSON.stringify({ events: batch }),
      });
    } catch (error) {
      this.logger.error('Failed to forward to Mixpanel', error);
    }
  }

  private async forwardToAmplitude(events: AnalyticsEvent[]): Promise<void> {
    try {
      const batch = events.map((event) => ({
        event_type: event.event,
        user_id: event.userId,
        device_id: event.sessionId,
        event_properties: event.properties,
        user_properties: {},
        session_id: event.sessionId ? Math.floor(new Date(event.timestamp ?? Date.now()).getTime() / 1000) : undefined,
        location_lng: 0,
        location_lat: 0,
        platform: 'web',
        os_name: 'Unknown',
        os_version: 'Unknown',
        device_model: 'Unknown',
        carrier: 'Unknown',
        language: event.context?.locale,
        api_properties: {},
      }));

      await fetch('https://api2.amplitude.com/2/httpapi', {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          api_key: process.env.AMPLITUDE_API_KEY,
          events: batch,
        }),
      });
    } catch (error) {
      this.logger.error('Failed to forward to Amplitude', error);
    }
  }

  private async forwardToWebhook(events: AnalyticsEvent[]): Promise<void> {
    try {
      await fetch(process.env.ANALYTICS_WEBHOOK_URL!, {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          events: events.map((e) => ({
            event: e.event,
            userId: e.userId,
            sessionId: e.sessionId,
            properties: e.properties,
            context: e.context,
            timestamp: new Date(e.timestamp ?? Date.now()).toISOString(),
          })),
        }),
      });
    } catch (error) {
      this.logger.error('Failed to forward to webhook', error);
    }
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job): void {
    this.logger.debug(`Analytics job ${job.id} completed`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job, err: Error): void {
    this.logger.error(`Analytics job ${job.id} failed: ${err.message}`);
  }
}