import { Inject, Injectable, Logger } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerRequest } from '@nestjs/throttler';
import { ConfigService } from '@nestjs/config';

/** One visitor at one address is reported this often at most: an attack must not flood the logs, Sentry or Slack too. */
const REPORT_EVERY_MS = 5 * 60_000;
const REMEMBER_AT_MOST = 10_000;
const SEND_TIMEOUT_MS = 5_000;

/**
 * Custom Throttler Guard that adds alerting when rate limits are exceeded.
 * Extends the default ThrottlerGuard to log and alert on throttle violations.
 */
@Injectable()
export class ThrottlerAlertGuard extends ThrottlerGuard {
  protected readonly logger = new Logger(ThrottlerAlertGuard.name);
  /** Shown to the person as it is. */
  protected errorMessage = 'Too many attempts. Please wait a minute and try again.';

  private readonly reported = new Map<string, number>();

  // Not a constructor argument: ThrottlerGuard fixes what each argument receives.
  @Inject(ConfigService)
  private readonly configService: ConfigService;

  protected async handleRequest(props: ThrottlerRequest): Promise<boolean> {
    const { context, limit, ttl } = props;
    const request = context.switchToHttp().getRequest();
    const ip = await props.getTracker(request, context);

    try {
      const result = await super.handleRequest(props);

      // If we get here, the request passed the throttle check
      return result;
    } catch (error) {
      const method = request.method;
      const route = request.route?.path || request.path;
      if (this.isNews(`${ip} ${method} ${route}`)) {
        // Not awaited: whoever is refused does not wait for Slack.
        void this.triggerAlert({
          ip,
          userId: request.user?.id || 'anonymous',
          route,
          method,
          userAgent: request.headers['user-agent'] || 'unknown',
          timestamp: new Date().toISOString(),
          limit,
          ttl,
        });
      }

      throw error;
    }
  }

  private isNews(key: string): boolean {
    const now = Date.now();
    if (now - (this.reported.get(key) ?? -Infinity) < REPORT_EVERY_MS) return false;
    if (this.reported.size >= REMEMBER_AT_MOST) this.reported.clear();
    this.reported.set(key, now);
    return true;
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
    const message = this.formatAlertMessage(data);
    this.logger.warn(message);

    const slackWebhookUrl = this.configService.get<string>('ALERT_SLACK_WEBHOOK_URL');
    if (slackWebhookUrl) await this.sendToSlack(slackWebhookUrl, message, data);

    const pagerDutyKey = this.configService.get<string>('ALERT_PAGERDUTY_KEY');
    if (pagerDutyKey) await this.sendToPagerDuty(pagerDutyKey, message, data);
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
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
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
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.error(`Failed to send PagerDuty alert: ${(error as Error).message}`);
    }
  }
}
