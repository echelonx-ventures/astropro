import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { Notification, Prisma, NotificationChannel, NotificationStatus, NotificationPriority } from '@prisma/client';
import {
  ChannelProvider,
  EmailProvider,
  SmsProvider,
  PushProvider,
  InAppProvider,
} from './providers/channel.providers';
import { SendNotificationDto, ListNotificationsQueryDto } from './dto/notification.dto';
import { TemplateService, TemplateData } from './templates/template.service';
import { QueueService } from '../../queue/queue.service';
import { RedisService } from '../../redis/redis.service';

export interface CreateNotificationDto {
  userId: string;
  type: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  channels: ('email' | 'push' | 'sms' | 'in_app')[];
  isRead: boolean;
}

/** Redis channel that carries new in-app notifications to every API process, which sends them to open pages. */
export const REALTIME_CHANNEL = 'realtime:notifications';

/** What the app shows. Delivery errors and other internals stay on the server. */
function toClient({ id, type, title, message, metadata, readAt, createdAt }: Notification) {
  const { deliveryResults: _omit, ...data } = (metadata ?? {}) as Record<string, unknown>;
  return { id, type, title, body: message, data, isRead: readAt !== null, createdAt };
}

export interface DeliveryResult {
  channel: string;
  ok: boolean;
  error?: string;
}

