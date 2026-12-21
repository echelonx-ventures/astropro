import { Module } from '@nestjs/common';
import { NotificationsModule } from '../modules/notifications/notifications.module';
import { PaymentsModule } from '../modules/payments/payments.module';
import { DocumentsModule } from '../modules/documents/documents.module';
import { NotificationProcessor } from './processors/notification.processor';
import { AppointmentReminderProcessor } from './processors/appointment-reminder.processor';
import { PaymentRetryProcessor } from './processors/payment-retry.processor';
import { DocumentProcessor } from './processors/document.processor';

/**
 * BullMQ workers for the queues registered in QueueModule.
 *
 * Without these providers, jobs are enqueued but never consumed: in-app
 * notifications are never stored, emails/SMS are never sent and appointment
 * reminders never fire. Both the API process and the dedicated worker
 * (WORKER_MODE=true) load them; BullMQ hands each job to exactly one worker.
 */
@Module({
  imports: [NotificationsModule, PaymentsModule, DocumentsModule],
  providers: [
    NotificationProcessor,
    AppointmentReminderProcessor,
    PaymentRetryProcessor,
    DocumentProcessor,
  ],
})
export class QueueProcessorsModule {}
