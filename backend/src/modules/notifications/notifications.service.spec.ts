import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { NotificationsService } from './notifications.service';
import { PrismaService } from '../../database/prisma.service';
import { TemplateService } from './templates/template.service';
import { QueueService } from '../../queue/queue.service';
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
        { provide: TemplateService, useValue: { render: jest.fn().mockReturnValue('<p>test</p>') } },
        { provide: QueueService, useValue: mockQueueService },
        // No SENDGRID / TWILIO keys: providers must fall back to log-only.
        { provide: ConfigService, useValue: makeConfig({}) },
      ],
    }).compile();
    service = module.get(NotificationsService);

    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      phone: '+1234567890',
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

  describe('dispatch (queue processor delivery)', () => {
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

    it('does not store templated email HTML or template data (e.g. reset tokens) on the row', async () => {
      await service.dispatch({
        userId: 'user-1',
        type: 'PASSWORD-RESET',
        title: 'Reset your password',
        body: '<p>secret link</p>',
        data: { isHtml: true, template: 'password-reset', templateData: { resetUrl: 'https://x/reset?token=abc' } },
        channels: ['email'],
      });

      const created = mockPrisma.notification.create.mock.calls[0][0].data;
      expect(created.message).toBe('Reset your password');
      expect(JSON.stringify(created.metadata)).not.toContain('token=abc');
      const updated = mockPrisma.notification.update.mock.calls[0][0].data;
      expect(JSON.stringify(updated.metadata)).not.toContain('token=abc');
    });
  });
});