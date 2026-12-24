import { TenantWorker } from '../tenant-worker';
import { Processor, OnWorkerEvent } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { NotificationJob } from '../queue.service';
import { NotificationsService } from '../../modules/notifications/notifications.service';

@Processor('notifications')
@Injectable()
export class NotificationProcessor extends TenantWorker<NotificationJob> {
  private readonly logger = new Logger(NotificationProcessor.name);

  constructor(
    @Inject(forwardRef(() => NotificationsService))
    private notificationsService: NotificationsService,
  ) {
    super();
  }

  protected async work(job: Job<NotificationJob>): Promise<void> {
    const { scope: _scope, ...notification } = job.data as NotificationJob & { scope?: unknown };
    const { notificationId, results } = await this.notificationsService.dispatch(notification);

    for (const r of results.filter((x) => !x.ok)) {
      this.logger.warn(`${r.channel} delivery failed for notification ${notificationId}: ${r.error}`);
    }
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job<NotificationJob>) {
    this.logger.debug(`Notification job completed for ${job.data.userId ?? 'an address'}`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<NotificationJob>, error: Error) {
    this.logger.error(`Notification job failed for ${job.data.userId ?? 'an address'}: ${error.message}`);
  }
}
