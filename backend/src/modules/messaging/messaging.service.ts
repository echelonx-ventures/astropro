import { Injectable, NotFoundException, BadRequestException, ForbiddenException, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SendMessageDto } from './dto/messaging.dto';

/**
 * User↔consultant messaging.
 *
 * A conversation is a (user, consultant) pair, optionally linked to an
 * appointment. All tunables come from platform settings:
 * - feature.enable_messaging (default true) — kills the feature platform-wide
 * - messaging.max_message_length (default 2000) — per-message cap
 */
@Injectable()
export class MessagingService {
  private readonly logger = new Logger(MessagingService.name);

  constructor(
    private prisma: PrismaService,
    private platformSettings: PlatformSettingsService,
    private notifications: NotificationsService,
  ) {}

  private async assertMessagingEnabled(): Promise<void> {
    const enabled = await this.platformSettings.getBoolean('feature.enable_messaging', true);
    if (!enabled) {
      throw new BadRequestException('Messaging is currently disabled');
    }
  }

  private async maxMessageLength(): Promise<number> {
    return this.platformSettings.getNumber('messaging.max_message_length', 2000);
  }

  /** Open a conversation with a consultant, reusing an existing one when present. */
  async openConversation(userId: string, consultantId: string) {
    await this.assertMessagingEnabled();

    const consultant = await this.prisma.consultant.findUnique({
      where: { id: consultantId },
    });
    if (!consultant) {
      throw new NotFoundException('Consultant not found');
    }

    const existing = await this.prisma.conversation.findFirst({
      where: { userId, consultantId },
    });
    if (existing) return existing;

    return this.prisma.conversation.create({
      data: { userId, consultantId },
    });
  }

  /** List the caller's conversations, newest activity first. */
  async listConversations(userId: string) {
    // The caller may be a user or a consultant.
    const consultant = await this.prisma.consultant.findFirst({
      where: { userId },
      select: { id: true },
    });

    const where = consultant
      ? { OR: [{ userId }, { consultantId: consultant.id }] }
      : { userId };

    return this.prisma.conversation.findMany({
      where,
      orderBy: { lastMessageAt: 'desc' },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
        consultant: {
          select: { id: true, userId: true, user: { select: { firstName: true, lastName: true, email: true } } },
        },
        _count: { select: { messages: { where: { readAt: null } } } },
      },
    });
  }

  /** Load a conversation and verify the caller is one of its participants. */
  private async participantConversation(conversationId: string, callerUserId: string) {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: { consultant: { select: { id: true, userId: true } } },
    });
    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    const isUser = conversation.userId === callerUserId;
    const isConsultant = conversation.consultant?.userId === callerUserId;
    if (!isUser && !isConsultant) {
      throw new ForbiddenException('You are not a participant of this conversation');
    }
    return conversation;
  }

  /** List a conversation's messages (participants only), oldest first. */
  /** The newest messages, oldest of them first. */
  async listMessages(callerUserId: string, conversationId: string, limit = 50) {
    await this.participantConversation(conversationId, callerUserId);

    const safeLimit = Math.min(Math.max(limit, 1), 200);
    const messages = await this.prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
    });

    // Mark the other participant's unread messages as read while we are here.
    await this.prisma.message.updateMany({
      where: { conversationId, readAt: null, senderId: { not: callerUserId } },
      data: { readAt: new Date() },
    });

    return messages.reverse();
  }

  /** Send a message in a conversation (participants only). */
  async sendMessage(callerUserId: string, conversationId: string, dto: SendMessageDto) {
    await this.assertMessagingEnabled();

    const conversation = await this.participantConversation(conversationId, callerUserId);

    const body = dto.body.trim();
    if (body.length === 0) {
      throw new BadRequestException('Message body must not be empty');
    }
    const max = await this.maxMessageLength();
    if (body.length > max) {
      throw new BadRequestException(`Message body must not exceed ${max} characters`);
    }

    const message = await this.prisma.message.create({
      data: { conversationId, senderId: callerUserId, body },
    });

    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: new Date() },
    });

    // Notify the other participant; a queue failure must not fail the send.
    const recipientUserId =
      conversation.userId === callerUserId
        ? conversation.consultant?.userId
        : conversation.userId;
    if (recipientUserId) {
      const preview = body.length > 60 ? `${body.slice(0, 57)}...` : body;
      this.notifications
        .queueNotification(
          recipientUserId,
          'NEW_MESSAGE',
          'New message',
          preview,
          { conversationId, messageId: message.id },
          ['in_app'],
        )
        .catch(() => undefined);
    }

    return message;
  }

  /** Mark all unread messages in a conversation as read (participants only). */
  async markConversationRead(callerUserId: string, conversationId: string) {
    await this.participantConversation(conversationId, callerUserId);

    const result = await this.prisma.message.updateMany({
      where: { conversationId, readAt: null, senderId: { not: callerUserId } },
      data: { readAt: new Date() },
    });
    // Whoever has read the messages does not need their notifications any more.
    await this.prisma.notification.updateMany({
      where: {
        userId: callerUserId,
        type: 'NEW_MESSAGE',
        readAt: null,
        metadata: { path: ['conversationId'], equals: conversationId },
      },
      data: { readAt: new Date() },
    });

    return { marked: result.count, conversationId };
  }
}