import type { MessageId } from '../modules/messages/catalog';
import type { Values } from '../modules/messages/render';
import { currentScope } from '../database/tenant-scope';
import { Injectable, Logger } from '@nestjs/common';
import { Queue, Worker, Job } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';

export type QueueName = 'appointment-reminders' | 'payment-retry' | 'notifications' | 'document-processing' | 'analytics' | 'search-indexing';

export interface AppointmentReminderJob {
  appointmentId: string;
  type: '24h' | '1h';
  userId: string;
  consultantId: string;
  scheduledAt: string;
  meetingUrl?: string;
}

export interface PaymentRetryJob {
  /** checkout: has it been paid by now? refund: money still owed to the customer. */
  kind: 'checkout' | 'refund';
  paymentId: string;
  attempt: number;
}

interface AnyNotification {
  userId: string;
  /** Kept with it, so that a click leads to the right page. */
  data?: Record<string, any>;
  priority?: 'low' | 'normal' | 'high';
}

/** One of messages/catalog.ts: written when it goes out, in the words of the site and the language of the reader. */
export interface MessageJob extends AnyNotification {
  message: { id: MessageId; values?: Values };
}

/** For an address or number whose owner may have no account yet. Goes there and nowhere else, and is not kept. */
export interface DirectJob {
  userId?: undefined;
  to: { email: string } | { phone: string };
  /** Of the page it was asked for on. */
  language?: string;
  message: { id: MessageId; values?: Values };
  priority?: 'high';
}

/** For people who run the platform: always in English, as given. */
export interface TextJob extends AnyNotification {
  message?: undefined;
  type: string;
  title: string;
  body: string;
  channels: ('email' | 'push' | 'sms' | 'in_app')[];
}

export type NotificationJob = MessageJob | TextJob | DirectJob;

export interface DocumentProcessingJob {
  documentId: string;
  action: 'encrypt' | 'decrypt' | 'generate-thumbnail' | 'ocr';
  filePath: string;
  mimeType: string;
}

@Injectable()
export class QueueService {
  private readonly logger = new Logger(QueueService.name);

  constructor(
    @InjectQueue('appointment-reminders') private appointmentRemindersQueue: Queue,
    @InjectQueue('payment-retry') private paymentRetryQueue: Queue,
    @InjectQueue('notifications') private notificationsQueue: Queue,
    @InjectQueue('document-processing') private documentProcessingQueue: Queue,
    @InjectQueue('analytics') private analyticsQueue: Queue,
    @InjectQueue('search-indexing') private searchIndexingQueue: Queue,
    private configService: ConfigService,
  ) {}

  /** The worker needs to know whose job it is; see TenantWorker. */
  private forTenant<T extends object>(job: T) {
    return { ...job, scope: currentScope() };
  }

  async addAppointmentReminder(
    job: AppointmentReminderJob,
    delay: number,
  ): Promise<void> {
    await this.appointmentRemindersQueue.add('send-reminder', this.forTenant(job), {
      delay,
      jobId: `reminder-${job.appointmentId}-${job.type}`,
    });
    this.logger.log(`Scheduled ${job.type} reminder for appointment ${job.appointmentId} in ${delay}ms`);
  }

  async addPaymentRetry(job: PaymentRetryJob, delay: number): Promise<void> {
    await this.paymentRetryQueue.add('retry-payment', this.forTenant(job), {
      delay,
      jobId: `payment-${job.kind}-${job.paymentId}-${job.attempt}`,
      attempts: 3,
      backoff: { type: 'exponential', delay: 60_000 },
    });
    this.logger.log(`Scheduled ${job.kind} recheck ${job.attempt} for payment ${job.paymentId} in ${delay}ms`);
  }

  async addNotification(job: NotificationJob, delay = 0): Promise<void> {
    await this.notificationsQueue.add('send-notification', this.forTenant(job), {
      delay,
      // BullMQ takes the smallest number first.
      priority: job.priority === 'high' ? 1 : job.priority === 'low' ? 10 : 5,
    });
    this.logger.log(`Queued notification for ${job.userId ? `user ${job.userId}` : 'an address'} (${job.message?.id ?? (job as TextJob).type})`);
  }

