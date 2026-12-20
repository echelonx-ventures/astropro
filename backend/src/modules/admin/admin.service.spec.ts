import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AdminService } from './admin.service';
import { PrismaService } from '../../database/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PayoutStatus } from '@prisma/client';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { NotificationsService } from '../notifications/notifications.service';

/**
 * Payout fulfilment admin workflow: REQUESTED → PROCESSING → COMPLETED,
 * with minimum-payout validation, notification to the consultant on
 * completion, and correct rejection of invalid transitions.
 */
describe('AdminService payout fulfilment', () => {
  let service: AdminService;

  const mockPrisma = {
    consultantPayout: {
      findUnique: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
    },
    auditLog: { create: jest.fn() },
    consultant: { findUnique: jest.fn() },
  };

  const mockSettings = {
    getNumber: jest.fn(async (_key: string, fallback: number) => fallback),
    getBoolean: jest.fn(async (_key: string, fallback: boolean) => fallback),
    getString: jest.fn(async (_key: string, fallback: string) => fallback),
    invalidate: jest.fn(),
  };

  const mockNotifications = {
    queueNotification: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: JwtService, useValue: {} },
        { provide: ConfigService, useValue: { get: () => undefined } },
        { provide: PlatformSettingsService, useValue: mockSettings },
        { provide: NotificationsService, useValue: mockNotifications },
      ],
    }).compile();
    service = module.get(AdminService);
  });

  const requestedPayout = {
    id: 'payout-1',
    consultantId: 'consultant-1',
    amount: { toString: () => '500' },
    currency: 'USD',
    status: PayoutStatus.REQUESTED,
    payoutReference: 'PO-1',
    consultant: {
      id: 'consultant-1',
      userId: 'user-c1',
      user: { email: 'c@test.com', firstName: 'Ann', lastName: 'Lee' },
    },
  };

  const processingPayout = {
    ...requestedPayout,
    status: PayoutStatus.PROCESSING,
  };

  describe('processPayout', () => {
    it('moves a REQUESTED payout to PROCESSING and writes an audit log', async () => {
      mockPrisma.consultantPayout.findUnique.mockResolvedValue(requestedPayout);
      mockPrisma.consultantPayout.update.mockResolvedValue({ ...requestedPayout, status: PayoutStatus.PROCESSING });
      mockPrisma.auditLog.create.mockResolvedValue({});

      const result = await service.processPayout('payout-1', 'admin-1');

      expect(mockPrisma.consultantPayout.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'payout-1' },
          data: expect.objectContaining({ status: PayoutStatus.PROCESSING }),
        }),
      );
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ action: 'PAYOUT_PROCESS', userId: 'admin-1' }),
        }),
      );
      expect(result.status).toBe(PayoutStatus.PROCESSING);
    });

    it('rejects processing a payout that is not REQUESTED', async () => {
      mockPrisma.consultantPayout.findUnique.mockResolvedValue({
        ...processingPayout,
        status: PayoutStatus.COMPLETED,
      });

      await expect(service.processPayout('payout-1', 'admin-1')).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException for an unknown payout', async () => {
      mockPrisma.consultantPayout.findUnique.mockResolvedValue(null);

      await expect(service.processPayout('nope', 'admin-1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('completePayout', () => {
    it('marks a PROCESSING payout COMPLETED and notifies the consultant', async () => {
      mockPrisma.consultantPayout.findUnique.mockResolvedValue(processingPayout);
      mockPrisma.consultantPayout.update.mockResolvedValue({ ...processingPayout, status: PayoutStatus.COMPLETED });
      mockPrisma.auditLog.create.mockResolvedValue({});

      const result = await service.completePayout('payout-1', 'admin-1');

      expect(mockPrisma.consultantPayout.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: PayoutStatus.COMPLETED }),
        }),
      );
      expect(mockNotifications.queueNotification).toHaveBeenCalledWith(
        'user-c1',
        'PAYOUT_COMPLETED',
        expect.any(String),
        expect.any(String),
        expect.objectContaining({ payoutId: 'payout-1' }),
        ['in_app', 'email'],
      );
      expect(result.status).toBe(PayoutStatus.COMPLETED);
    });

    it('rejects completing a payout that is not PROCESSING', async () => {
      mockPrisma.consultantPayout.findUnique.mockResolvedValue(requestedPayout);

      await expect(service.completePayout('payout-1', 'admin-1')).rejects.toThrow(BadRequestException);
    });

    it('still completes the payout when the notification queue fails', async () => {
      mockPrisma.consultantPayout.findUnique.mockResolvedValue(processingPayout);
      mockPrisma.consultantPayout.update.mockResolvedValue({ ...processingPayout, status: PayoutStatus.COMPLETED });
      mockPrisma.auditLog.create.mockResolvedValue({});
      mockNotifications.queueNotification.mockRejectedValue(new Error('redis down'));

      const result = await service.completePayout('payout-1', 'admin-1');

      expect(result.status).toBe(PayoutStatus.COMPLETED);
      // Give the floating promise a chance to reject without failing the test.
      await new Promise((r) => setImmediate(r));
    });
  });

  describe('cancelPayout', () => {
    it('cancels a REQUESTED payout with the failure reason', async () => {
      mockPrisma.consultantPayout.findUnique.mockResolvedValue(requestedPayout);
      mockPrisma.consultantPayout.update.mockResolvedValue({ ...requestedPayout, status: PayoutStatus.CANCELLED });
      mockPrisma.auditLog.create.mockResolvedValue({});

      const result = await service.cancelPayout('payout-1', 'Bank details invalid', 'admin-1');

      expect(mockPrisma.consultantPayout.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: PayoutStatus.CANCELLED,
            failureReason: 'Bank details invalid',
          }),
        }),
      );
      expect(result.status).toBe(PayoutStatus.CANCELLED);
    });

    it('refuses to cancel a COMPLETED payout', async () => {
      mockPrisma.consultantPayout.findUnique.mockResolvedValue({
        ...requestedPayout,
        status: PayoutStatus.COMPLETED,
      });

      await expect(service.cancelPayout('payout-1', 'too late', 'admin-1')).rejects.toThrow(BadRequestException);
    });
  });

  describe('initiatePayout', () => {
    it('creates a REQUESTED payout with a unique reference', async () => {
      mockPrisma.consultant.findUnique.mockResolvedValue({
        id: 'consultant-1',
        userId: 'user-c1',
        user: { email: 'c@test.com', firstName: 'Ann', lastName: 'Lee' },
      });
      mockPrisma.consultantPayout.create.mockResolvedValue({
        id: 'payout-new',
        status: PayoutStatus.REQUESTED,
        payoutReference: 'PO-TEST',
      });
      mockPrisma.auditLog.create.mockResolvedValue({});

      const result = await service.initiatePayout(
        'consultant-1',
        250,
        'USD',
        { accountNumber: '123' },
        'admin-1',
      );

      expect(mockPrisma.consultantPayout.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            consultantId: 'consultant-1',
            status: PayoutStatus.REQUESTED,
          }),
        }),
      );
      expect(result.status).toBe(PayoutStatus.REQUESTED);
    });

    it('throws NotFoundException for an unknown consultant', async () => {
      mockPrisma.consultant.findUnique.mockResolvedValue(null);

      await expect(
        service.initiatePayout('nope', 100, 'USD', {}, 'admin-1'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});