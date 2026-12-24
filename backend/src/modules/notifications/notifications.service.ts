import { Injectable, Logger, NotFoundException } from '@nestjs/common';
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
import type { MessageId } from '../messages/catalog';
import { MessageWriter, WrittenMessage } from '../messages/message-writer.service';
import type { Values } from '../messages/render';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { DirectJob, MessageJob, NotificationJob, QueueService } from '../../queue/queue.service';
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
    private messages: MessageWriter,
    private settings: PlatformSettingsService,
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

  /** Tells a customer or consultant something; see messages/catalog.ts. */
  async queueMessage(userId: string, id: MessageId, values: Values = {}, data: Record<string, unknown> = {}): Promise<void> {
    await this.queueService.addNotification({ userId, message: { id, values }, data });
  }

  /** Tells the owner of an address or number, who may have no account. */
  async queueDirect(to: DirectJob['to'], id: MessageId, values: Values, language?: string): Promise<void> {
    await this.queueService.addNotification({ to, language, message: { id, values }, priority: 'high' });
  }

  private async deliverDirect({ to, language, message: { id, values = {} } }: DirectJob): Promise<DeliveryResult[]> {
    const message = await this.messages.write(id, values, { firstName: '', language: this.settings.languageFor(language), timeZone: 'UTC' });
    const isEmail = 'email' in to;
    const user = { email: isEmail ? to.email : null, phone: isEmail ? null : to.phone };
    const result = await this.deliverToChannel(isEmail ? 'email' : 'sms', user, message.subject, message.text, {}, message);
    // Nothing was sent, so the queue can safely try again.
    if (!result.ok) throw new Error(`${result.channel} delivery failed: ${result.error}`);
    return [result];
  }

  /**
   * Persist and deliver one queued notification (called by the processors).
   *
   * Delivery failures are recorded per channel on the row rather than thrown,
   * so a transient provider error does not make BullMQ retry the whole job and
   * send duplicates on the channels that did succeed.
   */
  async dispatch(job: NotificationJob): Promise<{ notificationId: string | null; results: DeliveryResult[] }> {
    if ('to' in job) return { notificationId: null, results: await this.deliverDirect(job) };

    const user = await this.prisma.user.findUnique({
      where: { id: job.userId },
      select: { id: true, email: true, phone: true, firstName: true, locale: true, timezone: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const data = job.data ?? {};
    const { type, title, body, channels, message } = job.message
      ? await this.write(user, job.message)
      : { ...job, message: undefined };
    // This site has switched it off.
    if (channels.length === 0) return { notificationId: null, results: [] };

    const notification = await this.create({
      userId: job.userId,
      type,
      title,
      // An email can hold a link that signs somebody in, which has no place in the database.
      body: channels.includes('in_app') || !message ? body : title,
      data,
      channels,
      isRead: false,
    });
    if (channels.includes('in_app')) await this.publish(notification);

    const results: DeliveryResult[] = [];
    for (const channel of channels) {
      results.push(await this.deliverToChannel(channel, user, title, body, data, message));
    }

    const delivered = results.some((r) => r.ok);
    await this.prisma.notification.update({
      where: { id: notification.id },
      data: {
        status: delivered ? NotificationStatus.SENT : NotificationStatus.FAILED,
        sentAt: delivered ? new Date() : null,
        metadata: { ...data, deliveryResults: results } as unknown as Prisma.InputJsonValue,
      },
    });

    return { notificationId: notification.id, results };
  }

  private async write(user: { firstName: string; locale: string | null; timezone: string }, { id, values = {} }: MessageJob['message']) {
    const language = this.settings.languageFor(user.locale);
    const [channels, message] = await Promise.all([
      this.messages.channelsOf(id),
      this.messages.write(id, values, { firstName: user.firstName, language, timeZone: user.timezone }),
    ]);
    return { type: id, title: message.subject, body: message.text, channels, message };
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
    message?: WrittenMessage,
  ): Promise<DeliveryResult> {
    switch (channel) {
      case 'email': {
        if (!user.email) return { channel, ok: false, error: 'User has no email address' };
        const email = this.providers.get(NotificationChannel.EMAIL) as EmailProvider;
        const res = message
          ? await email.send(user.email, title, MessageWriter.plain(message), data, { html: message.html })
          : await email.send(user.email, title, body, data);
        return { channel, ...res };
      }
      case 'sms': {
        if (!user.phone) return { channel, ok: false, error: 'User has no phone number' };
        const res = await this.providers.get(NotificationChannel.SMS)!.send(user.phone, title, message?.sms ?? body, data);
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
    const [items, total, unread] = await Promise.all([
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