  async addDocumentProcessing(job: DocumentProcessingJob, delay = 0): Promise<void> {
    await this.documentProcessingQueue.add('process-document', this.forTenant(job), {
      delay,
    });
    this.logger.log(`Queued document processing for ${job.documentId} (${job.action})`);
  }

  async addAnalyticsJob(events: any[], delay = 0): Promise<void> {
    await this.analyticsQueue.add('process-events', this.forTenant({ events }), {
      delay,
    });
    this.logger.log(`Queued ${events.length} analytics events for processing`);
  }

  async addSearchIndexingJob(job: { type: 'consultants' | 'appointments' | 'all'; forceReindex?: boolean }, delay = 0): Promise<void> {
    await this.searchIndexingQueue.add('index', this.forTenant(job), {
      delay,
      jobId: `search-index-${job.type}-${Date.now()}`,
    });
    this.logger.log(`Queued search indexing job: ${job.type}`);
  }

  async scheduleAppointmentReminders(
    appointmentId: string,
    userId: string,
    consultantId: string,
    scheduledAt: Date,
    meetingUrl?: string,
  ): Promise<void> {
    const now = new Date();
    const scheduledTime = new Date(scheduledAt).getTime();
    const twentyFourHours = 24 * 60 * 60 * 1000;
    const oneHour = 60 * 60 * 1000;

    // 24-hour reminder
    const delay24h = scheduledTime - now.getTime() - twentyFourHours;
    if (delay24h > 0) {
      await this.addAppointmentReminder(
        {
          appointmentId,
          type: '24h',
          userId,
          consultantId,
          scheduledAt: scheduledAt.toISOString(),
          meetingUrl,
        },
        delay24h,
      );
    }

    // 1-hour reminder
    const delay1h = scheduledTime - now.getTime() - oneHour;
    if (delay1h > 0) {
      await this.addAppointmentReminder(
        {
          appointmentId,
          type: '1h',
          userId,
          consultantId,
          scheduledAt: scheduledAt.toISOString(),
          meetingUrl,
        },
        delay1h,
      );
    }
  }

  async cancelAppointmentReminders(appointmentId: string): Promise<void> {
    await this.appointmentRemindersQueue.remove(`reminder-${appointmentId}-24h`);
    await this.appointmentRemindersQueue.remove(`reminder-${appointmentId}-1h`);
    this.logger.log(`Cancelled reminders for appointment ${appointmentId}`);
  }

  async rescheduleAppointmentReminders(
    appointmentId: string,
    userId: string,
    consultantId: string,
    newScheduledAt: Date,
    meetingUrl?: string,
  ): Promise<void> {
    await this.cancelAppointmentReminders(appointmentId);
    await this.scheduleAppointmentReminders(appointmentId, userId, consultantId, newScheduledAt, meetingUrl);
  }

  getQueue(name: QueueName): Queue {
    switch (name) {
      case 'appointment-reminders':
        return this.appointmentRemindersQueue;
      case 'payment-retry':
        return this.paymentRetryQueue;
      case 'notifications':
        return this.notificationsQueue;
      case 'document-processing':
        return this.documentProcessingQueue;
      case 'analytics':
        return this.analyticsQueue;
      case 'search-indexing':
        return this.searchIndexingQueue;
    }
  }

  async getQueueStats(name: QueueName) {
    const queue = this.getQueue(name);
    const [waiting, active, completed, failed, delayed] = await Promise.all([
      queue.getWaiting(),
      queue.getActive(),
      queue.getCompleted(),
      queue.getFailed(),
      queue.getDelayed(),
    ]);
    return { waiting: waiting.length, active: active.length, completed: completed.length, failed: failed.length, delayed: delayed.length };
  }

  async pauseQueue(name: QueueName): Promise<void> {
    await this.getQueue(name).pause();
  }

  async resumeQueue(name: QueueName): Promise<void> {
    await this.getQueue(name).resume();
  }

  async cleanQueue(name: QueueName, grace = 86400000): Promise<void> {
    await this.getQueue(name).clean(grace, 100, 'completed');
    await this.getQueue(name).clean(grace, 100, 'failed');
  }
}