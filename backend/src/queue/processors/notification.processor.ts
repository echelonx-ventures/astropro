import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { QueueService, NotificationJob } from '../queue.service';
import { NotificationsService, DeliveryResult } from '../../modules/notifications/notifications.service';

@Processor('notifications')
@Injectable()
export class NotificationProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationProcessor.name);

  constructor(
    @Inject(forwardRef(() => NotificationsService))
    private notificationsService: NotificationsService,
  ) {
    super();
  }

  async process(job: Job<NotificationJob>): Promise<void> {
    const { userId, type, title, body, data, channels, priority } = job.data;

    this.logger.log(`Processing notification ${type} for user ${userId} (priority: ${priority})`);

    try {
      // Create notification record in database
      const notification = await this.notificationsService.create({
        userId,
        type,
        title,
        body,
        data,
        channels,
        isRead: false,
      });

      // Send via each requested channel
      const deliveryResults: DeliveryResult[] = [];

      for (const channel of channels) {
        try {
          let result;
          switch (channel) {
            case 'email':
              result = await this.sendEmail(userId, title, body, data);
              break;
            case 'push':
              result = await this.sendPush(userId, title, body, data);
              break;
            case 'sms':
              result = await this.sendSms(userId, body, data);
              break;
            case 'in_app':
              // In-app notifications are already created in the database via create() call
              // No external delivery needed - just mark as sent
              result = undefined;
              break;
            default:
              this.logger.warn(`Unknown notification channel: ${channel}`);
              deliveryResults.push({ channel, ok: false, error: `Unknown channel: ${channel}` });
              continue;
          }
          deliveryResults.push({ channel, ok: true });
          this.logger.debug(`${channel} notification sent successfully for ${notification.id}`);
        } catch (error) {
          deliveryResults.push({ channel, ok: false, error: (error as Error).message });
          this.logger.error(`${channel} notification failed for ${notification.id}`, error);
        }
      }

      // Update notification with delivery status
      await this.notificationsService.updateDeliveryStatus(notification.id, deliveryResults);

    } catch (error) {
      this.logger.error(`Failed to process notification ${type} for user ${userId}`, error);
      throw error;
    }
  }

  private async sendEmail(userId: string, title: string, body: string, data?: Record<string, any>): Promise<void> {
    // Get user email
    // await this.emailService.send({ to: userEmail, subject: title, html: body, templateData: data });
    this.logger.debug(`Email would be sent to user ${userId}: ${title}`);
  }

  private async sendPush(userId: string, title: string, body: string, data?: Record<string, any>): Promise<void> {
    // await this.pushService.send({ userId, title, body, data });
    this.logger.debug(`Push notification would be sent to user ${userId}: ${title}`);
  }

  private async sendSms(userId: string, body: string, data?: Record<string, any>): Promise<void> {
    // Get user phone
    // await this.smsService.send({ to: userPhone, body });
    this.logger.debug(`SMS would be sent to user ${userId}`);
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job<NotificationJob>) {
    this.logger.debug(`Notification job completed for user ${job.data.userId}`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<NotificationJob>, error: Error) {
    this.logger.error(`Notification job failed for user ${job.data.userId}`, error);
  }
}