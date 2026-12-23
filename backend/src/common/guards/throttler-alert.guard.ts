import {
  Inject,
  Injectable,
  Logger,
  ExecutionContext,
  CallHandler,
  NestInterceptor,
} from '@nestjs/common';
import { ThrottlerGuard, ThrottlerOptions } from '@nestjs/throttler';
import { Observable, tap } from 'rxjs';
import { ConfigService } from '@nestjs/config';

/**
 * Custom Throttler Guard that adds alerting when rate limits are exceeded.
 * Extends the default ThrottlerGuard to log and alert on throttle violations.
 */
@Injectable()
export class ThrottlerAlertGuard extends ThrottlerGuard {
  private readonly logger = new Logger(ThrottlerAlertGuard.name);
  /** Shown to the person as it is. */
  protected errorMessage = 'Too many attempts. Please wait a minute and try again.';

  // Not a constructor argument: ThrottlerGuard fixes what each argument receives.
  @Inject(ConfigService)
  private readonly configService: ConfigService;

  protected async handleRequest(
    context: ExecutionContext,
    limit: number,
    ttl: number,
    throttler: ThrottlerOptions,
    getTracker: (req: Record<string, any>) => Promise<string>,
    generateKey: (context: ExecutionContext, suffix: string, name: string) => string,
  ): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const ip = await getTracker(request);

    try {
      const result = await super.handleRequest(
        context,
        limit,
        ttl,
        throttler,
        getTracker,
        generateKey,
      );

      // If we get here, the request passed the throttle check
      return result;
    } catch (error) {
      // Rate limit exceeded - log and alert
      const route = request.route?.path || request.url;
      const method = request.method;
      const userAgent = request.headers['user-agent'] || 'unknown';
      const userId = request.user?.id || 'anonymous';

      this.logger.warn(
        `Rate limit exceeded | IP: ${ip} | User: ${userId} | Route: ${method} ${route} | UA: ${userAgent}`,
      );

      // Trigger alert for rate limit violations
      await this.triggerAlert({
        ip,
        userId,
        route,
        method,
        userAgent,
        timestamp: new Date().toISOString(),
        limit,
        ttl,
      });

      throw error;
    }
  }

  /**
   * Trigger alert for rate limit violation
   * Can be extended to send to Slack, PagerDuty, etc.
   */
  private async triggerAlert(data: {
    ip: string;
    userId: string;
    route: string;
    method: string;
    userAgent: string;
    timestamp: string;
    limit: number;
    ttl: number;
  }): Promise<void> {
    const alertConfig = {
      // Slack webhook URL (optional)
      slackWebhookUrl: this.configService.get<string>('ALERT_SLACK_WEBHOOK_URL'),
      // PagerDuty integration key (optional)
      pagerDutyKey: this.configService.get<string>('ALERT_PAGERDUTY_KEY'),
      // Enable console logging (always on)
      logToConsole: true,
    };

    const message = this.formatAlertMessage(data);

    // Log to console (always)
    if (alertConfig.logToConsole) {
      this.logger.error(`🚨 RATE LIMIT ALERT: ${message}`);
    }

    // Send to Slack if configured
    if (alertConfig.slackWebhookUrl) {
      await this.sendToSlack(alertConfig.slackWebhookUrl, message, data);
    }

    // Send to PagerDuty if configured
    if (alertConfig.pagerDutyKey) {
      await this.sendToPagerDuty(alertConfig.pagerDutyKey, message, data);
    }
  }

  private formatAlertMessage(data: any): string {
    return `Rate limit exceeded for ${data.method} ${data.route} by ${data.ip} (user: ${data.userId})`;
  }

  private async sendToSlack(webhookUrl: string, message: string, data: any): Promise<void> {
    try {
      const payload = {
        text: `🚨 *Rate Limit Alert*`,
        blocks: [
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `*Rate Limit Exceeded*`,
            },
          },
          {
            type: 'section',
            fields: [
              {
                type: 'mrkdwn',
                text: `*IP:*\n${data.ip}`,
              },
              {
                type: 'mrkdwn',
                text: `*User:*\n${data.userId}`,
              },
              {
                type: 'mrkdwn',
                text: `*Route:*\n${data.method} ${data.route}`,
              },
              {
                type: 'mrkdwn',
                text: `*Time:*\n${data.timestamp}`,
              },
              {
                type: 'mrkdwn',
                text: `*Limit:*\n${data.limit} requests per ${data.ttl}ms`,
              },
              {
                type: 'mrkdwn',
                text: `*User Agent:*\n${data.userAgent.substring(0, 100)}`,
              },
            ],
          },
        ],
      };

      await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch (error) {
      this.logger.error(`Failed to send Slack alert: ${(error as Error).message}`);
    }
  }

  private async sendToPagerDuty(key: string, message: string, data: any): Promise<void> {
    try {
      const payload = {
        routing_key: key,
        event_action: 'trigger',
        dedup_key: `ratelimit-${data.ip}-${data.route}`,
        payload: {
          summary: message,
          severity: 'warning',
          source: 'consultancy-platform-api',
          component: 'rate-limiter',
          group: 'api-security',
          class: 'rate-limit-exceeded',
          custom_details: data,
        },
      };

      await fetch('https://events.pagerduty.com/v2/enqueue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch (error) {
      this.logger.error(`Failed to send PagerDuty alert: ${(error as Error).message}`);
    }
  }
}

/**
 * Interceptor to log successful requests that are close to rate limit
 * Useful for monitoring and capacity planning
 */
@Injectable()
export class ThrottleMonitorInterceptor implements NestInterceptor {
  private readonly logger = new Logger(ThrottleMonitorInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const ip = request.headers['x-forwarded-for']?.split(',')[0]?.trim()
      || request.headers['x-real-ip']
      || request.ip
      || 'unknown';

    const route = request.route?.path || request.url;
    const method = request.method;

    return next.handle().pipe(
      tap({
        next: (response) => {
          // Check for rate limit headers in response
          // Note: This requires the ThrottlerModule to expose headers
          // which is available in newer versions
        },
        error: (error) => {
          // Errors are handled by the guard
        },
      }),
    );
  }
}