/**
 * Notification dispatch.
 *
 * Every message is persisted first (IN_APP is always available), then the
 * external channel is attempted when its provider is configured by
 * environment. Failures are recorded on the row instead of crashing the
 * request, so a missing SENDGRID/TWILIO key degrades to log-only delivery.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private providers: Map<NotificationChannel, ChannelProvider>;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private templateService: TemplateService,
    private queueService: QueueService,
    private redis: RedisService,
  ) {
    const providers: Array<[NotificationChannel, ChannelProvider]> = [
      [NotificationChannel.EMAIL, new EmailProvider(config)],
      [NotificationChannel.SMS, new SmsProvider(config)],
      [NotificationChannel.PUSH, new PushProvider()],
      [NotificationChannel.IN_APP, new InAppProvider()],
    ];
    this.providers = new Map(providers);
  }

  /**
   * Queue a notification for async delivery via BullMQ.
   * This is the primary method for sending notifications - it persists the
   * notification record and queues it for background processing.
   */
  async queueNotification(
    userId: string,
    type: string,
    title: string,
    body: string,
    data: Record<string, unknown> = {},
    channels: ('email' | 'push' | 'sms' | 'in_app')[] = ['in_app'],
    priority: 'low' | 'normal' | 'high' = 'normal',
  ): Promise<void> {
    await this.queueService.addNotification({
      userId,
      type,
      title,
      body,
      data,
      channels,
      priority,
    });
  }

  /**
   * Queue a notification for async delivery via BullMQ.
   * This is the primary method for sending notifications - it delegates
   * to queueNotification which persists and queues for background processing.
   * @deprecated Use queueNotification directly for new code. Kept for backward compatibility.
   */
  async send(dto: SendNotificationDto) {
    const user = await this.prisma.user.findUnique({ where: { id: dto.userId } });
    if (!user) throw new NotFoundException('User not found');

    // Map single channel to channels array
    const channels: ('email' | 'push' | 'sms' | 'in_app')[] = [];
    const channel = dto.channel ?? NotificationChannel.IN_APP;
    switch (channel) {
      case NotificationChannel.EMAIL:
        channels.push('email');
        break;
      case NotificationChannel.SMS:
        channels.push('sms');
        break;
      case NotificationChannel.PUSH:
        channels.push('push');
        break;
      case NotificationChannel.IN_APP:
      default:
        channels.push('in_app');
        break;
    }

    // Map priority
    let priority: 'low' | 'normal' | 'high' = 'normal';
    if (dto.priority === NotificationPriority.HIGH) priority = 'high';
    else if (dto.priority === NotificationPriority.LOW) priority = 'low';

    return this.queueNotification(
      dto.userId,
      dto.type,
      dto.title,
      dto.message,
      dto.metadata ?? {},
      channels,
      priority,
    );
  }

  /**
   * Create a notification record for queue processor.
   * Used by NotificationProcessor to persist before sending.
   */
  async create(dto: CreateNotificationDto) {
    const user = await this.prisma.user.findUnique({ where: { id: dto.userId } });
    if (!user) throw new NotFoundException('User not found');

    // Determine primary channel for the notification record
    const primaryChannel = dto.channels[0]
      ? (dto.channels[0].toUpperCase() as NotificationChannel)
      : NotificationChannel.IN_APP;

    const notification = await this.prisma.notification.create({
      data: {
        userId: dto.userId,
        type: dto.type,
        title: dto.title,
        message: dto.body,
        channel: primaryChannel,
        priority: NotificationPriority.NORMAL,
        status: NotificationStatus.PENDING,
        metadata: (dto.data ?? {}) as Prisma.InputJsonValue,
        readAt: dto.isRead ? new Date() : null,
      },
    });

    return notification;
  }

  /**
   * Update notification with delivery status from queue processor.
   * Stores per-channel delivery results in metadata.
   */
  async updateDeliveryStatus(notificationId: string, results: DeliveryResult[]) {
    return this.prisma.notification.update({
      where: { id: notificationId },
      data: {
        status: results.some(r => r.ok) ? NotificationStatus.SENT : NotificationStatus.FAILED,
        sentAt: results.some(r => r.ok) ? new Date() : null,
        metadata: {
          deliveryResults: results,
        } as unknown as Prisma.InputJsonValue,
      },
    });
  }

  /**
   * Persist and deliver one queued notification (called by the BullMQ
   * NotificationProcessor and AppointmentReminderProcessor).
   *
   * Delivery failures are recorded per channel on the row rather than thrown,
   * so a transient provider error does not make BullMQ retry the whole job and
   * send duplicates on the channels that did succeed.
   */
  async dispatch(job: {
    userId: string;
    type: string;
    title: string;
    body: string;
    data?: Record<string, unknown>;
    channels: ('email' | 'push' | 'sms' | 'in_app')[];
  }): Promise<{ notificationId: string; results: DeliveryResult[] }> {
    const user = await this.prisma.user.findUnique({
      where: { id: job.userId },
      select: { id: true, email: true, phone: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const data = job.data ?? {};
    const isHtml = data.isHtml === true;

    // Templated emails carry the rendered HTML and the raw template data
    // (e.g. a password-reset URL with its token). Neither belongs in the
    // in-app notification row: store the subject and non-sensitive metadata.
    const { templateData: _omit, ...persistedData } = data;

    const notification = await this.create({
      userId: job.userId,
      type: job.type,
      title: job.title,
      body: isHtml ? job.title : job.body,
      data: persistedData,
      channels: job.channels,
      isRead: false,
    });
    if (job.channels.includes('in_app')) await this.publish(notification);

    const results: DeliveryResult[] = [];
    for (const channel of job.channels) {
      results.push(await this.deliverToChannel(channel, user, job.title, job.body, data, isHtml));
    }

    const delivered = results.some((r) => r.ok);
    await this.prisma.notification.update({
      where: { id: notification.id },
      data: {
        status: delivered ? NotificationStatus.SENT : NotificationStatus.FAILED,
        sentAt: delivered ? new Date() : null,
        metadata: { ...persistedData, deliveryResults: results } as unknown as Prisma.InputJsonValue,
      },
    });

    return { notificationId: notification.id, results };
  }

  /** Tells open pages. The notification is stored already, so a failure only means that it shows up later. */
  private async publish(notification: Notification): Promise<void> {
    try {
      const message = { userId: notification.userId, notification: toClient(notification) };
      await this.redis.publish(REALTIME_CHANNEL, JSON.stringify(message));
    } catch (error) {
      this.logger.warn(`Notification ${notification.id} was not sent live: ${(error as Error).message}`);
    }
  }

  private async deliverToChannel(
    channel: string,
    user: { email: string | null; phone: string | null },
    title: string,
    body: string,
    data: Record<string, unknown>,
    isHtml: boolean,
  ): Promise<DeliveryResult> {
    switch (channel) {
      case 'email': {
        if (!user.email) return { channel, ok: false, error: 'User has no email address' };
        const email = this.providers.get(NotificationChannel.EMAIL) as EmailProvider;
        const res = isHtml
          ? await email.sendHtml(user.email, title, body, data)
          : await email.send(user.email, title, body, data);
        return { channel, ...res };
      }
      case 'sms': {
        if (!user.phone) return { channel, ok: false, error: 'User has no phone number' };
        const res = await this.providers.get(NotificationChannel.SMS)!.send(user.phone, title, body, data);
        return { channel, ...res };
      }
      case 'push': {
        const res = await this.providers.get(NotificationChannel.PUSH)!.send('', title, body, data);
        return { channel, ...res };
      }
      case 'in_app':
        // The row created in dispatch() is the in-app notification.
        return { channel, ok: true };
      default:
        return { channel, ok: false, error: `Unknown channel: ${channel}` };
    }
  }

  /**
   * Queue a templated email notification for async delivery.
   * Renders the template and queues the notification with the HTML content in metadata.
   */
  async sendTemplatedEmail(
    userId: string,
    templateName: string,
    templateData: TemplateData,
    options?: {
      subject?: string;
      priority?: NotificationPriority;
      metadata?: Record<string, unknown>;
    },
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    if (!user.email) {
      throw new BadRequestException('User has no email address');
    }

    // Render the template
    let html: string;
    let subject: string;

    switch (templateName) {
      case 'welcome':
        html = this.templateService.renderWelcome(templateData);
        subject = options?.subject ?? `Welcome to ${this.templateService.getDefaultData().platformName}!`;
        break;
      case 'password-reset':
        html = this.templateService.renderPasswordReset(templateData);
        subject = options?.subject ?? 'Reset your password';
        break;
      case 'verify-email':
        html = this.templateService.renderVerifyEmail(templateData);
        subject = options?.subject ?? 'Confirm your email address';
        break;
      case 'appointment-reminder':
        html = this.templateService.renderAppointmentReminder(templateData);
        subject = options?.subject ?? `Appointment reminder: ${templateData.timeUntilAppointment} until your appointment`;
        break;
      case 'booking-confirmation':
        html = this.templateService.renderBookingConfirmation(templateData);
        subject = options?.subject ?? 'Appointment confirmed';
        break;
      case 'payment-receipt':
        html = this.templateService.renderPaymentReceipt(templateData);
        subject = options?.subject ?? 'Payment receipt';
        break;
      default:
        throw new BadRequestException(`Unknown template: ${templateName}`);
    }

    // Map priority
    let priority: 'low' | 'normal' | 'high' = 'normal';
    if (options?.priority === NotificationPriority.HIGH) priority = 'high';
    else if (options?.priority === NotificationPriority.LOW) priority = 'low';

    // Queue the notification with email content in data for the processor
    await this.queueNotification(
      userId,
      templateName.toUpperCase(),
      subject,
      html,
      {
        ...options?.metadata,
        template: templateName,
        templateData,
        isHtml: true,
      },
      ['email'],
      priority,
    );
  }

  /**
   * Queue a templated SMS notification for async delivery.
   * Renders the template and queues the notification.
   */
  async sendTemplatedSms(
    userId: string,
    templateName: string,
    templateData: TemplateData,
    options?: {
      priority?: NotificationPriority;
      metadata?: Record<string, unknown>;
    },
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    if (!user.phone) {
      throw new BadRequestException('User has no phone number');
    }

    // Render the template
    let message: string;

    switch (templateName) {
      case 'appointment-reminder':
        message = this.templateService.renderAppointmentReminderSms(templateData);
        break;
      case 'booking-confirmation':
        message = this.templateService.renderBookingConfirmationSms(templateData);
        break;
      case 'payment-receipt':
        message = this.templateService.renderPaymentReceiptSms(templateData);
        break;
      default:
        throw new BadRequestException(`Unknown SMS template: ${templateName}`);
    }

    // Map priority
    let priority: 'low' | 'normal' | 'high' = 'normal';
    if (options?.priority === NotificationPriority.HIGH) priority = 'high';
    else if (options?.priority === NotificationPriority.LOW) priority = 'low';

    // Queue the notification
    await this.queueNotification(
      userId,
      templateName.toUpperCase(),
      message.substring(0, 100),
      message,
      {
        ...options?.metadata,
        template: templateName,
        templateData,
      },
      ['sms'],
      priority,
    );
  }

  /**
   * Queue both email and SMS for important notifications.
   * Queues each channel separately for async delivery.
   */
  async sendTemplatedMultiChannel(
    userId: string,
    templateName: string,
    templateData: TemplateData,
    options?: {
      emailSubject?: string;
      channels?: ('email' | 'sms')[];
      priority?: NotificationPriority;
      metadata?: Record<string, unknown>;
    },
  ): Promise<void> {
    const channels = options?.channels ?? ['email', 'sms'];

    // Queue email if requested
    if (channels.includes('email')) {
      await this.sendTemplatedEmail(userId, templateName, templateData, {
        subject: options?.emailSubject,
        priority: options?.priority,
        metadata: options?.metadata,
      });
    }

    // Queue SMS if requested
    if (channels.includes('sms')) {
      await this.sendTemplatedSms(userId, templateName, templateData, {
        priority: options?.priority,
        metadata: options?.metadata,
      });
    }
  }

  /** Broadcast one notification to many users (e.g. appointment updates). */
  async sendBulk(userIds: string[], dto: Omit<SendNotificationDto, 'userId'>) {
    const results = await Promise.allSettled(
      userIds.map((userId) => this.send({ ...dto, userId })),
    );
    return {
      sent: results.filter((r) => r.status === 'fulfilled').length,
      failed: results.filter((r) => r.status === 'rejected').length,
    };
  }

  async listUserNotifications(userId: string, query: ListNotificationsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.NotificationWhereInput = {
      userId,
      channel: NotificationChannel.IN_APP, // Rows of other channels only record an email or SMS.
      ...(query.unreadOnly ? { readAt: null } : {}),
    };
    const [items, total, unread] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { userId, channel: NotificationChannel.IN_APP, readAt: null } }),
    ]);
    return { items: items.map(toClient), total, unread, page, limit, pages: Math.ceil(total / limit) };
  }

  async markRead(userId: string, notificationId: string) {
    const notification = await this.prisma.notification.findFirst({
      where: { id: notificationId, userId },
    });
    if (!notification) throw new NotFoundException('Notification not found');
    if (notification.readAt) return notification;
    return this.prisma.notification.update({
      where: { id: notificationId },
      data: { readAt: new Date() },
    });
  }

  async markAllRead(userId: string) {
    const { count } = await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { markedRead: count };
  }

  /** Which channels can actually deliver right now (config-driven). */
  get availableChannels(): NotificationChannel[] {
    return Array.from(this.providers.entries())
      .filter(([, p]) => p.isConfigured())
      .map(([channel]) => channel);
  }
}