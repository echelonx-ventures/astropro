import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { NotificationsService } from './notifications.service';
import { PrismaService } from '../../database/prisma.service';
import { MessageWriter } from '../messages/message-writer.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { QueueService } from '../../queue/queue.service';
import { RedisService } from '../../redis/redis.service';
import { NotificationChannel, NotificationStatus, UserStatus } from '@prisma/client';

const mockPrisma: {
  user: { findUnique: jest.Mock };
  notification: {
    create: jest.Mock;
    update: jest.Mock;
    updateMany: jest.Mock;
    findMany: jest.Mock;
    count: jest.Mock;
    findFirst: jest.Mock;
  };
  $transaction: jest.Mock;
} = {
  user: { findUnique: jest.fn() },
  notification: {
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
    findFirst: jest.fn(),
  },
  $transaction: jest.fn(),
};

const mockQueueService = {
  addNotification: jest.fn().mockResolvedValue(undefined),
};

const mockRedis = { publish: jest.fn() };

const mockWriter = { channelsOf: jest.fn(), write: jest.fn() };

const makeConfig = (keys: Record<string, string>) => ({
  get: (path: string, def?: unknown) => keys[path] ?? def,
});

describe('NotificationsService', () => {
  let service: NotificationsService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: MessageWriter, useValue: mockWriter },
        { provide: PlatformSettingsService, useValue: { languageFor: (code: string) => code } },
        { provide: QueueService, useValue: mockQueueService },
        { provide: RedisService, useValue: mockRedis },
        // No SENDGRID / TWILIO keys: providers must fall back to log-only.
        { provide: ConfigService, useValue: makeConfig({}) },
      ],
    }).compile();
    service = module.get(NotificationsService);

    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      phone: '+1234567890',
      firstName: 'Asha',
      locale: 'hi',
      timezone: 'Asia/Kolkata',
    });
    mockPrisma.notification.create.mockResolvedValue({ id: 'notif-1', status: NotificationStatus.PENDING } as never);
    mockPrisma.notification.update.mockImplementation(({ data }: { data: { status?: string } }) =>
      Promise.resolve({ id: 'notif-1', status: data.status } as never),
    );
  });

  it('queues in-app notifications without any external key', async () => {
    await service.send({
      userId: 'user-1',
      type: 'appointment.reminder',
      title: 'Reminder',
      message: 'Your session starts soon',
      channel: NotificationChannel.IN_APP,
    });

    expect(mockQueueService.addNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        type: 'appointment.reminder',
        title: 'Reminder',
        body: 'Your session starts soon',
        channels: ['in_app'],
        priority: 'normal',
      }),
    );
  });

  it('queues email notifications', async () => {
    await service.send({
      userId: 'user-1',
      type: 'payment.receipt',
      title: 'Receipt',
      message: 'Thanks for your payment',
      channel: NotificationChannel.EMAIL,
    });

    expect(mockQueueService.addNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        type: 'payment.receipt',
        title: 'Receipt',
        body: 'Thanks for your payment',
        channels: ['email'],
        priority: 'normal',
      }),
    );
  });

  it('reports which channels are configured', () => {
    const channels = service.availableChannels;
    expect(channels).toContain(NotificationChannel.IN_APP);
    expect(channels).not.toContain(NotificationChannel.EMAIL);
    expect(channels).not.toContain(NotificationChannel.SMS);
  });

  it('marks all unread notifications as read', async () => {
    mockPrisma.notification.updateMany.mockResolvedValue({ count: 3 });
    const result = await service.markAllRead('user-1');
    expect(result.markedRead).toBe(3);
  });

  it('queues SMS notifications even when user has no phone (queue will handle it)', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-2', email: 'a@b.c', phone: null });

    await service.send({
      userId: 'user-2',
      type: 'otp.login',
      title: 'OTP',
      message: '123456',
      channel: NotificationChannel.SMS,
    });

    expect(mockQueueService.addNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-2',
        type: 'otp.login',
        title: 'OTP',
        body: '123456',
        channels: ['sms'],
        priority: 'normal',
      }),
    );
  });

  it('lists in-app notifications the way the app shows them', async () => {
    const createdAt = new Date();
    const row = { id: 'n1', type: 'T', title: 'Hi', message: 'Text', readAt: null, createdAt };
    const metadata = { appointmentId: 'apt-1', deliveryResults: [{ channel: 'email', ok: false, error: 'internal' }] };
    mockPrisma.notification.findMany.mockResolvedValue([{ ...row, metadata }]);
    mockPrisma.notification.count.mockResolvedValueOnce(21).mockResolvedValueOnce(3);

    const page = await service.listUserNotifications('user-1', { page: 1, limit: 20 });

    expect(page).toEqual({
      items: [{ id: 'n1', type: 'T', title: 'Hi', body: 'Text', data: { appointmentId: 'apt-1' }, isRead: false, createdAt }],
      total: 21,
      unread: 3,
      page: 1,
      limit: 20,
      pages: 2,
    });
  });

  describe('dispatch (queue processor delivery)', () => {
    const inApp = { userId: 'user-1', type: 'T', title: 'Hi', body: 'Text', channels: ['in_app' as const] };

    it('tells open pages about in-app notifications only', async () => {
      mockPrisma.notification.create.mockResolvedValue({ id: 'n1', userId: 'user-1', message: 'Text', readAt: null });
      await service.dispatch({ ...inApp, channels: ['email' as const] });
      expect(mockRedis.publish).not.toHaveBeenCalled();

      await service.dispatch(inApp);
      const [channel, message] = mockRedis.publish.mock.calls[0];
      expect(channel).toBe('realtime:notifications');
      expect(JSON.parse(message)).toMatchObject({ userId: 'user-1', notification: { id: 'n1', body: 'Text', isRead: false } });
    });

    it('delivers although Redis is away', async () => {
      mockPrisma.notification.create.mockResolvedValue({ id: 'n1', userId: 'user-1', readAt: null });
      mockRedis.publish.mockRejectedValueOnce(new Error('away'));
      await expect(service.dispatch(inApp)).resolves.toMatchObject({ results: [{ channel: 'in_app', ok: true }] });
    });

    it('persists the notification and records a result per channel', async () => {
      const { notificationId, results } = await service.dispatch({
        userId: 'user-1',
        type: 'appointment_reminder_1h',
        title: 'Appointment in 1 Hour',
        body: 'Your appointment starts in 1 hour.',
        data: { appointmentId: 'apt-1' },
        channels: ['in_app', 'email', 'sms'],
      });

      expect(notificationId).toBe('notif-1');
      expect(results.map((r) => [r.channel, r.ok])).toEqual([
        ['in_app', true],
        ['email', true],
        ['sms', true],
      ]);
      expect(mockPrisma.notification.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: NotificationStatus.SENT,
            metadata: expect.objectContaining({ appointmentId: 'apt-1' }),
          }),
        }),
      );
    });

    it('records a failure instead of throwing when the user has no phone for SMS', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-1', email: 'user@example.com', phone: null });

      const { results } = await service.dispatch({
        userId: 'user-1',
        type: 'BOOKING-CONFIRMATION',
        title: 'Booked',
        body: 'Booked',
        channels: ['sms'],
      });

      expect(results).toEqual([{ channel: 'sms', ok: false, error: 'User has no phone number' }]);
      expect(mockPrisma.notification.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: NotificationStatus.FAILED }) }),
      );
    });

    describe('messages of the catalogue', () => {
      const written = { subject: 'Reset', text: 'Open https://x/reset?token=abc', sms: 'Short', html: '<body><p>Open https://x/reset?token=abc</p></body>' };
      const job = { userId: 'user-1', message: { id: 'password_reset' as const, values: { link: 'https://x/reset?token=abc' } } };
      beforeEach(() => mockWriter.write.mockResolvedValue(written));

      it('writes for the reader, and keeps links that sign in out of the database', async () => {
        mockWriter.channelsOf.mockResolvedValue(['email']);
        await service.dispatch(job);
        expect(mockWriter.write).toHaveBeenCalledWith('password_reset', job.message.values, { firstName: 'Asha', language: 'hi', timeZone: 'Asia/Kolkata' });
        expect(mockPrisma.notification.create.mock.calls[0][0].data).toMatchObject({ type: 'password_reset', title: 'Reset', message: 'Reset', channel: 'EMAIL' });
        expect(JSON.stringify([mockPrisma.notification.create.mock.calls, mockPrisma.notification.update.mock.calls])).not.toContain('token=abc');
      });

      it('goes only where this site sends it', async () => {
        mockWriter.channelsOf.mockResolvedValue(['in_app', 'sms']);
        const { results } = await service.dispatch(job);
        expect(results.map(({ channel }) => channel)).toEqual(['in_app', 'sms']);
        mockPrisma.notification.create.mockClear();
        mockWriter.channelsOf.mockResolvedValue([]);
        expect(await service.dispatch(job)).toEqual({ notificationId: null, results: [] });
        expect(mockPrisma.notification.create).not.toHaveBeenCalled();
      });
    });
  });
});
