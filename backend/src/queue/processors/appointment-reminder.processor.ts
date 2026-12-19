import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { QueueService, AppointmentReminderJob } from '../queue.service';
import { NotificationsService } from '../../modules/notifications/notifications.service';

@Processor('appointment-reminders')
@Injectable()
export class AppointmentReminderProcessor extends WorkerHost {
  private readonly logger = new Logger(AppointmentReminderProcessor.name);

  constructor(
    @Inject(forwardRef(() => NotificationsService))
    private notificationsService: NotificationsService,
  ) {
    super();
  }

  async process(job: Job<AppointmentReminderJob>): Promise<void> {
    const { appointmentId, type, userId, consultantId, scheduledAt, meetingUrl } = job.data;

    this.logger.log(`Processing ${type} reminder for appointment ${appointmentId}`);

    try {
      // Send reminder to user
      await this.notificationsService.create({
        userId,
        type: `appointment_reminder_${type}`,
        title: type === '24h' ? 'Appointment Tomorrow' : 'Appointment in 1 Hour',
        body: type === '24h'
          ? `Your appointment is scheduled for tomorrow. ${meetingUrl ? 'Join via the meeting link.' : ''}`
          : `Your appointment starts in 1 hour. ${meetingUrl ? 'Click to join now.' : ''}`,
        data: {
          appointmentId,
          scheduledAt,
          meetingUrl,
          reminderType: type,
        },
        channels: ['email', 'push'],
        isRead: false,
      });

      // Send reminder to consultant
      await this.notificationsService.create({
        userId: consultantId,
        type: `appointment_reminder_${type}_consultant`,
        title: type === '24h' ? 'Appointment Tomorrow' : 'Appointment in 1 Hour',
        body: type === '24h'
          ? `You have an appointment scheduled for tomorrow.`
          : `Your appointment starts in 1 hour.`,
        data: {
          appointmentId,
          scheduledAt,
          meetingUrl,
          reminderType: type,
        },
        channels: ['email', 'push'],
        isRead: false,
      });

      this.logger.log(`Successfully sent ${type} reminders for appointment ${appointmentId}`);
    } catch (error) {
      this.logger.error(`Failed to send ${type} reminder for appointment ${appointmentId}`, error);
      throw error;
    }
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job<AppointmentReminderJob>) {
    this.logger.debug(`Reminder job completed for appointment ${job.data.appointmentId}`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<AppointmentReminderJob>, error: Error) {
    this.logger.error(`Reminder job failed for appointment ${job.data.appointmentId}`, error);
  }
}