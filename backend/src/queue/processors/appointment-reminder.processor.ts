import { TenantWorker } from '../tenant-worker';
import { Processor, OnWorkerEvent } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { AppointmentReminderJob } from '../queue.service';
import { NotificationsService } from '../../modules/notifications/notifications.service';
import { PrismaService } from '../../database/prisma.service';
import { PlatformSettingsService } from '../../modules/platform-settings/platform-settings.service';

@Processor('appointment-reminders')
@Injectable()
export class AppointmentReminderProcessor extends TenantWorker<AppointmentReminderJob> {
  private readonly logger = new Logger(AppointmentReminderProcessor.name);

  constructor(
    @Inject(forwardRef(() => NotificationsService))
    private notificationsService: NotificationsService,
    private prisma: PrismaService,
    private platformSettings: PlatformSettingsService,
  ) {
    super();
  }

  protected async work(job: Job<AppointmentReminderJob>): Promise<void> {
    const { appointmentId, type, userId, scheduledAt, meetingUrl } = job.data;

    this.logger.log(`Processing ${type} reminder for appointment ${appointmentId}`);
    if (!(await this.platformSettings.getBoolean(`appointment.reminder_${type}_enabled`, true))) return;

    // The job carries the consultant *profile* id; notifications are keyed by
    // user id. Also skip reminders for appointments cancelled since queueing.
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        status: true,
        bookingReference: true,
        scheduledAt: true,
        consultant: { select: { userId: true, user: { select: { firstName: true, lastName: true } } } },
      },
    });
    if (!appointment) {
      this.logger.warn(`Appointment ${appointmentId} no longer exists; reminder skipped`);
      return;
    }
    if (['CANCELLED', 'NO_SHOW', 'COMPLETED'].includes(appointment.status)) {
      this.logger.log(`Appointment ${appointmentId} is ${appointment.status}; reminder skipped`);
      return;
    }

    const values = { reference: appointment.bookingReference, time: { time: appointment.scheduledAt.toISOString() } };
    const data = { appointmentId, scheduledAt, meetingUrl, reminderType: type };
    const { user } = appointment.consultant;

    await this.notificationsService.dispatch({
      userId,
      message: { id: `appointment_reminder_${type}`, values: { ...values, consultant: `${user.firstName} ${user.lastName}` } },
      data,
    });
    await this.notificationsService.dispatch({
      userId: appointment.consultant.userId,
      message: { id: `appointment_reminder_${type}_consultant`, values },
      data,
    });

    this.logger.log(`Sent ${type} reminders for appointment ${appointmentId}`);
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job<AppointmentReminderJob>) {
    this.logger.debug(`Reminder job completed for appointment ${job.data.appointmentId}`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<AppointmentReminderJob>, error: Error) {
    this.logger.error(`Reminder job failed for appointment ${job.data.appointmentId}: ${error.message}`);
  }
}
