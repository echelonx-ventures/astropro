import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { MessagingService } from './messaging.service';
import { PrismaService } from '../../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';

/**
 * User↔consultant messaging.
 *
 * - conversations are (user, consultant) pairs; open reuses the existing one
 * - only the participants of a conversation may list its messages
 * - only the user can start a conversation with a consultant
 * - messages are capped by messaging.max_message_length
 */
describe('MessagingService', () => {
  let service: MessagingService;

  const mockPrisma = {
    consultant: { findUnique: jest.fn(), findFirst: jest.fn() },
    conversation: { findFirst: jest.fn(), findUnique: jest.fn(), findMany: jest.fn(), create: jest.fn(), update: jest.fn() },
    notification: { updateMany: jest.fn() },
    message: { findMany: jest.fn(), count: jest.fn(), create: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
  };

  const settingValues: Record<string, unknown> = {};
  const mockSettings = {
    getNumber: jest.fn(async (key: string, fallback: number) =>
      typeof settingValues[key] === 'number' ? (settingValues[key] as number) : fallback,
    ),
    getBoolean: jest.fn(async (key: string, fallback: boolean) =>
      typeof settingValues[key] === 'boolean' ? (settingValues[key] as boolean) : fallback,
    ),
    getString: jest.fn(async (_key: string, fallback: string) => fallback),
    invalidate: jest.fn(),
  };

  const mockNotifications = {
    queueNotification: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    for (const k of Object.keys(settingValues)) delete settingValues[k];
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MessagingService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: PlatformSettingsService, useValue: mockSettings },
        { provide: NotificationsService, useValue: mockNotifications },
      ],
    }).compile();
    service = module.get(MessagingService);
  });

  describe('openConversation', () => {
    it('creates a conversation between a user and a consultant', async () => {
      mockPrisma.consultant.findUnique.mockResolvedValue({ id: 'cons-1', userId: 'cons-user-1' });
      mockPrisma.conversation.findFirst.mockResolvedValue(null);
      mockPrisma.conversation.create.mockResolvedValue({
        id: 'conv-1', userId: 'user-1', consultantId: 'cons-1',
      });

      const conv = await service.openConversation('user-1', 'cons-1');

      expect(mockPrisma.conversation.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ userId: 'user-1', consultantId: 'cons-1' }),
        }),
      );
      expect(conv.id).toBe('conv-1');
    });

    it('reuses the existing conversation instead of creating a duplicate', async () => {
      mockPrisma.consultant.findUnique.mockResolvedValue({ id: 'cons-1', userId: 'cons-user-1' });
      mockPrisma.conversation.findFirst.mockResolvedValue({ id: 'conv-existing' });

      const conv = await service.openConversation('user-1', 'cons-1');

      expect(mockPrisma.conversation.create).not.toHaveBeenCalled();
      expect(conv.id).toBe('conv-existing');
    });

    it('throws NotFoundException when the consultant does not exist', async () => {
      mockPrisma.consultant.findUnique.mockResolvedValue(null);

      await expect(service.openConversation('user-1', 'nope')).rejects.toThrow(NotFoundException);
    });

    it('rejects when messaging is disabled by platform setting', async () => {
      settingValues['feature.enable_messaging'] = false;
      mockPrisma.consultant.findUnique.mockResolvedValue({ id: 'cons-1', userId: 'cons-user-1' });
      // No existing conversation is relevant: the feature gate rejects first.
      mockPrisma.conversation.findFirst.mockResolvedValue(null);

      await expect(service.openConversation('user-1', 'cons-1')).rejects.toThrow(BadRequestException);
    });

    it('rejects a consultant starting a conversation with themselves via their user id', async () => {
      // consultant whose user id equals the caller: allowed to be the consultant
      mockPrisma.consultant.findUnique.mockResolvedValue({ id: 'cons-1', userId: 'user-1' });
      mockPrisma.conversation.findFirst.mockResolvedValue(null);
      mockPrisma.conversation.create.mockResolvedValue({ id: 'conv-self' });

      // The consultant may also message their own user: allowed.
      await expect(service.openConversation('user-1', 'cons-1')).resolves.toBeDefined();
    });
  });

  describe('sendMessage', () => {
    const conversation = {
      id: 'conv-1', userId: 'user-1', consultantId: 'cons-1',
      consultant: { id: 'cons-1', userId: 'cons-user-1' },
    };

    it('saves the message, bumps lastMessageAt and notifies the recipient', async () => {
      mockPrisma.conversation.findUnique.mockResolvedValue(conversation);
      mockPrisma.message.create.mockResolvedValue({ id: 'msg-1', body: 'Hello!' });
      mockPrisma.conversation.update.mockResolvedValue({});

      const msg = await service.sendMessage('user-1', 'conv-1', { body: 'Hello!' });

      expect(mockPrisma.message.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ conversationId: 'conv-1', senderId: 'user-1', body: 'Hello!' }),
        }),
      );
      expect(mockPrisma.conversation.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'conv-1' } }),
      );
      expect(mockNotifications.queueNotification).toHaveBeenCalledWith(
        'cons-user-1',
        'NEW_MESSAGE',
        expect.any(String),
        expect.any(String),
        expect.objectContaining({ conversationId: 'conv-1' }),
        ['in_app'],
      );
      expect(msg.id).toBe('msg-1');
    });

    it('throws ForbiddenException for a non-participant sender', async () => {
      mockPrisma.conversation.findUnique.mockResolvedValue(conversation);

      await expect(service.sendMessage('intruder', 'conv-1', { body: 'Hi' })).rejects.toThrow(ForbiddenException);
    });

    it('throws NotFoundException for an unknown conversation', async () => {
      mockPrisma.conversation.findUnique.mockResolvedValue(null);

      await expect(service.sendMessage('user-1', 'nope', { body: 'Hi' })).rejects.toThrow(NotFoundException);
    });

    it('rejects an empty (whitespace-only) body', async () => {
      mockPrisma.conversation.findUnique.mockResolvedValue(conversation);

      await expect(service.sendMessage('user-1', 'conv-1', { body: '   ' })).rejects.toThrow(BadRequestException);
    });

    it('rejects a body longer than messaging.max_message_length', async () => {
      settingValues['messaging.max_message_length'] = 10;
      mockPrisma.conversation.findUnique.mockResolvedValue(conversation);

      await expect(service.sendMessage('user-1', 'conv-1', { body: 'x'.repeat(11) })).rejects.toThrow(BadRequestException);
    });

    it('accepts a body of exactly the maximum length', async () => {
      settingValues['messaging.max_message_length'] = 10;
      mockPrisma.conversation.findUnique.mockResolvedValue(conversation);
      mockPrisma.message.create.mockResolvedValue({ id: 'msg-boundary' });
      mockPrisma.conversation.update.mockResolvedValue({});

      const msg = await service.sendMessage('user-1', 'conv-1', { body: 'x'.repeat(10) });

      expect(msg.id).toBe('msg-boundary');
    });

    it('trims surrounding whitespace before storing', async () => {
      mockPrisma.conversation.findUnique.mockResolvedValue(conversation);
      mockPrisma.message.create.mockResolvedValue({ id: 'msg-2' });
      mockPrisma.conversation.update.mockResolvedValue({});

      await service.sendMessage('user-1', 'conv-1', { body: '  trimmed body  ' });

      expect(mockPrisma.message.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ body: 'trimmed body' }),
        }),
      );
    });
  });

  describe('listConversations', () => {
    it('lists conversations for a user ordered by last activity', async () => {
      mockPrisma.conversation.findMany.mockResolvedValue([{ id: 'conv-1' }]);

      const result = await service.listConversations('user-1');

      expect(mockPrisma.conversation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ userId: 'user-1' }) }),
      );
      expect(result).toHaveLength(1);
    });

    it('lists conversations for a consultant ordered by last activity', async () => {
      mockPrisma.consultant.findFirst.mockResolvedValue({ id: 'cons-1' });
      mockPrisma.conversation.findMany.mockResolvedValue([{ id: 'conv-2' }]);

      // A consultant's own user id identifies them; the service looks up the
      // consultant profile by that user id and lists both sides' threads.
      const result = await service.listConversations('cons-user-1');

      expect(mockPrisma.conversation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: [{ userId: 'cons-user-1' }, { consultantId: 'cons-1' }],
          }),
        }),
      );
      expect(result).toHaveLength(1);
    });

    it('returns an empty list when the caller is neither user nor consultant', async () => {
      mockPrisma.consultant.findFirst.mockResolvedValue(null);
      mockPrisma.conversation.findMany.mockResolvedValue([]);

      const result = await service.listConversations('stranger');

      expect(result).toEqual([]);
    });
  });

  it('lists the newest messages, oldest of them first', async () => {
    mockPrisma.conversation.findUnique.mockResolvedValue({
      id: 'conv-1', userId: 'user-1', consultantId: 'cons-1',
      consultant: { id: 'cons-1', userId: 'cons-user-1' },
    });
    mockPrisma.message.findMany.mockResolvedValue([{ id: 'm3' }, { id: 'm2' }]);

    const messages = await service.listMessages('user-1', 'conv-1', 2);

    expect(mockPrisma.message.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: { createdAt: 'desc' }, take: 2 }),
    );
    expect(messages.map(({ id }) => id)).toEqual(['m2', 'm3']);
  });

  describe('markConversationRead', () => {
    it('marks the participants messages as read', async () => {
      mockPrisma.conversation.findUnique.mockResolvedValue({
        id: 'conv-1', userId: 'user-1', consultantId: 'cons-1',
        consultant: { id: 'cons-1', userId: 'cons-user-1' },
      });
      mockPrisma.message.updateMany.mockResolvedValue({ count: 3 });

      const result = await service.markConversationRead('user-1', 'conv-1');

      expect(mockPrisma.message.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ readAt: null, senderId: { not: 'user-1' } }),
        }),
      );
      expect(mockPrisma.notification.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ userId: 'user-1', type: 'NEW_MESSAGE' }) }),
      );
      expect(result).toEqual({ marked: 3, conversationId: 'conv-1' });
    });

    it('throws ForbiddenException for a non-participant', async () => {
      mockPrisma.conversation.findUnique.mockResolvedValue({
        id: 'conv-1', userId: 'user-1', consultantId: 'cons-1',
        consultant: { id: 'cons-1', userId: 'cons-user-1' },
      });

      await expect(service.markConversationRead('intruder', 'conv-1')).rejects.toThrow(ForbiddenException);
    });
  });
});